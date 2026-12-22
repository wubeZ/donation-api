import pg from 'pg';
import type { Donation } from '../donations.ts';
import type { DonationLedger, LedgerEntry } from './ledger.ts';

export interface PostgresLedgerOptions {
  connectionString: string;
  /** Table name. Tests use one table each. */
  table?: string;
}

export type PostgresLedger = DonationLedger & {
  lock: NonNullable<DonationLedger['lock']>;
  /** Closes both connection pools. */
  close(): Promise<void>;
};

interface DonationRow {
  id: string;
  receipt_sent_at: Date | null;
  refunded_cents: number;
}

const toEntry = (row: DonationRow): LedgerEntry => ({
  row: Number(row.id),
  receiptSentAt: row.receipt_sent_at?.toISOString() ?? null,
  refundedCents: row.refunded_cents,
});

/**
 * Keeps donations in a PostgreSQL table, keyed by Checkout Session id.
 *
 * Unlike the Sheets ledger, it also locks each donation across servers, so
 * two servers handling the same event at the same moment take turns.
 */
export function createPostgresLedger(options: PostgresLedgerOptions): PostgresLedger {
  const table = options.table ?? 'donations';
  if (!/^[a-z_][a-z0-9_]*$/.test(table)) throw new Error(`Invalid table name: ${table}`);

  const pool = new pg.Pool({ connectionString: options.connectionString, max: 10 });
  // Each held lock keeps a connection until its task finishes, and the task
  // runs its queries on the main pool. With one shared pool, enough held locks
  // could take every connection and leave their own queries waiting forever.
  const lockPool = new pg.Pool({ connectionString: options.connectionString, max: 5 });

  // Creates the table on first use, so an empty database works as is.
  let ready: Promise<void> | undefined;
  const ensureReady = () => {
    ready ??= pool
      .query(
        `CREATE TABLE IF NOT EXISTS ${table} (
          id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
          created_at timestamptz NOT NULL DEFAULT now(),
          session_id text NOT NULL UNIQUE,
          donor_name text NOT NULL,
          donor_email text NOT NULL,
          amount_cents integer NOT NULL,
          currency text NOT NULL,
          receipt_sent_at timestamptz,
          refunded_cents integer NOT NULL DEFAULT 0,
          refunded_at timestamptz
        )`,
      )
      .then(
        () => {},
        (err) => {
          ready = undefined;
          throw err;
        },
      );
    return ready;
  };

  const columns = 'id, receipt_sent_at, refunded_cents';

  return {
    async lock(sessionId, task) {
      const client = await lockPool.connect();
      let broken = false;
      try {
        // Session-level lock: Postgres drops it if the connection dies.
        await client.query('SELECT pg_advisory_lock(hashtextextended($1, 0))', [sessionId]);
        try {
          return await task();
        } finally {
          await client
            .query('SELECT pg_advisory_unlock(hashtextextended($1, 0))', [sessionId])
            .catch(() => {
              broken = true;
            });
        }
      } finally {
        // A connection that failed to unlock may still hold the lock, so close it.
        client.release(broken);
      }
    },

    async find(sessionId) {
      await ensureReady();
      const res = await pool.query<DonationRow>(
        `SELECT ${columns} FROM ${table} WHERE session_id = $1`,
        [sessionId],
      );
      return res.rows[0] ? toEntry(res.rows[0]) : null;
    },

    async append(donation: Donation) {
      await ensureReady();
      // The unique session_id means a second insert of the same donation adds
      // nothing, even without the lock. It then returns the existing row.
      const inserted = await pool.query<DonationRow>(
        `INSERT INTO ${table} (session_id, donor_name, donor_email, amount_cents, currency)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (session_id) DO NOTHING
         RETURNING ${columns}`,
        [
          donation.sessionId,
          donation.donorName,
          donation.donorEmail,
          donation.amountCents,
          donation.currency.toUpperCase(),
        ],
      );
      const row =
        inserted.rows[0] ??
        (
          await pool.query<DonationRow>(`SELECT ${columns} FROM ${table} WHERE session_id = $1`, [
            donation.sessionId,
          ])
        ).rows[0];
      if (!row) throw new Error(`Donation ${donation.sessionId} vanished after insert`);
      return toEntry(row);
    },

    async markReceiptSent(entry, at) {
      await pool.query(`UPDATE ${table} SET receipt_sent_at = $2 WHERE id = $1`, [entry.row, at]);
    },

    async markRefunded(entry, refundedCents, at) {
      // Only ever raises the total, so a late event for an earlier partial refund can't lower it.
      await pool.query(
        `UPDATE ${table} SET refunded_cents = $2, refunded_at = $3
         WHERE id = $1 AND refunded_cents < $2`,
        [entry.row, refundedCents, at],
      );
    },

    async close() {
      await Promise.all([pool.end(), lockPool.end()]);
    },
  };
}

/**
 * The Postgres ledger against a real database, including two servers
 * handling the same events at the same moment.
 * Runs when TEST_DATABASE_URL is set (CI starts Postgres).
 *
 *   docker run -p 5432:5432 -e POSTGRES_USER=donations -e POSTGRES_PASSWORD=donations postgres:18.1-alpine
 *   TEST_DATABASE_URL=postgres://donations:donations@localhost:5432/donations npm test
 */
import pg from 'pg';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import type { Donation } from '../../src/donations.ts';
import type { Mailer } from '../../src/services/mailer.ts';
import { createPostgresLedger, type PostgresLedger } from '../../src/services/postgres-ledger.ts';
import { chargeRefundedEvent, checkoutCompletedEvent, signedEvent, testApp } from '../helpers.ts';

const databaseUrl = process.env.TEST_DATABASE_URL;

const donation: Donation = {
  sessionId: 'cs_test_123',
  donorName: 'Ada Lovelace',
  donorEmail: 'ada@example.com',
  amountCents: 1999,
  currency: 'usd',
};

/** A mailer that takes a moment to send, so concurrent deliveries overlap. */
function slowMailer(sent: Donation[]): Mailer {
  return {
    async sendReceipt(d) {
      await new Promise((r) => setTimeout(r, 50));
      sent.push(d);
    },
  };
}

describe.skipIf(!databaseUrl)('Postgres ledger', () => {
  const url = databaseUrl ?? '';
  const admin = new pg.Pool({ connectionString: url });
  const opened: PostgresLedger[] = [];
  let tableCount = 0;

  /** A ledger on a fresh table. Pass the same table twice to get two servers. */
  function ledgerOn(table = `donations_test_${process.pid}_${tableCount++}`) {
    const ledger = createPostgresLedger({ connectionString: url, table });
    opened.push(ledger);
    return { ledger, table };
  }

  const rowsOf = async (table: string) =>
    (await admin.query(`SELECT * FROM ${table} ORDER BY id`)).rows;

  afterAll(async () => {
    await Promise.all(opened.map((l) => l.close()));
    const { rows } = await admin.query(
      "SELECT tablename FROM pg_tables WHERE tablename LIKE 'donations_test_%'",
    );
    for (const { tablename } of rows) await admin.query(`DROP TABLE ${tablename}`);
    await admin.end();
  });

  it('creates its table, then stores and finds a donation', async () => {
    const { ledger, table } = ledgerOn();

    const entry = await ledger.append(donation);
    expect(await ledger.find('cs_test_123')).toEqual(entry);
    expect(entry).toEqual({ row: entry.row, receiptSentAt: null, refundedCents: 0 });

    const [row] = await rowsOf(table);
    expect(row).toMatchObject({
      session_id: 'cs_test_123',
      donor_name: 'Ada Lovelace',
      amount_cents: 1999,
      currency: 'USD',
    });
  });

  it('returns the existing row when the same donation is appended twice', async () => {
    const { ledger, table } = ledgerOn();

    const first = await ledger.append(donation);
    const second = await ledger.append(donation);

    expect(second.row).toBe(first.row);
    expect(await rowsOf(table)).toHaveLength(1);
  });

  it('records the receipt time and only ever raises the refunded total', async () => {
    const { ledger } = ledgerOn();
    const entry = await ledger.append(donation);
    const sentAt = new Date('2026-12-22T10:00:00Z');

    await ledger.markReceiptSent(entry, sentAt);
    await ledger.markRefunded(entry, 1500, new Date('2026-12-22T11:00:00Z'));
    await ledger.markRefunded(entry, 500, new Date('2026-12-22T10:30:00Z'));

    expect(await ledger.find('cs_test_123')).toEqual({
      row: entry.row,
      receiptSentAt: sentAt.toISOString(),
      refundedCents: 1500,
    });
  });

  it('records one row and sends one receipt when two servers get the same event at once', async () => {
    const { ledger: ledgerA, table } = ledgerOn();
    const { ledger: ledgerB } = ledgerOn(table);
    const sent: Donation[] = [];
    const serverA = testApp({ ledger: ledgerA, mailer: slowMailer(sent) }).app;
    const serverB = testApp({ ledger: ledgerB, mailer: slowMailer(sent) }).app;
    const { payload, signature } = signedEvent(checkoutCompletedEvent());
    const deliver = (app: typeof serverA) =>
      request(app)
        .post('/webhook')
        .set('content-type', 'application/json')
        .set('stripe-signature', signature)
        .send(payload);

    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) => deliver(i % 2 ? serverA : serverB)),
    );

    expect(responses.map((r) => r.status)).toEqual(Array(10).fill(200));
    expect(await rowsOf(table)).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it('keeps the highest refund when two servers get refund events at once', async () => {
    const { ledger: ledgerA, table } = ledgerOn();
    const { ledger: ledgerB } = ledgerOn(table);
    const serverA = testApp({ ledger: ledgerA }).app;
    const serverB = testApp({ ledger: ledgerB }).app;
    const deliver = (app: typeof serverA, event: object) => {
      const { payload, signature } = signedEvent(event);
      return request(app)
        .post('/webhook')
        .set('content-type', 'application/json')
        .set('stripe-signature', signature)
        .send(payload);
    };
    await deliver(serverA, checkoutCompletedEvent());

    await Promise.all([
      deliver(serverA, chargeRefundedEvent({ amount_refunded: 500 }, 1_798_000_000)),
      deliver(serverB, chargeRefundedEvent({ amount_refunded: 1500 }, 1_798_000_600)),
      deliver(serverA, chargeRefundedEvent({ amount_refunded: 1000 }, 1_798_000_300)),
    ]);

    const [row] = await rowsOf(table);
    expect(row.refunded_cents).toBe(1500);
    expect(row.refunded_at).toEqual(new Date(1_798_000_600_000));
  });
});

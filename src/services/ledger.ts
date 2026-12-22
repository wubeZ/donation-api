import { auth, sheets } from '@googleapis/sheets';
import type { Donation } from '../donations.ts';

export interface LedgerEntry {
  /** 1-based row number in the sheet, or the row id in Postgres. */
  row: number;
  receiptSentAt: string | null;
  /** Total refunded so far, in cents. 0 when nothing was refunded. */
  refundedCents: number;
}

/**
 * Where completed donations are recorded. Rows are keyed by Checkout Session id,
 * which is how the webhook avoids double-recording when Stripe retries an event.
 */
export interface DonationLedger {
  find(sessionId: string): Promise<LedgerEntry | null>;
  append(donation: Donation): Promise<LedgerEntry>;
  markReceiptSent(entry: LedgerEntry, at: Date): Promise<void>;
  /** Stores the total refunded so far and when the latest refund happened. */
  markRefunded(entry: LedgerEntry, refundedCents: number, at: Date): Promise<void>;
  /**
   * Runs the task while holding a lock on one donation that every server
   * shares. Ledgers without one rely on the per-process queue alone.
   */
  lock?<T>(sessionId: string, task: () => Promise<T>): Promise<T>;
}

export const HEADER = [
  'Date',
  'Checkout session',
  'Donor name',
  'Donor email',
  'Amount',
  'Currency',
  'Receipt sent at',
  'Refunded',
  'Refunded at',
];

/** Reads a money cell written as major units (19.99) back into cents. */
const toCentsFromCell = (value: unknown) => Math.round(Number(value || 0) * 100);

function toRow(donation: Donation, at: Date): (string | number)[] {
  return [
    at.toISOString(),
    donation.sessionId,
    donation.donorName,
    donation.donorEmail,
    donation.amountCents / 100,
    donation.currency.toUpperCase(),
    '',
    '',
    '',
  ];
}

export function createGoogleSheetsLedger(options: {
  clientEmail: string;
  privateKey: string;
  spreadsheetId: string;
  tab: string;
}): DonationLedger {
  const client = new auth.JWT({
    email: options.clientEmail,
    key: options.privateKey,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  const spreadsheets = sheets({ version: 'v4', auth: client }).spreadsheets;
  const values = spreadsheets.values;
  const { spreadsheetId, tab } = options;

  // Creates the tab and header row on first use, so a blank spreadsheet works as is.
  let ready: Promise<void> | undefined;
  const ensureReady = () => {
    ready ??= (async () => {
      const meta = await spreadsheets.get({ spreadsheetId, fields: 'sheets.properties.title' });
      const titles = meta.data.sheets?.map((s) => s.properties?.title) ?? [];
      if (!titles.includes(tab)) {
        await spreadsheets.batchUpdate({
          spreadsheetId,
          requestBody: { requests: [{ addSheet: { properties: { title: tab } } }] },
        });
      }
      // Sheets made before refunds were added have 7 header cells. Writing the
      // whole row adds the two refund columns and leaves the data rows alone.
      const header = await values.get({ spreadsheetId, range: `${tab}!A1:I1` });
      if ((header.data.values?.[0]?.length ?? 0) < HEADER.length) {
        await values.update({
          spreadsheetId,
          range: `${tab}!A1:I1`,
          valueInputOption: 'RAW',
          requestBody: { values: [HEADER] },
        });
      }
    })().catch((err) => {
      ready = undefined;
      throw err;
    });
    return ready;
  };

  return {
    async find(sessionId) {
      await ensureReady();
      const res = await values.get({
        spreadsheetId,
        range: `${tab}!B:H`,
        valueRenderOption: 'UNFORMATTED_VALUE',
      });
      const rows = res.data.values ?? [];
      const index = rows.findIndex((r) => r[0] === sessionId);
      if (index === -1) return null;
      return {
        row: index + 1,
        receiptSentAt: rows[index]?.[5] || null,
        refundedCents: toCentsFromCell(rows[index]?.[6]),
      };
    },

    async append(donation) {
      await ensureReady();
      // RAW stops the Sheets API from evaluating donor input such as "=HYPERLINK(...)".
      const res = await values.append({
        spreadsheetId,
        range: `${tab}!A:I`,
        valueInputOption: 'RAW',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values: [toRow(donation, new Date())] },
      });
      const range = res.data.updates?.updatedRange ?? '';
      const row = Number(/(\d+):/.exec(range)?.[1]);
      if (!row) throw new Error(`Unexpected range from Sheets append: ${range}`);
      return { row, receiptSentAt: null, refundedCents: 0 };
    },

    async markReceiptSent(entry, at) {
      await values.update({
        spreadsheetId,
        range: `${tab}!G${entry.row}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[at.toISOString()]] },
      });
    },

    async markRefunded(entry, refundedCents, at) {
      await values.update({
        spreadsheetId,
        range: `${tab}!H${entry.row}:I${entry.row}`,
        valueInputOption: 'RAW',
        requestBody: { values: [[refundedCents / 100, at.toISOString()]] },
      });
    },
  };
}

/** Keeps donations in memory. Used by tests and when Google Sheets is not configured. */
export function createMemoryLedger() {
  const rows: (string | number)[][] = [HEADER];
  const ledger: DonationLedger & { rows: typeof rows } = {
    rows,
    async find(sessionId) {
      const index = rows.findIndex((r) => r[1] === sessionId);
      if (index === -1) return null;
      return {
        row: index + 1,
        receiptSentAt: (rows[index]?.[6] as string) || null,
        refundedCents: toCentsFromCell(rows[index]?.[7]),
      };
    },
    async append(donation) {
      rows.push(toRow(donation, new Date()));
      return { row: rows.length, receiptSentAt: null, refundedCents: 0 };
    },
    async markReceiptSent(entry, at) {
      const row = rows[entry.row - 1];
      if (row) row[6] = at.toISOString();
    },
    async markRefunded(entry, refundedCents, at) {
      const row = rows[entry.row - 1];
      if (row) {
        row[7] = refundedCents / 100;
        row[8] = at.toISOString();
      }
    },
  };
  return ledger;
}

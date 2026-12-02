import { auth, sheets } from '@googleapis/sheets';

export interface DonationRow {
  donorName: string;
  donorEmail: string;
  amount: number;
}

/** Where completed donations are recorded. */
export interface DonationLedger {
  append(row: DonationRow): Promise<void>;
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
  const api = sheets({ version: 'v4', auth: client });

  return {
    async append(row) {
      await api.spreadsheets.values.append({
        spreadsheetId: options.spreadsheetId,
        range: `${options.tab}!A:D`,
        valueInputOption: 'USER_ENTERED',
        requestBody: {
          values: [[new Date().toString(), row.donorName, row.donorEmail, row.amount]],
        },
      });
    },
  };
}

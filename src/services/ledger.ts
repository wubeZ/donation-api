import { auth, sheets } from '@googleapis/sheets';
import type { Donation } from '../donations.ts';

/** Where completed donations are recorded. */
export interface DonationLedger {
  append(donation: Donation): Promise<void>;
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
    async append(donation) {
      await api.spreadsheets.values.append({
        spreadsheetId: options.spreadsheetId,
        range: `${options.tab}!A:F`,
        valueInputOption: 'USER_ENTERED',
        requestBody: {
          values: [
            [
              new Date().toISOString(),
              donation.sessionId,
              donation.donorName,
              donation.donorEmail,
              donation.amountCents / 100,
              donation.currency.toUpperCase(),
            ],
          ],
        },
      });
    },
  };
}

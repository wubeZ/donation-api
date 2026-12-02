import { auth, sheets } from '@googleapis/sheets';
import logger from '../common/logger.ts';

const saveToSheet = async (sheetName: string, newRowData: unknown[]) => {
  const client = new auth.JWT({
    email: process.env.CLIENT_EMAIL,
    key: process.env.PRIVATE_KEY,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  const api = sheets({ version: 'v4', auth: client });
  const response = await api.spreadsheets.values.append({
    spreadsheetId: process.env.SPREADSHEET_ID,
    range: `${sheetName}!A:D`,
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [newRowData] },
  });
  logger.info('Row inserted successfully.');
  return response;
};

export default saveToSheet;

import { createApp } from './app.ts';
import { createLogger } from './logger.ts';
import { createGoogleSheetsLedger } from './services/ledger.ts';
import { createGmailMailer } from './services/mailer.ts';
import { createStripePayments } from './services/payments.ts';

const env = process.env;
const logger = createLogger({
  level: env.LOG_LEVEL ?? 'info',
  pretty: env.NODE_ENV === 'development',
});

const app = createApp({
  logger,
  payments: createStripePayments({
    secretKey: env.STRIPE_SECRET_KEY ?? '',
    webhookSecret: env.WEBHOOK_SECRET_KEY ?? '',
  }),
  ledger: createGoogleSheetsLedger({
    clientEmail: env.CLIENT_EMAIL ?? '',
    privateKey: env.PRIVATE_KEY ?? '',
    spreadsheetId: env.SPREADSHEET_ID ?? '',
    tab: 'info',
  }),
  mailer: createGmailMailer({ user: env.EMAIL ?? '', password: env.EMAIL_PASSWORD ?? '' }),
  successUrl: env.SUCCESS_URL ?? '',
  cancelUrl: env.CANCEL_URL ?? '',
});

const port = Number(env.SERVER_PORT ?? 8000);
app.listen(port, () => {
  logger.info({ port }, 'Server listening');
});

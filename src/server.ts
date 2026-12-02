import { createApp } from './app.ts';
import { ConfigError, loadConfig } from './config.ts';
import { createLogger } from './logger.ts';
import { createGoogleSheetsLedger, createMemoryLedger } from './services/ledger.ts';
import { createSmtpMailer } from './services/mailer.ts';
import { createStripePayments } from './services/payments.ts';

let config: ReturnType<typeof loadConfig>;
try {
  config = loadConfig(process.env);
} catch (err) {
  if (!(err instanceof ConfigError)) throw err;
  console.error(err.message);
  process.exit(1);
}
const { env } = config;

const logger = createLogger({ level: env.LOG_LEVEL, pretty: env.NODE_ENV === 'development' });

if (env.STRIPE_SECRET_KEY.includes('_live_')) {
  logger.warn('Using a live Stripe key. Real cards will be charged.');
}
if (!config.google) {
  logger.warn('Google Sheets is not configured. Donations are kept in memory only.');
}

const app = createApp({
  logger,
  payments: createStripePayments({
    secretKey: env.STRIPE_SECRET_KEY,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
  }),
  ledger: config.google ? createGoogleSheetsLedger(config.google) : createMemoryLedger(),
  mailer: createSmtpMailer({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    user: env.SMTP_USER,
    password: env.SMTP_PASS,
    from: env.MAIL_FROM,
    orgName: env.ORG_NAME,
  }),
  currency: env.CURRENCY,
  orgName: env.ORG_NAME,
  testMode: env.STRIPE_SECRET_KEY.includes('_test_'),
  allowedOrigins: env.ALLOWED_ORIGINS,
  trustProxy: env.TRUST_PROXY,
  successUrl: config.successUrl,
  cancelUrl: config.cancelUrl,
});

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, publicUrl: env.PUBLIC_URL }, 'Server listening');
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    logger.info({ signal }, 'Shutting down');
    server.close(() => process.exit(0));
  });
}

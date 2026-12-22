import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type ErrorRequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import {
  donationFromSession,
  recordDonation,
  recordRefund,
  refundFromCharge,
} from './donations.ts';
import type { Logger } from './logger.ts';
import type { DonationLedger } from './services/ledger.ts';
import type { Mailer } from './services/mailer.ts';
import type { Payments } from './services/payments.ts';
import { createDonationBody } from './validation.ts';

const publicDir = fileURLToPath(new URL('../public', import.meta.url));

export interface AppDeps {
  payments: Payments;
  ledger: DonationLedger;
  mailer: Mailer;
  logger: Logger;
  currency: string;
  orgName: string;
  /** True with a sk_test_ key. The donate page then shows the test card number. */
  testMode: boolean;
  /** Other sites allowed to call POST /create from a browser. The bundled page needs none. */
  allowedOrigins?: string[];
  /** Number of proxies in front of the app, so rate limiting sees the real client IP. */
  trustProxy?: number;
  /** Requests to POST /create allowed per IP every 15 minutes. */
  createLimit?: number;
  successUrl: string;
  cancelUrl: string;
}

export function createApp(deps: AppDeps): express.Express {
  const { payments, ledger, mailer, logger } = deps;
  const app = express();
  app.set('trust proxy', deps.trustProxy ?? 0);
  app.disable('x-powered-by');
  app.use(helmet());

  // Stripe signs the exact bytes it sends, so this route needs the raw body.
  // It must be registered before express.json(), which would consume and parse it.
  app.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
    let event: ReturnType<Payments['constructEvent']>;
    try {
      event = payments.constructEvent(req.body, req.get('stripe-signature') ?? '');
    } catch (err) {
      logger.warn({ err }, 'Rejected webhook');
      res.status(400).json({ error: 'Invalid webhook signature' });
      return;
    }

    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const donation = donationFromSession(event.data.object);
        if (!donation) {
          logger.info({ sessionId: event.data.object.id }, 'Payment pending, waiting for Stripe');
          break;
        }
        await recordDonation(donation, { ledger, mailer, logger });
        break;
      }
      case 'checkout.session.async_payment_failed':
        logger.warn({ sessionId: event.data.object.id }, 'Delayed payment failed');
        break;
      case 'charge.refunded': {
        const refund = refundFromCharge(event.data.object, event.created);
        if (!refund) {
          logger.info({ chargeId: event.data.object.id }, 'Ignored refund with no payment intent');
          break;
        }
        await recordRefund(refund, { payments, ledger, logger });
        break;
      }
      default:
        logger.debug({ type: event.type }, 'Ignored webhook event');
    }

    res.json({ received: true });
  });

  app.use(express.json());

  const createLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: deps.createLimit ?? 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many donation attempts. Try again in a few minutes.' },
  });
  const allowedOrigins = deps.allowedOrigins ?? [];
  app.options('/create', cors({ origin: allowedOrigins }));

  app.post('/create', cors({ origin: allowedOrigins }), createLimiter, async (req, res) => {
    const parsed = createDonationBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        errors: parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
      });
      return;
    }
    const { donorName, donorEmail, amount } = parsed.data;
    const session = await payments.createCheckoutSession({
      amountCents: amount,
      currency: deps.currency,
      donorName,
      donorEmail,
      successUrl: deps.successUrl,
      cancelUrl: deps.cancelUrl,
    });
    logger.info({ sessionId: session.id, amountCents: amount }, 'Created checkout session');
    res.json({ checkoutSessionId: session.id, checkoutUrl: session.url });
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/info', (_req, res) => {
    res.json({
      orgName: deps.orgName,
      currency: deps.currency.toUpperCase(),
      testMode: deps.testMode,
    });
  });

  app.use(express.static(publicDir));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    // Body parsers flag bad input (malformed JSON, too large) with a 4xx status
    // and expose: true. Other errors can carry a status too, such as a 403 from
    // the Google Sheets API, and those are server failures, not bad requests.
    if (err?.expose === true && typeof err.status === 'number' && err.status < 500) {
      res.status(err.status).json({ error: 'Invalid request body' });
      return;
    }
    logger.error({ err }, 'Unhandled error');
    res.status(500).json({ error: 'Internal server error' });
  };
  app.use(onError);

  return app;
}

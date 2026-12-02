import express, { type ErrorRequestHandler } from 'express';
import { donationFromSession } from './donations.ts';
import type { Logger } from './logger.ts';
import type { DonationLedger } from './services/ledger.ts';
import type { Mailer } from './services/mailer.ts';
import type { Payments } from './services/payments.ts';
import { createDonationBody } from './validation.ts';

export interface AppDeps {
  payments: Payments;
  ledger: DonationLedger;
  mailer: Mailer;
  logger: Logger;
  successUrl: string;
  cancelUrl: string;
}

export function createApp(deps: AppDeps): express.Express {
  const { payments, ledger, mailer, logger } = deps;
  const app = express();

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
        try {
          await ledger.append(donation);
        } catch (err) {
          logger.error({ err }, 'Failed to save donation to the ledger');
        }
        try {
          await mailer.sendReceipt({ to: donation.donorEmail, amount: donation.amountCents });
        } catch (err) {
          logger.error({ err }, 'Failed to send receipt');
        }
        break;
      }
      case 'checkout.session.async_payment_failed':
        logger.warn({ sessionId: event.data.object.id }, 'Delayed payment failed');
        break;
      default:
        logger.debug({ type: event.type }, 'Ignored webhook event');
    }

    res.json({ received: true });
  });

  app.use(express.json());

  app.post('/create', async (req, res) => {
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
      currency: 'usd',
      donorName,
      donorEmail,
      successUrl: deps.successUrl,
      cancelUrl: deps.cancelUrl,
    });
    logger.info({ sessionId: session.id, amountCents: amount }, 'Created checkout session');
    res.json({ checkoutSessionId: session.id, checkoutUrl: session.url });
  });

  app.get('/', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    logger.error({ err }, 'Unhandled error');
    res.status(500).json({ error: 'Internal server error' });
  };
  app.use(onError);

  return app;
}

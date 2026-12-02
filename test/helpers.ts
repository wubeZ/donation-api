import { pino } from 'pino';
import Stripe from 'stripe';
import { type AppDeps, createApp } from '../src/app.ts';
import type { DonationLedger, DonationRow } from '../src/services/ledger.ts';
import type { Mailer, Receipt } from '../src/services/mailer.ts';
import { type CheckoutInput, createStripePayments } from '../src/services/payments.ts';

export const WEBHOOK_SECRET = 'whsec_test_only_not_a_real_secret';

const stripeForSigning = new Stripe('sk_test_unused');

/** Builds a request body and Stripe-Signature header the way Stripe would. */
export function signedEvent(event: object): { payload: string; signature: string } {
  const payload = JSON.stringify(event);
  const signature = stripeForSigning.webhooks.generateTestHeaderString({
    payload,
    secret: WEBHOOK_SECRET,
  });
  return { payload, signature };
}

export function testApp(overrides: Partial<AppDeps> = {}) {
  const realPayments = createStripePayments({
    secretKey: 'sk_test_unused',
    webhookSecret: WEBHOOK_SECRET,
  });
  const checkoutCalls: CheckoutInput[] = [];
  const rows: DonationRow[] = [];
  const receipts: Receipt[] = [];

  const ledger: DonationLedger = {
    async append(row) {
      rows.push(row);
    },
  };
  const mailer: Mailer = {
    async sendReceipt(receipt) {
      receipts.push(receipt);
    },
  };

  const app = createApp({
    payments: {
      async createCheckoutSession(input) {
        checkoutCalls.push(input);
        return { id: 'cs_test_123', url: 'https://checkout.stripe.com/c/pay/cs_test_123' };
      },
      constructEvent: realPayments.constructEvent,
    },
    ledger,
    mailer,
    logger: pino({ level: 'silent' }),
    successUrl: 'http://localhost/success',
    cancelUrl: 'http://localhost/cancel',
    ...overrides,
  });

  return { app, checkoutCalls, rows, receipts };
}

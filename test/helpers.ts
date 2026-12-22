import { pino } from 'pino';
import Stripe from 'stripe';
import { type AppDeps, createApp } from '../src/app.ts';
import type { Donation } from '../src/donations.ts';
import { createMemoryLedger } from '../src/services/ledger.ts';
import type { Mailer } from '../src/services/mailer.ts';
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

/** A mailer that records receipts and fails the next `failures` sends. */
export function fakeMailer() {
  const mailer: Mailer & { receipts: Donation[]; failures: number } = {
    receipts: [],
    failures: 0,
    async sendReceipt(donation) {
      if (mailer.failures > 0) {
        mailer.failures--;
        throw new Error('SMTP unavailable');
      }
      mailer.receipts.push(donation);
    },
  };
  return mailer;
}

export function testApp(overrides: Partial<AppDeps> = {}) {
  const realPayments = createStripePayments({
    secretKey: 'sk_test_unused',
    webhookSecret: WEBHOOK_SECRET,
  });
  const checkoutCalls: CheckoutInput[] = [];
  /** Payment intent id to Checkout Session id, as Stripe would look it up. */
  const sessionsByPaymentIntent = new Map<string, string>([['pi_test_123', 'cs_test_123']]);
  const ledger = createMemoryLedger();
  const mailer = fakeMailer();

  const app = createApp({
    payments: {
      async createCheckoutSession(input) {
        checkoutCalls.push(input);
        return { id: 'cs_test_123', url: 'https://checkout.stripe.com/c/pay/cs_test_123' };
      },
      async findCheckoutSessionId(paymentIntentId) {
        return sessionsByPaymentIntent.get(paymentIntentId) ?? null;
      },
      constructEvent: realPayments.constructEvent,
    },
    ledger,
    mailer,
    logger: pino({ level: 'silent' }),
    currency: 'usd',
    orgName: 'Hope Foundation',
    testMode: true,
    successUrl: 'http://localhost/success',
    cancelUrl: 'http://localhost/cancel',
    ...overrides,
  });

  return { app, checkoutCalls, sessionsByPaymentIntent, ledger, mailer };
}

/** A charge.refunded event. Stripe sends the running total in amount_refunded. */
export function chargeRefundedEvent(charge: Record<string, unknown> = {}, created = 1_798_000_000) {
  return {
    id: 'evt_test_refund',
    object: 'event',
    type: 'charge.refunded',
    created,
    data: {
      object: {
        id: 'ch_test_123',
        object: 'charge',
        payment_intent: 'pi_test_123',
        amount: 1999,
        amount_refunded: 1999,
        currency: 'usd',
        refunded: true,
        ...charge,
      },
    },
  };
}

/** A checkout.session.completed event shaped like the ones Stripe sends. */
export function checkoutCompletedEvent(session: Record<string, unknown> = {}) {
  return {
    id: 'evt_test_checkout',
    object: 'event',
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_test_123',
        object: 'checkout.session',
        payment_status: 'paid',
        amount_total: 1999,
        currency: 'usd',
        orgName: 'Hope Foundation',
        testMode: true,
        customer_email: 'ada@example.com',
        customer_details: { email: 'ada@example.com', name: null },
        metadata: { donorName: 'Ada Lovelace', donorEmail: 'ada@example.com' },
        ...session,
      },
    },
  };
}

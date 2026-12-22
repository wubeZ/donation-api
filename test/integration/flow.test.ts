/**
 * End-to-end through the real Stripe SDK and a real SMTP server, using
 * stripe-mock and Mailpit instead of Stripe and an email provider.
 * Runs when STRIPE_MOCK_URL and MAILPIT_URL are set (CI starts both).
 *
 *   docker run -p 12111:12111 stripe/stripe-mock
 *   docker run -p 1025:1025 -p 8025:8025 axllent/mailpit
 *   STRIPE_MOCK_URL=http://localhost:12111 MAILPIT_URL=http://localhost:8025 npm test
 */
import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createMemoryLedger } from '../../src/services/ledger.ts';
import { createSmtpMailer } from '../../src/services/mailer.ts';
import { createStripePayments } from '../../src/services/payments.ts';
import { checkoutCompletedEvent, signedEvent, WEBHOOK_SECRET } from '../helpers.ts';

const stripeMock = process.env.STRIPE_MOCK_URL;
const mailpit = process.env.MAILPIT_URL;

interface MailpitMessage {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

async function inbox(to: string): Promise<MailpitMessage[]> {
  const res = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
  const body = (await res.json()) as { messages: MailpitMessage[] };
  return body.messages;
}

async function waitForMail(to: string): Promise<MailpitMessage[]> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const messages = await inbox(to);
    if (messages.length > 0) return messages;
    await new Promise((r) => setTimeout(r, 100));
  }
  return [];
}

describe.skipIf(!stripeMock || !mailpit)('donation flow with stripe-mock and Mailpit', () => {
  const stripeUrl = new URL(stripeMock ?? 'http://localhost');
  const smtpHost = new URL(mailpit ?? 'http://localhost').hostname;
  const donorEmail = `donor-${Date.now()}@example.com`;

  const ledger = createMemoryLedger();
  const app = createApp({
    payments: createStripePayments({
      secretKey: 'sk_test_123',
      webhookSecret: WEBHOOK_SECRET,
      stripeConfig: {
        host: stripeUrl.hostname,
        port: Number(stripeUrl.port),
        protocol: stripeUrl.protocol === 'https:' ? 'https' : 'http',
      },
    }),
    ledger,
    mailer: createSmtpMailer({
      host: smtpHost,
      port: Number(process.env.MAILPIT_SMTP_PORT ?? 1025),
      from: 'Hope Foundation <donations@example.org>',
      orgName: 'Hope Foundation',
    }),
    logger: pino({ level: 'silent' }),
    currency: 'usd',
    orgName: 'Hope Foundation',
    testMode: true,
    successUrl: 'http://localhost/success.html?session_id={CHECKOUT_SESSION_ID}',
    cancelUrl: 'http://localhost/?canceled=1',
  });

  it('creates a Checkout Session through the Stripe SDK', async () => {
    const res = await request(app)
      .post('/create')
      .send({ donorName: 'Grace Hopper', donorEmail, amount: '42.50' });

    expect(res.status).toBe(200);
    expect(res.body.checkoutSessionId).toMatch(/^cs_/);
    expect(res.body.checkoutUrl).toMatch(/^https:\/\//);
  });

  it('records the donation and delivers one receipt, even when the event is resent', async () => {
    const event = checkoutCompletedEvent({
      id: `cs_test_${Date.now()}`,
      amount_total: 4250,
      customer_details: { email: donorEmail, name: 'Grace Hopper' },
      metadata: { donorName: 'Grace Hopper', donorEmail },
    });
    const { payload, signature } = signedEvent(event);
    const deliver = () =>
      request(app)
        .post('/webhook')
        .set('content-type', 'application/json')
        .set('stripe-signature', signature)
        .send(payload);

    expect((await deliver()).status).toBe(200);
    expect((await deliver()).status).toBe(200);

    const messages = await waitForMail(donorEmail);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.Subject).toBe('Your $42.50 donation to Hope Foundation');
    expect(ledger.rows).toHaveLength(2);
  });

  it('looks up the Checkout Session behind a refunded payment', async () => {
    const payments = createStripePayments({
      secretKey: 'sk_test_123',
      webhookSecret: WEBHOOK_SECRET,
      stripeConfig: {
        host: stripeUrl.hostname,
        port: Number(stripeUrl.port),
        protocol: stripeUrl.protocol === 'https:' ? 'https' : 'http',
      },
    });

    await expect(payments.findCheckoutSessionId('pi_test_123')).resolves.toMatch(/^cs_/);
  });
});

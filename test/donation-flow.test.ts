import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { checkoutCompletedEvent, signedEvent, testApp } from './helpers.ts';

function deliver(app: Parameters<typeof request>[0], event: object) {
  const { payload, signature } = signedEvent(event);
  return request(app)
    .post('/webhook')
    .set('content-type', 'application/json')
    .set('stripe-signature', signature)
    .send(payload);
}

/** Data rows, without the header row. */
const donations = (ledger: { rows: unknown[][] }) => ledger.rows.slice(1);

describe('completed checkout', () => {
  it('records the donation and emails the donor', async () => {
    const { app, ledger, mailer } = testApp();

    const res = await deliver(app, checkoutCompletedEvent());

    expect(res.status).toBe(200);
    expect(donations(ledger)).toEqual([
      [
        expect.any(String),
        'cs_test_123',
        'Ada Lovelace',
        'ada@example.com',
        19.99,
        'USD',
        expect.any(String),
        '',
        '',
      ],
    ]);
    expect(mailer.receipts.map((r) => r.donorEmail)).toEqual(['ada@example.com']);
  });

  it('waits when the payment is still pending', async () => {
    const { app, ledger, mailer } = testApp();

    const res = await deliver(app, checkoutCompletedEvent({ payment_status: 'unpaid' }));

    expect(res.status).toBe(200);
    expect(donations(ledger)).toEqual([]);
    expect(mailer.receipts).toEqual([]);
  });

  it('records a delayed payment when it succeeds', async () => {
    const { app, ledger } = testApp();
    const event = {
      ...checkoutCompletedEvent(),
      type: 'checkout.session.async_payment_succeeded',
    };

    await deliver(app, event);

    expect(donations(ledger)).toHaveLength(1);
  });
});

describe('webhook retries', () => {
  it('records and emails once when Stripe delivers the same event twice', async () => {
    const { app, ledger, mailer } = testApp();

    await deliver(app, checkoutCompletedEvent());
    const second = await deliver(app, checkoutCompletedEvent());

    expect(second.status).toBe(200);
    expect(donations(ledger)).toHaveLength(1);
    expect(mailer.receipts).toHaveLength(1);
  });

  it('handles two deliveries arriving at the same time', async () => {
    const { app, ledger, mailer } = testApp();

    await Promise.all([
      deliver(app, checkoutCompletedEvent()),
      deliver(app, checkoutCompletedEvent()),
    ]);

    expect(donations(ledger)).toHaveLength(1);
    expect(mailer.receipts).toHaveLength(1);
  });

  it('answers 500 when the email fails, then sends it on the retry without a second row', async () => {
    const { app, ledger, mailer } = testApp();
    mailer.failures = 1;

    const first = await deliver(app, checkoutCompletedEvent());
    expect(first.status).toBe(500);
    expect(donations(ledger)).toHaveLength(1);
    expect(mailer.receipts).toHaveLength(0);

    const retry = await deliver(app, checkoutCompletedEvent());
    expect(retry.status).toBe(200);
    expect(donations(ledger)).toHaveLength(1);
    expect(mailer.receipts).toHaveLength(1);
  });

  it('answers 500 when Google Sheets refuses access, not the 403 it got', async () => {
    const { app, ledger } = testApp();
    ledger.append = async () => {
      throw Object.assign(new Error('The caller does not have permission'), { status: 403 });
    };

    const res = await deliver(app, checkoutCompletedEvent());

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
  });

  it('answers 500 when the ledger fails, so Stripe retries', async () => {
    const { app, ledger, mailer } = testApp();
    ledger.append = async () => {
      throw new Error('Sheets unavailable');
    };

    const res = await deliver(app, checkoutCompletedEvent());

    expect(res.status).toBe(500);
    expect(mailer.receipts).toEqual([]);
  });
});

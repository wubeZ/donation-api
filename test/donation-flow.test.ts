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

describe('completed checkout', () => {
  it('records the donation and emails the donor', async () => {
    const { app, rows, receipts } = testApp();

    const res = await deliver(app, checkoutCompletedEvent());

    expect(res.status).toBe(200);
    expect(rows).toEqual([
      {
        sessionId: 'cs_test_123',
        donorName: 'Ada Lovelace',
        donorEmail: 'ada@example.com',
        amountCents: 1999,
        currency: 'usd',
      },
    ]);
    expect(receipts.map((r) => r.to)).toEqual(['ada@example.com']);
  });

  it('waits when the payment is still pending', async () => {
    const { app, rows, receipts } = testApp();

    const res = await deliver(app, checkoutCompletedEvent({ payment_status: 'unpaid' }));

    expect(res.status).toBe(200);
    expect(rows).toEqual([]);
    expect(receipts).toEqual([]);
  });

  it('records a delayed payment when it succeeds', async () => {
    const { app, rows } = testApp();
    const event = {
      ...checkoutCompletedEvent(),
      type: 'checkout.session.async_payment_succeeded',
    };

    await deliver(app, event);

    expect(rows).toHaveLength(1);
  });
});

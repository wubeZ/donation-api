import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { chargeRefundedEvent, checkoutCompletedEvent, signedEvent, testApp } from './helpers.ts';

function deliver(app: Parameters<typeof request>[0], event: object) {
  const { payload, signature } = signedEvent(event);
  return request(app)
    .post('/webhook')
    .set('content-type', 'application/json')
    .set('stripe-signature', signature)
    .send(payload);
}

/** The Refunded and Refunded at cells of the first donation row. */
const refundCells = (ledger: { rows: unknown[][] }) => ledger.rows[1]?.slice(7);

describe('refunds', () => {
  it('records a full refund in the donation row', async () => {
    const { app, ledger } = testApp();
    await deliver(app, checkoutCompletedEvent());

    const res = await deliver(app, chargeRefundedEvent({}, 1_798_000_000));

    expect(res.status).toBe(200);
    expect(refundCells(ledger)).toEqual([19.99, new Date(1_798_000_000_000).toISOString()]);
  });

  it('keeps the running total across partial refunds', async () => {
    const { app, ledger } = testApp();
    await deliver(app, checkoutCompletedEvent());

    await deliver(
      app,
      chargeRefundedEvent({ amount_refunded: 500, refunded: false }, 1_798_000_000),
    );
    await deliver(
      app,
      chargeRefundedEvent({ amount_refunded: 1500, refunded: false }, 1_798_000_600),
    );

    expect(refundCells(ledger)).toEqual([15, new Date(1_798_000_600_000).toISOString()]);
  });

  it('changes nothing when Stripe delivers the same refund twice', async () => {
    const { app, ledger } = testApp();
    await deliver(app, checkoutCompletedEvent());

    await deliver(app, chargeRefundedEvent({}, 1_798_000_000));
    const second = await deliver(app, chargeRefundedEvent({}, 1_798_000_000));

    expect(second.status).toBe(200);
    expect(refundCells(ledger)).toEqual([19.99, new Date(1_798_000_000_000).toISOString()]);
  });

  it('ignores an older partial refund that arrives after a newer one', async () => {
    const { app, ledger } = testApp();
    await deliver(app, checkoutCompletedEvent());

    await deliver(app, chargeRefundedEvent({ amount_refunded: 1500 }, 1_798_000_600));
    const late = await deliver(app, chargeRefundedEvent({ amount_refunded: 500 }, 1_798_000_000));

    expect(late.status).toBe(200);
    expect(refundCells(ledger)).toEqual([15, new Date(1_798_000_600_000).toISOString()]);
  });

  it('answers 500 when the donation is not recorded yet, then records it on the retry', async () => {
    const { app, ledger } = testApp();

    const early = await deliver(app, chargeRefundedEvent());
    expect(early.status).toBe(500);

    await deliver(app, checkoutCompletedEvent());
    const retry = await deliver(app, chargeRefundedEvent());

    expect(retry.status).toBe(200);
    expect(refundCells(ledger)?.[0]).toBe(19.99);
  });

  it('ignores a refund for a payment no Checkout Session created', async () => {
    const { app, ledger } = testApp();
    await deliver(app, checkoutCompletedEvent());

    const res = await deliver(app, chargeRefundedEvent({ payment_intent: 'pi_test_other' }));

    expect(res.status).toBe(200);
    expect(refundCells(ledger)).toEqual(['', '']);
  });

  it('ignores a refund on a charge with no payment intent', async () => {
    const { app, ledger } = testApp();
    await deliver(app, checkoutCompletedEvent());

    const res = await deliver(app, chargeRefundedEvent({ payment_intent: null }));

    expect(res.status).toBe(200);
    expect(refundCells(ledger)).toEqual(['', '']);
  });
});

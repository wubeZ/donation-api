import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { testApp } from './helpers.ts';

const valid = { donorName: 'Ada Lovelace', donorEmail: 'ada@example.com', amount: '19.99' };

describe('POST /create', () => {
  it('creates a Checkout Session for the exact amount in cents', async () => {
    const { app, checkoutCalls } = testApp();

    const res = await request(app).post('/create').send(valid);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      checkoutSessionId: 'cs_test_123',
      checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_123',
    });
    expect(checkoutCalls[0]).toMatchObject({
      amountCents: 1999,
      donorName: 'Ada Lovelace',
      donorEmail: 'ada@example.com',
    });
  });

  it.each([
    [{ ...valid, donorName: '  ' }, 'donorName'],
    [{ ...valid, donorEmail: 'not-an-email' }, 'donorEmail'],
    [{ ...valid, amount: '0.50' }, 'amount'],
    [{ ...valid, amount: '1000000' }, 'amount'],
    [{ ...valid, amount: '10.123' }, 'amount'],
    [{ donorName: 'Ada', donorEmail: 'ada@example.com' }, 'amount'],
  ])('rejects %j with a 400 on %s', async (body, field) => {
    const { app, checkoutCalls } = testApp();

    const res = await request(app).post('/create').send(body);

    expect(res.status).toBe(400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toContain(field);
    expect(checkoutCalls).toEqual([]);
  });

  it('returns 500 without details when Stripe fails', async () => {
    const { app } = testApp({
      payments: {
        createCheckoutSession: async () => {
          throw new Error('Stripe is down');
        },
        findCheckoutSessionId: async () => null,
        constructEvent: () => {
          throw new Error('unused');
        },
      },
    });

    const res = await request(app).post('/create').send(valid);

    expect(res.status).toBe(500);
    expect(res.text).not.toContain('Stripe is down');
  });
});

describe('POST /create with a malformed body', () => {
  it('returns 400, not 500', async () => {
    const res = await request(testApp().app)
      .post('/create')
      .set('content-type', 'application/json')
      .send('{"donorName": ');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid request body' });
  });
});

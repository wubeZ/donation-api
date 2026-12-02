import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { signedEvent, testApp } from './helpers.ts';

const event = {
  id: 'evt_test_1',
  object: 'event',
  type: 'customer.created',
  data: { object: { id: 'cus_1', object: 'customer' } },
};

describe('POST /webhook signature check', () => {
  it('accepts an event signed with the webhook secret', async () => {
    const { app } = testApp();
    const { payload, signature } = signedEvent(event);

    const res = await request(app)
      .post('/webhook')
      .set('content-type', 'application/json')
      .set('stripe-signature', signature)
      .send(payload);

    expect(res.status).toBe(200);
  });

  it('rejects an event with a bad signature', async () => {
    const { app } = testApp();
    const { payload } = signedEvent(event);

    const res = await request(app)
      .post('/webhook')
      .set('content-type', 'application/json')
      .set('stripe-signature', 't=1,v1=deadbeef')
      .send(payload);

    expect(res.status).toBe(400);
  });

  it('rejects a body changed after signing', async () => {
    const { app } = testApp();
    const { signature } = signedEvent(event);

    const res = await request(app)
      .post('/webhook')
      .set('content-type', 'application/json')
      .set('stripe-signature', signature)
      .send(JSON.stringify({ ...event, id: 'evt_forged' }));

    expect(res.status).toBe(400);
  });
});

import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { testApp } from './helpers.ts';

describe('pages and info routes', () => {
  it('serves the donate page at /', async () => {
    const res = await request(testApp().app).get('/');

    expect(res.status).toBe(200);
    expect(res.text).toContain('<form id="donate"');
  });

  it('tells the page the organization, currency and test mode', async () => {
    const res = await request(testApp().app).get('/info');

    expect(res.body).toEqual({ orgName: 'Hope Foundation', currency: 'USD', testMode: true });
  });

  it('answers the health check', async () => {
    const res = await request(testApp().app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('returns JSON 404 for unknown routes', async () => {
    const res = await request(testApp().app).get('/nope');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});

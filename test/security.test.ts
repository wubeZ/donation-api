import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { testApp } from './helpers.ts';

const valid = { donorName: 'Ada', donorEmail: 'ada@example.com', amount: '10' };

describe('HTTP hardening', () => {
  it('sends a content security policy', async () => {
    const res = await request(testApp().app).get('/');

    expect(res.headers['content-security-policy']).toContain("script-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('rate limits POST /create per client', async () => {
    const { app } = testApp({ createLimit: 2 });

    await request(app).post('/create').send(valid);
    await request(app).post('/create').send(valid);
    const third = await request(app).post('/create').send(valid);

    expect(third.status).toBe(429);
  });

  it('allows cross-origin calls only from listed origins', async () => {
    const { app } = testApp({ allowedOrigins: ['https://give.example.org'] });

    const allowed = await request(app)
      .post('/create')
      .set('origin', 'https://give.example.org')
      .send(valid);
    const other = await request(app)
      .post('/create')
      .set('origin', 'https://evil.example')
      .send(valid);

    expect(allowed.headers['access-control-allow-origin']).toBe('https://give.example.org');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});

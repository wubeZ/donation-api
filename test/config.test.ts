import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../src/config.ts';

const minimal = {
  STRIPE_SECRET_KEY: 'sk_test_abc',
  STRIPE_WEBHOOK_SECRET: 'whsec_abc',
};

describe('loadConfig', () => {
  it('fills in defaults and builds the Checkout return URLs', () => {
    const config = loadConfig({ ...minimal, PUBLIC_URL: 'https://give.example.org/' });

    expect(config.env.PORT).toBe(8000);
    expect(config.successUrl).toBe(
      'https://give.example.org/success.html?session_id={CHECKOUT_SESSION_ID}',
    );
    expect(config.cancelUrl).toBe('https://give.example.org/?canceled=1');
    expect(config.google).toBeUndefined();
  });

  it('lists every missing or malformed variable', () => {
    expect(() => loadConfig({ STRIPE_SECRET_KEY: 'pk_test_abc' })).toThrow(ConfigError);
    try {
      loadConfig({ STRIPE_SECRET_KEY: 'pk_test_abc' });
    } catch (err) {
      expect((err as Error).message).toContain('STRIPE_SECRET_KEY');
      expect((err as Error).message).toContain('STRIPE_WEBHOOK_SECRET');
    }
  });

  it('turns escaped newlines in the Google private key into real ones', () => {
    const config = loadConfig({
      ...minimal,
      GOOGLE_CLIENT_EMAIL: 'svc@project.iam.gserviceaccount.com',
      GOOGLE_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nabc\\n-----END PRIVATE KEY-----\\n',
      GOOGLE_SHEET_ID: 'sheet123',
    });

    expect(config.google?.privateKey).toBe(
      '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n',
    );
    expect(config.google?.tab).toBe('Donations');
  });

  it('rejects a partial Google configuration', () => {
    expect(() => loadConfig({ ...minimal, GOOGLE_SHEET_ID: 'sheet123' })).toThrow(
      /GOOGLE_CLIENT_EMAIL/,
    );
  });

  it('treats empty strings from a copied .env.example as unset', () => {
    const config = loadConfig({
      ...minimal,
      GOOGLE_CLIENT_EMAIL: '',
      GOOGLE_PRIVATE_KEY: '',
      GOOGLE_SHEET_ID: '',
      SMTP_USER: '',
    });

    expect(config.google).toBeUndefined();
    expect(config.env.SMTP_USER).toBeUndefined();
  });
});

describe('ALLOWED_ORIGINS', () => {
  it('splits a comma-separated list', () => {
    const config = loadConfig({
      ...minimal,
      ALLOWED_ORIGINS: 'https://a.example, https://b.example',
    });

    expect(config.env.ALLOWED_ORIGINS).toEqual(['https://a.example', 'https://b.example']);
  });

  it('rejects an entry that is not a URL', () => {
    expect(() => loadConfig({ ...minimal, ALLOWED_ORIGINS: 'a.example' })).toThrow(
      /ALLOWED_ORIGINS/,
    );
  });
});

describe('choosing where donations are kept', () => {
  const google = {
    GOOGLE_CLIENT_EMAIL: 'svc@project.iam.gserviceaccount.com',
    GOOGLE_PRIVATE_KEY: 'key',
    GOOGLE_SHEET_ID: 'sheet123',
  };

  it('keeps donations in memory when nothing is set', () => {
    expect(loadConfig({ ...minimal, DATABASE_URL: '' }).ledger).toBe('memory');
  });

  it('uses Google Sheets when the GOOGLE_* variables are set', () => {
    expect(loadConfig({ ...minimal, ...google }).ledger).toBe('sheets');
  });

  it('uses Postgres when DATABASE_URL is set', () => {
    const config = loadConfig({ ...minimal, DATABASE_URL: 'postgres://u:p@db:5432/donations' });
    expect(config.ledger).toBe('postgres');
  });

  it('rejects a DATABASE_URL that is not a Postgres URL', () => {
    expect(() => loadConfig({ ...minimal, DATABASE_URL: 'mysql://u:p@db/donations' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('rejects DATABASE_URL and Google Sheets together', () => {
    expect(() =>
      loadConfig({ ...minimal, ...google, DATABASE_URL: 'postgres://u:p@db:5432/donations' }),
    ).toThrow(/not both/);
  });
});

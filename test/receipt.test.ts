import { describe, expect, it } from 'vitest';
import type { Donation } from '../src/donations.ts';
import { renderReceipt } from '../src/receipt.ts';

const donation: Donation = {
  sessionId: 'cs_test_123',
  donorName: 'Ada Lovelace',
  donorEmail: 'ada@example.com',
  amountCents: 2500,
  currency: 'usd',
};

describe('renderReceipt', () => {
  it('shows the amount in dollars, not cents', () => {
    const email = renderReceipt(donation, 'Hope Foundation');

    expect(email.subject).toBe('Your $25.00 donation to Hope Foundation');
    expect(email.text).toContain('Dear Ada Lovelace,');
    expect(email.text).toContain('$25.00');
    expect(email.html).toContain('$25.00');
    expect(email.text).not.toContain('2500');
  });

  it('escapes the donor name in the HTML', () => {
    const email = renderReceipt(
      { ...donation, donorName: '<img src=x onerror=alert(1)>' },
      'Hope Foundation',
    );

    expect(email.html).not.toContain('<img');
    expect(email.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('falls back to a generic greeting without a name', () => {
    expect(renderReceipt({ ...donation, donorName: '' }, 'Hope Foundation').text).toMatch(
      /^Hello,/,
    );
  });
});

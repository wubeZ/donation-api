/** Stripe's limit for a single Checkout payment in USD, in cents. */
export const MAX_AMOUNT_CENTS = 99_999_999;
export const MIN_AMOUNT_CENTS = 100;

/**
 * Converts "19.99" or 19.99 to 1999 by reading the digits, not by
 * multiplying a float (19.99 * 100 is 1998.9999999999998).
 * Returns null for anything that is not a plain amount with at most 2 decimals.
 */
export function toCents(amount: string | number): number | null {
  const text = typeof amount === 'number' ? String(amount) : amount.trim();
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const [, whole = '0', fraction = ''] = match;
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

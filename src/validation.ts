import { z } from 'zod';
import { MAX_AMOUNT_CENTS, MIN_AMOUNT_CENTS, toCents } from './money.ts';

export const createDonationBody = z.object({
  donorName: z.string().trim().min(1, 'Donor name is required').max(100),
  donorEmail: z.email('Invalid email address'),
  amount: z.union([z.string(), z.number()]).transform((value, ctx) => {
    const cents = toCents(value);
    if (cents === null) {
      ctx.addIssue({ code: 'custom', message: 'Amount must be a number with at most 2 decimals' });
      return z.NEVER;
    }
    if (cents < MIN_AMOUNT_CENTS || cents > MAX_AMOUNT_CENTS) {
      ctx.addIssue({ code: 'custom', message: 'Amount must be between 1.00 and 999,999.99' });
      return z.NEVER;
    }
    return cents;
  }),
});

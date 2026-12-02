import type { Stripe } from './services/payments.ts';

export interface Donation {
  sessionId: string;
  donorName: string;
  donorEmail: string;
  amountCents: number;
  currency: string;
}

/**
 * Pulls the donation out of a completed Checkout Session.
 * Returns null while the payment is still pending (for example a bank debit),
 * in which case Stripe sends checkout.session.async_payment_succeeded later.
 */
export function donationFromSession(session: Stripe.Checkout.Session): Donation | null {
  if (session.payment_status !== 'paid') return null;

  const donorEmail =
    session.customer_details?.email ?? session.customer_email ?? session.metadata?.donorEmail;
  if (!donorEmail || session.amount_total == null || !session.currency) {
    throw new Error(`Checkout session ${session.id} is missing email, amount or currency`);
  }

  return {
    sessionId: session.id,
    donorName: session.metadata?.donorName ?? session.customer_details?.name ?? '',
    donorEmail,
    amountCents: session.amount_total,
    currency: session.currency,
  };
}

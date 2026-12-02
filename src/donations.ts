import type { Logger } from './logger.ts';
import type { DonationLedger } from './services/ledger.ts';
import type { Mailer } from './services/mailer.ts';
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

export interface RecordDeps {
  ledger: DonationLedger;
  mailer: Mailer;
  logger: Logger;
}

const inFlight = new Map<string, Promise<void>>();

/**
 * Records the donation and sends the receipt, skipping whichever step a
 * previous delivery of the same event already finished. Stripe delivers
 * webhooks at least once, so this must be safe to run repeatedly. Throws if a
 * step fails, so the webhook answers 500 and Stripe retries.
 */
export async function recordDonation(donation: Donation, deps: RecordDeps): Promise<void> {
  // Two deliveries of the same event can arrive together; run them one at a time.
  const previous = inFlight.get(donation.sessionId) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(() => recordOnce(donation, deps));
  inFlight.set(donation.sessionId, current);
  try {
    await current;
  } finally {
    if (inFlight.get(donation.sessionId) === current) inFlight.delete(donation.sessionId);
  }
}

async function recordOnce(donation: Donation, { ledger, mailer, logger }: RecordDeps) {
  const log = logger.child({ sessionId: donation.sessionId });

  let entry = await ledger.find(donation.sessionId);
  if (entry) {
    log.info({ row: entry.row }, 'Donation already recorded');
  } else {
    entry = await ledger.append(donation);
    log.info({ row: entry.row }, 'Donation recorded');
  }

  if (entry.receiptSentAt) {
    log.info('Receipt already sent');
    return;
  }
  await mailer.sendReceipt({ to: donation.donorEmail, amount: donation.amountCents });
  await ledger.markReceiptSent(entry, new Date());
  log.info('Receipt sent');
}

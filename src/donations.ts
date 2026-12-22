import type { Logger } from './logger.ts';
import type { DonationLedger } from './services/ledger.ts';
import type { Mailer } from './services/mailer.ts';
import type { Payments, Stripe } from './services/payments.ts';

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

/** Tasks queued per Checkout Session, kept per ledger so each server has its own. */
const queues = new WeakMap<DonationLedger, Map<string, Promise<void>>>();

/**
 * Runs one task at a time per Checkout Session, so two webhook deliveries for
 * the same donation, such as a retry and a refund, never interleave. The
 * queue covers one process. A ledger with a lock also covers other servers.
 */
async function oneAtATime(
  ledger: DonationLedger,
  sessionId: string,
  task: () => Promise<void>,
): Promise<void> {
  let inFlight = queues.get(ledger);
  if (!inFlight) {
    inFlight = new Map();
    queues.set(ledger, inFlight);
  }
  const locked = () => (ledger.lock ? ledger.lock(sessionId, task) : task());
  const previous = inFlight.get(sessionId) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(locked);
  inFlight.set(sessionId, current);
  try {
    await current;
  } finally {
    if (inFlight.get(sessionId) === current) inFlight.delete(sessionId);
  }
}

/**
 * Records the donation and sends the receipt, skipping whichever step a
 * previous delivery of the same event already finished. Stripe delivers
 * webhooks at least once, so this must be safe to run repeatedly. Throws if a
 * step fails, so the webhook answers 500 and Stripe retries.
 */
export function recordDonation(donation: Donation, deps: RecordDeps): Promise<void> {
  return oneAtATime(deps.ledger, donation.sessionId, () => recordOnce(donation, deps));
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
  await mailer.sendReceipt(donation);
  await ledger.markReceiptSent(entry, new Date());
  log.info('Receipt sent');
}

export interface Refund {
  paymentIntentId: string;
  /** Total refunded on the charge so far, in cents. Stripe sends the running total. */
  refundedCents: number;
  at: Date;
}

/**
 * Pulls the refund out of a charge.refunded event. Returns null for a charge
 * with no payment intent, which Checkout never creates.
 */
export function refundFromCharge(charge: Stripe.Charge, eventCreated: number): Refund | null {
  const paymentIntentId =
    typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
  if (!paymentIntentId) return null;
  return {
    paymentIntentId,
    refundedCents: charge.amount_refunded,
    at: new Date(eventCreated * 1000),
  };
}

export interface RefundDeps {
  payments: Pick<Payments, 'findCheckoutSessionId'>;
  ledger: DonationLedger;
  logger: Logger;
}

/**
 * Writes the refunded total into the donation's row. Safe to run repeatedly:
 * it only writes when the total grows, so a repeated or late event for an
 * earlier partial refund changes nothing. Throws when the donation isn't
 * recorded yet, so Stripe retries once the checkout event has been handled.
 */
export async function recordRefund(refund: Refund, deps: RefundDeps): Promise<void> {
  const log = deps.logger.child({ paymentIntentId: refund.paymentIntentId });
  const sessionId = await deps.payments.findCheckoutSessionId(refund.paymentIntentId);
  if (!sessionId) {
    log.info('Ignored refund for a payment that no Checkout Session created');
    return;
  }

  await oneAtATime(deps.ledger, sessionId, async () => {
    const entry = await deps.ledger.find(sessionId);
    if (!entry) {
      throw new Error(`Refund for checkout session ${sessionId}, which is not recorded yet`);
    }
    if (entry.refundedCents >= refund.refundedCents) {
      log.info({ sessionId, row: entry.row }, 'Refund already recorded');
      return;
    }
    await deps.ledger.markRefunded(entry, refund.refundedCents, refund.at);
    log.info({ sessionId, row: entry.row, refundedCents: refund.refundedCents }, 'Refund recorded');
  });
}

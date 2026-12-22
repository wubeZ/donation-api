import Stripe from 'stripe';

export type { Stripe };

export interface CheckoutInput {
  amountCents: number;
  currency: string;
  donorName: string;
  donorEmail: string;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSession {
  id: string;
  url: string | null;
}

/** The subset of Stripe the API uses, so tests can swap in a fake. */
export interface Payments {
  createCheckoutSession(input: CheckoutInput): Promise<CheckoutSession>;
  /** Returns the id of the Checkout Session that created a payment, or null if none did. */
  findCheckoutSessionId(paymentIntentId: string): Promise<string | null>;
  /** Verifies the Stripe-Signature header and parses the event. Throws on a bad signature. */
  constructEvent(payload: Buffer | string, signature: string): Stripe.Event;
}

export function createStripePayments(options: {
  secretKey: string;
  webhookSecret: string;
  stripeConfig?: Stripe.StripeConfig;
}): Payments {
  const stripe = new Stripe(options.secretKey, options.stripeConfig);

  return {
    async createCheckoutSession(input) {
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        line_items: [
          {
            price_data: {
              currency: input.currency,
              product_data: { name: 'Donation' },
              unit_amount: input.amountCents,
            },
            quantity: 1,
          },
        ],
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        customer_email: input.donorEmail,
        metadata: { donorName: input.donorName, donorEmail: input.donorEmail },
      });
      return { id: session.id, url: session.url };
    },

    async findCheckoutSessionId(paymentIntentId) {
      const sessions = await stripe.checkout.sessions.list({
        payment_intent: paymentIntentId,
        limit: 1,
      });
      return sessions.data[0]?.id ?? null;
    },

    constructEvent(payload, signature) {
      return stripe.webhooks.constructEvent(payload, signature, options.webhookSecret);
    },
  };
}

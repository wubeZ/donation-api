import type { Request, Response } from 'express';
import Stripe from 'stripe';
import logger from '../common/logger.ts';
import saveToSheet from '../middlewares/save-to-sheet.ts';
import sendMail from '../middlewares/send-email.ts';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? '');

const create = async (req: Request, res: Response) => {
  const { donorName, donorEmail, amount } = req.body;

  try {
    const session = await stripe.checkout.sessions.create({
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: { name: 'Donation' },
            unit_amount: amount * 100, // Stripe expects amount in cents
          },
          quantity: 1,
        },
      ],
      mode: 'payment',
      success_url: process.env.SUCCESS_URL,
      cancel_url: process.env.CANCEL_URL,
      customer_email: donorEmail,
      client_reference_id: donorName,
      metadata: { donorName, donorEmail },
    });

    logger.info(`Successfully create stripe payment intent for ${donorEmail}`);
    res.status(200).json({ checkoutSessionId: session.id, checkoutUrl: session.url });
  } catch (err) {
    logger.error({ err }, 'Error creating payment intent');
    res.status(500).json({ message: 'Error creating payment intent' });
  }
};

const handleWebhook = async (req: Request, res: Response) => {
  const sig = req.headers['stripe-signature'] ?? '';

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.WEBHOOK_SECRET_KEY ?? '');
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.warn({ err }, 'Webhook error');
    res.status(400).send(`Webhook Error: ${message}`);
    return;
  }

  switch (event.type) {
    case 'payment_intent.succeeded': {
      const { amount, metadata } = event.data.object;
      const { donorName, donorEmail } = metadata;

      try {
        await saveToSheet('info', [new Date().toString(), donorName, donorEmail, amount]);
      } catch (err) {
        logger.error({ err }, 'Error saving to Google Sheets');
      }

      const sent = await sendMail({
        to: donorEmail ?? '',
        intent: 'Confirmation of Donation',
        amount,
      });
      if (!sent) logger.error('could not send email, try later');
      break;
    }
    case 'payment_intent.payment_failed':
      logger.error({ paymentIntent: event.data.object.id }, 'Payment Failed');
      break;
    default:
      logger.info(`Unhandled event type ${event.type}`);
  }

  res.json({ received: true });
};

export default { create, handleWebhook };

import nodemailer from 'nodemailer';
import type { Donation } from '../donations.ts';
import { renderReceipt } from '../receipt.ts';

export interface Mailer {
  sendReceipt(donation: Donation): Promise<void>;
}

export interface SmtpOptions {
  host: string;
  port: number;
  user?: string | undefined;
  password?: string | undefined;
  from: string;
  orgName: string;
}

/** Sends receipts through any SMTP server: Mailpit locally, or Gmail, SES, Postmark in production. */
export function createSmtpMailer(options: SmtpOptions): Mailer {
  const transporter = nodemailer.createTransport({
    host: options.host,
    port: options.port,
    // Port 465 uses TLS from the start. Other ports upgrade with STARTTLS when the server offers it.
    secure: options.port === 465,
    ...(options.user && { auth: { user: options.user, pass: options.password } }),
  });

  return {
    async sendReceipt(donation) {
      const email = renderReceipt(donation, options.orgName);
      await transporter.sendMail({ from: options.from, to: donation.donorEmail, ...email });
    },
  };
}

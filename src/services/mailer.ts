import nodemailer from 'nodemailer';

export interface Receipt {
  to: string;
  amount: number;
}

export interface Mailer {
  sendReceipt(receipt: Receipt): Promise<void>;
}

export function createGmailMailer(options: { user: string; password: string }): Mailer {
  const transporter = nodemailer.createTransport({
    service: 'Gmail',
    auth: { user: options.user, pass: options.password },
  });

  return {
    async sendReceipt(receipt) {
      await transporter.sendMail({
        from: options.user,
        to: receipt.to,
        subject: 'Confirmation of Donation',
        html: `<h1>Thank You for Your Donation!</h1>
<p>Dear ${receipt.to},</p>
<p>Thank you for your generous donation of ${receipt.amount}.</p>
<p>Best regards,<br>Your Organization</p>`,
      });
    },
  };
}

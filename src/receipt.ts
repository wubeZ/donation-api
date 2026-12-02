import type { Donation } from './donations.ts';
import { formatMoney } from './money.ts';

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

/** Builds the receipt email. Donor input is escaped before it goes into the HTML. */
export function renderReceipt(donation: Donation, orgName: string): RenderedEmail {
  const amount = formatMoney(donation.amountCents, donation.currency);
  const greeting = donation.donorName ? `Dear ${donation.donorName},` : 'Hello,';
  const lines = [
    greeting,
    '',
    `Thank you for your donation of ${amount} to ${orgName}.`,
    `Your payment reference is ${donation.sessionId}.`,
    '',
    'With gratitude,',
    orgName,
  ];

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f5f5f4;font-family:Helvetica,Arial,sans-serif;color:#1c1917">
    <table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:8px;padding:32px">
      <tr><td>
        <h1 style="margin:0 0 24px;font-size:22px">Thank you for your donation</h1>
        <p style="margin:0 0 16px;font-size:16px">${escapeHtml(greeting)}</p>
        <p style="margin:0 0 16px;font-size:16px">We received your donation of <strong>${escapeHtml(amount)}</strong> to ${escapeHtml(orgName)}.</p>
        <p style="margin:0 0 24px;font-size:14px;color:#57534e">Payment reference: ${escapeHtml(donation.sessionId)}</p>
        <p style="margin:0;font-size:16px">With gratitude,<br>${escapeHtml(orgName)}</p>
      </td></tr>
    </table>
  </body>
</html>`;

  return { subject: `Your ${amount} donation to ${orgName}`, text: lines.join('\n'), html };
}

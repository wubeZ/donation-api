# Walkthrough

What happens during one donation, with screenshots and the server logs from a real test-mode run.

## How a donation flows

1. The donate page posts the donor's name, email and amount to `POST /create`.
2. The API validates the input, converts the amount to cents, and creates a Stripe Checkout Session. The page redirects the donor to Stripe.
3. The donor pays on Stripe's hosted page. Stripe sends them back to `/success.html`.
4. Stripe sends a `checkout.session.completed` event to `POST /webhook`. The API checks the event's signature against the webhook secret and rejects anything Stripe didn't sign.
5. The API appends a row to the Google Sheet, emails the receipt, then writes the time it sent the receipt into that row.

If step 5 fails, the webhook answers 500 and Stripe retries the event later. Each row stores the Checkout Session id, so a retried or duplicated event never adds a second row or sends a second email.

## What it looks like

These screenshots come from one real test-mode donation, run with this repo's `make dev` setup.

| 1. Donate page | 2. Stripe Checkout (test card) |
| --- | --- |
| <img src="images/donate.png" alt="Donate form with preset amounts, name and email fields" width="380"> | <img src="images/checkout.png" alt="Stripe Checkout in sandbox mode with the 4242 test card filled in" width="300"> |
| 3. Back on the site | 4. Receipt email (in Mailpit) |
| <img src="images/success.png" alt="Thank-you page showing the payment reference" width="380"> | <img src="images/receipt.png" alt="Receipt email: Dear Ada Lovelace, we received your donation of $25.00" width="380"> |

The same donation in the Google Sheet. The API created the `Donations` tab and its header row on first use.

<img src="images/sheet.png" alt="Google Sheet with a Donations tab: header row and one row for Ada Lovelace, 25 USD, with the receipt time" width="760">

The full values, since the sheet cuts off the longer cells:

| Date | Checkout session | Donor name | Donor email | Amount | Currency | Receipt sent at |
| --- | --- | --- | --- | --- | --- | --- |
| 2026-12-02T10:03:42.268Z | cs_test_a0K5we30… | Ada Lovelace | ada.lovelace+1796205806@example.com | 25 | USD | 2026-12-02T10:03:43.191Z |

## Follow one test donation end to end

This is the same run as the screenshots above, with what to look for at each step. It assumes the [quick start](../README.md#quick-start) is running.

1. Donate $25 at http://localhost:8080. The server log shows the session:

   ```
   {"level":30,"sessionId":"cs_test_a0K5…","amountCents":2500,"msg":"Created checkout session"}
   ```

2. Pay on Stripe Checkout with the 4242 card. Stripe sends you back to `/success.html?session_id=cs_test_…`.
3. The Stripe CLI receives the event and forwards it through nginx (`make logs`):

   ```
   --> checkout.session.completed [evt_1UiANy…]
   <--  [200] POST http://reverse-proxy:8080/webhook [evt_1UiANy…]
   ```

4. The server records the donation and sends the receipt:

   ```
   {"level":30,"sessionId":"cs_test_a0K5…","row":2,"msg":"Donation recorded"}
   {"level":30,"sessionId":"cs_test_a0K5…","msg":"Receipt sent"}
   ```

5. With Google Sheets configured, the `Donations` tab has a new row. The API creates the tab and its header row on first use.
6. Mailpit shows "Your $25.00 donation to Hope Foundation".
7. Send the same event again to see the duplicate protection:

   ```sh
   docker compose exec stripe-cli stripe events resend evt_1UiANy…
   ```

   Stripe delivers it again and the API answers 200, but logs `Donation already recorded` and `Receipt already sent`. The sheet still has one row and Mailpit still has one email.

[Back to the README](../README.md)

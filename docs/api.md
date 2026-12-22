# API

The four routes the server exposes.

## `POST /create`

Creates a Stripe Checkout Session.

```sh
curl -X POST http://localhost:8080/create \
  -H 'content-type: application/json' \
  -d '{"donorName":"Ada Lovelace","donorEmail":"ada@example.com","amount":"25.00"}'
```

```json
{ "checkoutSessionId": "cs_test_...", "checkoutUrl": "https://checkout.stripe.com/c/pay/cs_test_..." }
```

| Field | Rule |
| --- | --- |
| `donorName` | 1 to 100 characters |
| `donorEmail` | a valid email address |
| `amount` | a string or number from 1.00 to 999,999.99, with at most 2 decimals |

Invalid input returns 400 with a list of errors:

```json
{ "errors": [{ "field": "amount", "message": "Amount must be between 1.00 and 999,999.99" }] }
```

Each IP can call this endpoint 20 times every 15 minutes. After that it returns 429.

## `POST /webhook`

Receives Stripe events. It needs the raw request body and a valid `Stripe-Signature` header, and returns 400 otherwise. It handles:

| Event | Action |
| --- | --- |
| `checkout.session.completed` | Records the donation and sends the receipt if the payment is complete. Delayed methods such as bank debits arrive unpaid and wait for the next event. |
| `checkout.session.async_payment_succeeded` | Records a delayed payment once it clears. |
| `checkout.session.async_payment_failed` | Logs a warning. |
| `charge.refunded` | Writes the total refunded so far and the time of the latest refund into the donation's row. Partial refunds add up, and a repeated or late event never lowers the total. If the donation isn't recorded yet, it answers 500 so Stripe retries. |

## `GET /health`

Returns `{"status":"ok"}`. The Docker healthcheck uses it.

## `GET /info`

Returns the organization name, currency and whether Stripe is in test mode. The donate page uses it.

[Back to the README](../README.md)

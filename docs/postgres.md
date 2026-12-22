# Keep donations in Postgres

Google Sheets suits an organization that wants to see donations in a spreadsheet. Postgres suits one that runs more than one server, or expects more than a few thousand donations. Set `DATABASE_URL` and the API uses Postgres instead of Sheets.

## Run it locally

1. Add this line to `.env`, and leave the `GOOGLE_*` variables empty:

   ```sh
   DATABASE_URL=postgres://donations:donations@postgres:5432/donations
   ```

2. Run `make dev-postgres`. It starts everything `make dev` does, plus Postgres 18.
3. Donate as in the [quick start](../README.md#quick-start), then look at the table:

   ```sh
   docker compose exec postgres psql -U donations -c 'SELECT * FROM donations'
   ```

The data lives in the `postgres-data` Docker volume, so it survives `make down`. `docker volume rm donation-api_postgres-data` deletes it.

## Run it in production

Point `DATABASE_URL` at any Postgres 11 or newer, such as a managed database. The API creates the `donations` table on first use, so the database user needs permission to create tables in its schema. Treat `DATABASE_URL` as a secret, because it contains the password.

## The table

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `bigint` | Generated |
| `created_at` | `timestamptz` | When the API recorded the donation |
| `session_id` | `text` | Stripe Checkout Session id, unique |
| `donor_name`, `donor_email` | `text` | From the donate form and Stripe |
| `amount_cents` | `integer` | 1999 for $19.99 |
| `currency` | `text` | `USD`, `EUR` and so on |
| `receipt_sent_at` | `timestamptz` | Empty until the receipt email is sent |
| `refunded_cents` | `integer` | Total refunded so far, 0 when none |
| `refunded_at` | `timestamptz` | Time of the latest refund |

## How it records each donation once across servers

Stripe can deliver the same event twice at the same moment, and with several servers behind a load balancer, the two copies can reach different servers. Before it records a donation or a refund, each server takes a Postgres advisory lock on that donation's session id. Every server shares the lock, so the second copy waits, then finds the donation recorded and the receipt sent.

Two database rules back the lock up. The unique `session_id` means a second insert adds nothing, and a refund update only runs when the new total is higher than the stored one.

The integration tests run two servers against one database and send each the same event at once ([`postgres.test.ts`](../test/integration/postgres.test.ts)).

[Back to the README](../README.md)

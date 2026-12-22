# Configuration

Copy `.env.example` to `.env`. The server checks every variable at startup and exits with a list of problems if any is missing or malformed.

| Variable | Default | Purpose |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | required | `sk_test_...` or `sk_live_...` |
| `STRIPE_WEBHOOK_SECRET` | required | `whsec_...` from `stripe listen` or the dashboard webhook endpoint |
| `PUBLIC_URL` | `http://localhost:8000` (8080 in Compose) | Where Stripe sends donors back to |
| `ORG_NAME` | `Example Charity` | Shown on the page and in receipts |
| `CURRENCY` | `usd` | One of `usd`, `eur`, `gbp`, `cad`, `aud` |
| `DATABASE_URL` | empty | `postgres://user:password@host:5432/db`. Keeps donations in [Postgres](postgres.md). Can't be set together with the `GOOGLE_*` variables. |
| `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_SHEET_ID` | empty | Set all three to keep donations in Google Sheets. With neither these nor `DATABASE_URL`, donations stay in memory. |
| `GOOGLE_SHEET_TAB` | `Donations` | Tab to write to. Created if missing. |
| `SMTP_HOST`, `SMTP_PORT` | Mailpit | Any SMTP server. Port 465 uses TLS, other ports use STARTTLS when offered. |
| `SMTP_USER`, `SMTP_PASS` | empty | SMTP login, if the server needs one |
| `MAIL_FROM` | `Example Charity <donations@example.org>` | Sender of the receipt |
| `ALLOWED_ORIGINS` | empty | Comma-separated sites allowed to call `/create` from a browser. The bundled page needs none. |
| `TRUST_PROXY` | `0` (1 in Compose) | Number of proxies in front of the app, so rate limiting sees the real client IP |
| `PORT` | `8000` | Port the API listens on |
| `LOG_LEVEL` | `info` | pino log level |
| `NODE_ENV` | `production` | `development` turns on readable logs |

[Back to the README](../README.md)

# Donation API

[![CI](https://github.com/wubeZ/donation-api/actions/workflows/ci.yml/badge.svg)](https://github.com/wubeZ/donation-api/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

An Express and TypeScript API that takes donations through Stripe Checkout. A donor fills in a short form and pays on Stripe's page, so card details never touch this server. When the payment succeeds, the API records the donation in a Google Sheet or Postgres and emails the donor a receipt.

![One test donation in five steps: the donate form, Stripe Checkout with the 4242 test card, the thank-you page, the receipt email, and the new row in the Google Sheet](docs/images/demo.webp)

The [walkthrough](docs/walkthrough.md) follows one test donation from the form to the sheet, with every screenshot and the server logs.

## What it does

- Creates a Stripe Checkout Session for any amount from 1.00 to 999,999.99, converted to cents without float errors.
- Checks every webhook's Stripe signature and rejects anything Stripe didn't sign.
- Records each donation once. Retried and duplicated webhook deliveries never add a second row or send a second email. With Postgres, that holds across several servers too.
- Waits for delayed payment methods, such as bank debits, to clear before recording them.
- Writes refunds made in the Stripe dashboard into the donation's row, including partial refunds.
- Keeps donations in Postgres or Google Sheets, or in memory for a quick try. Sheets cells are written as plain text, so a donor name like `=HYPERLINK(...)` never runs as a formula.
- Runs in Docker Compose behind nginx, with rate limiting, security headers and config checked at startup.
- Tests the whole flow in CI against stripe-mock, Mailpit and Postgres, with no secrets.
- Fails a pull request that adds an install script or another file that runs on its own, using [dontrun](https://github.com/wubeZ/dontrun).

## Quick start

You need Docker and a free [Stripe account](https://dashboard.stripe.com/register). Everything runs in Stripe's test mode, so no real money moves.

```sh
git clone https://github.com/wubeZ/donation-api.git
cd donation-api
cp .env.example .env
```

1. Copy your test secret key from [the Stripe dashboard](https://dashboard.stripe.com/test/apikeys) into `.env` as `STRIPE_SECRET_KEY`. It starts with `sk_test_`.
2. Run `make webhook-secret` and put the `whsec_...` it prints in `.env` as `STRIPE_WEBHOOK_SECRET`.
3. Run `make dev` to start the API, nginx, Mailpit and the Stripe CLI.
4. Open http://localhost:8080 and donate with card `4242 4242 4242 4242`, any future expiry date and any CVC.
5. Open http://localhost:8025 to read the receipt in Mailpit.

## Deploy

The API runs anywhere Docker runs. Switch to a live Stripe key, add a webhook endpoint in the Stripe dashboard, point the SMTP settings at your email provider, and run `make up` behind a proxy that handles TLS. [Deploy](docs/deploy.md) has the steps.

## Documentation

- [Walkthrough](docs/walkthrough.md): how a donation flows, with screenshots and logs
- [API](docs/api.md): the routes, request rules and webhook events
- [Configuration](docs/configuration.md): every environment variable
- [Connect Google Sheets](docs/google-sheets.md): service account setup
- [Keep donations in Postgres](docs/postgres.md): setup, the table, and how it handles several servers
- [Deploy](docs/deploy.md): going live with real payments
- [Development](docs/development.md): running without Docker, tests, CI and the project layout
- [Security](SECURITY.md): how to report a vulnerability and how the API protects payments
- [Changelog](CHANGELOG.md): what each release changed

## Known limitations

- With Google Sheets, the lock that stops two copies of one event from running at once covers one process. Two servers receiving the same event at the same moment could both write a row. Postgres shares the lock across servers, so use it for more than one server.
- A paid session with no donor email makes the webhook answer 500, and Stripe retries for up to 3 days. The bundled page always collects an email, so this only happens with sessions created some other way.
- The Sheets ledger finds earlier rows by reading the sheet's session id column. That works for thousands of donations. Past that, use Postgres.

## License

[MIT](LICENSE) © Wubshet Zeleke

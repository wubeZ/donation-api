# Security

## Report a vulnerability

Report it privately through [GitHub's vulnerability reporting](https://github.com/wubeZ/donation-api/security/advisories/new). Please don't open a public issue. Include the steps to reproduce it and what an attacker could do with it.

Once a fix is ready, I publish it with an advisory that credits you, unless you'd rather stay anonymous.

## Supported versions

Fixes go into the next release. Only the latest release gets fixes, so upgrade to it before you report.

## How the API protects payments

- **Card details never reach the server.** Donors pay on Stripe's hosted Checkout page, and the API only sees the session id, amount and donor details ([`payments.ts`](src/services/payments.ts)).
- **Webhooks must be signed.** The API checks every event's `Stripe-Signature` header against the webhook secret, using the raw request body, and answers 400 to anything else ([`app.ts`](src/app.ts)).
- **Amounts are parsed, not trusted.** The API accepts 1.00 to 999,999.99 with at most two decimals, and converts the digits to cents without floating-point math ([`money.ts`](src/money.ts), [`validation.ts`](src/validation.ts)). The amount recorded is the one Stripe reports as paid, not the one the form sent ([`donations.ts`](src/donations.ts)).
- **Each donation is recorded once.** The ledger is keyed by Checkout Session id, so a replayed or retried event doesn't add a row or send another email ([`donations.ts`](src/donations.ts)).
- **Donor input can't run as code.** The receipt email escapes the donor's name before it goes into the HTML ([`receipt.ts`](src/receipt.ts)), and the API writes to Google Sheets as plain text, so a name like `=HYPERLINK(...)` never runs as a formula ([`ledger.ts`](src/services/ledger.ts)).
- **Requests are limited.** Each IP can create 20 checkout sessions every 15 minutes, nginx rejects bodies over 64 KB, and helmet sets the security headers ([`app.ts`](src/app.ts), [`nginx.conf`](reverse-proxy/nginx.conf)).
- **Config is checked at startup.** The server exits if a Stripe key or webhook secret is missing or malformed, instead of starting half configured ([`config.ts`](src/config.ts)).
- **The container runs as a non-root user** ([`Dockerfile`](Dockerfile)). CI runs `npm audit` on every push, and Dependabot opens monthly updates for npm packages, Docker images and GitHub Actions.

## What you're responsible for when you deploy it

- Keep `.env` out of version control, and store the Stripe keys, webhook secret, `DATABASE_URL`, Google service account key and SMTP password as secrets.
- Serve the API over HTTPS. The bundled nginx listens on plain HTTP, so put it behind a proxy or load balancer that handles TLS ([Deploy](docs/deploy.md)).
- Give the Google service account access to the donations sheet only.
- Rotate the webhook secret in the Stripe dashboard if it leaks, and update `STRIPE_WEBHOOK_SECRET` to match.

The [known limitations](README.md#known-limitations) in the README also apply.

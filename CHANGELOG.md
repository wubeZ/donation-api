# Changelog

Each release lists what changed for someone running the API. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [2.2.0] - 2026-12-22

### Added

- Postgres as a place to keep donations. Set `DATABASE_URL` and the API creates a `donations` table on first use. See [Keep donations in Postgres](docs/postgres.md).
- A lock on each donation that every server shares, when you use Postgres. Two servers that receive the same Stripe event at the same moment now record one row and send one receipt.
- `make dev-postgres`, which starts the local stack with Postgres 18.
- A Docker image on GitHub Container Registry for each release: `ghcr.io/wubez/donation-api`.

### Changed

- Setting `DATABASE_URL` together with the `GOOGLE_*` variables is now a config error, so the API never has to guess which one you meant.

## [2.1.0] - 2026-12-22

### Added

- Refunds. When you refund a donation in the Stripe dashboard, the API writes the refunded total and the time of the latest refund into the donation's row. Partial refunds add up, and a repeated or late event never lowers the total.
- Two columns in the Google Sheet, Refunded and Refunded at. Sheets made before this release get the new headers on first use, and their existing rows stay as they are.
- A security policy with a private way to report vulnerabilities.

### Fixed

- A service failure that carried a 4xx status, such as Google Sheets refusing access, was answered as 400-range "Invalid request body" and never logged. It now answers 500 and logs the error, and Stripe retries.

### Upgrading

- Add `charge.refunded` to the events your Stripe webhook endpoint sends.

## [2.0.0] - 2026-12-02

A rewrite of the 2023 JavaScript version in TypeScript on Node 24.

### Added

- Webhook signature checks against the raw request body.
- Idempotent donation processing. A retried or duplicated event never adds a second row or sends a second email.
- Delayed payment methods, such as bank debits, recorded once they clear.
- Receipts through any SMTP server.
- A donate page and a success page.
- Security headers, a CORS allowlist and a rate limit on `POST /create`.
- The Google Sheets tab and header row created on first use.
- Tests with Vitest, an end-to-end run against stripe-mock and Mailpit, and CI on GitHub Actions.

### Changed

- The server checks every environment variable at startup and exits with a list of problems.
- Amounts are converted to integer cents without floating-point math.
- Checkout chooses payment methods from your Stripe dashboard settings.

### Upgrading from 1.x

Environment variables are renamed. See [Configuration](docs/configuration.md) for the full list.

| 1.x | 2.0.0 |
| --- | --- |
| `SERVER_PORT` | `PORT` |
| `WEBHOOK_SECRET_KEY` | `STRIPE_WEBHOOK_SECRET` |
| `CLIENT_EMAIL`, `PRIVATE_KEY`, `SPREADSHEET_ID` | `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_SHEET_ID` |
| `EMAIL`, `EMAIL_PASSWORD` | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` |
| `SUCCESS_URL`, `CANCEL_URL` | `PUBLIC_URL` |

The sheet tab defaults to `Donations` instead of `info`. Set `GOOGLE_SHEET_TAB=info` to keep the old one.

[2.2.0]: https://github.com/wubeZ/donation-api/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/wubeZ/donation-api/compare/v2.0.0...v2.1.0
[2.0.0]: https://github.com/wubeZ/donation-api/releases/tag/v2.0.0

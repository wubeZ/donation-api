# Development

How to run the API without Docker, run the tests, and find your way around the code.

## Run without Docker

Requires Node.js 24, the [Stripe CLI](https://docs.stripe.com/stripe-cli) and an SMTP server. Mailpit works for local email: `docker run -p 1025:1025 -p 8025:8025 axllent/mailpit`.

```sh
npm install
stripe listen --forward-to localhost:8000/webhook   # copy the whsec_ into .env
npm run dev                                          # http://localhost:8000
```

`npm run dev` runs the TypeScript source directly with Node's type stripping and restarts on changes. `npm run build && npm start` runs the compiled output.

## Tests and CI

```sh
npm test         # unit and HTTP tests, no network or secrets needed
make check       # lint, type-check, tests and build, the same as CI
```

The tests sign webhook payloads with a test-only secret, so they exercise the real signature check. They cover:
- input validation and the cents conversion (19.99 must become 1999, not 1998.9999999999998)
- bad and tampered signatures
- pending payments
- duplicate and concurrent deliveries, including two servers sharing one Postgres database
- a failed email being sent on Stripe's retry without a second row
- full, partial, repeated and out-of-order refunds, and a refund that arrives before its donation
- the receipt template, including HTML escaping of the donor's name
- config parsing, including which ledger it picks, security headers, CORS and the rate limit

`test/integration/flow.test.ts` runs the flow through the real Stripe SDK against [stripe-mock](https://github.com/stripe/stripe-mock) and sends a real email to Mailpit. CI starts both as service containers. Locally:

```sh
docker run -d -p 12111:12111 stripe/stripe-mock
docker run -d -p 1025:1025 -p 8025:8025 axllent/mailpit
STRIPE_MOCK_URL=http://localhost:12111 MAILPIT_URL=http://localhost:8025 npm test
```

`test/integration/postgres.test.ts` runs the Postgres ledger against a real database, with each test on its own table. CI starts Postgres too. Locally:

```sh
docker run -d -p 5432:5432 -e POSTGRES_USER=donations -e POSTGRES_PASSWORD=donations postgres:18.1-alpine
TEST_DATABASE_URL=postgres://donations:donations@localhost:5432/donations npm test
```

GitHub Actions runs lint, type-check, all tests, the build and `npm audit` on every push and pull request. It also builds the Docker image.

## Project layout

```
src/
  server.ts            reads config, wires services, starts the server
  app.ts               Express routes and middleware
  config.ts            environment parsing and validation
  donations.ts         turns a Checkout Session into a donation, records it once
  money.ts             amount parsing and formatting
  receipt.ts           receipt email template
  validation.ts        request body schema
  services/
    payments.ts        Stripe Checkout and webhook verification
    ledger.ts          ledger interface, Google Sheets ledger and in-memory ledger
    postgres-ledger.ts Postgres ledger with a lock shared across servers
    mailer.ts          SMTP mailer
public/                donate page and success page
reverse-proxy/         nginx config
test/                  vitest tests, plus the stripe-mock and Mailpit integration test
```

[Back to the README](../README.md)

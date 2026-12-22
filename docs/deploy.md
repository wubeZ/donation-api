# Deploy

These steps move the API from Stripe's test mode to real donations. It runs anywhere Docker runs, such as a Linux VPS.

1. Switch `STRIPE_SECRET_KEY` to a live key.
2. In the Stripe dashboard, add a webhook endpoint at `https://your-domain/webhook` for the three events in the [webhook table](api.md#post-webhook). Put its signing secret in `STRIPE_WEBHOOK_SECRET`.
3. Set `PUBLIC_URL` to your domain, and the `SMTP_*` and `MAIL_FROM` variables to your email provider. The [configuration page](configuration.md) lists every variable.
4. Run `make up` behind a TLS-terminating proxy or load balancer. The bundled nginx listens on plain HTTP port 8080.

[Back to the README](../README.md)

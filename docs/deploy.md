# Deploy

These steps move the API from Stripe's test mode to real donations. It runs anywhere Docker runs, such as a Linux VPS.

1. Switch `STRIPE_SECRET_KEY` to a live key.
2. In the Stripe dashboard, add a webhook endpoint at `https://your-domain/webhook` for the four events in the [webhook table](api.md#post-webhook). Put its signing secret in `STRIPE_WEBHOOK_SECRET`.
3. Set `PUBLIC_URL` to your domain, and the `SMTP_*` and `MAIL_FROM` variables to your email provider. The [configuration page](configuration.md) lists every variable.
4. Run `make up` behind a TLS-terminating proxy or load balancer. The bundled nginx listens on plain HTTP port 8080.

## Use the published image

Each release publishes an image for amd64 and arm64 to GitHub Container Registry, so a server doesn't need the source or a build step:

```sh
docker run -d --env-file .env -p 8000:8000 ghcr.io/wubez/donation-api:2
```

`docker run --env-file` reads each value literally, so remove any quotes around values such as `GOOGLE_PRIVATE_KEY`.

The `2` tag follows the latest 2.x release, and `2.2` follows the latest 2.2.x patch. Pin a full version, such as `2.2.0`, to upgrade only when you choose. The [changelog](../CHANGELOG.md) lists what each release changed.

[Back to the README](../README.md)

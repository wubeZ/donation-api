.PHONY: dev up down logs webhook-secret test check

# Full local stack: API, nginx, Mailpit and the Stripe CLI forwarding webhooks.
dev:
	docker compose --profile dev up --build

# API and nginx only, using the SMTP server from .env.
up:
	docker compose up --build -d

down:
	docker compose --profile dev down --remove-orphans

logs:
	docker compose --profile dev logs -f

# Prints the whsec_ secret that `stripe listen` signs events with. Put it in .env.
webhook-secret:
	docker compose run --rm --no-deps stripe-cli listen --print-secret

test:
	npm test

# Everything CI runs.
check:
	npm run lint && npm run typecheck && npm test && npm run build

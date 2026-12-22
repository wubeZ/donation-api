.PHONY: dev dev-postgres up down logs webhook-secret test check

# Full local stack: API, nginx, Mailpit and the Stripe CLI forwarding webhooks.
dev:
	docker compose --profile dev up --build

# The same, plus Postgres. Needs DATABASE_URL in .env (see docker-compose.yaml).
dev-postgres:
	docker compose --profile dev --profile postgres up --build

# API and nginx only, using the SMTP server from .env.
up:
	docker compose up --build -d

down:
	docker compose --profile dev --profile postgres down --remove-orphans

logs:
	docker compose --profile dev --profile postgres logs -f

# Prints the whsec_ secret that `stripe listen` signs events with. Put it in .env.
webhook-secret:
	docker compose run --rm --no-deps stripe-cli listen --print-secret

test:
	npm test

# Everything CI runs.
check:
	npm run lint && npm run typecheck && npm test && npm run build

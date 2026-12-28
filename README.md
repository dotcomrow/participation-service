# participation-service

Backend boundary for the four non-community participation workflows:

- waitlist
- subscribe
- feedback
- contact

## Responsibilities

This service validates requests, requires an idempotency key, preserves an optional authenticated Suncoast identity, and coordinates durable workflows through the provider-neutral Suncoast CRM API. It resolves or creates the correct EspoCRM contact, records every submission as an EspoCRM activity, and preserves preview/production provenance on every record.

It does not own pages, page content, email delivery, SMS delivery, or browser credentials.

Waitlist and subscription intake uses the existing CRM email-verification flow. Subscription consent also updates the contact's routine-communication preference. Delivery, page content, and themed message rendering remain owned by the existing notification and Directus systems.

## API

- `POST /v1/submissions` with `Idempotency-Key`
- `GET /healthz`
- `GET /readyz`
- `GET /openapi.json`

## Local checks

```bash
npm ci
npm run typecheck
npm test
npm run build
```

## License

Original work in this repository is licensed under the
[GNU Affero General Public License, version 3 only](LICENSE) (`AGPL-3.0-only`).
Third-party materials and files with separate license notices retain their own terms.

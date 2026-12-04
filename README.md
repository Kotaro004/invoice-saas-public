# Invoice SaaS

A multi-tenant invoicing and quotation platform built with Next.js, TypeScript, PostgreSQL and Prisma.

> **Project status:** Public source-code showcase for code review, learning and non-commercial experimentation. This is not a certified invoicing or tax-compliance product and must not be used as the sole basis for statutory accounting or tax reporting.

## Features

- Multi-tenant organizations and membership-based access control
- Authentication and account verification
- Customer and product catalogue management
- Invoice and quotation lifecycle management
- PDF document generation and private object storage
- Background email delivery with a worker and Redis queue
- Subscription and billing integration using Stripe test mode
- Tenant-isolation and API integration tests

## Technology

- Next.js App Router, React and TypeScript
- PostgreSQL and Prisma
- Better Auth
- Redis and BullMQ
- Stripe test-mode integration
- Resend
- Vitest

## Local development

### Requirements

- Node.js 22+
- npm
- PostgreSQL
- Redis

### Setup

1. Install dependencies: `npm install`
2. Copy the example environment file: `cp .env.example .env`
3. Create a local PostgreSQL database and start Redis.
4. Generate Prisma Client and apply migrations: `npm run db:generate && npm run db:deploy`
5. Start the development server: `npm run dev`

Open http://localhost:3000.

## Environment variables

Use `.env.example` as a reference. Supply your own local credentials. Never commit `.env` files, API keys, production database URLs, webhook secrets, or customer data. Stripe integration is intended for test mode only.

## Quality checks

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Security notes

- Use unique local secrets; never reuse production credentials.
- Configure storage buckets as private.
- Do not use real customer, invoice, or personal data in development.
- Review configuration and deployment settings before exposing an instance to the internet.

## License

This project is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). Commercial use requires separate written permission from the copyright holder.

The license applies to original project code. Third-party dependencies remain under their respective licenses.

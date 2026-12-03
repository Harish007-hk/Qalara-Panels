# Qalara Panels — Operations Console

Panel 1 is a cloud-ready Next.js app for **Buyer Master → RFQ → Order ID**, designed in the compact green-and-white Operations Console style.

## Features

- Google sign-in restricted to verified emails belonging to the configured company domain **and** an approved active employee account.
- Administrator email is seeded on first database initialization; admins can approve additional Account Managers.
- Buyers keyed by `buyer_id`, reused across multiple RFQs.
- Six Qalara RFQ Type choices and source `BUSINESS_CREATED_EMAIL`.
- Server-side RFQ numbering and one-click GB Order ID numbering.
- Database transactions, row locks and unique constraints prevent duplicate Order IDs for the same RFQ.
- Search, CSV export, Buyer Master, RFQ editing, and audit event tracking.
- Draft Linesheet and Create new quote are **placeholders**, not implemented workflows.

## Deployment

1. Provision a managed PostgreSQL database (such as Neon). Configure `DATABASE_URL` as a **server-only secret** in Vercel. A pooled connection URL is recommended.
2. Set `ADMIN_EMAIL=harish.kumar@qalara.com`; the admin must be an authorized verified Google account. `RFQ_START=100000001` and `ORDER_START=10000001` represent the last used historical numbers. New IDs will be `RFQ100000002` and `GB10000002`. Update them **before first run** if the latest real numbers have changed.
3. Configure Google OAuth (a Web application OAuth client) in Google Cloud Console, with authorized JavaScript origin `https://YOUR-DOMAIN` and redirect URI `https://YOUR-DOMAIN/api/auth/callback/google`.
4. Configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_SECRET` (long random value) and `NEXTAUTH_URL=https://YOUR-DOMAIN` as server-side Vercel variables. Never commit real secrets.
5. Build and deploy from GitHub. Check `package.json`, domain, runtime, and project root settings in Vercel.
6. Test Google login, admin employee approval, creation, concurrency and searches **before** using production data. Configure backups, monitoring and a separate testing database/branch.
7. For company use, review Vercel's applicable commercial hosting plan. The project is only production-ready after successful end-to-end tests.

## Development

```sh
npm install
cp .env.example .env.local
npm run dev
```

Do not put real database credentials, passwords or OAuth secrets into GitHub. Vercel environment variables are the intended location.

## Database relationships

`buyers(buyer_id PK)` → `rfqs(buyer_id FK)` → `orders(rfq_id UNIQUE FK)`.

The database tables are initialized automatically on first authenticated access. For long-term production use, move schema changes to versioned migrations and adopt a staging environment.

## Git automation

The Vercel project `qalara-quote-to-order` is linked to GitHub repository `Harish007-hk/Qalara-Panels`. Pushing code to the configured production branch initiates a build, once Vercel Git integration, production branch and required environment variables are configured. A ChatGPT conversation does not automatically push code unless GitHub publishing is explicitly run.

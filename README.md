# Project Astitva – GST Billing

GST tax-invoice app for Project Astitva. The full spec is in [PLAN.md](PLAN.md).

**Stack:** Next.js 15 (App Router) · TypeScript · Tailwind + shadcn/ui · Prisma 6 · Neon Postgres · Vitest

## First-time setup

1. `npm install`
2. Get the database connection strings into `.env.local`. The project is linked to the Neon
   project **Billing-app** (`frosty-cherry-02951106`, see `.neon`), so with the Neon CLI
   signed in (`npm i -g neon`, `neon login`) run:

   ```bash
   neon env pull
   ```

   This writes `DATABASE_URL` (pooled – used by the app) and `DATABASE_URL_UNPOOLED`
   (direct – used by migrations), plus a few `NEON_*` values the app doesn't need.

   Later steps add `SESSION_SECRET` (step 2) and `TELEGRAM_BOT_TOKEN` / `TELEGRAM_WEBHOOK_SECRET` (step 7).
   Never commit `.env.local`.
3. `npm run db:deploy` – create all tables
4. `npm run db:seed` – add business settings and the bill-number counter
5. `npm run dev` → http://localhost:3000

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm test` | Run unit tests once (`npm run test:watch` to keep watching) |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint checks |
| `npm run db:migrate` | After editing `prisma/schema.prisma`: create + apply a new migration (dev only) |
| `npm run db:deploy` | Apply existing migrations (fresh DB, production) |
| `npm run db:seed` | Insert default settings (safe to re-run; never overwrites edits) |
| `npm run db:studio` | Browse the database in the browser |

## Folder layout

```
prisma/
  schema.prisma            all tables
  migrations/              SQL that creates them (+ hand-written rules in *_constraints)
  seed.ts                  default business settings
src/
  app/                     pages (Next.js App Router)
  components/ui/           shadcn/ui components
  lib/
    db.ts                  shared Prisma client (server only)
    billing/               pure billing logic – no database, fully unit-tested
      money.ts             paise ↔ rupees, ₹1,00,000.00 formatting
      gst.ts               GST calculation (CGST/SGST or IGST, round-off, breakdown)
      amount-in-words.ts   "Twelve Thousand … Rupees Only"
      gstin.ts             GSTIN validation (zod)
      states.ts            state names + GST state codes
```

**Money rule:** every amount is stored and calculated as whole paise (₹11,000.00 = `1100000`).

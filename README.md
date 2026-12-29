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
3. Add a session secret to `.env.local`. Generate one with

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

   and add the line `SESSION_SECRET="<what it printed>"`. It signs login cookies: keep it
   secret, and changing it signs everyone out.

   Step 7 adds `TELEGRAM_BOT_TOKEN` / `TELEGRAM_WEBHOOK_SECRET`. Never commit `.env.local`.
4. `npm run db:deploy` – create all tables
5. `npm run db:seed` – add business settings and the bill-number counter
6. `npm run create-admin` – create the first admin (asks for name, username, password)
7. `npm run dev` → http://localhost:3000 and sign in

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server |
| `npm run create-admin` | Create an admin from the terminal (the only way to make the first one) |
| `npm run pdf:samples` | Write example invoice PDFs (made-up data, no database) to `tmp/invoices/` to check the layout |
| `npm test` | Run tests once (`npm run test:watch` to keep watching) |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint checks |
| `npm run db:migrate` | After editing `prisma/schema.prisma`: create + apply a new migration (dev only) |
| `npm run db:deploy` | Apply existing migrations (fresh DB, production) |
| `npm run db:seed` | Insert default settings (safe to re-run; never overwrites edits) |
| `npm run db:studio` | Browse the database in the browser |

### Database tests

Tests named `*.db.test.ts` (login, lockout, user management rules) need a **throwaway local**
Postgres and are skipped otherwise. They refuse any non-local database, so they can never
touch Neon:

```bash
npx prisma dev --name astitva-test --detach      # prints a postgres://localhost:… URL
TEST_DATABASE_URL="postgresql://postgres:postgres@localhost:<port>/template1?sslmode=disable&pgbouncer=true" npm test
npx prisma dev rm astitva-test                    # remove it afterwards
```

## Folder layout

```
prisma/
  schema.prisma            all tables
  migrations/              SQL that creates them (+ hand-written rules in *_constraints)
  seed.ts                  default business settings
scripts/
  create-admin.ts          first admin from the terminal
  render-sample-invoices.tsx  example PDFs for npm run pdf:samples
src/
  middleware.ts            first gate: no valid session cookie → /login
  app/
    login/                 sign-in page
    change-password/       own password (forced after create / reset)
    (app)/                 everything that needs sign-in (header + pages)
      admin/users/         user management (admin only)
  components/ui/           shadcn/ui components
  lib/                     code that may also run in the browser / middleware
    db.ts                  shared Prisma client (server only)
    auth/                  permissions, password hashing, session tokens
    billing/               money, GST calculation, amount in words, GSTIN, states
  server/                  server-only logic, called by pages and actions
    audit.ts               activity log writer
    auth/                  login + lockout, change password, current user / permission checks
    users/                 user management rules (admin only)
    billing/               the billing core: drafts, issue + numbering, snapshot, cancel
    pdf/                   tax invoice PDF (layout, data, rendering)
  app/api/bills/[id]/pdf/  GET → the bill as a PDF (needs bills.download)
assets/fonts/              Inter font for PDFs (has the ₹ sign; SIL Open Font License)
test/                      test helpers
```

**Money rule:** every amount is stored and calculated as whole paise (₹11,000.00 = `1100000`).

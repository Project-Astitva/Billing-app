# Project Astitva – GST Billing App: Build Plan

This file is the spec for building the app. Read it fully before writing code.
Work one step at a time (see "Build steps"). After each step: run it, test it, and explain
the backend files you created in simple terms (the owner knows React/Next.js but is new to backend).

---

## 1. What the app does

A GST billing (tax invoice) app for **Project Astitva**, a GST-registered business in Bharuch, Gujarat.

Bills are created from:
1. **Website** – form to create bills, bill list, customers, items, settings, admin pages.
   New customer can be filled from a screenshot or photo: free OCR (tesseract.js) reads it in the
   browser, simple rules pick out GSTIN (with check digit), state, PIN, phone, email and labelled
   name/address; the rest is typed by hand. Nothing is uploaded or saved by the reading itself.
2. **Telegram bot** – user sends bill details in chat, confirms, gets the PDF back in the chat.
3. **API for a "home application"** – LATER PHASE, not in the first version. Keep the billing
   logic in a reusable "billing core" so an API can be added later without changes elsewhere.

All bills share **one database** and **one bill-number series**.
PDFs are **never stored**; they are generated on request from saved bill data.

Volume: ~10–15 bills/month, mostly 1 person, plus an admin who can add users.

---

## 2. Tech stack

| Part | Choice |
|---|---|
| Framework | Next.js (App Router) + TypeScript. Use a Next.js version supported by AWS Amplify Hosting. |
| Hosting + backend | AWS Amplify Hosting (pages, Server Actions, route handlers) |
| Database | Neon Postgres (free plan) |
| ORM | Prisma. Use Neon's pooled URL as `DATABASE_URL` and the direct URL as `DIRECT_URL` for migrations. Set Prisma `binaryTargets` so it runs on Amplify's Linux compute. |
| Auth | Custom: `bcryptjs` (pure JS, no native build) for password hashes, `jose` for signed session tokens, `middleware.ts` |
| Telegram | `grammY`, webhook route handler |
| PDF | `@react-pdf/renderer` |
| Validation | `zod` |
| UI | Tailwind + shadcn/ui |
| Backups | Scheduled export of the database to a private S3 bucket |
| Secrets | `.env.local` locally, Amplify environment secrets in production. Never commit secrets. |

Note: Amplify cannot connect into a private AWS VPC, so we use Neon (over SSL), not RDS.

---

## 3. Business details (defaults for settings)

- Name: **PROJECT ASTITVA**
- GSTIN: **24DBXPB9325J1Z7**
- Address: 11, Riddhi Banglows, Zadeshwar Road, Bharuch, Gujarat (24), 392001
- State: Gujarat, state code 24
- Phone: 90814 45214
- Email: Info.projectastitva@gmail.com
- Bank: each account has its own (Astitva: HDFC, Cosmox: Axis, Akshar: ICICI). A migration fills
  them once into empty fields; after that the admin edits them in Settings (do not hardcode them in code).
- UPI QR: one image per account, `public/upi-<account>.png`, printed under the bank details.
- Logo: `public/logo.png`

These live in a `business_settings` table, editable by the admin. Seed the values above.

---

## 4. Bill format

Match the layout of `docs/sample-bill.pdf`:

1. **Header** – left: logo, business name, GSTIN, address, phone/email.
   Right: "TAX INVOICE", Invoice No, Date, Due Date (hide if empty), Place of Supply ("Gujarat (24)").
2. **Bill To** – customer name, GSTIN, address (with state from the state field).
3. **Items table** – Item (name + smaller description line), HSN/SAC, Qty, Rate, Disc %, GST %,
   CGST/SGST (or IGST), Total.
4. **Left:** Amount in Words (Indian system: "Twelve Thousand Nine Hundred and Eighty Rupees Only"),
   Payment Details (bank, A/C name, A/C no., IFSC) with the UPI QR code below. **Right:** Subtotal, CGST Total, SGST Total (or IGST Total), Grand Total.
5. **GST Tax Breakdown (Statutory)** table grouped by rate: Rate %, Taxable Value, CGST, SGST (or IGST), Total Tax.
6. **Footer** – Terms & Conditions, Notes (defaults from settings), "For PROJECT ASTITVA" + Authorized Signatory.

Fixes compared with the sample (must do):
- Customer state comes from a separate state field (sample wrongly shows "Gujarat-395005, West Bengal").
- HSN/SAC column stays on the bill. The code is optional per item/line (owner's decision, 24 Dec 2026); a line without one prints "–". If given, it must be 4, 6 or 8 digits.
- Amounts must never wrap mid-number (sample shows "₹11,000.0 0").
- Add "Reverse Charge: No" (or Yes) line.
- "Authorized Signatory" text appears once.
- Out-of-state customer: IGST replaces CGST/SGST everywhere.
- Indian number formatting: ₹1,00,000.00

---

## 5. Bill numbers

- **Three accounts** (owner's decision, 25 Dec 2026). The account is chosen first when a bill is
  started and can be changed while the bill is a draft; once issued it is fixed.

  | Account | Numbers | GST |
  |---|---|---|
  | Project Astitva | `PA0001`, `PA0002`, … | Yes – tax invoice with GSTIN, HSN/SAC, CGST/SGST or IGST |
  | Project Cosmox | `PC0001`, `PC0002`, … | No – plain "INVOICE", nothing about GST anywhere |
  | Project Akshar | `PAX0001`, `PAX0002`, … | No – plain "INVOICE", nothing about GST anywhere |

  Each account has its own business details, bank account, default terms and number settings
  (Settings has one tab per account). Customers and items are shared by all three.
- Format: prefix + 4 digits → `PA0001`, `PA0002`, … (max 16 chars per GST rule).
- Assigned **only when a draft is issued**, never for drafts.
- One series per account, shared by website and Telegram (and later the API). Two accounts may not
  use prefixes that could make the same number.
- Use an atomic counter row (`bill_counters`) updated inside a transaction
  (`UPDATE ... SET next = next + 1 RETURNING`), so numbers never repeat or skip.
- Make the prefix, digit count and "reset each financial year: yes/no" configurable in settings.
  Default: prefix `PA`, 4 digits, no reset. (To be confirmed with the CA.)

---

## 6. GST rules

- Supplier state = Gujarat (24).
- Place of supply same state → **CGST + SGST**, each = rate / 2.
- Different state → **IGST** = full rate.
- Auto-select from place of supply; user can override before issuing.
- Per line: taxable = qty × rate − discount; tax computed per line; totals summed.
- **Store all money as integer paise** (₹11,000.00 = 1100000). No floats for money.
- Round-off line if grand total is rounded to the rupee (make this a setting).
- Validate GSTIN format with zod (15 chars, first 2 digits = state code).
- Write unit tests for the GST calculation and amount-in-words.

---

## 7. Bill stages

| Stage | Edit | Cancel / delete | Notes |
|---|---|---|---|
| Draft | Yes | Soft delete | No number yet |
| Issued – unpaid | No (use credit/debit note) | Cancel with reason | Needs cancel permission |
| Partly paid | No | No | Locked once any payment exists |
| Paid | No | No | Fully locked, even for admin |
| Cancelled | No | No | Stays in records and number series |

**Snapshot rule:** when a bill is issued, copy into the bill row: business details, customer
details, all item lines, rates, taxes, totals, `template_version`, `logo_version`.
The PDF is always generated from this snapshot, never from current customer/settings data.
Enforce all lock rules in the server (billing core), not only in the UI.

---

## 8. Payments

- `payments` rows: amount (paise), date, mode (UPI/bank/cash/cheque), reference, recorded_by.
- Bill `payment_status` = unpaid / partly_paid / paid, recalculated from active payments.
- Split payments allowed.
- Needs `payments.record` permission.
- **Reversal: admin only**, reason required. Mark `reversed_at/by/reason`, never delete.
  Recalculate status; bill unlocks only if no active payments remain.
- Bill list filters: Unpaid / Partly paid / Paid / Cancelled; outstanding amount per customer.

---

## 9. Users, login, permissions

- No public sign-up. First admin created with `npm run create-admin` (prompts for name, username + password). Sign-in is username + password; users have no email.
- Passwords: bcryptjs hash only. Never store or log plain passwords.
- Session: signed JWT (jose) in cookie: `httpOnly`, `secure`, `sameSite=lax`, 48 hours from sign-in.
  Store a `session_version` on the user; bump it to log the user out everywhere.
- `middleware.ts` protects all pages and API routes except `/login` and the Telegram webhook.
- Lockout: 5 failed attempts → locked 15 minutes. Generic error "Invalid username or password".
- `must_change_password` → forced password change after admin creates/resets a user.
- Admin pages `/admin/users`: create, edit, reset password, disable, soft delete, restore.
- Soft delete only (`deleted_at`, `deleted_by`). Username and telegram_user_id unique only among
  non-deleted users (partial unique index via raw SQL migration).
- Last active admin cannot be deleted, disabled or demoted.
- Roles: `admin` (everything) and `user` (per-user permissions).

Permissions (stored as a string array on the user, checked on the server everywhere):

| Key | Allows |
|---|---|
| `bills.view` | See bill list and details |
| `bills.view_all` | Without it: only bills they created |
| `bills.create` | Create bills (web + Telegram) |
| `bills.edit` | Edit drafts only |
| `bills.cancel` | Cancel unpaid issued bills, delete drafts |
| `bills.download` | Download / receive PDF |
| `bills.notes` | Credit / debit notes |
| `masters.manage` | Customers and items |
| `payments.record` | Record payments |

Presets in the UI: Viewer (view + download), Billing staff (view + create + edit + download),
Manager (all except user management).

---

## 10. Activity log (admin only)

Log every change: bills, payments, customers, items, users, permissions, settings, logins
(success, failure, lockout, logout, password change), Telegram actions and rejected requests.

`audit_log`: id, user_id, source (web/telegram/api/system), action, entity_type, entity_id,
before (JSON), after (JSON), ip, user_agent, created_at.

- Write the change and its log entry in the **same transaction**.
- Append-only: the app's database role can INSERT and SELECT on `audit_log` but not UPDATE/DELETE.
- Never log passwords, hashes, tokens or keys.
- Admin "Activity" page: filters (user, action, entity, source, dates), per-record history,
  before/after diff view, CSV export.

---

## 11. Telegram bot

- Only answers users whose `telegram_user_id` is linked by the admin, active, not deleted.
- Same permissions as the website.
- Flow: user sends details (fixed format first, e.g. `Bill for Shah Traders, website design, 10000 + 18% GST`)
  → bot matches saved customer/item, calculates GST, replies with a summary
  → inline buttons **Confirm** / **Edit** / **Cancel** → on Confirm: issue bill, send PDF in chat.
- Webhook: verify the `X-Telegram-Bot-Api-Secret-Token` header on every request; reject otherwise.
- Log all actions and rejected users.

---

## 12. Database tables (Prisma)

- `users` – name, username, password_hash, role, permissions[], is_active, must_change_password,
  failed_attempts, locked_until, session_version, telegram_user_id, deleted_at, deleted_by, timestamps
- `business_settings` – one row per account: account, name, gstin (Astitva only), address, state,
  state_code, phone, email, bank fields, upi_qr_path, logo_path (optional), logo_version, template_version,
  default terms, default notes, number format settings
- `customers` – name, gstin, address, city, state, state_code, pincode, phone, email, deleted_at
- `items` – name, description, hsn_sac, unit, rate_paise, gst_rate, deleted_at
- `bills` – account, number, date, due_date, financial_year, status, payment_status, source, created_by,
  customer_id, place_of_supply, gst_type (intra/inter), reverse_charge, snapshot JSON (business + customer),
  subtotal, cgst, sgst, igst, round_off, grand_total (all paise), template_version, logo_version,
  cancelled_at, cancelled_by, cancel_reason, timestamps
- `bill_items` – bill_id, name, description, hsn_sac, qty, unit, rate, discount_pct, taxable,
  gst_rate, cgst, sgst, igst, total
- `payments` – bill_id, amount, date, mode, reference, recorded_by, reversed_at, reversed_by, reversal_reason
- `bill_counters` – key (account, or account + financial year), prefix, next_number
- `audit_log` – see section 10
- (later) `api_keys` – name, key_hash, created_by, revoked_at, last_used_at

---

## 13. Backups

- Neon free plan only restores the last 6 hours, so add a scheduled job that exports the
  database (e.g. `pg_dump` or table JSON export) to a private, encrypted S3 bucket weekly.
- Keep ~6 years (to be confirmed with the CA). Document how to restore.

---

## 14. Build steps

1. **Setup** – Next.js + TS + Tailwind + shadcn, Prisma + Neon, all models + migrations,
   seed business settings, `.env.example`, folder structure. GST calculation + amount-in-words
   with unit tests.
2. **Auth + admin** – create-admin script, login page, sessions, middleware, lockout,
   forced password change, user management, permissions, soft delete.
3. **Billing core** – drafts, issue with PA numbering, snapshot, lock rules, cancel.
4. **PDF** – `@react-pdf/renderer` template matching `docs/sample-bill.pdf` with the fixes.
5. **Website** – create/edit bill form, bill list with filters, bill detail, customers, items, settings.
6. **Payments + activity log** – record/reverse payments, audit log everywhere, Activity page.
7. **Telegram bot** – linking, message → summary → confirm → PDF.
8. **Backups, security review, deploy** to Amplify.

Later phase: API for the home application (API keys, idempotency key, rate limit).

---

## 15. Pending from the owner (don't block on these; use placeholders)

- SAC codes for services (to be confirmed with CA).
- Terms & conditions and notes text (default for now: "Standard terms apply." / "Thank you for your business!").
- Bank account details (entered in Settings).
- AWS, Neon and Telegram bot accounts/tokens (set up later).
- Telegram user IDs.

# Architecture

Technical architecture for the Small Business Accounting System. See
`PRD.md` for requirements and `ACCOUNTING-RULES.md` for posting logic.

## Shape

One Next.js App Router application deployed on Vercel. No separate API
service. Server Components read data; Server Actions perform mutations.
Route Handlers are used only where a non-HTML response is needed
(invoice PDF, receipt files, report exports).

```text
Browser
  -> Next.js on Vercel (Server Components, Server Actions, Route Handlers)
       -> modules/*        application services (one per domain)
            -> modules/accounting   posting engine (the only writer of journal entries)
            -> Prisma Client        PostgreSQL on Neon
       -> lib/file-store   Vercel Blob, private (Phase 5)
       -> lib/openrouter   OpenRouter, structured JSON replies (Phase 5)
       -> lib/mailer       Gmail SMTP with OAuth, invoice email (Phase 7)
```

## Layers

| Layer        | Location                    | Responsibility                                    |
| ------------ | --------------------------- | ------------------------------------------------- |
| Presentation | `src/app`, `src/components` | Pages, forms, tables. No money arithmetic.        |
| Application  | `src/modules/<domain>/`     | Workflows: validate input, run a DB transaction.  |
| Domain       | `src/modules/accounting/`   | Posting rules, balance checks, report math.       |
| Data         | `src/lib/db.ts` + Prisma    | Single Prisma Client instance.                    |
| Integration  | `src/lib/*`                 | PDF, Blob storage, OpenRouter, CSV, email.       |

Rules:

- Every financial mutation is one Server Action calling one service
  function that runs inside `prisma.$transaction`.
- Services call `accounting.post()` / `accounting.reverse()`; nothing else
  writes `journal_entries` or `journal_entry_lines`.
- Posting rules are pure functions (input record -> journal lines) so they
  are unit-testable without a database.
- Reports and the dashboard read from the same `reporting` service, which
  aggregates journal lines in SQL.
- Every Server Action checks the session first (`requireAdmin()`).

## Money

- Stored as `Decimal(19,4)` in PostgreSQL.
- Handled in code as Prisma `Decimal` (decimal.js). Never `number`.
- Crossing to the browser: serialized as strings, formatted for display
  only. Form input is parsed with Zod into `Decimal` on the server.

## Project structure

```text
src/
  app/
    (auth)/login/
    (app)/                 authenticated layout: sidebar + top bar
      page.tsx             dashboard
      customers/ invoices/ vendors/ bills/ expenses/ receipts/ categories/
      bank-accounts/ transactions/ open-items/ reports/ settings/
      invoices/[id]/pdf/   invoice PDF download (route handler)
      reports/*/export/    report downloads: CSV, Excel, PDF (route handlers)
    api/
      auth/[...all]/       Better Auth handler
  components/
    ui/                    shadcn/ui
    layout/ forms/ payments/ import/ and one folder per screen group
  modules/
    accounting/            engine, posting rules, chart of accounts, amount paid
    sales/                 customers, invoices, customer payments, invoice PDF
    purchases/             vendors, expense categories and their import, bills, bill payments
    banking/               bank accounts, manual transactions
    golive/                import of open invoices and bills at go-live
    receipts/              receipt files, AI reading, vendor matching, category suggestion
    reporting/             P&L, Balance Sheet, trial balance, aging, dashboard, expense and income lines
    exports/               report tables and their CSV, XLSX, and PDF writers
    settings/
  lib/
    db.ts auth.ts money.ts audit.ts form.ts import-table.ts file-store.ts openrouter.ts mailer.ts
prisma/
  schema.prisma
  migrations/
  seed.ts
prisma.config.ts
tests/
  unit/ integration/ e2e/
```

## Technology

Versions are pinned to the latest stable release at project init and
checked against current docs (Context7) before use.

| Concern        | Choice                                          |
| -------------- | ----------------------------------------------- |
| Framework      | Next.js (App Router), React, TypeScript strict  |
| Styling / UI   | Tailwind CSS, shadcn/ui                         |
| Database       | PostgreSQL on Neon (Vercel Marketplace)         |
| ORM            | Prisma ORM with `prisma.config.ts` and the `pg` driver adapter |
| Auth           | Better Auth, email + password, Prisma adapter   |
| Validation     | Zod                                             |
| Forms          | Native forms + `useActionState`, Zod on the server; line-item forms (invoices, bills) keep rows in React state and post them as JSON; payment forms are shared by invoices and bills |
| Charts         | Recharts (via shadcn/ui chart)                  |
| Invoice PDF    | `@react-pdf/renderer`, rendered server-side     |
| CSV / XLSX     | `papaparse`, `read-excel-file` (category import) |
| Files          | Vercel Blob, private (Phase 5)                  |
| Receipt AI     | OpenRouter vision model, JSON output (Phase 5)  |
| Report exports | CSV written directly, ExcelJS (XLSX), `@react-pdf/renderer` (PDF) (Phase 7) |
| Email          | Nodemailer over Gmail SMTP, OAuth refresh token (Phase 7) |
| Tests          | Vitest (unit, integration), Playwright (E2E)    |
| Package mgr    | pnpm                                            |

Receipt reading (Phase 5): the file goes to the model once; the reply must
follow a JSON schema (only providers that honour it are used) and is
validated again with Zod. The vendor is matched by name without AI. The
category comes from the vendor's history (most used category of posted
expenses and open bills); only without history is a second, text-only
call made, restricted to the ids of usable categories. Every attempt is
stored with the provider's raw reply.

## Authentication

- Better Auth with email/password. A first-run sign-up page creates the
  single administrator; after that, sign-up is locked by a Better Auth
  `databaseHooks.user.create.before` hook that rejects creation when a
  user already exists. The sign-up page redirects to login once locked.
- Database sessions (Better Auth default: 7 days, renewed daily while in use).
- Login attempt protection: Better Auth rate limiting, on in production
  (sign-in: 3 attempts per 10 seconds per IP). Counts are kept in the
  `rate_limit` table, because each Vercel instance has its own memory.
- `users` carries a `role` column (`admin` only today) so RBAC can be
  added later. Optional MFA (Better Auth two-factor plugin) is deferred.

## Security

Reviewed in step 4.7 (2026-12-03):

- Every server action, page loader and route handler checks the session
  itself; `src/proxy.ts` only redirects visitors without a session cookie.
  Closing and reopening periods also requires the admin role.
- All input is validated with Zod on the server, including imported rows
  (files are read in the browser; the server re-checks size and content).
- SQL goes through Prisma or tagged `$queryRaw` templates (parameterized);
  no raw HTML is rendered.
- Response headers (`next.config.ts`): no framing (receipt files only by the app itself, for the PDF preview), `nosniff`, HSTS,
  strict referrer, no camera/microphone/location; `X-Powered-By` removed.
- No `NEXT_PUBLIC_` variables; secrets stay on the server.
- `pnpm audit --prod`: no known vulnerabilities.

Open: password reset by email is not built. An email sender now exists
(Gmail, used for invoices), but until reset by email is added the
administrator's password is reset by the procedure in `DEPLOYMENT.md`.
MFA is deferred.

## Environments

| Environment | Database                         | Notes                    |
| ----------- | -------------------------------- | ------------------------ |
| Local dev   | Local PostgreSQL (Docker)        | Dev seed data allowed    |
| Test        | Separate local database          | Reset per test run       |
| Preview     | Neon branch per Vercel preview   | Dev seed data allowed    |
| Production  | Neon main branch                 | No seed transactions     |

## Environment variables

See `.env.example`.

| Variable               | Phase | Purpose                          |
| ---------------------- | ----- | -------------------------------- |
| `DATABASE_URL`         | 1     | PostgreSQL connection string     |
| `TEST_DATABASE_URL`    | 1     | Test database (reset each run)   |
| `APP_TIME_ZONE`        | 2     | Business time zone for "today" (default UTC) |
| `BETTER_AUTH_SECRET`   | 1     | Session signing secret           |
| `BETTER_AUTH_URL`      | 1     | App base URL                     |
| `BLOB_READ_WRITE_TOKEN`| 5     | Vercel Blob access (local dev); on Vercel, the store connection supplies `BLOB_STORE_ID` |
| `OPENROUTER_API_KEY`   | 5     | Receipt extraction               |
| `OPENROUTER_MODEL`     | 5     | Vision model id; default `anthropic/claude-haiku-5.5` (reads images and PDFs, structured outputs) |
| `GMAIL_USER`           | 7     | Sending Gmail or Workspace address for invoice email |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` | 7 | Google OAuth client (`DEPLOYMENT.md`, "Invoice email") |
| `GMAIL_REFRESH_TOKEN`  | 7     | Long-lived OAuth token for sending |
| `EMAIL_DISABLED`       | 7     | Any value turns sending off (set by the browser tests) |

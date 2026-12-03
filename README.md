# Small Accounting

Cash-basis accounting web app for one small business: customers, invoices,
bills, expenses, bank accounts, and financial reports on a balanced
double-entry ledger.

Status: Phase 1 (foundation) complete. See `IMPLEMENTATION-PLAN.md`.

## Requirements

Node.js 24, pnpm, Docker.

## Setup

```bash
pnpm install                      # also generates the Prisma client
cp .env.example .env              # then set BETTER_AUTH_SECRET:
openssl rand -base64 32           #   paste the output as its value
pnpm db:up                        # PostgreSQL 18 on localhost:5442
pnpm exec prisma migrate deploy   # create the tables
pnpm exec prisma db seed          # default chart of accounts
pnpm dev                          # http://localhost:3000
```

The first visit opens a sign-up page that creates the administrator. After
that, sign-up is closed.

## Scripts

| Command | Purpose |
| ------- | ------- |
| `pnpm dev` | Development server |
| `pnpm build` / `pnpm start` | Production build and server |
| `pnpm test` | Unit and integration tests (see `TESTING.md`) |
| `pnpm e2e` | Browser tests of the key workflows, on a throwaway database |
| `pnpm reset-password <email>` | Set a new password and sign out all sessions (uses `DATABASE_URL`) |
| `pnpm typecheck` / `pnpm lint` | Type and lint checks |
| `pnpm db:migrate --name <name>` | Create and apply a migration, regenerate the client |

## Documentation

| File | Contents |
| ---- | -------- |
| `PRD.md` | Product requirements |
| `ARCHITECTURE.md` | Technical architecture and environment variables |
| `DATABASE.md` | Tables, relationships, constraints |
| `ACCOUNTING-RULES.md` | Posting rules and report logic |
| `IMPLEMENTATION-PLAN.md` | Phases and progress |
| `TESTING.md` | Test strategy and how to run tests |
| `DEPLOYMENT.md` | Production deploy, releases, password reset, backups |

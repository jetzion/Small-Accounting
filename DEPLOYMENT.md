# Deployment

Production runs on Vercel (project `small-accounting`, account `jetzion`) at
https://small-accounting.vercel.app, with a Neon Postgres database installed
through the Vercel Marketplace.

Never paste a database URL or secret into a project file, a commit or a chat.
Commands below read them from Vercel into a temporary file and delete it.

## First deploy

1. Install and log in: `pnpm add -g vercel@latest`, `vercel login`.
2. Link the folder: `vercel link` (choose the personal account, not a team).
3. Add Neon: `vercel install neon --no-env-pull`. Without `--no-env-pull`
   the CLI writes `.env.local`, and the local dev server would then use the
   production database.
4. Add the production variables. Each value is read from stdin:

   ```bash
   openssl rand -base64 32 | tr -d '\n' | vercel env add BETTER_AUTH_SECRET production
   printf 'https://small-accounting.vercel.app' | vercel env add BETTER_AUTH_URL production
   printf 'America/Chicago' | vercel env add APP_TIME_ZONE production
   ```

   `BETTER_AUTH_URL` must be set before anyone signs up. Without it every
   sign-up and sign-in fails with "Invalid origin".
5. Create the tables and seed the chart of accounts (see *Run a command
   against production* below):

   ```bash
   prod pnpm exec prisma migrate deploy
   prod pnpm exec prisma db seed
   ```

6. Deploy: `vercel deploy --prod --yes`.
7. Open https://small-accounting.vercel.app/sign-up at once and create the
   administrator. Sign-up closes after the first user.

Neon is connected to the **production** environment only. Some CLI
commands (`vercel blob create-store`, `vercel install` without
`--no-env-pull`) download the development variables into `.env.local`,
which overrides `.env`; if Neon were connected to development, the local
dev server would then use the production database. After any such
command, check `.env.local` holds only `VERCEL_OIDC_TOKEN` and
`BLOB_READ_WRITE_TOKEN`.

## Blob storage

Receipts are stored in private Vercel Blob stores: `small-accounting-dev`
(development environment; its `BLOB_READ_WRITE_TOKEN` is in `.env.local`)
and a production store, connected to production only.

Only the main address is trusted by the sign-in check. The per-deployment
addresses (`small-accounting-<hash>-jetzion.vercel.app`) show "Invalid
origin"; that is expected.

## Invoice email

Invoices are emailed through a Google Workspace (or Gmail) account that
signs in with OAuth. The email comes from that account and is kept in its
Sent folder; replies go to the business email in Settings. Gmail allows
about 2,000 recipients a day on Workspace, 500 on a personal account.

One-time setup, signed in to Google as the sending account:

1. Create a project at https://console.cloud.google.com/projectcreate
   (or the project picker at the top left of the console > New project),
   for example "Small Accounting mail", then select it in the picker. A
   first visit asks you to accept the terms of service first. If creating
   projects is not allowed, a Workspace admin grants the Project Creator
   role (IAM & Admin > IAM, at the organization) or creates it for you.
2. Google Auth Platform: https://console.cloud.google.com/auth/overview
   (or search "Google Auth Platform"), with the new project selected.
   **Get started** opens a wizard: app name and support email; Audience
   **Internal** (Workspace only; access then does not expire after 7 days
   as it does for an external app in testing); contact email; agree and
   Create.
3. Google Auth Platform > Clients (https://console.cloud.google.com/auth/clients)
   > Create client: type **Web application**, authorized redirect URI
   `https://developers.google.com/oauthplayground`. Keep the client ID and
   secret.
4. OAuth Playground (developers.google.com/oauthplayground): gear icon >
   "Use your own OAuth credentials", enter the client ID and secret. In
   step 1 enter the scope `https://mail.google.com/` and authorize as the
   sending account. In step 2 "Exchange authorization code for tokens" and
   copy the **refresh token**.
5. Add the four settings, typing the values yourself:
   - Production: `vercel env add GMAIL_USER --environment production
     --no-sensitive`, then `vercel env add <NAME> --environment production
     --sensitive` for `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` and
     `GMAIL_REFRESH_TOKEN`; check with
     `vercel env ls --environment production | grep GMAIL_`; redeploy.
   - Local: add them to `.env` (not `.env.local`, which holds only the
     Vercel tokens) and restart the dev server.

`GMAIL_USER` is the sending address. The refresh token stops working if
the account's password changes or its access is removed under Google
Account > Security > Your connections to third-party apps; repeat step 4
to get a new one.

Without all four settings the invoice page says email is not set up.
`EMAIL_DISABLED=1` turns sending off; the browser tests set it so they
never send mail.

## Run a command against production

Migrations, seeding and password resets need the direct (unpooled) Neon URL.
This shell function fetches it, runs one command with it, and deletes the
file:

```bash
prod() {
  f=$(mktemp) && vercel env pull "$f" --environment=production --yes >/dev/null 2>&1 &&
  u=$(grep '^DATABASE_URL_UNPOOLED=' "$f" | cut -d= -f2- | tr -d '"'); rm -f "$f"
  DATABASE_URL="$u" "$@"
}
```

## Releasing a change

1. `pnpm typecheck && pnpm lint && pnpm test && pnpm e2e` locally.
2. If the change adds migrations: `prod pnpm exec prisma migrate deploy`.
   Migrations must work with the code already running (add before you
   remove), because they are applied before the new code is live.
3. `vercel deploy --prod --yes`.
4. Check the site, and `vercel logs <deployment-url>` if something fails.

To roll back the code: `vercel rollback`. A rollback does not undo
migrations.

## Reset the administrator's password

```bash
prod pnpm reset-password <email>
```

It prompts for the new password (at least 12 characters) and signs out all
of that user's sessions.

## Backup and restore

**Automatic:** Neon keeps a history of every change and can restore the
database to any moment within the plan's restore window (Neon console,
project, *Backup & Restore*). Check the window for the current plan there.

**Manual export** (before risky changes, and monthly for a copy outside
Neon). `pg_dump` runs from the Docker Postgres image, so no local install
is needed. Only the `public` schema is the app's; `neon_auth` belongs to
Neon and is left out, as are grants to Neon's roles:

```bash
prod sh -c 'docker run --rm postgres:18-alpine pg_dump --format=custom --no-owner --no-acl --schema=public "$DATABASE_URL"' \
  > backup-$(date +%F).dump
```

Keep dumps out of the repository; they hold all the business's data.

**Restore a dump** into an empty database outside Neon, e.g. the project's
Docker database (`pnpm db:up`). Neon tags columns with its own option
`pg_attver`, which standard Postgres rejects, so those statements (one line
each) are dropped on the way in:

```bash
docker exec small-accounting-db-1 createdb -U postgres restore_check
docker exec -i small-accounting-db-1 pg_restore --no-owner --clean --if-exists -f - < backup-YYYY-MM-DD.dump \
  | grep -vE '^ALTER TABLE ONLY [^ ]+ ALTER COLUMN [^ ]+ SET \(pg_attver=[0-9]+\);$' \
  | docker exec -i small-accounting-db-1 psql -U postgres -d restore_check -q -v ON_ERROR_STOP=1
```

To restore production itself, use Neon's restore (or restore into a new
Neon branch, check it, then switch to it).

**Integrity check** after a restore: `scripts/row-counts.sql` gives the row
count of every table and the ledger's debits minus credits (0). Its output
must be identical on the source and the copy, and the copy must have no
schema drift:

```bash
prod sh -c 'docker run --rm -i postgres:18-alpine psql "$DATABASE_URL" -At -f -' < scripts/row-counts.sql > source.txt
docker exec -i small-accounting-db-1 psql -U postgres -d restore_check -At -f - < scripts/row-counts.sql > copy.txt
diff source.txt copy.txt && echo identical
DATABASE_URL=postgresql://postgres:postgres@localhost:5442/restore_check \
  pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script
```

Tested 2026-12-03 against production: 26 tables restored with identical
counts, ledger balanced, no drift.

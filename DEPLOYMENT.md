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

Only the main address is trusted by the sign-in check. The per-deployment
addresses (`small-accounting-<hash>-jetzion.vercel.app`) show "Invalid
origin"; that is expected.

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
is needed:

```bash
prod sh -c 'docker run --rm postgres:18-alpine pg_dump --format=custom --no-owner "$DATABASE_URL"' \
  > backup-$(date +%F).dump
```

Keep dumps out of the repository; they hold all the business's data.

**Restore a dump** into an empty database. To check a dump locally, use the
project's Docker database (`pnpm db:up`):

```bash
docker exec small-accounting-db-1 createdb -U postgres restore_check
docker exec -i small-accounting-db-1 pg_restore -U postgres --no-owner -d restore_check < backup-YYYY-MM-DD.dump
```

To restore production itself, first restore into a new Neon branch, check
it, then point `DATABASE_URL` at it or use Neon's restore.

**Integrity check** after a restore: the row counts of the main tables match
the source, and the Balance Sheet on the restored copy balances and shows
the same totals as production for the same date.

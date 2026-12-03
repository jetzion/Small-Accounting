import { execSync } from "node:child_process";

/** Drop the throwaway database once the tests are done. */
export default function globalTeardown() {
  execSync(`docker compose exec -T db psql -U postgres -qc "DROP DATABASE IF EXISTS small_accounting_e2e WITH (FORCE)"`, { stdio: "inherit" });
}

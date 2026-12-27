# Arsenal

Shared UI is `@dark-avian-labs/ui`. Shared HTTP is `@dark-avian-labs/server-kit`. App screens stay in the app.

Do not invent Clerk keys or paste tokens into chat.

## Security scan

A whole-repo scan reads this file and every nested `AGENTS.md`. Ownership and ingest rules stay in the app file. This section names the surface and the cases that are not findings.

Review these trees. One unit is one route file, plus the middleware it uses. Read `apps/codex/server/import` only when a route passes request data into it.

- `packages/server-kit/src/auth`, `packages/server-kit/src/http/timingSafeEqual.ts`, `packages/server-kit/src/createApp.ts`
- `apps/arsenal/server`
- `apps/budget-planner/server/routes` and `apps/budget-planner/server/middleware/auth.ts`
- `apps/outfitter/server/routes`
- `apps/armory/server/routes`
- `apps/codex/server/routes`
- `apps/sentinel/server/routes`, `apps/sentinel/server/metrics/ingestRoute.ts`, `apps/sentinel/server/metrics/ingestSchema.ts`, `apps/sentinel/server/actions/routes.ts`

`child_process` in `apps/sentinel/server/pm2/bridge.ts` and `apps/codex/server/import/warframe/warframeRankExceptions.ts` is in scope while those files still import it.

Skip tests, `dist`, `node_modules`, `WoR Extractor`, and `_Resources`. Do not open `.env`, `.env.keys`, or `data/`.

`requireAuthApi` proves a Clerk user id, not ownership. Budget Planner membership is in `apps/budget-planner/AGENTS.md`. Sentinel's ingest ban is in `apps/sentinel/AGENTS.md`. Armory's per-user builds and loadouts are in `apps/armory/AGENTS.md`.

These are not findings.

- A missing CSRF token. Writes need a Bearer header, and a cross-site write returns 403.
- Empty Clerk keys outside production. The request is signed out.
- `x-arsenal-app` while `apps/arsenal/server/index.ts` enables `allowHeaderOverride` only outside production. The helper default is false.
- A read of a shared catalog. User-specific rows and writes need the session user or an admin gate.
- Sentinel storing method, route pattern, status class, and latency buckets.

## Local dev and browser sign-in

Seeded dev databases live at `~/.local/share/arsenal-dev/data`. Rows are remapped so User A is the admin account and User B is a regular user. Use that directory for local runs. Never point a process at a production database, and never commit a database.

`pnpm --filter arsenal dev` is the process to test in a browser. It refuses `NODE_ENV=production`. When `ARSENAL_DATA_DIR` is unset and the seeded directory exists, the host uses it. The server decrypts `apps/arsenal/.env.development` with dotenvx, listens on port 3106, and loads app server TypeScript via `--conditions=development`. Production start and PM2 do not pass that flag, so they keep the `dist` build. The dev host rebuilds `@dark-avian-labs/server-kit` first, because that package is always loaded from `dist`. Client edits rebuild `dist/client` in place. `codex.localhost`, `armory.localhost`, `outfitter.localhost`, and `budget.localhost` on that port are Codex, Armory, Outfitter, and BudgetPlanner. There is no extra dev HTTP route. `x-arsenal-app` stays off unless the process is outside production.

A single app is `pnpm --filter <app> dev`. That starts the API and Vite. Codex listens on 3001, Armory on 3002, BudgetPlanner on 3003, Outfitter on 3004. Vite is at `http://127.0.0.1:5173` and proxies `/api` to the API port. The dev script sets `BASE_DOMAIN` to `example.com` when it is missing. The host fills a missing `BASE_DOMAIN` with `darkavianlabs.com`. To point one app at the seeded files, set absolute `*_DB_PATH` values before the command. Codex takes `WARFRAME_DB_PATH`, `WARFRAME_CATALOG_DB_PATH`, `EPIC7_DB_PATH`, `WOR_DB_PATH`, and `WOR_CATALOG_DB_PATH`. Armory takes `ARMORY_DB_PATH`, `USER_DB_PATH` for `builds.db`, and `CODEX_WARFRAME_CATALOG_DB_PATH`. Outfitter takes `OUTFITTER_DB_PATH` and `CODEX_WOR_DB_PATH`. BudgetPlanner reads `BUDGET_DB_PATH`, then `APP_DB_PATH`. The seeded file is `budget.db`. Export `BUDGET_DB_PATH` to that file. A shell `APP_DB_PATH` is replaced by `.env.config`.

`DOTENV_PRIVATE_KEY_DEVELOPMENT` has to be set or the Clerk values stay encrypted.

Playwright sign-in uses `@clerk/testing/playwright`. Call `clerkSetup()`, open a page that loads Clerk, then `clerk.signIn({ page, emailAddress })`. The address is `E2E_CLERK_USER_EMAIL` or `E2E_CLERK_USER_B_EMAIL` from `apps/arsenal/.env.development`. There is no password.

Launch Chromium with `--host-resolver-rules=MAP *.localhost 127.0.0.1`. Cookies are host-only, so sign in again on each subdomain. Use a separate browser context for User A and User B. Do not log tokens, cookies, or ids.

Only `VITE_CLERK_PUBLISHABLE_KEY` carries the Clerk publishable key, for the client bundle and the server alike. There is no `CLERK_PUBLISHABLE_KEY`: `server-kit` passes `publishableKey` and `secretKey` to Clerk explicitly, so do not add the unprefixed name to env files, scripts, or tests.

API writes from Playwright (`page.request`, `fetch` inside `page.evaluate`) need `Authorization: Bearer ${await window.Clerk.session.getToken()}`. The session cookie alone is rejected by `rejectCrossSiteWrites` with 401. Read the token inside the page and do not log it.

`dotenvx` is at `apps/arsenal/node_modules/.bin/dotenvx`; it is not on `PATH`. Outside `pnpm --filter arsenal dev`, load both `apps/arsenal/.env.config.development` and `apps/arsenal/.env.development` (the first holds the public config, the second the encrypted Clerk and test-user values), with `DOTENV_PRIVATE_KEY_DEVELOPMENT` set.

## Remote dev preview

To show Lutz the running dev host, start `pnpm --filter arsenal dev` and leave it running. Keep the default `HOST=127.0.0.1` and port 3106; do not rebind it or change the port. On Shockwave, Caddy proxies these tailnet-only HTTPS URLs to that port:

- Codex: https://codex.darkavian.com
- Armory: https://armory.darkavian.com
- Outfitter: https://outfitter.darkavian.com
- BudgetPlanner: https://budget.darkavian.com

Give Lutz those URLs, not `*.localhost` ones. `ARSENAL_PREVIEW_DOMAIN` in `apps/arsenal/.env.config.development` makes the dev host accept them for Clerk sign-in, trust the proxy, and share the preference cookies across them. The dev host prints the preview URLs on start. Client edits rebuild `dist/client`, so reload the page to see them. Only one dev host can hold port 3106, and the Arsenal Playwright smoke test uses the same port. A 502 means no dev host is running.

## What's worth testing

- Route and auth tests use `@dark-avian-labs/server-kit/testing`: `withTestAuth`, `stubClerkTestEnv`, and `memorySqliteApp`, with real in-memory or temp SQLite and real Express routing. Do not hand-roll Clerk mocks.
- Test real behavior: auth and per-user or per-app isolation boundaries, data-integrity and reconciliation invariants, calculations against known values, and bug regressions.
- Do not write tautological tests for trivial getters, constant literals, TypeScript types, or which internal mocks were called. A schema test that only repeats a valid payload the route tests already send adds nothing.
- Collapse parallel input/output cases into `it.each` tables instead of copy-pasted `it` blocks.
- A test added for a bug fix stays. Before deleting or merging a test, check its history with `git log -S`.
- Keep one unified Arsenal host Playwright smoke test (`apps/arsenal/e2e/smoke.spec.ts`) plus Sentinel's. Do not add per-app standalone smoke specs.

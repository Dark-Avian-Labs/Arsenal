# Arsenal

Shared UI is `@dark-avian-labs/ui`. Shared HTTP is `@dark-avian-labs/server-kit`. Change those once. App screens stay in the app.

`server-kit`, `sentinel-agent`, and `warframe-catalog` publish `dist` JavaScript. Node will not strip types under `node_modules`. After you edit one, build that package before starting an app.

On the production host, port 3000 belongs to crowdsec-web-ui. Arsenal listens on 127.0.0.1:3006.

Leave `VITE_*` values plaintext. Encrypting them garbles the Vite build.

Leave Clerk keys empty for local signed-out work. Do not invent keys. The fatal check only rejects obvious placeholders and bare prefixes.

Sign in with Clerk Agent Tasks against the decrypted development user. Cookies are host-only, so each Vite origin needs its own task. Do not paste tokens into chat.

The Clerk session token has to include `"metadata": "{{user.public_metadata}}"`. Admin is public metadata `apps.<APP_ID> === "admin"`. Authorization stays per app. Some apps have no admin role.

Codex keeps the last-game redirect. Budget Planner keeps its translated missing-key message. Each app keeps its own layout.

A parent with opacity below 1, or with `filter`, `mask`, `clip-path`, or its own `backdrop-filter`, kills the acrylic blur. Do not add `brightness()` to that filter.

The legal link stays in the user menu.

Codex owns the scrapers. Armory and Outfitter read copies. Do not copy catalog code back into an app, and do not force one table UI across Codex games.

`apps/_template` is not deployed. If a starter note and a live app disagree on the shell, follow `packages/ui`.

Forgejo is the source of truth. Workflows live in `.forgejo/workflows/`. `.github/workflows/release.yml` is the one workflow Forgejo does not run. It publishes the sentinel-agent tarball. Do not add a `permissions` block to a Forgejo workflow. Forgejo ignores it and warns. Do not put path filters on `pr.yml`. A skipped required check stays pending and blocks the merge. Do not run `pnpm audit` in `pr.yml`. A registry incident would stall every pull request. Pin third-party actions to a commit SHA, with the release tag in a trailing comment. Sayori bumps those SHAs from `dependencies.yml`.

Caller jobs in `deploy.yml` have no `runs-on`. The job inside `_deploy-app.yml` sets `build-node26`. Pass secrets on the caller job. Forgejo rejects a `secrets` key under `workflow_call`. The `security` job stays green when the audit steps are skipped, and fails when the audit fails.

CI does not push commits to `main`. Rotate a production env key by changing the Forgejo secret and deploying. If `DOTENV_PRIVATE_KEY_DEVELOPMENT_TEMPLATE` is missing, the template's signed-in Playwright project stays unregistered and prints a warning.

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

`child_process` in `apps/sentinel/server/pm2/bridge.ts`, `apps/armory/server/import/adminCatalogSyncJob.ts`, and `apps/codex/server/import/warframe/warframeRankExceptions.ts` is in scope while those files still import it.

Skip `apps/_template`, tests, `dist`, `node_modules`, `WoR Extractor`, and `_Resources`. Do not open `.env`, `.env.keys`, or `data/`.

`requireAuthApi` proves a Clerk user id, not ownership. Budget Planner membership is in `apps/budget-planner/AGENTS.md`. Sentinel's ingest ban is in `apps/sentinel/AGENTS.md`. Armory's per-user builds and loadouts are in `apps/armory/AGENTS.md`.

These are not findings.

- A missing CSRF token. Writes need a Bearer header, and a cross-site write returns 403.
- Empty Clerk keys outside production. The request is signed out.
- `x-arsenal-app` while `apps/arsenal/server/index.ts` enables `allowHeaderOverride` only outside production. The helper default is true. File that header when a production caller leaves the default on.
- A read of a shared catalog. User-specific rows and writes need the session user or an admin gate.
- Sentinel storing method, route pattern, status class, and latency buckets.

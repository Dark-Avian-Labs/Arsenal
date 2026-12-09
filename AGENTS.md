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

`child_process` in `apps/sentinel/server/pm2/bridge.ts`, `apps/armory/server/import/adminCatalogSyncJob.ts`, and `apps/codex/server/import/warframe/warframeRankExceptions.ts` is in scope while those files still import it.

Skip `apps/_template`, tests, `dist`, `node_modules`, `WoR Extractor`, and `_Resources`. Do not open `.env`, `.env.keys`, or `data/`.

`requireAuthApi` proves a Clerk user id, not ownership. Budget Planner membership is in `apps/budget-planner/AGENTS.md`. Sentinel's ingest ban is in `apps/sentinel/AGENTS.md`. Armory's per-user builds and loadouts are in `apps/armory/AGENTS.md`.

These are not findings.

- A missing CSRF token. Writes need a Bearer header, and a cross-site write returns 403.
- Empty Clerk keys outside production. The request is signed out.
- `x-arsenal-app` while `apps/arsenal/server/index.ts` enables `allowHeaderOverride` only outside production. The helper default is true. File that header when a production caller leaves the default on.
- A read of a shared catalog. User-specific rows and writes need the session user or an admin gate.
- Sentinel storing method, route pattern, status class, and latency buckets.

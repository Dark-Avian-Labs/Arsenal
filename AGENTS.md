# Arsenal

Dark Avian Labs web apps live in this repo. The shell is `@dark-avian-labs/ui`. The HTTP stack is `@dark-avian-labs/server-kit`. Change them once. App-specific screens stay in that app.

CI conventions live in `docs/org-standards/`. The license for every app is the root `LICENSE`, MIT. Do not add a license file under an app.

## Packages

`@dark-avian-labs/ui` is the shell, sign-in pages, `apiFetch`, styles, and the feather mark. `@dark-avian-labs/server-kit` is the HTTP stack, `SqliteDatabase` (`node:sqlite` adapter), `runUserVersionMigrations`, `createClerkWebhookRouter`, and `readServerEnv`. `@dark-avian-labs/sentinel-agent` is the in-process metrics agent. `@dark-avian-labs/warframe-catalog` is the shared Warframe catalog code. In production, `apps/arsenal` hosts Codex, Armory, Outfitter, and BudgetPlanner in one Node 26 process sharing immutable catalog DBs updated by `.forgejo/workflows/catalog-sync.yml`, while `apps/sentinel` runs standalone. `@dark-avian-labs/wor-assets` is the Watcher of Realms icons and `triFilter`. `@dark-avian-labs/config` is the shared tsconfig, `defineAppVite`, and `defineAppPlaywright`.

`ui`, `wor-assets`, and `config` stay TypeScript because Vite bundles them. `server-kit`, `sentinel-agent`, and `warframe-catalog` emit `dist` JavaScript. Node will not strip types for a file under `node_modules`, and `pnpm deploy` copies those packages there. `pnpm install` builds that dist. After editing one of those three, run its `build` before starting an app. Repos outside this workspace install the agent from the GitHub release `agent-vX.Y.Z`, packed by `.github/workflows/release.yml`.

## Ports

| App            | Dev server | Signed-out e2e | Signed-in e2e | PM2 name               |
| -------------- | ---------- | -------------- | ------------- | ---------------------- |
| Arsenal        | 3000       | none           | none          | Arsenal (unified host) |
| _template      | 3000       | 3100           | 4100          | not deployed           |
| Codex          | 3001       | 3101           | 4101          | mounted in Arsenal     |
| Armory         | 3002       | 3102           | 4102          | mounted in Arsenal     |
| Budget Planner | 3003       | 3103           | 4103          | mounted in Arsenal     |
| Outfitter      | 3004       | 3104           | 4104          | mounted in Arsenal     |
| Sentinel       | 3005       | 3105           | none          | Sentinel               |

In production Arsenal listens on **127.0.0.1:3006** (set in `apps/arsenal/ecosystem.config.cjs` and `deploy.yml`); port 3000 on shockwave is taken by crowdsec-web-ui.

Vite proxies `/api` to Express.

## Commands

Run these from the repo root.

`pnpm --filter <app> dev` starts that app. Armory and Codex start only the API. Their Vite client is `pnpm --filter <app> dev:client`. Budget Planner, Outfitter, Sentinel, and the template start the API and Vite together through `scripts/dev.mjs`. That script reads `VITE_DEV_API_TARGET` and `VITE_DEV_PORT`.

App `vite.config.ts` files call `defineAppVite`. Playwright configs call `defineAppPlaywright`.

`pnpm run validate` is preflight, oxfmt, oxlint, typecheck, then Vitest. Playwright is outside validate. `pnpm run build` builds every package that has a build script. `pnpm --filter <app> start` runs `node server/index.ts`.

The rules turned off in `.oxlintrc.json` stay off. Turning the hook rules on would break refetch, form reset, and import-log scroll, and a warning fails validate.

Node 26. pnpm 12.10.1, pinned by `packageManager`. SQLite uses Node 26's built-in `node:sqlite` (`SqliteDatabase` in `@dark-avian-labs/server-kit`) with no native SQLite addon.

## Environment

The server loads `.env.keys`, then `.env.<NODE_ENV>`. `pnpm --filter <app> start` loads the development env unless `NODE_ENV=production`. Leave `VITE_*` plaintext. Encrypting them garbles Vite. Production needs `TRUST_PROXY` when `SECURE_COOKIES` is on.

## Auth

Empty Clerk keys outside production mean signed out. `isClerkConfigured()` is false, and Vitest and the signed-out Playwright project rely on that. Placeholder keys are fatal: `pk_test_placeholder`, `sk_test_placeholder`, and bare `pk_test_` / `sk_test_` prefixes. Leave both keys empty. Do not invent local fake keys. The signed-in Playwright project loads `.env.development` when `E2E_CLERK_USER_EMAIL` is set. It stays unregistered and prints a warning when that email is missing, `.env.development` cannot be decrypted, or the `pk_test_` / `sk_test_` keys are missing. The rest of the suite still passes. Once keys are set, `APP_PUBLIC_BASE_URL` is required. Admin is Clerk public metadata `apps.<APP_ID> === 'admin'`. The session token must include `"metadata": "{{user.public_metadata}}"`. Production `COOKIE_DOMAIN=.darkavianlabs.com` shares one login. Authorization stays per app. `isAdmin` is optional. Some apps have no admin role.

Writes on `/api` need an `Authorization: Bearer` header. GET, HEAD, and OPTIONS can use the Clerk cookie. A cross-site POST returns 403. There is no session store and no CSRF token. Sentinel ingest sends its own Bearer token.

Sign-in pages, `AuthProvider`, and `apiFetch` come from `@dark-avian-labs/ui`. Codex keeps the last-game redirect. Budget Planner keeps its translated missing-key message. Each app keeps its own `Layout`.

Agents sign in with Clerk Agent Tasks. Decrypt `.env.development` and read `E2E_CLERK_USER_ID`. Email and password are the Forgejo secrets `E2E_CLERK_USER_EMAIL` and `E2E_CLERK_USER_PASSWORD`. POST `https://api.clerk.com/v1/agents/tasks` with `CLERK_SECRET_KEY`. Send `agent_name`, `task_description`, `permissions` `*`, `redirect_url` for that app's Vite origin, and `on_behalf_of` with `user_id` or `identifier`. Open the URL Clerk returns. The same development user works for the template, Codex, Armory, Budget Planner, and Outfitter. Cookies are host-only, so each origin needs its own task.

## Versions and deploy

Each app keeps its version in `apps/<app>/package.json`. The released version is the git tag `<app>-vX.Y.Z`, for example `armory-v1.74.5`. A push to `main` that changes an app bumps that tag from conventional commits and creates the next tag. The monorepo tag `v1.0.0` stays put.

The deploy writes `release.json` with `version`, `sha`, and `builtAt`. The server reports that version from `APP_VERSION` or `release.json`. A build without `APP_VERSION` shows `0.0.0-dev` in the client.

On the host, `SERVER_PATH` contains `data/`, `.env.keys`, `releases/<version>/`, and `current` pointing at the release. Each release links `data` and `.env.keys` back to those shared files. PM2 runs `server/index.ts` with its working directory set to `current`.

## Shell

Two axes. Color mode is `light` or `dark`, class `html.dark`, default dark. UI style is `ink` or `acrylic`, default ink. Legacy stored values (`plate`, `folio`, `bronze`, `prism`, `shadow`, `clear`) normalize to ink. Shared cookies are `dal.theme.mode` and `dal.ui.style`. An app may also keep a local fallback key. `packages/ui/public/theme-init.js` runs before React. `defineAppVite` serves that file and the shared favicons. Do not copy them into an app. `VITE_SHARED_THEME_COOKIE_DOMAIN` syncs the choice across subdomains.

Acrylic is the signed-off Windows 11 flyout: `blur(40px) saturate(200%) contrast(1.08)`, a 55% tint, exclusion grain, and tiled noise. Do not add `brightness()`. A parent with opacity below 1, or with `filter`, `mask`, `clip-path`, or its own `backdrop-filter`, kills the blur. Acrylic skips `#root` blur and the overlay `backdrop-filter` while a modal is open.

Layout width is `max-w-[2000px]` on the header and main. A mobile-first app may use `max-w-3xl` and an `h-14` header. Keep the feather mark and the `vX.Y.Z` badge either way. The legal link lives in the user menu.

Use the classes and components in `@dark-avian-labs/ui`. App stylesheets import `@dark-avian-labs/ui/styles.css` and keep only their own rules. A choice list is `SelectDropdown` from that package. A native `<select>` opens the browser menu, which ignores the theme. That menu is white, with a blue highlight, and it does not match the shell. The feather mark is `@dark-avian-labs/ui/feathers.svg`. Game-domain colors `--color-dmg-*` and `--color-riven*` belong in Armory.

Ink paints a fixed monochrome wash. Acrylic uses the Ink wash with color, and it is the only style that blurs. The wash sits behind the panels so the blur has something to catch. A fixed generated grain sits on the wash at low opacity. Geist and Geist Mono load from the ui stylesheet. The rarity and primary color steps stay in the shared stylesheet.

## Tests

HTTP tests go through `createApp()`. In development the API does not serve the SPA. Test and production serve `dist/client` when `index.html` exists, and return 503 when it does not.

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

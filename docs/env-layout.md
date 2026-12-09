# Env files

Three layers per app. A variable name lives in exactly one of them per environment (`scripts/ci/check-env-files.mjs` fails otherwise), so the load order never decides a value.

| File                                                | Content                                                                                                                                                           | Encrypted    | Who has it        |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------------- |
| `.env.config`                                       | non-secret values that are the same in every environment                                                                                                          | no           | every app         |
| `.env.config.development`, `.env.config.production` | non-secret values that differ per environment: ports, URLs, cookie flags, Clerk publishable key and frontend-API URL                                              | no           | arsenal, sentinel |
| `.env.development`, `.env.production`               | secrets only (Clerk secret key, webhook signing secret, ingest token, Forgejo token, Discord webhook) and private test-account names (`E2E_*`, `WIKI_USER_AGENT`) | yes, dotenvx | arsenal, sentinel |

`.env.<env>.template` next to an encrypted file lists the names it has to hold. Names only, no values.

## Load order

In the process: `.env.<env>` (decrypted with `DOTENV_PRIVATE_KEY_<ENV>`), then `.env.config.<env>`, then `.env.config`. A real `process.env` value beats every file. Production refuses to start without `.env.production`. `NODE_ENV=test` reads `.env.test` only.

Vite reads none of these files itself. `defineAppVite` (`packages/config/vite.ts`) parses the plaintext layers and inlines every `VITE_*` name. A sub-app passes `hostEnvDir: '../arsenal'`, so its own `.env.config` comes first and `apps/arsenal/.env.config.<env>` fills in the Clerk key and cookie domain. A build needs no private key.

## Sub-apps (codex, armory, outfitter, budget-planner, dal-template)

Only `.env.config`. They are mounted in the Arsenal host and read nothing at runtime. For standalone `dev`, `dotenvx run` loads `.env.config`, then `../arsenal/.env.config.development`, then `../arsenal/.env.development`. The shared development key decrypts that last file.

## Adding or changing a value

- Not secret: edit the plaintext file (`.env.config` if it is the same everywhere, otherwise the per-environment file). No key needed.
- Secret: add its name to the template and to `SECRET_NAMES` in `scripts/ci/check-env-files.mjs`, then `dotenvx set NAME value -f apps/<app>/.env.<env>` with the key for that environment.
- `TODO(env-split)` marks a value that still needs a human. The deploy job stops while one is left in a config file. `ENV_CHECK_NO_TODO=1 node scripts/ci/check-env-files.mjs` fails on them too.

## Local keys

`scripts/dev/with-dev-key.mjs` supplies `DOTENV_PRIVATE_KEY_DEVELOPMENT` from the environment or `~/.config/dotenvx/arsenal.keys`. Production keys exist only on the server.

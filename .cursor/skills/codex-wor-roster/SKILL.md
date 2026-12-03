---
name: codex-wor-roster
description: Fetches the user's Watcher of Realms collection from Codex JSON APIs using the signed-in browser session. Use when answering Watcher of Realms roster, ownership, awakening, artifact, demon, team-building, or pull questions that need the user's Codex account, or when an agent should read Codex instead of scraping the UI.
---

# Codex Watcher of Realms roster

Do not scrape `https://codex.darkavianlabs.com/wor`. The page is for humans.

Use the browser that already has the Codex login. Sandbox curl does not send those cookies. If a request returns 401, open `/wor` in that browser and retry. Never paste session cookies or tokens into chat.

GET `https://codex.darkavianlabs.com/api/wor/roster` unless the user asks to change the roster. Query names live on the route. If that URL returns 404, fall back to `GET /api/wor/heroes`, `/api/wor/artifacts`, and `/api/wor/demons`, and keep `owned === 1`. Confirm the active account with `GET /api/wor/accounts`.

Do not hammer the API. Cache the roster for the rest of the conversation unless the user says they just changed it.

400 means this Clerk user has no Watcher of Realms game account. 403 on a mutation means stop. Do not create, rename, or delete accounts unless asked. Do not call `/api/wor/admin`.

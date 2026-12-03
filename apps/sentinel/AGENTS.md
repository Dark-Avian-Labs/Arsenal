# Sentinel

Charts for PM2 processes. Sentinel does not notify and does not ship logs. Those stay with pm2-discord.

`/forgejo` polls Actions. `FORGEJO_TOKEN` stays on the server. Scopes are `read:repository`, plus `read:user` when `FORGEJO_OWNERS` includes personal accounts.

Ingest and the agent must not send IPs, user ids, emails, cookies, Authorization headers, bodies, full URLs, or query strings. HTTP dimensions are method, route pattern, status class, and latency buckets.

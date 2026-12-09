#!/usr/bin/env bash
set -euo pipefail

app="${1:?app directory name required}"

# No dotenvx key is needed to build. Everything Vite inlines (VITE_*) is plaintext in the env files,
# and runtime secrets are decrypted on the server at start-up.
pnpm --dir "apps/$app" run build

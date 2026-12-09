#!/usr/bin/env bash
set -euo pipefail

for v in APP VERSION SHA PM2_NAME PORT KEYS_FILE SSH_PRIVATE_KEY SERVER_KNOWN_HOST SERVER_HOST SERVER_USER SERVER_PATH SERVER_SSH_PORT; do
  [ -n "${!v:-}" ] || { echo "ERROR: $v is empty"; exit 1; }
done
# The production key lives ONLY on the server (root:pm2-user, 0440, outside the CI-writable tree).
# CI never sees it (it cannot even read the directory); each release just points its .env.keys at that file.
# A wrong path shows up as the app failing to boot: the verify step below then rolls back to the previous release.
case "$KEYS_FILE" in
  /etc/pm2-user/secrets/*.keys) ;;
  *) echo "ERROR: KEYS_FILE '$KEYS_FILE' must be /etc/pm2-user/secrets/<name>.keys"; exit 1 ;;
esac
case "$SERVER_PATH" in
  ""|"/"|"."|".."|"~"|"/home"|"/root"|*".."*|*"//"*) echo "ERROR: unsafe SERVER_PATH '$SERVER_PATH'"; exit 1 ;;
esac

mkdir -p ~/.ssh
printf '%s\n' "$SSH_PRIVATE_KEY" > ~/.ssh/deploy_key
chmod 600 ~/.ssh/deploy_key
printf '%s\n' "$SERVER_KNOWN_HOST" >> ~/.ssh/known_hosts
# Runner containers use a podman network; the host's sshd is reachable via host.containers.internal.
# SERVER_KNOWN_HOST must also list [host.containers.internal]:PORT. Falls back to SERVER_HOST (host networking).
DEPLOY_HOST="$SERVER_HOST"
if getent hosts host.containers.internal >/dev/null 2>&1 && timeout 5 bash -c "</dev/tcp/host.containers.internal/$SERVER_SSH_PORT" 2>/dev/null; then
  DEPLOY_HOST=host.containers.internal
fi
echo "==> deploy target: ${DEPLOY_HOST/#$SERVER_HOST/SERVER_HOST}"
SSH="ssh -p $SERVER_SSH_PORT -i $HOME/.ssh/deploy_key -o StrictHostKeyChecking=yes -o UserKnownHostsFile=$HOME/.ssh/known_hosts $SERVER_USER@$DEPLOY_HOST"

SHORT=$(printf '%s' "$SHA" | cut -c1-7)
case "$SHORT" in
  *[!0-9a-fA-F]*|"") echo "ERROR: SHA '$SHA' is not hex"; exit 1 ;;
esac
TGZ="/tmp/${APP}-${VERSION}.tgz"
REL="$SERVER_PATH/releases/${VERSION}-${SHORT}"
STAGE="${REL}.incoming"

echo "==> upload $TGZ to $STAGE"
# 007: group-writable for pm2-user, not world-readable.
# Extract beside the release dir. A same-version redeploy must not untar into the
# directory PM2 is serving.
$SSH "umask 007; set -e; rm -rf '$STAGE'; mkdir -p '$STAGE' '$SERVER_PATH/data'; tar -xzf - -C '$STAGE'" < "$TGZ"

echo "==> link data and the server-side keys file into the release"
$SSH "set -e; ln -sfn ../../data '$STAGE/data'; ln -sfn '$KEYS_FILE' '$STAGE/.env.keys'"
# .env.production is encrypted (safe to ship); keep it owner deploy (rw), pm2-user read via ACL, nobody else.
$SSH "set -e; for f in '$STAGE/.env.production'; do if [ -f \"\$f\" ] && [ ! -L \"\$f\" ]; then setfacl -b \"\$f\"; chmod 600 \"\$f\"; setfacl -m u:pm2-user:r \"\$f\"; fi; done"
$SSH "set -e
  exec 9>'$SERVER_PATH/.deploy.lock'
  flock -w 180 9
  if [ -d '$REL' ]; then
    rm -rf '${REL}.previous'
    mv '$REL' '${REL}.previous'
  fi
  if ! mv '$STAGE' '$REL'; then
    if [ -d '${REL}.previous' ]; then mv '${REL}.previous' '$REL'; fi
    exit 1
  fi
  rm -rf '${REL}.previous'

  PREVIOUS=\$(readlink '$SERVER_PATH/current' 2>/dev/null || true)
  echo \"==> previous release: \${PREVIOUS:-none}\"

  echo '==> switch current -> releases/${VERSION}-${SHORT}'
  ln -sfn 'releases/${VERSION}-${SHORT}' '$SERVER_PATH/current.tmp'
  mv -Tf '$SERVER_PATH/current.tmp' '$SERVER_PATH/current'

  echo '==> restart (or initial start) $PM2_NAME'
  STARTED_NEW=false
  if ! sudo -n -u pm2-user /home/pm2-user/bin/pm2-wrapper restart '$PM2_NAME'; then
    echo '==> $PM2_NAME not registered in PM2 yet; starting from ecosystem.config.cjs'
    sudo -n -u pm2-user /home/pm2-user/bin/pm2-wrapper start '$SERVER_PATH/current/ecosystem.config.cjs'
    STARTED_NEW=true
  fi

  echo '==> verify'
  ok=false
  for _ in \$(seq 1 30); do
    got=\$(curl -fsS --max-time 3 'http://127.0.0.1:$PORT/api/version' 2>/dev/null || true)
    if [ \"\$got\" = '{\"version\":\"$VERSION\"}' ] && curl -fsS --max-time 3 -o /dev/null 'http://127.0.0.1:$PORT/readyz' 2>/dev/null; then
      ok=true
      break
    fi
    sleep 2
  done
  if [ \"\$ok\" != true ]; then
    echo \"ERROR: $PM2_NAME did not report version $VERSION with /readyz passing (last version response: \${got:-none})\"
    if [ -n \"\$PREVIOUS\" ]; then
      echo \"==> rolling back to \$PREVIOUS\"
      ln -sfn \"\$PREVIOUS\" '$SERVER_PATH/current.tmp'
      mv -Tf '$SERVER_PATH/current.tmp' '$SERVER_PATH/current'
      sudo -n -u pm2-user /home/pm2-user/bin/pm2-wrapper restart '$PM2_NAME'
    elif [ \"\$STARTED_NEW\" = true ]; then
      echo '==> removing failed initial PM2 registration for $PM2_NAME'
      sudo -n -u pm2-user /home/pm2-user/bin/pm2-wrapper delete '$PM2_NAME' || true
      rm -f '$SERVER_PATH/current'
    fi
    exit 1
  fi
  if [ \"\$STARTED_NEW\" = true ]; then
    sudo -n -u pm2-user /home/pm2-user/bin/pm2-wrapper save || true
  fi
  echo '==> $PM2_NAME is serving $VERSION'

  echo '==> prune old releases (keep 3)'
  cd '$SERVER_PATH/releases' && ls -1t | tail -n +4 | xargs -r rm -rf
"

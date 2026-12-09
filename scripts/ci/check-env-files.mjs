#!/usr/bin/env node
// scripts/ci/check-env-files.mjs (env split: layout v2 plus the old rules for apps that still use the old layout).
// Fails when a tracked dotenv file could leak a secret. Never prints values, only file and variable names.
//
// Rules, for every tracked file named .env*, *.env or ci.env.* (except *.example and *.template):
//   1. It must carry a DOTENV_PUBLIC_KEY_* line (it is a dotenvx-encrypted file) or contain only public VITE_* values.
//   2. Every non-VITE_ value must start with "encrypted:".
//   3. VITE_* may stay plaintext (Vite inlines them; the repo AGENTS.md says so) unless the name looks secret
//      (SECRET, TOKEN, PRIVATE, PASSWORD) or the value looks like a secret key (sk_, rk_, whsec_).
//   4. No tracked file may be named .env.keys or *.keys.
//   5. .gitignore must ignore .env.keys.
//
// LAYOUT v2 (env split, see REPORT section 8). Applies per app directory that contains a `.env.config`; apps without one
// are still checked by the rules above, so the migration can go app by app:
//   .env.config, .env.config.development, .env.config.production   PLAINTEXT, committed, never secret:
//        no DOTENV_PUBLIC_KEY, no "encrypted:" values, no secret-looking NAME (SECRET TOKEN PRIVATE PASSWORD WEBHOOK
//        CREDENTIAL SIGNING, *_KEY except the publishable keys), no secret-looking VALUE (sk_ rk_ whsec_ ghp_ PEM blocks,
//        user:password@ in URLs).
//   .env.development, .env.production   ONLY in apps listed in ENCRYPTED_APPS; ENCRYPTED, only names from SECRET_NAMES or
//        PRIVATE_NAMES, every value "encrypted:", never VITE_*.
//   a variable name lives in exactly ONE of the files of an app (so the load order cannot matter).
//   apps NOT in ENCRYPTED_APPS must not have .env.development / .env.production at all.
//   Templates (.env.<env>.template in an encrypted app): names only (`NAME=` with no value), names from the allowlist.
//   An encrypted app (arsenal, sentinel) with a .env.config must track both .env.development and .env.production.
//   `TODO(env-split)` markers in env files and templates: reported; ENV_CHECK_NO_TODO=1 makes them fail (set it on the
//   day the migration is merged).
// Run from the repo root: node scripts/ci/check-env-files.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);

const ENCRYPTED_APPS = new Set(['arsenal', 'sentinel']);
const SECRET_NAMES = new Set([
  'CLERK_SECRET_KEY',
  'CLERK_WEBHOOK_SIGNING_SECRET',
  'SENTINEL_INGEST_TOKEN',
  'FORGEJO_TOKEN',
  'SENTINEL_DISCORD_WEBHOOK',
]);
// not secret, but private (test accounts): allowed in the encrypted dev file, not in the plaintext config files
const PRIVATE_NAMES = new Set([
  'E2E_CLERK_USER_EMAIL',
  'E2E_CLERK_USER_ID',
  'E2E_CLERK_USER_B_EMAIL',
  'E2E_CLERK_USER_B_ID',
]);
PRIVATE_NAMES.add('WIKI_USER_AGENT'); // carries a contact address: encrypted, not secret
const PUBLIC_KEY_NAMES = new Set(['CLERK_PUBLISHABLE_KEY', 'VITE_CLERK_PUBLISHABLE_KEY']);
const SECRET_NAME_RE = /(SECRET|TOKEN|PRIVATE|PASSWORD|WEBHOOK|CREDENTIAL|SIGNING|_KEY$|^KEY$)/i;
const SECRET_VALUE_RE =
  /^(sk_|rk_|whsec_|ghp_|gho_|github_pat_|glpat-|xox[bap]-)|-----BEGIN [A-Z ]*PRIVATE KEY|:\/\/[^/\s:@]+:[^/\s@]+@/;

const parseEnv = (p) => {
  const out = [];
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*(.*)$/);
    if (m) out.push([m[1], m[2].trim().replace(/^["']|["']$/g, '')]);
  }
  return out;
};

const isEnvFile = (p) => {
  const b = p.split('/').pop();
  return (
    (/^\.env(\..+)?$/.test(b) || /\.env$/.test(b) || /^ci\.env\./.test(b)) &&
    !/\.(example|template)$/.test(b)
  );
};
const problems = [];

for (const p of tracked) {
  const b = p.split('/').pop();
  if (b === '.env.keys' || /\.keys$/.test(b) || /^\.env\.keys\./.test(b)) {
    problems.push(`${p}: key file is tracked`);
  }
}

// ---- layout v2 ----
const v2Dirs = new Set(
  tracked
    .filter((p) => p.split('/').pop() === '.env.config')
    .map((p) => p.split('/').slice(0, -1).join('/')),
);
for (const dir of v2Dirs) {
  const app = dir.split('/').pop();
  const inDir = (n) => tracked.includes(dir ? `${dir}/${n}` : n);
  const seenByEnv = { development: new Map(), production: new Map() }; // name -> file, per environment
  const envsOf = (n) =>
    n.endsWith('.development')
      ? ['development']
      : n.endsWith('.production')
        ? ['production']
        : ['development', 'production'];
  const files = [
    '.env.config',
    '.env.config.development',
    '.env.config.production',
    '.env.development',
    '.env.production',
  ].filter(inDir);
  for (const n of files) {
    const p = dir ? `${dir}/${n}` : n;
    const encryptedFile = n === '.env.development' || n === '.env.production';
    if (encryptedFile && !ENCRYPTED_APPS.has(app)) {
      problems.push(
        `${p}: ${app} must not have an encrypted env file (only ${[...ENCRYPTED_APPS].join(', ')}); move its values to .env.config*`,
      );
      continue;
    }
    const rows = parseEnv(p);
    let hasPublicKey = false;
    for (const [name, value] of rows) {
      if (name.startsWith('DOTENV_PUBLIC_KEY')) {
        hasPublicKey = true;
        if (!encryptedFile)
          problems.push(`${p}: plaintext config file carries ${name} (it must not be encrypted)`);
        continue;
      }
      for (const env of envsOf(n)) {
        const seen = seenByEnv[env];
        if (seen.has(name))
          problems.push(
            `${p}: ${name} is also defined in ${seen.get(name)} (one file per variable and environment)`,
          );
        else seen.set(name, n);
      }
      if (encryptedFile) {
        if (!value.startsWith('encrypted:')) problems.push(`${p}: ${name} is not encrypted`);
        if (name.startsWith('VITE_'))
          problems.push(`${p}: ${name} is a public build value, it belongs in .env.config*`);
        else if (!SECRET_NAMES.has(name) && !PRIVATE_NAMES.has(name))
          problems.push(
            `${p}: ${name} is not a known secret (allowed: SECRET_NAMES/PRIVATE_NAMES in scripts/ci/check-env-files.mjs); config belongs in .env.config*`,
          );
      } else {
        if (value.startsWith('encrypted:'))
          problems.push(`${p}: ${name} is encrypted but this is a plaintext config file`);
        if (PRIVATE_NAMES.has(name)) problems.push(`${p}: ${name} must be in the encrypted file`);
        if (SECRET_NAMES.has(name) || (SECRET_NAME_RE.test(name) && !PUBLIC_KEY_NAMES.has(name)))
          problems.push(`${p}: secret-looking name ${name} in a plaintext config file`);
        if (SECRET_VALUE_RE.test(value)) problems.push(`${p}: ${name} has a secret-looking value`);
      }
    }
    if (encryptedFile && !hasPublicKey) problems.push(`${p}: no DOTENV_PUBLIC_KEY (not encrypted)`);
  }
}

for (const dir of v2Dirs) {
  const app = dir.split('/').pop();
  const has = (n) => tracked.includes(dir ? `${dir}/${n}` : n);
  if (ENCRYPTED_APPS.has(app)) {
    for (const n of ['.env.development', '.env.production']) {
      if (!has(n))
        problems.push(
          `${dir}/${n}: missing (encrypted secrets file; create it from ${n}.template with env-init.sh, see the layout rules at the top of scripts/ci/check-env-files.mjs)`,
        );
    }
    for (const n of ['.env.config.development', '.env.config.production']) {
      if (!has(n)) problems.push(`${dir}/${n}: missing`);
    }
  }
}

const templates = tracked.filter((p) => /\.env\.(development|production)\.template$/.test(p));
for (const p of templates) {
  const app = p.split('/').slice(-2, -1)[0];
  if (!ENCRYPTED_APPS.has(app))
    problems.push(`${p}: only ${[...ENCRYPTED_APPS].join(', ')} have secret templates`);
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const m = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!m) {
      problems.push(`${p}: unparsable line`);
      continue;
    }
    if (m[2].trim() !== '') problems.push(`${p}: ${m[1]} has a value (templates list names only)`);
    if (!SECRET_NAMES.has(m[1]) && !PRIVATE_NAMES.has(m[1]))
      problems.push(`${p}: ${m[1]} is not in the secret/private allowlist`);
  }
}

const todoFiles = [];
for (const p of tracked.filter((q) => isEnvFile(q) || /\.template$/.test(q))) {
  if (fs.existsSync(p) && fs.readFileSync(p, 'utf8').includes('TODO(env-split)')) todoFiles.push(p);
}
if (todoFiles.length > 0) {
  if (process.env.ENV_CHECK_NO_TODO === '1') {
    for (const p of todoFiles) problems.push(`${p}: unresolved TODO(env-split) marker`);
  } else {
    console.log(
      `[env-check] note: TODO(env-split) markers left in ${todoFiles.length} file(s): ${todoFiles.join(', ')} (ENV_CHECK_NO_TODO=1 turns this into a failure)`,
    );
  }
}

for (const p of tracked.filter(isEnvFile)) {
  if (!fs.existsSync(p)) continue;
  if (v2Dirs.has(p.split('/').slice(0, -1).join('/'))) continue; // handled by the v2 rules above
  const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
  let hasPublicKey = false;
  const plainSecret = [];
  const badPublic = [];
  for (const line of lines) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const [, name, raw] = m;
    const value = raw.trim().replace(/^["']|["']$/g, '');
    if (name.startsWith('DOTENV_PUBLIC_KEY')) {
      hasPublicKey = true;
      continue;
    }
    if (value.startsWith('encrypted:')) continue;
    if (name.startsWith('VITE_')) {
      if (/(SECRET|TOKEN|PRIVATE|PASSWORD)/i.test(name) || /^(sk_|rk_|whsec_)/.test(value)) {
        badPublic.push(name);
      }
      continue;
    }
    plainSecret.push(name);
  }
  const onlyPublic = !hasPublicKey && plainSecret.length === 0;
  if (!hasPublicKey && !onlyPublic) {
    problems.push(
      `${p}: not encrypted (no DOTENV_PUBLIC_KEY, plaintext: ${plainSecret.join(', ')})`,
    );
  } else if (plainSecret.length > 0) {
    problems.push(`${p}: plaintext values that must be encrypted: ${plainSecret.join(', ')}`);
  }
  if (badPublic.length > 0) {
    problems.push(`${p}: secret-looking VITE_ values in plaintext: ${badPublic.join(', ')}`);
  }
}

const gitignore = fs.existsSync('.gitignore') ? fs.readFileSync('.gitignore', 'utf8') : '';
if (!/\.env\.keys/.test(gitignore)) {
  problems.push('.gitignore: does not ignore .env.keys');
}

if (problems.length > 0) {
  console.error(
    '[env-check] FAILED. Fix the files listed above (if a real secret was committed, rotate it first).',
  );
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(
  `[env-check] ok: ${tracked.filter(isEnvFile).length} dotenv files checked, no plaintext secrets, no tracked key files`,
);

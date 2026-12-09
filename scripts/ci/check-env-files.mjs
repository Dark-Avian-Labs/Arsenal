#!/usr/bin/env node
// DRAFT (not committed anywhere). Proposed as scripts/ci/check-env-files.mjs in Arsenal.
// Fails when a tracked dotenv file could leak a secret. Never prints values, only file and variable names.
//
// Rules, for every tracked file named .env*, *.env or ci.env.* (except *.example):
//   1. It must carry a DOTENV_PUBLIC_KEY_* line (it is a dotenvx-encrypted file) or contain only public VITE_* values.
//   2. Every non-VITE_ value must start with "encrypted:".
//   3. VITE_* may stay plaintext (Vite inlines them; the repo AGENTS.md says so) unless the name looks secret
//      (SECRET, TOKEN, PRIVATE, PASSWORD) or the value looks like a secret key (sk_, rk_, whsec_).
//   4. No tracked file may be named .env.keys or *.keys.
//   5. .gitignore must ignore .env.keys.
// Run from the repo root: node scripts/ci/check-env-files.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);

const isEnvFile = (p) => {
  const b = p.split('/').pop();
  return (
    (/^\.env(\..+)?$/.test(b) || /\.env$/.test(b) || /^ci\.env\./.test(b)) && !/\.example$/.test(b)
  );
};
const problems = [];

for (const p of tracked) {
  const b = p.split('/').pop();
  if (b === '.env.keys' || /\.keys$/.test(b) || /^\.env\.keys\./.test(b)) {
    problems.push(`${p}: key file is tracked`);
  }
}

for (const p of tracked.filter(isEnvFile)) {
  if (!fs.existsSync(p)) continue;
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
  console.error('[env-check] FAILED. Rotate the affected secret first, then fix the file.');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log(
  `[env-check] ok: ${tracked.filter(isEnvFile).length} dotenv files checked, no plaintext secrets, no tracked key files`,
);

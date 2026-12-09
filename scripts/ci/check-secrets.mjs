#!/usr/bin/env node
// DRAFT. Proposed as scripts/ci/check-secrets.mjs, called from run-quality-checks.mjs as
//   { name: 'Secrets', command: 'node scripts/ci/check-secrets.mjs', detectWarnings: false }
// 1. env-file policy (check-env-files.mjs), 2. gitleaks on staged changes, 3. gitleaks on commits not yet on the base.
// Plain commands, no git hooks. In CI set REQUIRE_GITLEAKS=1 (missing binary then fails the job).
// Do not print the word "warning(s)" here: run-quality-checks.mjs treats it as a failed step.
import { spawnSync } from 'node:child_process';

const run = (cmd, args) => spawnSync(cmd, args, { stdio: 'inherit' }).status ?? 1;
let failed = false;

if (run('node', ['scripts/ci/check-env-files.mjs']) !== 0) failed = true;

const have = spawnSync('gitleaks', ['version'], { stdio: 'ignore' }).status === 0;
if (!have) {
  if (process.env.REQUIRE_GITLEAKS === '1') {
    console.error('[secrets] gitleaks is required here but not installed');
    process.exit(1);
  }
  console.log(
    '[secrets] gitleaks not installed, skipped (CI runs it). Install: https://github.com/gitleaks/gitleaks/releases',
  );
} else {
  const base = process.env.GITLEAKS_BASE || process.env.BEFORE || '';
  const common = ['--no-banner', '--redact=100', '--exit-code', '1', '-c', '.gitleaks.toml'];
  if (run('gitleaks', ['git', '.', '--pre-commit', '--staged', ...common]) !== 0) failed = true;
  const baseRef =
    base ||
    (spawnSync('git', ['rev-parse', '--verify', '-q', 'origin/main'], { stdio: 'ignore' })
      .status === 0
      ? 'origin/main'
      : '');
  if (baseRef) {
    if (run('gitleaks', ['git', '.', `--log-opts=${baseRef}..HEAD`, ...common]) !== 0)
      failed = true;
  } else {
    console.log('[secrets] no base ref (origin/main) found, commit range scan skipped');
  }
}
if (failed) {
  console.error(
    '[secrets] FAILED. If a real secret was committed: rotate it first, then remove it.',
  );
  process.exit(1);
}
console.log('[secrets] ok');

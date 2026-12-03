import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function fail(message) {
  console.error(`\n[agent-facts] ${message}\n`);
  process.exit(1);
}

function read(rel) {
  return readFileSync(path.join(root, rel), 'utf8');
}

function rel(file) {
  return path.relative(root, file).replaceAll('\\', '/');
}

function walk(dir, visit, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, visit, out);
    else if (visit(full)) out.push(full);
  }
  return out;
}

function jobBody(yml, name, next) {
  const start = yml.indexOf(`\n  ${name}:`);
  const end = yml.indexOf(`\n  ${next}:`);
  if (start < 0 || end < 0 || end <= start) fail(`could not slice job ${name} from deploy.yml`);
  return yml.slice(start, end);
}

const license = path.join(root, 'LICENSE');
try {
  if (!statSync(license).isFile()) fail('root LICENSE is missing');
} catch {
  fail('root LICENSE is missing');
}
const extraLicenses = walk(root, (file) => path.basename(file) === 'LICENSE' && file !== license);
if (extraLicenses.length) fail(`extra LICENSE files: ${extraLicenses.map(rel).join(', ')}`);

for (const file of readdirSync(path.join(root, '.forgejo/workflows'))) {
  if (!file.endsWith('.yml')) continue;
  if (/^permissions:/m.test(read(path.join('.forgejo/workflows', file)))) {
    fail(`${file} has a permissions block`);
  }
}

const pr = read('.forgejo/workflows/pr.yml');
if (!pr.includes('cancel-in-progress: true')) fail('pr.yml must cancel in progress');
if (/^\s*paths:/m.test(pr)) fail('pr.yml must not filter paths');
if (pr.includes('pnpm audit')) fail('pr.yml must not run pnpm audit');

const deploy = read('.forgejo/workflows/deploy.yml');
if (!deploy.includes('cancel-in-progress: false')) fail('deploy.yml must not cancel in progress');
for (const name of ['arsenal', 'sentinel']) {
  const next = name === 'arsenal' ? 'sentinel' : 'discord-status';
  const body = jobBody(deploy, name, next);
  if (body.includes('runs-on:')) fail(`deploy.yml job ${name} must not set runs-on`);
  if (!body.includes('secrets:')) fail(`deploy.yml job ${name} must pass secrets`);
}

const reusable = read('.forgejo/workflows/_deploy-app.yml');
const call = reusable.slice(reusable.indexOf('workflow_call:'), reusable.indexOf('\njobs:'));
if (call.includes('secrets:')) fail('_deploy-app.yml must not declare secrets under workflow_call');

const devPorts = {
  'apps/arsenal/server/config.ts': 3000,
  'apps/_template/server/config.ts': 3000,
  'apps/codex/server/config.ts': 3001,
  'apps/armory/server/config.ts': 3002,
  'apps/budget-planner/server/config.ts': 3003,
  'apps/outfitter/server/config.ts': 3004,
  'apps/sentinel/server/config.ts': 3005,
};
for (const [file, port] of Object.entries(devPorts)) {
  if (!read(file).includes(`port: ${port}`)) fail(`${file} should listen on ${port}`);
}
const deployed = Object.entries(devPorts).filter(([file]) => !file.includes('_template'));
if (new Set(deployed.map(([, port]) => port)).size !== deployed.length) {
  fail('deployed apps share a dev port');
}
if (!read('apps/arsenal/ecosystem.config.cjs').includes("PORT: '3006'")) {
  fail('production Arsenal should bind port 3006');
}

const e2ePorts = {
  'apps/_template/playwright.config.ts': ['3100', '4100'],
  'apps/codex/playwright.config.ts': ['3101', '4101'],
  'apps/armory/playwright.config.ts': ['3102', '4102'],
  'apps/budget-planner/playwright.config.ts': ['3103', '4103'],
  'apps/outfitter/playwright.config.ts': ['3104', '4104'],
  'apps/sentinel/playwright.config.ts': ['3105'],
};
for (const [file, ports] of Object.entries(e2ePorts)) {
  const text = read(file);
  for (const port of ports) {
    if (!text.includes(`'${port}'`)) fail(`${file} is missing e2e port ${port}`);
  }
}
if (read('apps/sentinel/playwright.config.ts').includes('signedInPort')) {
  fail('sentinel has no signed-in Playwright project');
}

const childProcessAllowed = new Set([
  'apps/sentinel/server/pm2/bridge.ts',
  'apps/armory/server/import/adminCatalogSyncJob.ts',
  'apps/codex/server/import/warframe/warframeRankExceptions.ts',
]);
const childProcessFound = new Set();
walk(path.join(root, 'apps'), (file) => {
  const name = rel(file);
  if (!/^apps\/[^/]+\/server\/.*\.(ts|mjs|js|cjs)$/.test(name)) return false;
  if (/\.test\.(ts|tsx|js|mjs)$/.test(name)) return false;
  if (!readFileSync(file, 'utf8').includes('child_process')) return false;
  childProcessFound.add(name);
  return false;
});
for (const file of childProcessFound) {
  if (!childProcessAllowed.has(file)) fail(`unexpected server child_process import: ${file}`);
}
for (const file of childProcessAllowed) {
  if (!childProcessFound.has(file)) fail(`expected child_process import is gone: ${file}`);
}

const happyDom = walk(root, (file) => {
  const base = path.basename(file);
  if (base !== 'package.json' && base !== 'vitest.config.ts') return false;
  return readFileSync(file, 'utf8').includes('happy-dom');
}).map(rel);
if (happyDom.length === 0 || happyDom.some((file) => !file.startsWith('apps/armory/'))) {
  fail(`happy-dom escaped Armory: ${happyDom.join(', ') || 'none found'}`);
}
if (read('apps/_template/vitest.config.ts').includes('happy-dom')) {
  fail('the template Vitest config must stay on Node');
}

if (
  !read('packages/ui/src/styles/input.css').includes(
    '--acrylic-backdrop: blur(40px) saturate(200%) contrast(1.08);',
  )
) {
  fail('acrylic backdrop recipe changed');
}

const selects = new Map();
walk(path.join(root, 'apps'), (file) => {
  const name = rel(file);
  if (!/^apps\/[^/]+\/client\/.*\.tsx$/.test(name)) return false;
  const count = readFileSync(file, 'utf8').match(/<select[\s>]/g)?.length ?? 0;
  if (count) selects.set(name, count);
  return false;
});
const selectDebt = new Map([
  ['apps/codex/client/features/admin/AdminPage.tsx', 5],
  ['apps/codex/client/features/epic7/Epic7Page.tsx', 3],
]);
const sameSize = selects.size === selectDebt.size;
const sameEntries = [...selectDebt].every(([file, count]) => selects.get(file) === count);
if (!sameSize || !sameEntries) {
  const actual = [...selects].map(([file, count]) => `${file} (${count})`).join(', ');
  fail(`native <select> debt changed: ${actual || 'none'}`);
}

const monthMath = walk(path.join(root, 'apps/budget-planner'), (file) => {
  if (!/\.(ts|tsx)$/.test(file)) return false;
  return /export function (computeMonthTotals|isDueInMonth)\b/.test(readFileSync(file, 'utf8'));
}).map(rel);
if (monthMath.length !== 1 || monthMath[0] !== 'apps/budget-planner/shared/dueThisMonth.ts') {
  fail(`month math escaped dueThisMonth.ts: ${monthMath.join(', ') || 'none found'}`);
}

for (const script of ['scripts/ci/release.mjs', 'scripts/ci/changes.mjs']) {
  const result = spawnSync(process.execPath, [path.join(root, script), '--self-check'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    fail(`${script} --self-check failed\n${result.stdout ?? ''}${result.stderr ?? ''}`);
  }
}

console.log('[agent-facts] OK');

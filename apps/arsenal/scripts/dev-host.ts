import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  assertDevHostAllowed,
  readDevHostConfig,
  resolveAgentDataDir,
  resolvePreviewEnv,
} from '../server/devHost.ts';

const arsenalRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = path.resolve(arsenalRoot, '../..');
const APPS = ['codex', 'armory', 'outfitter', 'budget-planner'] as const;

const children: ChildProcess[] = [];
let shuttingDown = false;

function viteBin(appDir: string): string {
  const candidates = [
    path.join(appDir, 'node_modules', 'vite', 'bin', 'vite.js'),
    path.join(repoRoot, 'node_modules', 'vite', 'bin', 'vite.js'),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error(`vite is not installed for ${appDir}`);
  return found;
}

function tryKill(child: ChildProcess, signal: NodeJS.Signals) {
  if (child.exitCode !== null || child.signalCode) return;
  try {
    child.kill(signal);
  } catch {}
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  const alive = children.filter((child) => child.exitCode === null && !child.signalCode);
  for (const child of alive) tryKill(child, 'SIGTERM');
  if (alive.length === 0) process.exit(code);
  const forceTimer = setTimeout(() => {
    for (const child of alive) tryKill(child, 'SIGKILL');
  }, 5_000);
  let remaining = alive.length;
  for (const child of alive) {
    child.once('exit', () => {
      remaining -= 1;
      if (remaining === 0) {
        clearTimeout(forceTimer);
        process.exit(code);
      }
    });
  }
}

function start(
  label: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
  onBuilt?: () => void,
) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let carry = '';
  const forward = (chunk: Buffer, stream: NodeJS.WriteStream) => {
    const text = chunk.toString();
    stream.write(text);
    if (!onBuilt) return;
    carry = (carry + text).slice(-300);
    if (carry.includes('built in')) onBuilt();
  };
  child.stdout?.on('data', (chunk: Buffer) => forward(chunk, process.stdout));
  child.stderr?.on('data', (chunk: Buffer) => forward(chunk, process.stderr));
  child.on('exit', (code) => {
    if (shuttingDown) return;
    console.error(`\n[dev-host] ${label} exited with code ${code ?? 1}`);
    shutdown(code ?? 1);
  });
  children.push(child);
  return child;
}

function waitForBuild(timeoutMs: number): { promise: Promise<void>; done: () => void } {
  let finish = () => {};
  const promise = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Client build timed out')), timeoutMs);
    finish = () => {
      clearTimeout(timer);
      resolve();
    };
  });
  return { promise, done: () => finish() };
}

async function main(): Promise<void> {
  try {
    assertDevHostAllowed(process.env.NODE_ENV);
  } catch (error) {
    console.error(`[dev-host] ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }

  execFileSync('pnpm', ['--filter', '@dark-avian-labs/server-kit', 'run', 'build'], {
    cwd: repoRoot,
    stdio: 'inherit',
  });

  const dataDir = resolveAgentDataDir(process.env);
  const preview = resolvePreviewEnv(
    process.env,
    readDevHostConfig(path.join(arsenalRoot, '.env.config.development')),
  );
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...preview.env,
    NODE_ENV: 'development',
    ...(dataDir ? { ARSENAL_DATA_DIR: dataDir } : {}),
  };

  const builds = APPS.map(() => waitForBuild(180_000));
  for (const [index, app] of APPS.entries()) {
    const appDir = path.join(repoRoot, 'apps', app);
    if (app === 'outfitter') {
      const copy = spawn(process.execPath, ['scripts/copy-tesseract.ts'], {
        cwd: appDir,
        stdio: 'inherit',
      });
      const code = await new Promise<number>((resolve) => {
        copy.on('exit', (exitCode) => resolve(exitCode ?? 1));
      });
      if (code !== 0) process.exit(code);
    }
    const ready = builds[index];
    if (!ready) throw new Error(`Missing build wait for ${app}`);
    start(
      `${app} client`,
      [viteBin(appDir), 'build', '--watch', '--mode', 'development'],
      appDir,
      env,
      ready.done,
    );
  }

  await Promise.all(builds.map((build) => build.promise));

  const watchPaths = APPS.map((app) => path.join(repoRoot, 'apps', app, 'server'));
  console.log(`[dev-host] http://codex.localhost:3106`);
  for (const origin of preview.origins) console.log(`[dev-host] preview ${origin}`);
  console.log(`[dev-host] data ${dataDir || path.join(arsenalRoot, 'data')}`);
  start(
    'server',
    [
      '--watch',
      '--conditions=development',
      ...watchPaths.flatMap((watchPath) => ['--watch-path', watchPath]),
      'server/index.ts',
    ],
    arsenalRoot,
    env,
  );
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error: unknown) => {
    console.error(`[dev-host] ${error instanceof Error ? error.message : String(error)}`);
    shutdown(1);
  });
}

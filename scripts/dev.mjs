import { spawn } from 'node:child_process';
import path from 'node:path';

const projectRoot = process.cwd();

const vitePort = process.env.VITE_DEV_PORT?.trim() || '5173';

const devEnv = {
  ...process.env,
  NODE_ENV: 'development',
  SECURE_COOKIES: '0',
  BASE_DOMAIN: process.env.BASE_DOMAIN?.trim() || 'example.com',
};

const children = [];
let shuttingDown = false;
const SHUTDOWN_DEADLINE_MS = 5_000;

function tryKill(child, signal) {
  if (child.exitCode !== null || child.signalCode) return;
  try {
    child.kill(signal);
  } catch {}
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  const alive = children.filter((child) => child.exitCode === null && !child.signalCode);
  for (const child of alive) {
    tryKill(child, 'SIGTERM');
  }

  if (alive.length === 0) {
    process.exit(code);
    return;
  }

  let remaining = alive.length;
  const forceTimer = setTimeout(() => {
    for (const child of alive) {
      tryKill(child, 'SIGKILL');
    }
  }, SHUTDOWN_DEADLINE_MS);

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

function start(label, args) {
  const child = spawn(process.execPath, args, {
    stdio: 'inherit',
    cwd: projectRoot,
    env: devEnv,
  });

  child.on('exit', (code) => {
    if (shuttingDown) return;
    console.error(`\n[dev] ${label} exited with code ${code ?? 1}`);
    shutdown(code ?? 1);
  });

  children.push(child);
  return child;
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

const viteCli = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
const apiPort = process.env.PORT?.trim() || '3000';

console.log(`[dev] API server: http://127.0.0.1:${apiPort}`);
console.log(`[dev] Vite client: http://127.0.0.1:${vitePort}`);
console.log('[dev] Press Ctrl+C to stop both processes.\n');

start('server', ['--watch', 'server/index.ts']);
start('client', [viteCli, '--host', '127.0.0.1', '--port', vitePort]);

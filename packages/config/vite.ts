import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const sharedPublicDir = fileURLToPath(new URL('../ui/public/', import.meta.url));
const sharedPublicFiles = ['theme-init.js', 'favicon.svg', 'favicon.png'];

function contentType(name: string): string {
  if (name.endsWith('.svg')) return 'image/svg+xml';
  if (name.endsWith('.png')) return 'image/png';
  return 'text/javascript; charset=utf-8';
}

function sharedPublicPlugin(): Plugin {
  return {
    name: 'dal-shared-public',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split('?')[0]?.replace(/^\//, '') ?? '';
        if (!sharedPublicFiles.includes(name)) {
          next();
          return;
        }
        const file = path.join(sharedPublicDir, name);
        if (!fs.existsSync(file)) {
          next();
          return;
        }
        res.setHeader('Content-Type', contentType(name));
        fs.createReadStream(file).pipe(res);
      });
    },
    generateBundle() {
      for (const name of sharedPublicFiles) {
        this.emitFile({
          type: 'asset',
          fileName: name,
          source: fs.readFileSync(path.join(sharedPublicDir, name)),
        });
      }
    },
  };
}

/** Parses a plaintext dotenv file (KEY=VALUE, quotes, `#` comments, optional `export`). */
export function parseEnvText(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const key = match[1] as string;
    let value = (match[2] as string).trim();
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.lastIndexOf(quote) > 0) {
      value = value.slice(1, value.lastIndexOf(quote));
    } else {
      value = value.replace(/\s+#.*$/, '').trim();
    }
    out[key] = value;
  }
  return out;
}

/**
 * Reads the plaintext layers `.env.config.<env>` and `.env.config` from each directory (first directory
 * first; inside a directory the per-environment file wins). Vite only knows `.env`, `.env.<mode>` and
 * `.env.local`, so these files are read here instead of through `loadEnv`.
 */
export function readConfigEnv(
  dirs: string[],
  envName: 'production' | 'development',
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const dir of dirs) {
    for (const name of [`.env.config.${envName}`, '.env.config']) {
      const file = path.join(dir, name);
      if (!fs.existsSync(file)) continue;
      for (const [key, value] of Object.entries(parseEnvText(fs.readFileSync(file, 'utf8')))) {
        if (!(key in out)) out[key] = value;
      }
    }
  }
  return out;
}

export interface AppViteOptions {
  rootDir: string;
  devApiTarget?: string;
  devPort?: number;
  proxyPaths?: string[];
  watchIgnored?: string[];
  alias?: Record<string, string>;
  defines?: Record<string, string>;
  /**
   * Directory (relative to `rootDir`) whose `.env.config*` files are used as a fallback after the app's own,
   * for build values that depend on the Clerk instance and the environment. The sub-apps pass `../arsenal`.
   */
  hostEnvDir?: string;
}

export function defineAppVite(options: AppViteOptions) {
  return defineConfig(({ mode }) => {
    const envName = mode === 'production' ? 'production' : 'development';
    const configDirs = [
      process.cwd(),
      ...(options.hostEnvDir ? [path.resolve(options.rootDir, options.hostEnvDir)] : []),
    ];
    const configEnv = readConfigEnv(configDirs, envName);
    const env = { ...configEnv, ...loadEnv(mode, process.cwd(), '') };
    const plain = (value: string | undefined) => {
      const trimmed = value?.trim() ?? '';
      return trimmed.startsWith('encrypted:') ? '' : trimmed;
    };
    const read = (key: string, fallback: string) => {
      const bare = key.startsWith('VITE_') ? key.slice('VITE_'.length) : '';
      return (
        plain(process.env[key]) ||
        (bare ? plain(process.env[bare]) : '') ||
        plain(env[key]) ||
        (bare ? plain(env[bare]) : '') ||
        fallback
      );
    };
    const defines: Record<string, string> = {
      'import.meta.env.VITE_APP_VERSION': JSON.stringify(process.env.APP_VERSION ?? '0.0.0-dev'),
    };
    // PR builds run without dotenvx, so Vite would otherwise inline the ciphertext.
    for (const [key, value] of Object.entries(env)) {
      if (key.startsWith('VITE_') && value.trim().startsWith('encrypted:')) {
        defines[`import.meta.env.${key}`] = '""';
      }
    }
    // Every VITE_* name in the plaintext config files is exposed to the client, like Vite would for `.env.production`.
    for (const key of Object.keys(configEnv)) {
      if (!key.startsWith('VITE_') || key === 'VITE_APP_VERSION') continue;
      defines[`import.meta.env.${key}`] = JSON.stringify(
        plain(process.env[key]) || plain(configEnv[key]),
      );
    }
    for (const [key, fallback] of Object.entries(options.defines ?? {})) {
      defines[`import.meta.env.${key}`] = JSON.stringify(read(key, fallback));
    }

    const alias: Record<string, string> = {
      '@': path.resolve(options.rootDir, 'client'),
    };
    for (const [key, value] of Object.entries(options.alias ?? {})) {
      alias[key] = path.resolve(options.rootDir, value);
    }

    const fromEnv = read('VITE_DEV_API_TARGET', options.devApiTarget ?? '');
    const port = process.env.PORT?.trim();
    const devApiTarget =
      fromEnv || (options.proxyPaths?.length && port ? `http://127.0.0.1:${port}` : '');
    const fallbackPort = options.devPort ?? 5173;
    const devPort = Number.parseInt(read('VITE_DEV_PORT', String(fallbackPort)), 10);
    const proxyPaths = options.proxyPaths ?? (devApiTarget ? ['/api'] : []);
    const proxy = Object.fromEntries(
      proxyPaths.map((proxyPath) => [proxyPath, { target: devApiTarget, changeOrigin: true }]),
    );
    const hasServer = Boolean(devApiTarget || options.devPort);

    return {
      base: '/',
      plugins: [react(), tailwindcss(), sharedPublicPlugin()],
      define: defines,
      resolve: { alias },
      build: {
        outDir: 'dist/client',
        emptyOutDir: true,
      },
      ...(hasServer
        ? {
            server: {
              port: Number.isFinite(devPort) && devPort > 0 ? devPort : fallbackPort,
              ...(options.watchIgnored ? { watch: { ignored: options.watchIgnored } } : {}),
              ...(Object.keys(proxy).length > 0 ? { proxy } : {}),
            },
          }
        : {}),
    };
  });
}

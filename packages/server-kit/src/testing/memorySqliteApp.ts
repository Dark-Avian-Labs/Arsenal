import express, { type Express, type RequestHandler } from 'express';

import { openMemorySqlite, type SqliteDatabase } from '../db/sqlite.ts';
import type { TestAuth } from './testAuth.ts';

export type TestRoutes = Record<string, RequestHandler>;

export type TestRouteAppOptions = {
  /** Mounted first, so every route sees the test session. */
  auth?: TestAuth;
  /** Mount path to router or handler, mounted in order after 'express.json()'. */
  routes: TestRoutes;
  /** Copied onto 'app.locals', e.g. '{ appId: "codex" }' for 'requireAdmin'. */
  locals?: Record<string, unknown>;
};

/** An Express app with JSON parsing, the test session, and the given routers. */
export function testRouteApp({ auth, routes, locals }: TestRouteAppOptions): Express {
  const app = express();
  if (locals) Object.assign(app.locals, locals);
  if (auth) app.use(auth.middleware);
  app.use(express.json());
  for (const [mountPath, router] of Object.entries(routes)) {
    app.use(mountPath, router);
  }
  return app;
}

export type MemorySqliteAppOptions = TestRouteAppOptions & {
  /** Creates tables and seed rows on the fresh in-memory database. */
  schema?: (db: SqliteDatabase) => void;
};

export type MemorySqliteApp = {
  app: Express;
  db: SqliteDatabase;
  close(): void;
};

/**
 * A fresh in-memory SQLite database plus a route app. Point the app's DB getter at 'db'
 * (usually through a 'vi.mock' of its connection module) and call 'close()' in 'afterEach'.
 */
export function memorySqliteApp({
  schema,
  ...appOptions
}: MemorySqliteAppOptions): MemorySqliteApp {
  const db = openMemorySqlite();
  schema?.(db);
  return {
    app: testRouteApp(appOptions),
    db,
    close: () => db.close(),
  };
}

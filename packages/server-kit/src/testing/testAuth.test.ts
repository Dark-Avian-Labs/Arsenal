import { clerkMiddleware, getAuth } from '@clerk/express';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SqliteDatabase } from '../db/sqlite.ts';
import { appRoleClaims, memorySqliteApp, stubClerkTestEnv, withServer, withTestAuth } from './index.ts';

describe('withTestAuth', () => {
  beforeEach(() => {
    stubClerkTestEnv();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('feeds the real @clerk/express getAuth, and the real clerkMiddleware leaves it alone', async () => {
    const auth = withTestAuth();
    const app = express();
    app.use(auth.middleware);
    app.use(clerkMiddleware());
    app.get('/whoami', (req, res) => {
      const { userId, sessionClaims } = getAuth(req);
      res.json({ userId, sessionClaims });
    });

    await withServer(app, async (baseUrl) => {
      await expect((await fetch(baseUrl + '/whoami')).json()).resolves.toEqual({
        userId: null,
        sessionClaims: null,
      });

      auth.asAdmin('codex', 'user_a');
      await expect((await fetch(baseUrl + '/whoami')).json()).resolves.toEqual({
        userId: 'user_a',
        sessionClaims: appRoleClaims('codex', 'admin'),
      });

      auth.asUser('user_b');
      await expect((await fetch(baseUrl + '/whoami')).json()).resolves.toEqual({
        userId: 'user_b',
        sessionClaims: null,
      });
    });
  });
});

describe('memorySqliteApp', () => {
  it('opens a seeded in-memory database and mounts routes behind the test session', async () => {
    const auth = withTestAuth({ userId: 'user_a' });
    const router = express.Router();
    let db: SqliteDatabase | null = null;
    router.post('/', (req, res) => {
      const { userId } = getAuth(req);
      db!.prepare('INSERT INTO notes (owner, body) VALUES (?, ?)').run(userId, (req.body as { body: string }).body);
      res.json(db!.prepare('SELECT owner, body FROM notes').all());
    });
    const harness = memorySqliteApp({
      auth,
      routes: { '/api/notes': router },
      schema: (fresh) => fresh.exec('CREATE TABLE notes (owner TEXT NOT NULL, body TEXT NOT NULL)'),
    });
    db = harness.db;

    try {
      await withServer(harness.app, async (baseUrl) => {
        const res = await fetch(baseUrl + '/api/notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body: 'hello' }),
        });
        await expect(res.json()).resolves.toEqual([{ owner: 'user_a', body: 'hello' }]);
      });
    } finally {
      harness.close();
    }
  });
});

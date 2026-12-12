import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stubClerkTestEnv, withTestAuth } from '../testing/index.ts';
import { createAuthMeRouter, mountAuthRedirects, SIGN_IN_REDIRECT_PATHS } from './authRoutes.ts';

const auth = withTestAuth();

function app(router = createAuthMeRouter()) {
  const server = express();
  server.locals.appId = 'armory';
  server.use(auth.middleware);
  server.use('/api/auth', router);
  return server;
}

beforeEach(() => {
  stubClerkTestEnv();
  auth.signOut();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('createAuthMeRouter', () => {
  it('returns 401 signed out and the session with isAdmin for app.locals.appId', async () => {
    const server = app();
    const signedOut = await request(server).get('/api/auth/me');
    expect(signedOut.status).toBe(401);
    expect(signedOut.body).toEqual({ error: 'Unauthorized' });

    auth.asUser('user_1', 'armory');
    expect((await request(server).get('/api/auth/me')).body).toEqual({
      authenticated: true,
      userId: 'user_1',
      isAdmin: false,
    });

    auth.asAdmin('armory', 'user_1');
    expect((await request(server).get('/api/auth/me')).body).toEqual({
      authenticated: true,
      userId: 'user_1',
      isAdmin: true,
    });

    auth.asAdmin('codex', 'user_1');
    expect((await request(server).get('/api/auth/me')).body.isAdmin).toBe(false);
  });

  it('awaits extend, merges its fields, and forwards its errors', async () => {
    const seen: string[] = [];
    let fail = false;
    const server = app(
      createAuthMeRouter({
        async extend(_req, state) {
          seen.push(state.userId);
          if (fail) throw new Error('sync failed');
          return { app: 'armory', apps: ['a'] };
        },
      }),
    );
    server.use((_err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      res.status(500).json({ error: 'boom' });
    });

    expect((await request(server).get('/api/auth/me')).status).toBe(401);
    expect(seen).toEqual([]);

    auth.asUser('user_2');
    expect((await request(server).get('/api/auth/me')).body).toEqual({
      authenticated: true,
      userId: 'user_2',
      isAdmin: false,
      app: 'armory',
      apps: ['a'],
    });
    expect(seen).toEqual(['user_2']);

    fail = true;
    expect((await request(server).get('/api/auth/me')).status).toBe(500);
  });

  it('keeps the base payload when extend returns nothing', async () => {
    const server = app(createAuthMeRouter({ extend: () => undefined }));
    auth.asUser('user_3');
    expect((await request(server).get('/api/auth/me')).body).toEqual({
      authenticated: true,
      userId: 'user_3',
      isAdmin: false,
    });
  });
});

describe('mountAuthRedirects', () => {
  it('always redirects /legal and /auth/legal; sign-in aliases only when enabled', async () => {
    const plain = express();
    mountAuthRedirects(plain, { legalPageUrl: 'https://example.com/legal' });
    for (const legalPath of ['/legal', '/auth/legal']) {
      const res = await request(plain).get(legalPath);
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('https://example.com/legal');
    }
    expect((await request(plain).get('/login')).status).toBe(404);

    const withSignIn = express();
    mountAuthRedirects(withSignIn, {
      legalPageUrl: 'https://example.com/legal',
      signInRedirects: true,
    });
    for (const aliasPath of SIGN_IN_REDIRECT_PATHS) {
      const res = await request(withSignIn).get(aliasPath);
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('/sign-in');
    }

    const custom = express();
    mountAuthRedirects(custom, {
      legalPageUrl: 'https://example.com/legal',
      signInRedirects: true,
      signInPath: '/welcome',
    });
    expect((await request(custom).get('/login')).headers.location).toBe('/welcome');
  });
});

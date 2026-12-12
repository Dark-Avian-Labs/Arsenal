import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { appRoleClaims, stubClerkTestEnv, withServer, withTestAuth, type TestIdentity } from '../testing/index.ts';
import {
  getClerkAuthState,
  getClerkUserId,
  isClerkConfigured,
  rejectCrossSiteWrites,
  requireAdmin,
  requireAuthApi,
  requireUserId,
  UnauthorizedRequestError,
} from './middleware.ts';

const auth = withTestAuth();

function app(locals: { appId?: string } = { appId: 'armory' }) {
  const server = express();
  Object.assign(server.locals, locals);
  server.use(auth.middleware);
  server.use(rejectCrossSiteWrites);
  server.get('/read', requireAuthApi, (_req, res) => {
    res.json({ ok: true });
  });
  server.get('/admin', requireAdmin, (_req, res) => {
    res.json({ admin: true });
  });
  server.get('/state', (req, res) => {
    res.json(getClerkAuthState(req));
  });
  server.post('/write', requireAuthApi, (_req, res) => {
    res.json({ ok: true });
  });
  server.post('/write-unguarded', (_req, res) => {
    res.json({ ok: true });
  });
  return server;
}

beforeEach(() => {
  stubClerkTestEnv();
  auth.signOut();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('isClerkConfigured', () => {
  it('returns false when both keys are empty', () => {
    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', '');
    vi.stubEnv('CLERK_SECRET_KEY', '');
    expect(isClerkConfigured()).toBe(false);
  });

  it('rejects bare prefixes, placeholders, and half-configured keys', () => {
    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', 'pk_test_');
    vi.stubEnv('CLERK_SECRET_KEY', 'sk_test_abc');
    expect(() => isClerkConfigured()).toThrow(/FATAL/);

    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', 'pk_live_abc');
    vi.stubEnv('CLERK_SECRET_KEY', 'sk_live_');
    expect(() => isClerkConfigured()).toThrow(/FATAL/);

    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', 'pk_test_placeholder');
    vi.stubEnv('CLERK_SECRET_KEY', 'sk_test_abc');
    expect(() => isClerkConfigured()).toThrow(/FATAL/);

    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', 'pk_test_abc');
    vi.stubEnv('CLERK_SECRET_KEY', '');
    expect(() => isClerkConfigured()).toThrow(/FATAL/);
  });
});

describe('getClerkAuthState', () => {
  type Case = {
    name: string;
    identity: TestIdentity | null;
    appId?: string;
    envAppId?: string;
    clerkConfigured?: boolean;
    expected: { authenticated: boolean; userId: string | null; isAdmin: boolean };
  };

  const signedOut = { authenticated: false, userId: null, isAdmin: false };
  const user = { authenticated: true, userId: 'user_1', isAdmin: false };
  const admin = { authenticated: true, userId: 'user_1', isAdmin: true };

  const cases: Case[] = [
    { name: 'signed out', identity: null, expected: signedOut },
    {
      name: 'Clerk unconfigured ignores a session',
      identity: { userId: 'user_1', sessionClaims: appRoleClaims('armory', 'admin') },
      clerkConfigured: false,
      expected: signedOut,
    },
    { name: 'signed in without app metadata', identity: { userId: 'user_1' }, expected: user },
    {
      name: 'user role for this app',
      identity: { userId: 'user_1', sessionClaims: appRoleClaims('armory', 'user') },
      expected: user,
    },
    {
      name: 'admin of another app',
      identity: { userId: 'user_1', sessionClaims: appRoleClaims('codex', 'admin') },
      expected: user,
    },
    {
      name: 'admin of this app',
      identity: { userId: 'user_1', sessionClaims: appRoleClaims('armory', 'admin') },
      expected: admin,
    },
    {
      name: 'admin app key matches case-insensitively',
      identity: { userId: 'user_1', sessionClaims: appRoleClaims('Armory', 'admin') },
      expected: admin,
    },
    {
      name: 'admin role read from public_metadata',
      identity: { userId: 'user_1', sessionClaims: { public_metadata: { apps: { armory: 'admin' } } } },
      expected: admin,
    },
    {
      name: 'admin role read from publicMetadata',
      identity: { userId: 'user_1', sessionClaims: { publicMetadata: { apps: { armory: 'admin' } } } },
      expected: admin,
    },
    {
      name: 'non-string roles are ignored',
      identity: { userId: 'user_1', sessionClaims: { metadata: { apps: { armory: true } } } },
      expected: user,
    },
    {
      name: 'falls back to APP_ID when app.locals.appId is unset',
      identity: { userId: 'user_1', sessionClaims: appRoleClaims('codex', 'admin') },
      appId: '',
      envAppId: 'codex',
      expected: admin,
    },
    {
      name: 'no app id means no admin',
      identity: { userId: 'user_1', sessionClaims: appRoleClaims('armory', 'admin') },
      appId: '',
      envAppId: '',
      expected: user,
    },
  ];

  it.each(cases)('$name', async ({ identity, appId = 'armory', envAppId, clerkConfigured = true, expected }) => {
    if (!clerkConfigured) {
      vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', '');
      vi.stubEnv('CLERK_SECRET_KEY', '');
    }
    if (envAppId !== undefined) vi.stubEnv('APP_ID', envAppId);
    if (identity) auth.signIn(identity.userId, identity.sessionClaims);
    await withServer(app(appId ? { appId } : {}), async (baseUrl) => {
      await expect((await fetch(baseUrl + '/state')).json()).resolves.toEqual(expected);
    });
  });
});

describe('auth and write middleware', () => {
  it('rejects cookie-only writes and cross-site writes, and allows bearer writes and signed-in reads', async () => {
    auth.signIn('user_1');
    await withServer(app(), async (baseUrl) => {
      expect((await fetch(baseUrl + '/write-unguarded', { method: 'POST' })).status).toBe(401);
      expect((await fetch(baseUrl + '/read')).status).toBe(200);

      const cookiePost = await fetch(baseUrl + '/write', { method: 'POST' });
      expect(cookiePost.status).toBe(401);
      await expect(cookiePost.json()).resolves.toEqual({
        error: 'Bearer token required for write requests',
      });

      const bearerPost = await fetch(baseUrl + '/write', {
        method: 'POST',
        headers: { Authorization: 'Bearer test-token' },
      });
      expect(bearerPost.status).toBe(200);

      const crossSite = await fetch(baseUrl + '/write', {
        method: 'POST',
        headers: { 'Sec-Fetch-Site': 'cross-site', Authorization: 'Bearer test-token' },
      });
      expect(crossSite.status).toBe(403);
      await expect(crossSite.json()).resolves.toEqual({ error: 'Cross-site request rejected' });
    });
  });

  it('enforces requireAuthApi 401 and requireAdmin 401/403/200 using app.locals.appId', async () => {
    await withServer(app(), async (baseUrl) => {
      expect((await fetch(baseUrl + '/read')).status).toBe(401);
      expect((await fetch(baseUrl + '/admin')).status).toBe(401);

      auth.asUser('user_1', 'armory');
      expect((await fetch(baseUrl + '/read')).status).toBe(200);
      const forbidden = await fetch(baseUrl + '/admin');
      expect(forbidden.status).toBe(403);
      await expect(forbidden.json()).resolves.toEqual({ error: 'Admin access required' });

      auth.asAdmin('codex', 'user_1');
      expect((await fetch(baseUrl + '/admin')).status).toBe(403);

      auth.asAdmin('armory', 'user_1');
      expect((await fetch(baseUrl + '/admin')).status).toBe(200);
    });
  });
});

describe('getClerkUserId and requireUserId', () => {
  function userApp() {
    const server = express();
    server.use(auth.middleware);
    server.get('/id', (req, res) => {
      res.json({ userId: getClerkUserId(req) });
    });
    server.get('/required', (req, res) => {
      res.json({ userId: requireUserId(req) });
    });
    server.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      const status = (err as { status?: number }).status ?? 500;
      res.status(status).json({ name: (err as Error).name, isUnauthorized: err instanceof UnauthorizedRequestError });
    });
    return server;
  }

  it('reads the session user and throws a 401 UnauthorizedRequestError when signed out', async () => {
    await withServer(userApp(), async (baseUrl) => {
      await expect((await fetch(`${baseUrl}/id`)).json()).resolves.toEqual({ userId: null });
      const signedOut = await fetch(`${baseUrl}/required`);
      expect(signedOut.status).toBe(401);
      await expect(signedOut.json()).resolves.toEqual({
        name: 'UnauthorizedRequestError',
        isUnauthorized: true,
      });

      auth.asUser('user_9');
      await expect((await fetch(`${baseUrl}/id`)).json()).resolves.toEqual({ userId: 'user_9' });
      await expect((await fetch(`${baseUrl}/required`)).json()).resolves.toEqual({
        userId: 'user_9',
      });
    });
  });

  it('returns null without touching Clerk when Clerk is not configured', async () => {
    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', '');
    vi.stubEnv('CLERK_SECRET_KEY', '');
    auth.asUser('user_9');
    await withServer(userApp(), async (baseUrl) => {
      await expect((await fetch(`${baseUrl}/id`)).json()).resolves.toEqual({ userId: null });
      expect((await fetch(`${baseUrl}/required`)).status).toBe(401);
    });
  });
});

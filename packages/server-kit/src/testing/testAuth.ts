import type { RequestHandler } from 'express';
import { vi } from 'vitest';

/**
 * Test-only Clerk session injection.
 *
 * '@clerk/express' marks the 'req.auth' function that 'clerkMiddleware()' installs with
 * 'Symbol.for("@clerk/express.auth")'. The real 'getAuth()' reads that branded function, and the
 * real 'clerkMiddleware()' skips requests that already carry it. Installing the same shape lets
 * route tests run the real 'getAuth', 'getClerkAuthState', 'requireAuthApi', 'requireAdmin' and
 * 'isAppAdmin' code instead of 'vi.mock("@clerk/express")' stubs. 'testAuth.test.ts' fails if a
 * Clerk upgrade changes that contract.
 */
const CLERK_AUTH_BRAND = Symbol.for('@clerk/express.auth');

export const TEST_CLERK_PUBLISHABLE_KEY = 'pk_test_arsenalunit';
export const TEST_CLERK_SECRET_KEY = 'sk_test_arsenalunit';

/** Makes 'isClerkConfigured()' true with fake test keys. Undo with 'vi.unstubAllEnvs()'. */
export function stubClerkTestEnv(): void {
  vi.stubEnv('CLERK_PUBLISHABLE_KEY', TEST_CLERK_PUBLISHABLE_KEY);
  vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', TEST_CLERK_PUBLISHABLE_KEY);
  vi.stubEnv('CLERK_SECRET_KEY', TEST_CLERK_SECRET_KEY);
}

export type TestSessionClaims = Record<string, unknown>;

export type TestIdentity = {
  userId: string;
  sessionClaims?: TestSessionClaims;
};

export type TestAuth = {
  /** Mount before any router (and before 'clerkMiddleware()') in the test app. */
  readonly middleware: RequestHandler;
  /** The identity the next request is signed in as, or null when signed out. */
  readonly identity: TestIdentity | null;
  signOut(): void;
  /** Signs in with raw session claims, for claims such as 'email'. */
  signIn(userId: string, sessionClaims?: TestSessionClaims): void;
  /** Signs in with a non-admin app role. Without 'appId' the session has no app metadata. */
  asUser(userId: string, appId?: string): void;
  /** Signs in as an admin of 'appId' through the same metadata Clerk puts in session claims. */
  asAdmin(appId: string, userId?: string): void;
};

/** Session claims that make 'isAppAdmin(metadata, appId)' true or false. */
export function appRoleClaims(appId: string, role: 'admin' | 'user'): TestSessionClaims {
  return { metadata: { apps: { [appId]: role } } };
}

function sessionAuthObject(identity: TestIdentity | null) {
  const signedIn = identity !== null;
  return {
    tokenType: 'session_token',
    isAuthenticated: signedIn,
    userId: identity?.userId ?? null,
    sessionId: signedIn ? 'sess_test' : null,
    sessionStatus: signedIn ? 'active' : null,
    sessionClaims: identity?.sessionClaims ?? null,
    actor: null,
    orgId: null,
    orgRole: null,
    orgSlug: null,
    orgPermissions: null,
    factorVerificationAge: null,
    getToken: async () => (signedIn ? 'test-session-token' : null),
    has: () => false,
    debug: () => ({}),
  };
}

/**
 * Creates a switchable signed-out / signed-in Clerk session for route tests.
 * Starts signed out. Call 'stubClerkTestEnv()' in 'beforeEach' so the auth gates treat Clerk as
 * configured.
 */
export function withTestAuth(initial: TestIdentity | null = null): TestAuth {
  let identity: TestIdentity | null = initial;
  const middleware: RequestHandler = (req, _res, next) => {
    const snapshot = sessionAuthObject(identity);
    const handler = Object.assign(() => snapshot, { [CLERK_AUTH_BRAND]: true });
    (req as unknown as { auth: typeof handler }).auth = handler;
    next();
  };
  return {
    middleware,
    get identity() {
      return identity;
    },
    signOut() {
      identity = null;
    },
    signIn(userId, sessionClaims) {
      identity = { userId, sessionClaims };
    },
    asUser(userId, appId) {
      identity = { userId, sessionClaims: appId ? appRoleClaims(appId, 'user') : undefined };
    },
    asAdmin(appId, userId = 'user_admin') {
      identity = { userId, sessionClaims: appRoleClaims(appId, 'admin') };
    },
  };
}

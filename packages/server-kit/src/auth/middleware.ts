import { clerkMiddleware as clerkExpressMiddleware, getAuth } from '@clerk/express';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { isAppAdmin, metadataFromSessionClaims } from './clerk.ts';
import { getClerkAuthorizedParties } from './clerkAuthorizedParties.ts';

export { getAuth };

function isPlaceholderClerkKey(value: string): boolean {
  const lower = value.toLowerCase();
  return lower.includes('placeholder') || lower.includes('changeme') || lower.includes('your_key');
}

function hasClerkKeyPrefix(value: string, kind: 'pk' | 'sk'): boolean {
  const prefixes = [`${kind}_test_`, `${kind}_live_`] as const;
  return prefixes.some((prefix) => value.startsWith(prefix) && value.length > prefix.length);
}

export function isClerkConfigured(): boolean {
  const publishable = process.env.VITE_CLERK_PUBLISHABLE_KEY?.trim() ?? '';
  const secret = process.env.CLERK_SECRET_KEY?.trim() ?? '';
  if (!publishable && !secret) return false;
  if (
    isPlaceholderClerkKey(publishable) ||
    isPlaceholderClerkKey(secret) ||
    !hasClerkKeyPrefix(publishable, 'pk') ||
    !hasClerkKeyPrefix(secret, 'sk')
  ) {
    throw new Error(
      '[FATAL] Clerk keys look invalid or like placeholders. Use real pk_test_/pk_live_ and sk_test_/sk_live_ values, or leave both empty for unauthenticated local dev.',
    );
  }
  return true;
}

export function clerkMiddleware(): RequestHandler {
  if (!isClerkConfigured()) {
    return (_req, _res, next) => next();
  }
  // @clerk/express would otherwise read CLERK_PUBLISHABLE_KEY itself; the app only sets the VITE_ one.
  return clerkExpressMiddleware({
    publishableKey: process.env.VITE_CLERK_PUBLISHABLE_KEY?.trim(),
    secretKey: process.env.CLERK_SECRET_KEY?.trim(),
    authorizedParties: getClerkAuthorizedParties(),
  });
}

export type ClerkAuthState = {
  authenticated: boolean;
  userId: string | null;
  isAdmin: boolean;
};

export function getClerkAuthState(req: Request): ClerkAuthState {
  if (!isClerkConfigured()) {
    return { authenticated: false, userId: null, isAdmin: false };
  }
  const auth = getAuth(req);
  const userId = auth.userId ?? null;
  const metadata = metadataFromSessionClaims(auth.sessionClaims);
  const appId = (req.app?.locals.appId as string | undefined) || process.env.APP_ID?.trim();
  return {
    authenticated: Boolean(userId),
    userId,
    isAdmin: appId ? isAppAdmin(metadata, appId) : false,
  };
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function rejectCrossSiteWrites(req: Request, res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.headers['sec-fetch-site'] === 'cross-site') {
    res.status(403).json({ error: 'Cross-site request rejected' });
    return;
  }
  if (!(req.headers.authorization ?? '').startsWith('Bearer ')) {
    res.status(401).json({ error: 'Bearer token required for write requests' });
    return;
  }
  next();
}

/** The signed-in Clerk user id, or null when signed out or Clerk is not configured. */
export function getClerkUserId(req: Request): string | null {
  if (!isClerkConfigured()) return null;
  return getAuth(req).userId ?? null;
}

/** Thrown by 'requireUserId'; the app error handler turns its 'status' into a 401 response. */
export class UnauthorizedRequestError extends Error {
  readonly status = 401;

  constructor() {
    super('Unauthorized');
    this.name = 'UnauthorizedRequestError';
  }
}

/** The signed-in Clerk user id. Throws 'UnauthorizedRequestError' (401) when signed out. */
export function requireUserId(req: Request): string {
  const userId = getClerkUserId(req);
  if (!userId) throw new UnauthorizedRequestError();
  return userId;
}

export function requireAuthApi(req: Request, res: Response, next: NextFunction): void {
  const state = getClerkAuthState(req);
  if (!state.authenticated || !state.userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  next();
}

/** 401 when signed out, 403 unless the session is an admin of 'app.locals.appId'. */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const state = getClerkAuthState(req);
  if (!state.authenticated || !state.userId) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  if (!state.isAdmin) {
    res.status(403).json({ error: 'Admin access required' });
    return;
  }
  next();
}

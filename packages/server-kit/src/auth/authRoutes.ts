import { Router, type Express, type Request } from 'express';

import { getClerkAuthState, requireAuthApi, type ClerkAuthState } from './middleware.ts';

export type AuthenticatedClerkState = ClerkAuthState & { authenticated: true; userId: string };

export type AuthMeRouterOptions = {
  /**
   * Runs for signed-in requests before the response. Return extra fields to merge into the
   * `/me` payload, or nothing. Throwing (or rejecting) hands the error to Express.
   */
  extend?: (
    req: Request,
    state: AuthenticatedClerkState,
  ) => Record<string, unknown> | void | Promise<Record<string, unknown> | void>;
};

/**
 * Router for `GET /me`, mounted at `/api/auth`. Signed-out requests get 401 from
 * `requireAuthApi`; signed-in requests get `{ authenticated, userId, isAdmin, ...extend() }`,
 * with `isAdmin` read for `app.locals.appId`.
 */
export function createAuthMeRouter(options: AuthMeRouterOptions = {}): Router {
  const router = Router();
  router.get('/me', requireAuthApi, async (req, res, next) => {
    try {
      const state = getClerkAuthState(req) as AuthenticatedClerkState;
      const extra = (await options.extend?.(req, state)) ?? {};
      res.json({
        authenticated: true,
        userId: state.userId,
        isAdmin: state.isAdmin,
        ...extra,
      });
    } catch (err) {
      next(err);
    }
  });
  return router;
}

/** Legacy page paths that redirect to the client sign-in route. */
export const SIGN_IN_REDIRECT_PATHS = [
  '/login',
  '/auth/login',
  '/profile',
  '/auth/profile',
] as const;

export type AuthRedirectOptions = {
  legalPageUrl: string;
  /** Also redirect `SIGN_IN_REDIRECT_PATHS` to `signInPath`. */
  signInRedirects?: boolean;
  signInPath?: string;
};

/** Mounts `/legal` and `/auth/legal` (to the legal page) and, optionally, the sign-in aliases. */
export function mountAuthRedirects(app: Express, options: AuthRedirectOptions): void {
  for (const legalPath of ['/legal', '/auth/legal']) {
    app.get(legalPath, (_req, res) => {
      res.redirect(options.legalPageUrl);
    });
  }
  if (!options.signInRedirects) return;
  const signInPath = options.signInPath ?? '/sign-in';
  for (const aliasPath of SIGN_IN_REDIRECT_PATHS) {
    app.get(aliasPath, (_req, res) => {
      res.redirect(signInPath);
    });
  }
}

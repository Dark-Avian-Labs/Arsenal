import http from 'node:http';

import type { Express } from 'express';

export { clerkFrontendApiOrigin, isSignedInClerkConfigured } from './signedInClerk.ts';
export { mockResponse } from './mockResponse.ts';
export {
  appRoleClaims,
  stubClerkTestEnv,
  TEST_CLERK_PUBLISHABLE_KEY,
  TEST_CLERK_SECRET_KEY,
  withTestAuth,
  type TestAuth,
  type TestIdentity,
  type TestSessionClaims,
} from './testAuth.ts';
export {
  memorySqliteApp,
  testRouteApp,
  type MemorySqliteApp,
  type MemorySqliteAppOptions,
  type TestRouteAppOptions,
  type TestRoutes,
} from './memorySqliteApp.ts';

export async function withServer<T>(app: Express, fn: (baseUrl: string) => Promise<T>): Promise<T> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('no port');
  try {
    return await fn(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

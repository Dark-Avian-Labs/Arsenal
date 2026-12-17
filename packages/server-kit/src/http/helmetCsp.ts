import helmet from 'helmet';

const DEFAULT_CLERK_FAPI_ORIGIN = 'https://clerk.darkavianlabs.com';
const DAL_HOMEPAGE_ORIGIN = 'https://darkavianlabs.com';

export function getClerkFapiOrigin(): string {
  const fromEnv = process.env.CLERK_FAPI_URL?.trim() || process.env.VITE_CLERK_FAPI_URL?.trim();
  if (!fromEnv) return DEFAULT_CLERK_FAPI_ORIGIN;
  return fromEnv.replace(/\/+$/, '');
}

function getAppConnectSrc(clerkFapi = getClerkFapiOrigin()): string[] {
  return ["'self'", clerkFapi, 'https://*.protect.clerk.com:*', DAL_HOMEPAGE_ORIGIN];
}

export function createAppHelmet(options?: {
  hsts?: boolean;
  extraScriptSrc?: string[];
  extraConnectSrc?: string[];
}) {
  const clerkFapi = getClerkFapiOrigin();
  const defaults = helmet.contentSecurityPolicy.getDefaultDirectives();

  return helmet({
    hsts: options?.hsts === false ? false : undefined,
    contentSecurityPolicy: {
      directives: {
        ...defaults,
        'script-src': [
          "'self'",
          clerkFapi,
          'https://challenges.cloudflare.com',
          'https://*.protect.clerk.com',
          ...(options?.extraScriptSrc ?? []),
        ],
        'connect-src': [...getAppConnectSrc(clerkFapi), ...(options?.extraConnectSrc ?? [])],
        'img-src': [...(defaults['img-src'] ?? ["'self'"]), 'https://img.clerk.com'],
        'frame-src': ["'self'", 'https://challenges.cloudflare.com', 'https://*.protect.clerk.com'],
        'worker-src': ["'self'", 'blob:'],
        // Only Clerk's injected <style> tags still need this. Drop it if Clerk is ever replaced by a custom integration (DAL-CLI-01).
        'style-src': ["'self'", "'unsafe-inline'"],
      },
    },
  });
}

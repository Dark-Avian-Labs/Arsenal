/**
 * First-party preference cookies shared across the Dark Avian Labs subdomains
 * (`dal.theme.mode`, `dal.ui.style`, `dal.ui.acrylic`, `dal.locale`).
 */

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** Cookie domain shared by all apps, e.g. ".darkavianlabs.com" in production; empty = host-only. */
function sharedCookieDomain(hostname: string): string {
  const domain = (
    (import.meta.env.VITE_SHARED_THEME_COOKIE_DOMAIN as string | undefined) ?? ''
  ).trim();
  if (!domain) return '';
  // Browsers drop a cookie whose Domain does not cover the page, so fall back to host-only
  // (e.g. the dev host opened on *.localhost while the preview domain is configured).
  const bare = domain.replace(/^\./, '').toLowerCase();
  const host = hostname.toLowerCase();
  return host === bare || host.endsWith(`.${bare}`) ? domain : '';
}

/**
 * Reads a cookie value from `document.cookie` (or the given raw cookie header);
 * returns null when missing or outside a browser.
 */
export function readSharedCookie(name: string, cookieHeader?: string | null): string | null {
  let header = cookieHeader;
  if (header === undefined) {
    if (typeof document === 'undefined') return null;
    try {
      header = document.cookie;
    } catch {
      return null;
    }
  }
  if (header === null) return null;
  try {
    const raw = header
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`))
      ?.split('=')
      .slice(1)
      .join('=');
    return raw ?? null;
  } catch {
    return null;
  }
}

/** Writes a one-year preference cookie (Path=/; SameSite=Lax; Secure on HTTPS; shared Domain if configured). */
export function writeSharedCookie(name: string, value: string): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    const base = `${name}=${value}; Max-Age=${ONE_YEAR_SECONDS}; Path=/; SameSite=Lax${secure}`;
    const domain = sharedCookieDomain(window.location.hostname);
    document.cookie = domain ? `${base}; Domain=${domain}` : base;
  } catch {
    // Blocked cookies: the choice still applies for this page load and via localStorage.
  }
}

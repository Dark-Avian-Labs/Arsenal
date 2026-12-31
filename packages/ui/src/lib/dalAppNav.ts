export type DalAppNavEntry = {
  id: string;
  name: string;
  icon: string;
  href: string;
};

type PageLocation = {
  protocol: string;
  hostname: string;
  port: string;
};

const PUBLIC_DOMAIN = 'darkavianlabs.com';

/** The fleet. Sentinel is listed here and hidden unless the account is a Sentinel admin. */
const DAL_APPS = [
  { id: 'codex', name: 'Codex', icon: 'menu_book', subdomain: 'codex' },
  { id: 'armory', name: 'Armory', icon: 'shield', subdomain: 'armory' },
  { id: 'outfitter', name: 'Outfitter', icon: 'checkroom', subdomain: 'outfitter' },
  {
    id: 'budget-planner',
    name: 'BudgetPlanner',
    icon: 'account_balance_wallet',
    subdomain: 'budget',
  },
  { id: 'sentinel', name: 'Sentinel', icon: 'monitoring', subdomain: 'sentinel' },
] as const;

function canSwapHost(hostname: string): boolean {
  if (hostname.includes(':') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) return false;
  const labels = hostname.split('.');
  if (labels.some((label) => label.length === 0)) return false;
  return labels.length >= 3 || (labels.length === 2 && labels[1] === 'localhost');
}

export function dalAppHref(subdomain: string, page: PageLocation): string {
  if (!canSwapHost(page.hostname)) {
    return `https://${subdomain}.${PUBLIC_DOMAIN}`;
  }
  const labels = page.hostname.split('.');
  labels[0] = subdomain;
  const port = page.port ? `:${page.port}` : '';
  return `${page.protocol}//${labels.join('.')}${port}`;
}

export function dalAppNavEntries(page?: PageLocation): DalAppNavEntry[] {
  const here =
    page ??
    (typeof window === 'undefined'
      ? { protocol: 'https:', hostname: PUBLIC_DOMAIN, port: '' }
      : window.location);
  return DAL_APPS.map((app) => ({
    id: app.id,
    name: app.name,
    icon: app.icon,
    href: dalAppHref(app.subdomain, here),
  }));
}

function normalizeAppId(id: string): string {
  return id.trim().toLowerCase().replace(/-/g, '');
}

export function appIdsMatch(a: string, b: string): boolean {
  return normalizeAppId(a) === normalizeAppId(b);
}

export function isSentinelAdmin(publicMetadata: unknown): boolean {
  if (!publicMetadata || typeof publicMetadata !== 'object') return false;
  const apps = (publicMetadata as { apps?: unknown }).apps;
  if (!apps || typeof apps !== 'object') return false;
  for (const [key, value] of Object.entries(apps)) {
    if (key.toLowerCase() === 'sentinel' && value === 'admin') return true;
  }
  return false;
}

export function hiddenAppIds(metadata: unknown): string[] {
  if (!metadata || typeof metadata !== 'object' || !('arsenal' in metadata)) return [];
  const { arsenal } = metadata;
  if (!arsenal || typeof arsenal !== 'object' || !('hiddenApps' in arsenal)) return [];
  const ids = arsenal.hiddenApps;
  return Array.isArray(ids) ? DAL_APPS.map((app) => app.id).filter((id) => ids.includes(id)) : [];
}

export function visibleDalAppNavApps(
  apps: DalAppNavEntry[],
  showSentinel: boolean,
  hidden: string[] = [],
): DalAppNavEntry[] {
  return apps.filter(
    (app) => (showSentinel || !appIdsMatch(app.id, 'sentinel')) && !hidden.includes(app.id),
  );
}

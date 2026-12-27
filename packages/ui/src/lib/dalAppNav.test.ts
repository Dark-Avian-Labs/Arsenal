import { describe, expect, it } from 'vitest';

import {
  appIdsMatch,
  dalAppHref,
  dalAppNavEntries,
  hiddenAppIds,
  isSentinelAdmin,
  visibleDalAppNavApps,
} from './dalAppNav.js';

describe('dalAppHref', () => {
  it('swaps the subdomain and keeps the port on a local host', () => {
    expect(dalAppHref('armory', { protocol: 'http:', hostname: 'codex.localhost', port: '3106' })).toBe(
      'http://armory.localhost:3106',
    );
    expect(
      dalAppHref('budget', {
        protocol: 'https:',
        hostname: 'codex.darkavianlabs.com',
        port: '',
      }),
    ).toBe('https://budget.darkavianlabs.com');
  });

  it('uses the public domain when the current host has no app subdomain', () => {
    expect(dalAppHref('codex', { protocol: 'http:', hostname: '127.0.0.1', port: '3001' })).toBe(
      'https://codex.darkavianlabs.com',
    );
  });
});

describe('dalAppNavEntries', () => {
  it('lists the fleet, with Sentinel last', () => {
    const apps = dalAppNavEntries({ protocol: 'https:', hostname: 'codex.darkavianlabs.com', port: '' });
    expect(apps.map((app) => app.id)).toEqual(['codex', 'armory', 'outfitter', 'budget-planner', 'sentinel']);
    expect(apps.find((app) => app.id === 'sentinel')?.href).toBe('https://sentinel.darkavianlabs.com');
  });
});

describe('appIdsMatch', () => {
  it('ignores hyphens and case', () => {
    expect(appIdsMatch('budget-planner', 'budgetplanner')).toBe(true);
    expect(appIdsMatch('Codex', 'codex')).toBe(true);
    expect(appIdsMatch('armory', 'codex')).toBe(false);
  });
});

describe('visibleDalAppNavApps', () => {
  const apps = dalAppNavEntries({ protocol: 'https:', hostname: 'codex.darkavianlabs.com', port: '' });

  it('drops Sentinel unless the account is a Sentinel admin', () => {
    expect(isSentinelAdmin({ apps: { Sentinel: 'admin' } })).toBe(true);
    expect(isSentinelAdmin({ apps: { codex: 'admin' } })).toBe(false);
    expect(isSentinelAdmin(undefined)).toBe(false);
    expect(visibleDalAppNavApps(apps, false).map((app) => app.id)).toEqual([
      'codex',
      'armory',
      'outfitter',
      'budget-planner',
    ]);
    expect(visibleDalAppNavApps(apps, true)).toHaveLength(5);
  });

  it('only hides known apps and keeps Sentinel access independent of preferences', () => {
    const hidden = hiddenAppIds({ arsenal: { hiddenApps: ['armory', 'unknown', 1, 'armory'] } });
    expect(hidden).toEqual(['armory']);
    expect(visibleDalAppNavApps(apps, false, hidden).map((app) => app.id)).toEqual([
      'codex',
      'outfitter',
      'budget-planner',
    ]);
    expect(visibleDalAppNavApps(apps, true, ['sentinel'])).toEqual(visibleDalAppNavApps(apps, false));
    expect(hiddenAppIds({ arsenal: { hiddenApps: 'codex' } })).toEqual([]);
  });
});

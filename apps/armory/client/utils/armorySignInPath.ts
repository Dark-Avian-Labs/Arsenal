import { buildAuthPagePath } from '@dark-avian-labs/ui';

import { APP_PATHS } from '../app/paths';

const BUILDER_LIST_SEGMENTS = new Set([
  'builds',
  'my-builds',
  'favorites',
  'new',
  'loadouts',
  'users',
]);

export function isArmoryBuilderDraftPath(pathname: string): boolean {
  if (pathname.startsWith('/builder/new/')) return true;
  const parts = pathname.split('/').filter(Boolean);
  return parts.length === 2 && parts[0] === 'builder' && !BUILDER_LIST_SEGMENTS.has(parts[1] ?? '');
}

export function armorySignInPath(pathname: string, search = ''): string {
  if (!isArmoryBuilderDraftPath(pathname)) return APP_PATHS.signIn;
  return buildAuthPagePath(APP_PATHS.signIn, `${pathname}${search}`);
}

export function isArmoryAuthPath(pathname: string): boolean {
  return (
    pathname === APP_PATHS.signIn ||
    pathname.startsWith(`${APP_PATHS.signIn}/`) ||
    pathname === APP_PATHS.signUp ||
    pathname.startsWith(`${APP_PATHS.signUp}/`)
  );
}

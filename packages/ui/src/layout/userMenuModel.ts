/**
 * The single source of truth for what the shared user menu contains and in which order.
 * Every Arsenal app renders this list, so the menus cannot drift apart.
 */
export type UserMenuEntryId =
  | 'locale'
  | 'uiStyle'
  | 'extraSettings'
  | 'divider'
  | 'profile'
  | 'admin'
  | 'legal'
  | 'signIn'
  | 'signOut';

export interface UserMenuModelInput {
  /** Whether sign-in is available at all (Clerk configured). Without it only settings and Legal show. */
  authEnabled: boolean;
  signedIn: boolean;
  /** Signed in as an admin and the app has an admin page. */
  showAdmin: boolean;
  showLocaleSwitcher: boolean;
  /** The app contributes extra settings below the UI style selector. */
  hasExtraSettings: boolean;
}

/**
 * Order: Language, UI style, (app-specific settings), divider, Profile, Admin, Legal, Sign in/out.
 * Profile and Admin are only for signed-in users; Admin additionally needs the admin role.
 */
export function getUserMenuEntries(input: UserMenuModelInput): UserMenuEntryId[] {
  const entries: UserMenuEntryId[] = [];
  if (input.showLocaleSwitcher) entries.push('locale');
  entries.push('uiStyle');
  if (input.hasExtraSettings) entries.push('extraSettings');
  entries.push('divider');
  if (input.authEnabled && input.signedIn) {
    entries.push('profile');
    if (input.showAdmin) entries.push('admin');
  }
  entries.push('legal');
  if (input.authEnabled) entries.push(input.signedIn ? 'signOut' : 'signIn');
  return entries;
}

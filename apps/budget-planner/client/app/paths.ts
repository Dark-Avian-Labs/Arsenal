export const APP_PATHS = {
  home: '/',
  plan: '/plan/:planId',
  signIn: '/sign-in',
  signUp: '/sign-up',
  invite: '/invite/:token',
  legal: '/legal',
  admin: '/admin',
} as const;

export function planPath(planId: string): string {
  return `/plan/${planId}`;
}

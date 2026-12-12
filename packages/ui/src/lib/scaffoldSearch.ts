import { i18n } from '../i18n/instance';
import type { AppPaths } from '../shell/appShell';

export interface SearchItem {
  id: string;
  title: string;
  path: string;
  hint: string;
}

const DEFAULT_PATHS: AppPaths = {
  home: '/',
  signIn: '/sign-in',
  signUp: '/sign-up',
};

export function searchScaffoldPages(query: string, paths: AppPaths = DEFAULT_PATHS): SearchItem[] {
  const items: SearchItem[] = [
    {
      id: 'home',
      title: i18n.t('ui:search.pages.home'),
      path: paths.home,
      hint: i18n.t('ui:search.pages.homeHint'),
    },
    {
      id: 'sign-in',
      title: i18n.t('ui:search.pages.signIn'),
      path: paths.signIn,
      hint: i18n.t('ui:search.pages.signInHint'),
    },
    {
      id: 'sign-up',
      title: i18n.t('ui:search.pages.signUp'),
      path: paths.signUp,
      hint: i18n.t('ui:search.pages.signUpHint'),
    },
  ];
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  return items.filter((item) => {
    return (
      item.title.toLowerCase().includes(needle) ||
      item.hint.toLowerCase().includes(needle) ||
      item.path.toLowerCase().includes(needle)
    );
  });
}

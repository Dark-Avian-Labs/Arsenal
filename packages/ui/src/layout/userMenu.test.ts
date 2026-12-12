import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter } from 'react-router';
import { describe, expect, it } from 'vitest';

import { ThemeProvider } from '../theme/ThemeContext';
import { UserMenuContent, type UserMenuContentProps } from './UserMenuContent';
import { getUserMenuEntries, type UserMenuEntryId } from './userMenuModel';

const base = {
  authEnabled: true,
  signedIn: false,
  showAdmin: false,
  showLocaleSwitcher: true,
  hasExtraSettings: false,
};

describe('getUserMenuEntries', () => {
  it('orders the signed-out menu: language, UI style, divider, legal, sign in', () => {
    expect(getUserMenuEntries(base)).toEqual(['locale', 'uiStyle', 'divider', 'legal', 'signIn']);
  });

  it('orders the signed-in non-admin menu: no admin item', () => {
    expect(getUserMenuEntries({ ...base, signedIn: true })).toEqual([
      'locale',
      'uiStyle',
      'divider',
      'profile',
      'legal',
      'signOut',
    ]);
  });

  it('orders the signed-in admin menu with Admin between Profile and Legal', () => {
    expect(getUserMenuEntries({ ...base, signedIn: true, showAdmin: true })).toEqual([
      'locale',
      'uiStyle',
      'divider',
      'profile',
      'admin',
      'legal',
      'signOut',
    ]);
  });

  it('never shows Profile or Admin to signed-out users, even with the admin flag', () => {
    const entries = getUserMenuEntries({ ...base, showAdmin: true });
    expect(entries).not.toContain('profile');
    expect(entries).not.toContain('admin');
  });

  it('puts extra app settings right below the UI style, above the divider', () => {
    expect(getUserMenuEntries({ ...base, signedIn: true, hasExtraSettings: true })).toEqual([
      'locale',
      'uiStyle',
      'extraSettings',
      'divider',
      'profile',
      'legal',
      'signOut',
    ]);
    expect(getUserMenuEntries({ ...base, hasExtraSettings: true })).toEqual([
      'locale',
      'uiStyle',
      'extraSettings',
      'divider',
      'legal',
      'signIn',
    ]);
  });

  it('keeps settings and Legal when sign-in is not configured', () => {
    expect(getUserMenuEntries({ ...base, authEnabled: false, showAdmin: true })).toEqual([
      'locale',
      'uiStyle',
      'divider',
      'legal',
    ]);
  });

  it('can hide the language selector', () => {
    expect(getUserMenuEntries({ ...base, showLocaleSwitcher: false })[0]).toBe('uiStyle');
  });
});

const noop = () => {};

function render(props: Partial<UserMenuContentProps>): string {
  const content: ReactNode = createElement(
    StaticRouter,
    { location: '/' },
    createElement(
      ThemeProvider,
      null,
      createElement(UserMenuContent, {
        authEnabled: true,
        signedIn: false,
        isAdmin: false,
        adminPath: '/admin',
        signInPath: '/sign-in',
        legalHref: '/legal',
        onClose: noop,
        onOpenProfile: noop,
        onSignOut: noop,
        ...props,
      }),
    ),
  );
  return renderToStaticMarkup(content);
}

/** Position of each landmark in the rendered menu markup, in document order. */
function renderedOrder(html: string): UserMenuEntryId[] {
  const markers: Array<[UserMenuEntryId, string]> = [
    ['locale', 'id="locale-select'],
    ['uiStyle', 'id="ui-style-select'],
    ['extraSettings', 'data-testid="extra-setting"'],
    ['divider', 'role="separator"'],
    ['profile', '>Profile<'],
    ['admin', '>Admin<'],
    ['legal', '>Legal<'],
    ['signIn', '>Sign in<'],
    ['signOut', '>Sign out<'],
  ];
  return markers
    .map(([id, marker]) => [id, html.indexOf(marker)] as const)
    .filter(([, index]) => index >= 0)
    .sort((a, b) => a[1] - b[1])
    .map(([id]) => id);
}

describe('UserMenuContent', () => {
  const extra = createElement('div', { 'data-testid': 'extra-setting', role: 'menuitemcheckbox' });

  it('renders the signed-out menu in order', () => {
    expect(renderedOrder(render({}))).toEqual(['locale', 'uiStyle', 'divider', 'legal', 'signIn']);
  });

  it('renders the signed-in non-admin menu without Admin', () => {
    const html = render({ signedIn: true });
    expect(renderedOrder(html)).toEqual(['locale', 'uiStyle', 'divider', 'profile', 'legal', 'signOut']);
    expect(html).not.toContain('>Admin<');
  });

  it('renders the signed-in admin menu in order', () => {
    expect(renderedOrder(render({ signedIn: true, isAdmin: true }))).toEqual([
      'locale',
      'uiStyle',
      'divider',
      'profile',
      'admin',
      'legal',
      'signOut',
    ]);
  });

  it('hides Admin for admins when the app has no admin page', () => {
    expect(render({ signedIn: true, isAdmin: true, adminPath: undefined })).not.toContain('>Admin<');
  });

  it('renders extraSettings below the UI style and above the divider', () => {
    expect(renderedOrder(render({ signedIn: true, isAdmin: true, extraSettings: extra }))).toEqual([
      'locale',
      'uiStyle',
      'extraSettings',
      'divider',
      'profile',
      'admin',
      'legal',
      'signOut',
    ]);
    expect(renderedOrder(render({ extraSettings: extra }))).toEqual([
      'locale',
      'uiStyle',
      'extraSettings',
      'divider',
      'legal',
      'signIn',
    ]);
  });

  it('marks every action as a menuitem with a roving tabindex', () => {
    const html = render({ signedIn: true, isAdmin: true });
    expect(html.match(/role="menuitem"/g)).toHaveLength(4);
    expect(html.match(/role="menuitem" tabindex="-1"/g)).toHaveLength(4);
  });

  it('opens external legal links in a new tab safely', () => {
    const html = render({ legalHref: 'https://example.com/legal' });
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer"');
  });
});

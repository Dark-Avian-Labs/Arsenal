import { describe, expect, it } from 'vitest';

import themeInitSource from '../../public/theme-init.js?raw';
import { UI_STYLES } from './ThemeContext';

function runThemeInit(opts: { cookie?: string; storage?: Record<string, string> } = {}) {
  const classes = new Set<string>(['ui-plate']);
  const style: Record<string, string> = {};
  const storage = opts.storage ?? {};
  const mockDocument = {
    cookie: opts.cookie ?? '',
    documentElement: {
      style,
      classList: {
        add: (c: string) => classes.add(c),
        remove: (c: string) => classes.delete(c),
      },
    },
  };
  const mockLocalStorage = {
    getItem: (key: string) => storage[key] ?? null,
  };
  // oxlint-disable-next-line no-new-func
  const run = new Function('document', 'localStorage', themeInitSource) as (
    doc: typeof mockDocument,
    ls: typeof mockLocalStorage,
  ) => void;
  run(mockDocument, mockLocalStorage);
  return { classes: [...classes], colorScheme: style.colorScheme };
}

describe('theme-init.js', () => {
  it.each(UI_STYLES)('applies %s before React mounts, including on another app', (style) => {
    const local = runThemeInit({ storage: { 'dal.ui.style': style } });
    const shared = runThemeInit({
      cookie: `dal.ui.style=${style}; dal.theme.mode=light`,
      storage: { 'dal.ui.style': 'acrylic' },
    });
    expect(local.classes).toContain(`ui-${style}`);
    expect(shared.classes).toEqual([`ui-${style}`]);
  });

  it('defaults to dark + ui-dusk when nothing is stored', () => {
    const res = runThemeInit();
    expect(res.colorScheme).toBe('dark');
    expect(res.classes).toContain('dark');
    expect(res.classes).toContain('ui-dusk');
    expect(res.classes).not.toContain('ui-plate');
  });

  it('normalizes legacy UI styles to Dusk and honors cookie precedence over localStorage', () => {
    for (const legacy of ['ink', 'plate', 'folio', 'bronze', 'prism', 'shadow', 'clear']) {
      const res = runThemeInit({ cookie: `dal.ui.style=${legacy}; dal.theme.mode=light` });
      expect(res.colorScheme).toBe('light');
      expect(res.classes).not.toContain('dark');
      expect(res.classes).toContain('ui-dusk');
    }

    const acrylic = runThemeInit({
      cookie: 'dal.ui.style=acrylic',
      storage: { 'dal.ui.style': 'ink', 'dal.theme.mode': 'light' },
    });
    expect(acrylic.colorScheme).toBe('light');
    expect(acrylic.classes).toEqual(['ui-dusk', 'ui-acrylic']);
  });

  it.each(UI_STYLES)('keeps Acrylic independent of %s', (style) => {
    const local = runThemeInit({ storage: { 'dal.ui.style': style, 'dal.ui.acrylic': '1' } });
    expect(local.classes).toEqual(['dark', 'ui-' + style, 'ui-acrylic']);
    const shared = runThemeInit({
      cookie: 'dal.ui.style=' + style + '; dal.ui.acrylic=0',
      storage: { 'dal.ui.acrylic': '1' },
    });
    expect(shared.classes).toEqual(['dark', 'ui-' + style]);
  });
});

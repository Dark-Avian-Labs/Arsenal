import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { readSharedCookie, writeSharedCookie } from '../lib/sharedCookie';

export type ThemeMode = 'light' | 'dark';

export const UI_STYLES = ['dusk', 'spring', 'summer', 'autumn', 'winter'] as const;

export type UiStyle = (typeof UI_STYLES)[number];

export const UI_STYLE_LABELS: Record<UiStyle, string> = {
  dusk: 'Dusk',
  spring: 'Spring',
  summer: 'Summer',
  autumn: 'Autumn',
  winter: 'Winter',
};

const LEGACY_UI_STYLE_CLASSES = [
  'ui-ink',
  'ui-plate',
  'ui-folio',
  'ui-bronze',
  'ui-prism',
  'ui-shadow',
  'ui-clear',
] as const;

interface ThemeContextValue {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  acrylic: boolean;
  toggleAcrylic: () => void;
  uiStyle: UiStyle;
  setUiStyle: (style: UiStyle) => void;
  cycleUiStyle: () => void;
}

const SHARED_THEME_STORAGE_KEY = 'dal.theme.mode';
const THEME_COOKIE = 'dal.theme.mode';
const UI_STYLE_STORAGE_KEY = 'dal.ui.style';
const ACRYLIC_KEY = 'dal.ui.acrylic';

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function safeReadStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parseThemeCookie(): ThemeMode | null {
  const raw = readSharedCookie(THEME_COOKIE);
  if (raw === 'light' || raw === 'dark') return raw;
  return null;
}

function isUiStyle(raw: string): raw is UiStyle {
  return UI_STYLES.some((style) => style === raw);
}

function readStoredMode(keys: string[]): ThemeMode | null {
  for (const key of keys) {
    const stored = safeReadStorage(key);
    if (stored === 'light' || stored === 'dark') return stored;
  }
  return null;
}

function resolveInitialMode(appStorageKey: string, legacyKeys: string[]): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  const fromCookie = parseThemeCookie();
  if (fromCookie) return fromCookie;
  return readStoredMode([SHARED_THEME_STORAGE_KEY, ...legacyKeys, appStorageKey]) ?? 'dark';
}

function resolveAppearance(legacyKeys: string[]) {
  const saved = [
    readSharedCookie(UI_STYLE_STORAGE_KEY),
    readSharedCookie('bp.ui.style'),
    ...[UI_STYLE_STORAGE_KEY, ...legacyKeys].map(safeReadStorage),
  ].find(
    (value) =>
      value &&
      (isUiStyle(value) ||
        value === 'acrylic' ||
        LEGACY_UI_STYLE_CLASSES.some((name) => name === `ui-${value}`)),
  );
  const style = saved && isUiStyle(saved) ? saved : 'dusk';
  const acrylic =
    (readSharedCookie(ACRYLIC_KEY) ??
      safeReadStorage(ACRYLIC_KEY) ??
      (saved === 'acrylic' ? '1' : '0')) === '1';
  return { style, acrylic, migrate: saved === 'acrylic' || saved === 'ink' };
}

function writeThemeCookie(mode: ThemeMode): void {
  writeSharedCookie(THEME_COOKIE, mode);
}

export function ThemeProvider({
  children,
  appStorageKey = 'appbase.theme.mode',
  legacyKeys = [],
  legacyUiStyleKeys = [],
}: {
  children: ReactNode;
  appStorageKey?: string;
  legacyKeys?: string[];
  legacyUiStyleKeys?: string[];
}) {
  const hasMountedRef = useRef(false);
  const [mode, setMode] = useState<ThemeMode>(() => resolveInitialMode(appStorageKey, legacyKeys));
  const [initial] = useState(() => resolveAppearance(legacyUiStyleKeys));
  const [uiStyle, setUiStyle] = useState<UiStyle>(initial.style);
  const [acrylic, setAcrylic] = useState(initial.acrylic);

  useEffect(() => {
    const root = document.documentElement;
    root.style.colorScheme = mode === 'dark' ? 'dark' : 'light';
    root.classList.remove('dark');
    if (mode === 'dark') {
      root.classList.add('dark');
    }
    if (!hasMountedRef.current) {
      return;
    }
    try {
      writeThemeCookie(mode);
      window.localStorage.setItem(SHARED_THEME_STORAGE_KEY, mode);
      window.localStorage.setItem(appStorageKey, mode);
    } catch (error) {
      console.warn('Failed to persist theme mode to localStorage or cookie.', error);
    }
  }, [mode, appStorageKey]);

  useEffect(() => {
    const root = document.documentElement;
    for (const style of UI_STYLES) {
      root.classList.remove(`ui-${style}`);
    }
    for (const legacy of LEGACY_UI_STYLE_CLASSES) {
      root.classList.remove(legacy);
    }
    root.classList.add(`ui-${uiStyle}`);
    if (!hasMountedRef.current && !initial.migrate) {
      return;
    }
    try {
      writeSharedCookie(UI_STYLE_STORAGE_KEY, uiStyle);
      window.localStorage.setItem(UI_STYLE_STORAGE_KEY, uiStyle);
    } catch (error) {
      console.warn('Failed to persist UI style to localStorage or cookie.', error);
    }
  }, [uiStyle, initial.migrate]);

  useEffect(() => {
    document.documentElement.classList.toggle('ui-acrylic', acrylic);
    if (!hasMountedRef.current && !initial.migrate) return;
    const value = acrylic ? '1' : '0';
    writeSharedCookie(ACRYLIC_KEY, value);
    try {
      window.localStorage.setItem(ACRYLIC_KEY, value);
    } catch (error) {
      console.warn('Failed to persist Acrylic preference to localStorage.', error);
    }
  }, [acrylic, initial.migrate]);

  useEffect(() => {
    hasMountedRef.current = true;
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      setMode,
      toggleMode: () => setMode((prev) => (prev === 'dark' ? 'light' : 'dark')),
      acrylic,
      toggleAcrylic: () => setAcrylic((prev) => !prev),
      uiStyle,
      setUiStyle,
      cycleUiStyle: () =>
        setUiStyle((prev) => {
          const index = UI_STYLES.indexOf(prev);
          return UI_STYLES[(index + 1) % UI_STYLES.length] ?? 'dusk';
        }),
    }),
    [mode, uiStyle, acrylic],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}

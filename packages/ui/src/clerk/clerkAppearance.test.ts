import { dark } from '@clerk/ui/themes';
import { describe, expect, it } from 'vitest';

import type { ThemeMode } from '../theme/ThemeContext';
import {
  buildClerkAppearance,
  buildClerkProfileAppearance,
  clerkBaseTheme,
  clerkThemeVariables,
} from './clerkAppearance';

const MODES: ThemeMode[] = ['dark', 'light'];

describe('clerkThemeVariables', () => {
  it('uses a light neutral on dark and a dark neutral on light so badges keep their contrast', () => {
    expect(clerkThemeVariables('dark').colorNeutral).toBe('white');
    expect(clerkThemeVariables('light').colorNeutral).toBe('black');
  });

  it('uses the Core 3 variable names only', () => {
    for (const mode of MODES) {
      const keys = Object.keys(clerkThemeVariables(mode));
      for (const deprecated of ['colorText', 'colorTextSecondary', 'colorInputBackground']) {
        expect(keys).not.toContain(deprecated);
      }
      expect(keys).toEqual(expect.arrayContaining(['colorForeground', 'colorMutedForeground']));
    }
  });
});

describe('clerkBaseTheme', () => {
  it("uses Clerk's dark theme only in dark mode", () => {
    expect(clerkBaseTheme('dark')).toBe(dark);
    expect(clerkBaseTheme('light')).toBeUndefined();
  });
});

describe('buildClerkProfileAppearance', () => {
  it('follows the theme mode instead of ignoring it', () => {
    const darkAppearance = buildClerkProfileAppearance('dark');
    const lightAppearance = buildClerkProfileAppearance('light');
    expect(darkAppearance.variables.colorNeutral).toBe('white');
    expect(lightAppearance.variables.colorNeutral).toBe('black');
    expect(darkAppearance.theme).toBe(dark);
    expect(lightAppearance.theme).toBeUndefined();
  });

  it('never derives the neutral colour from the muted text token', () => {
    for (const mode of MODES) {
      expect(buildClerkProfileAppearance(mode).variables.colorNeutral).not.toContain('var(');
    }
  });

  it('styles the badge slot ("This device", "Primary") and the profile surfaces', () => {
    for (const mode of MODES) {
      const { elements, variables } = buildClerkProfileAppearance(mode);
      expect(elements.badge).toBe('clerk-profile-badge');
      expect(elements.menuList).toBe('clerk-profile-menu');
      expect(elements.cardBox).toBe('clerk-profile-glass');
      expect(elements.modalBackdrop).toBe('clerk-profile-backdrop');
      expect(elements.navbarButton).toBe('clerk-profile-nav-btn');
      expect(variables.colorForeground).toBe('var(--color-foreground)');
      expect(variables.colorMutedForeground).toBe('var(--color-muted)');
      expect(variables.colorBorder).toBe('var(--color-glass-border)');
    }
  });
});

describe('buildClerkAppearance', () => {
  it('shares the mode-aware variables with the profile appearance', () => {
    for (const mode of MODES) {
      const appearance = buildClerkAppearance(mode);
      expect(appearance.variables).toEqual(clerkThemeVariables(mode));
      expect(appearance.theme).toBe(clerkBaseTheme(mode));
      expect(appearance.elements.navbar).toBe('hidden');
    }
  });
});

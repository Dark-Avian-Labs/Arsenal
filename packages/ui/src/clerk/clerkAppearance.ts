import { dark } from '@clerk/ui/themes';

import type { ThemeMode } from '../theme/ThemeContext';

const clerkFontFamily =
  "'Geist Variable', Geist, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";

/**
 * Core 3 variables shared by every Clerk surface. Clerk derives its borders, hover fills and
 * badge/pill colours from `colorNeutral`, and its docs ask for a light shade on dark themes and
 * a dark shade on light themes. Pointing it at the muted text token made dark-mode badges
 * ("This device", "Primary") dark grey on a dark pill, so it follows the theme mode instead.
 */
export function clerkThemeVariables(mode: ThemeMode) {
  const isDark = mode === 'dark';
  return {
    colorPrimary: 'var(--color-accent)',
    colorPrimaryForeground: isDark ? 'black' : 'white',
    colorDanger: 'var(--color-danger)',
    colorSuccess: 'var(--color-success)',
    colorWarning: 'var(--color-warning)',
    colorNeutral: isDark ? 'white' : 'black',
    colorForeground: 'var(--color-foreground)',
    colorMutedForeground: 'var(--color-muted)',
    colorBackground: 'transparent',
    colorInput: 'var(--color-glass-hover)',
    colorInputForeground: 'var(--color-foreground)',
    borderRadius: '1rem',
    fontFamily: clerkFontFamily,
    fontSize: '14px',
    spacingUnit: '0.9rem',
  };
}

/** Clerk's own dark base theme (device icons, contrast tweaks) in dark mode; its default in light. */
export function clerkBaseTheme(mode: ThemeMode) {
  return mode === 'dark' ? dark : undefined;
}

function clerkFormElements() {
  return {
    formFieldLabel: 'cl-field-label',
    formFieldInput: 'cl-field-input',
    formButtonPrimary: 'cl-dal-btn',
    formButtonReset: 'cl-dal-btn',
    formFieldInputShowPasswordButton: 'cl-show-password text-muted',
    alertText: 'text-danger text-sm',
    formResendCodeLink: 'cl-footer-link text-sm',
  };
}

export function buildClerkAppearance(mode: ThemeMode) {
  return {
    theme: clerkBaseTheme(mode),
    variables: clerkThemeVariables(mode),
    layout: {
      socialButtonsPlacement: 'bottom' as const,
      socialButtonsVariant: 'iconButton' as const,
      shimmer: false,
      logoPlacement: 'none' as const,
    },
    elements: {
      ...clerkFormElements(),
      rootBox: 'cl-root w-full',
      cardBox: 'cl-card-box w-full shadow-none',
      card: 'cl-card-inner w-full bg-transparent shadow-none border-0 p-0',
      main: 'cl-main gap-4',
      logoBox: 'hidden',
      logoImage: 'hidden',
      header: 'hidden',
      headerTitle: 'hidden',
      headerSubtitle: 'hidden',
      socialButtons: 'cl-social-row',
      socialButtonsIconButton: 'cl-social-btn',
      dividerRow: 'cl-divider-row',
      dividerLine: 'cl-divider-line',
      dividerText: 'cl-divider-text',
      form: 'cl-form gap-3',
      formFieldRow: 'cl-field-row',
      alternativeMethodsBlockButton: 'cl-dal-btn',
      alternativeMethodsBlockButtonText: 'cl-btn-block-text',
      alternativeMethodsBlockButtonArrow: 'cl-btn-block-arrow',
      backLink: 'cl-back-link',
      headerBackLink: 'cl-back-link',
      footer: 'cl-footer',
      footerAction: 'cl-footer-action',
      footerActionLink: 'cl-footer-link',
      footerActionText: 'cl-footer-text',
      footerPages: 'clerk-secured-strip',
      footerPagesLink: 'clerk-secured-link',
      identityPreview: 'cl-identity-preview',
      identityPreviewText: 'text-foreground text-sm',
      identityPreviewEditButton: 'cl-footer-link text-sm',
      alert: 'cl-alert',
      otpCodeField: 'cl-otp-field',
      otpCodeFieldInputs: 'cl-otp-inputs',
      otpCodeFieldInputContainer: 'cl-otp-cell-wrap',
      otpCodeFieldInput: 'cl-otp-cell',
      otpCodeFieldErrorText: 'text-danger text-sm',
      otpCodeFieldSuccessText: 'text-muted text-sm',
      navbar: 'hidden',
      navbarMobileMenuButton: 'hidden',
    },
  };
}

export function buildClerkProfileAppearance(mode: ThemeMode) {
  return {
    theme: clerkBaseTheme(mode),
    variables: {
      ...clerkThemeVariables(mode),
      colorModalBackdrop: 'oklch(8% 0.01 260)',
      colorBorder: 'var(--color-glass-border)',
    },
    elements: {
      ...clerkFormElements(),
      modalBackdrop: 'clerk-profile-backdrop',
      modalContent: 'clerk-profile-modal',
      cardBox: 'clerk-profile-glass',
      card: 'clerk-profile-card',
      navbar: 'clerk-profile-navbar',
      navbarButton: 'clerk-profile-nav-btn',
      pageScrollBox: 'clerk-profile-scroll',
      profilePage: 'clerk-profile-page',
      scrollBox: 'clerk-profile-scroll',
      badge: 'clerk-profile-badge',
      menuList: 'clerk-profile-menu',
    },
  };
}

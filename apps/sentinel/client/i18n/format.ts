import { getLocale, i18n } from '@dark-avian-labs/ui';

/** Locale for dates and times: German when selected, otherwise the browser's English variant. */
function dateLocale(): string {
  if (getLocale() === 'de') return 'de-DE';
  const browser = typeof navigator === 'undefined' ? '' : navigator.language;
  return /^en(-|$)/i.test(browser) ? browser : 'en-GB';
}

const SHORT_DATE_TIME: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
};

export function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString(dateLocale());
}

export function formatShortDateTime(ts: number): string {
  return new Date(ts).toLocaleString(dateLocale(), SHORT_DATE_TIME);
}

export function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(dateLocale());
}

export function formatAxisTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' });
}

export function formatAxisDate(ts: number): string {
  return new Date(ts).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' });
}

/** Duration like "2h 5m", "3m 10s" or "42s" in the display language. */
export function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return i18n.t('duration.hourMin', { h, m });
  if (m > 0) return i18n.t('duration.minSec', { m, s });
  return i18n.t('duration.sec', { s });
}

/** Uptime like "3d 4h", "5h 2m" or "12m" in the display language. */
export function formatUptime(sec: number | null): string {
  if (sec == null || !Number.isFinite(sec)) return '-';
  const s = Math.floor(sec);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return i18n.t('duration.dayHour', { d, h });
  if (h > 0) return i18n.t('duration.hourMin', { h, m });
  return i18n.t('duration.min', { m });
}

const ALLOWED_EQUIPMENT_IMAGE_HOSTS = new Set([
  'content.warframe.com',
  'wiki.warframe.com',
  'media.overframe.gg',
  'overframe.gg',
]);

const RELATIVE_EQUIPMENT_IMAGE_RE = /^\/[A-Za-z0-9/_.-]+$/;

export function isAllowedEquipmentImage(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return false;
  if (RELATIVE_EQUIPMENT_IMAGE_RE.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_EQUIPMENT_IMAGE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

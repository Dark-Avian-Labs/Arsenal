export function warframeMarketSellHrefUsesPrimeOnlyItemSlug(href: string | null): boolean {
  if (!href) return false;
  const m = /\/items\/([^/?]+)/.exec(href);
  if (!m) return false;
  const slug = m[1].toLowerCase();
  return /(^|_)prime(_|$)/.test(slug);
}

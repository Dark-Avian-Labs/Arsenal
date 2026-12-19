import { describe, expect, it } from 'vitest';

import { parseInertiaHtml } from './fastidiousClient.ts';
import { decodeHtmlEntities } from './htmlEntities.ts';
import {
  normalizeArtifactRarity,
  normalizeDemonRarity,
  normalizeFactionName,
  normalizeHeroClass,
  normalizeHeroRarity,
  resolveHeroFactionKeys,
  slugifyName,
  wikiPageTitleFromName,
} from './normalize.ts';

describe('wor normalize', () => {
  it('slugifies artifact names', () => {
    expect(slugifyName("Warden's Shield")).toBe('wardens-shield');
    expect(slugifyName('The Sutra of Caprice')).toBe('the-sutra-of-caprice');
  });

  it('maps faction and class labels', () => {
    expect(normalizeFactionName('North Throne')).toBe('north_throne');
    expect(normalizeFactionName('Grey Blades')).toBe('grey_blades');
    expect(normalizeHeroClass('tactician')).toBe('tactician');
  });

  it('resolves primary and secondary hero factions', () => {
    expect(resolveHeroFactionKeys(['Infernal Blast', 'Star Piercers'])).toEqual({
      faction: 'infernal_blast',
      faction_secondary: 'star_piercers',
    });
    expect(resolveHeroFactionKeys(['Watchguard'])).toEqual({
      faction: 'watchguard',
      faction_secondary: null,
    });
    expect(resolveHeroFactionKeys([])).toEqual({
      faction: 'unaffiliated',
      faction_secondary: null,
    });
  });

  it('maps rarities', () => {
    expect(normalizeHeroRarity('Legendary')).toBe('legendary');
    expect(normalizeArtifactRarity('Mythic')).toBe('mythic');
    expect(normalizeDemonRarity('captain')).toBe('captain');
  });

  it('builds wiki page titles', () => {
    expect(wikiPageTitleFromName('Gul Drak')).toBe('Gul_Drak');
  });
});

describe('wor html entities', () => {
  it('decodes apostrophe entities without chained ampersand substitution', () => {
    expect(decodeHtmlEntities('Blightcaller&#x27;s Claw')).toBe("Blightcaller's Claw");
    expect(decodeHtmlEntities('city&#039;s gates')).toBe("city's gates");
  });

  it('decodes only one entity layer per pass', () => {
    expect(decodeHtmlEntities('&amp;lt;')).toBe('&lt;');
    expect(decodeHtmlEntities('&lt;')).toBe('<');
  });
});

describe('fastidious inertia parser', () => {
  const pageJson = '{"component":"heroes/index","props":{"heroes":[{"slug":"spring"}]}}';

  it('parses encoded data-page payloads', () => {
    const html =
      '<div id="app" data-page="{&quot;component&quot;:&quot;heroes/index&quot;,&quot;props&quot;:{&quot;heroes&quot;:[{&quot;slug&quot;:&quot;spring&quot;}]}}"></div>';
    const page = parseInertiaHtml<{ heroes: { slug: string }[] }>(html);
    expect(page.component).toBe('heroes/index');
    expect(page.props.heroes[0]?.slug).toBe('spring');
  });

  it.each([
    {
      label: 'data-page before type',
      html: `<script data-page="app" type="application/json">${pageJson}</script><div id="app"></div>`,
    },
    {
      label: 'type before data-page',
      html: `<script type="application/json" data-page="app">${pageJson}</script><div id="app"></div>`,
    },
    {
      label: 'extra attributes and single-quoted type',
      html: `<script nonce="n" type='application/json' id="page" data-page="app">${pageJson}</script>`,
    },
  ])('parses Inertia 2 script payloads ($label)', ({ html }) => {
    const page = parseInertiaHtml<{ heroes: { slug: string }[] }>(html);
    expect(page.component).toBe('heroes/index');
    expect(page.props.heroes[0]?.slug).toBe('spring');
  });

  it('does not treat Inertia 2 data-page="app" as JSON', () => {
    expect(() => parseInertiaHtml('<script data-page="app"></script><div id="app"></div>')).toThrow(
      /missing Inertia data-page payload/,
    );
  });
});

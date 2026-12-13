import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Bone, PageSkeleton, SKELETON_DELAY_MS } from './PageSkeleton';

describe('PageSkeleton', () => {
  it('stays blank on the first paint so a fast page does not flash', () => {
    const html = renderToStaticMarkup(
      createElement(PageSkeleton, { label: 'Loading' }, createElement(Bone, { className: 'h-4 w-24' })),
    );
    expect(html).toBe('');
    expect(SKELETON_DELAY_MS).toBe(200);
  });

  it('paints a bone as a presentational block', () => {
    const html = renderToStaticMarkup(createElement(Bone, { className: 'h-4' }));
    expect(html).toContain('skel-bone');
    expect(html).toContain('aria-hidden="true"');
  });
});

import { describe, expect, it } from 'vitest';

import { splitPrintSections, stepPrintFont } from './printLayout';

type Section = { id: string; rows: number[] };

function ids(sections: Section[]): string {
  return sections.map((section) => `${section.id}:${section.rows.join(',')}`).join(' | ');
}

describe('stepPrintFont', () => {
  it('steps down to the floor and then stops', () => {
    expect(stepPrintFont(8.5)).toBe(8);
    expect(stepPrintFont(7)).toBe(6.5);
    expect(stepPrintFont(6.5)).toBeNull();
  });
});

describe('splitPrintSections', () => {
  it('balances equal sections', () => {
    const sections: Section[] = [
      { id: 'a', rows: [1, 2] },
      { id: 'b', rows: [3, 4] },
      { id: 'c', rows: [5, 6] },
      { id: 'd', rows: [7, 8] },
    ];
    const [left, right] = splitPrintSections(sections);
    expect(ids(left)).toBe('a:1,2 | b:3,4');
    expect(ids(right)).toBe('c:5,6 | d:7,8');
  });

  it('splits one long category across the midpoint', () => {
    const [left, right] = splitPrintSections([{ id: 'rent', rows: [1, 2, 3, 4, 5, 6, 7, 8, 9] }]);
    expect(ids(left)).toBe('rent:1,2,3,4,5');
    expect(ids(right)).toBe('rent:6,7,8,9');
  });

  it('keeps every row when single-entry categories fill the sheet', () => {
    const sections: Section[] = Array.from({ length: 8 }, (_, index) => ({
      id: String(index),
      rows: [index],
    }));
    const [left, right] = splitPrintSections(sections);
    expect(left.flatMap((section) => section.rows)).toEqual([0, 1, 2, 3]);
    expect(right.flatMap((section) => section.rows)).toEqual([4, 5, 6, 7]);
  });
});

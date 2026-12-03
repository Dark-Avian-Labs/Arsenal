import { describe, expect, it } from 'vitest';

import { isValidHelminthCellValue } from './helminthExceptions.ts';

describe('non-subsumable Helminth', () => {
  it('allows only Unavailable for Excalibur Umbra', () => {
    expect(isValidHelminthCellValue('Excalibur Umbra', 'Unavailable')).toBe(true);
    expect(isValidHelminthCellValue('Excalibur Umbra', 'Yes')).toBe(false);
    expect(isValidHelminthCellValue('Excalibur Umbra', '')).toBe(false);
    expect(isValidHelminthCellValue('Excalibur', 'Yes')).toBe(true);
  });
});

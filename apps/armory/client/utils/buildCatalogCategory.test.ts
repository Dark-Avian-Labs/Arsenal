import { expect, it } from 'vitest';

import { loadoutRows } from './buildCatalogCategory';

it('keeps exalted weapons beside the frame and starts companions on a new row', () => {
  const rows = loadoutRows(
    [
      'archgun',
      'companion_weapon',
      'secondary',
      'special_secondary',
      'melee',
      'companion',
      'warframe',
      'primary',
      'special_melee',
      'archwing',
    ].map((slot_type) => ({ slot_type })),
  );
  expect(rows.map((row) => row.map((entry) => entry.slot_type))).toEqual([
    ['warframe', 'special_secondary', 'special_melee', 'primary', 'secondary', 'melee'],
    ['companion', 'companion_weapon', 'archwing', 'archgun'],
  ]);
});

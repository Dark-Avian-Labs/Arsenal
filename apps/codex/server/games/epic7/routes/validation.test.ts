import { describe, expect, it } from 'vitest';

import {
  MAX_EPIC7_ACCOUNT_NAME_LENGTH,
  MAX_EPIC7_NAME_LENGTH,
  addAccountSchema,
  addArtifactSchema,
  addHeroSchema,
  deleteAccountSchema,
  deleteArtifactSchema,
  deleteHeroSchema,
  switchAccountSchema,
  updateArtifactDetailsSchema,
  updateArtifactSchema,
  updateHeroDetailsSchema,
  updateHeroSchema,
} from './validation.ts';

describe('Epic7 validation schemas', () => {
  describe('updateHeroSchema', () => {
    it('rejects non-coercible or structurally invalid ids', () => {
      expect(updateHeroSchema.safeParse({ hero_id: {}, rating: 'S' }).success).toBe(false);
      expect(updateHeroSchema.safeParse({ hero_id: Number.NaN, rating: 'A' }).success).toBe(false);
    });

    it('accepts valid input', () => {
      const r = updateHeroSchema.safeParse({ hero_id: 1, rating: 'SSS' });
      expect(r.success).toBe(true);
      if (r.success) {
        expect(r.data.hero_id).toBe(1);
        expect(r.data.rating).toBe('SSS');
      }
    });

    it('accepts "-" rating', () => {
      const r = updateHeroSchema.safeParse({ hero_id: 1, rating: '-' });
      expect(r.success).toBe(true);
    });

    it('rejects invalid rating', () => {
      const r = updateHeroSchema.safeParse({ hero_id: 1, rating: 'X' });
      expect(r.success).toBe(false);
    });

    it('rejects non-positive hero_id', () => {
      const r = updateHeroSchema.safeParse({ hero_id: 0, rating: 'A' });
      expect(r.success).toBe(false);
    });

    it('coerces string hero_id', () => {
      const r = updateHeroSchema.safeParse({ hero_id: '5', rating: 'S' });
      expect(r.success).toBe(true);
      if (r.success) expect(r.data.hero_id).toBe(5);
    });
  });

  describe('updateArtifactSchema', () => {
    it('rejects non-numeric gauge_level from bad form data', () => {
      expect(updateArtifactSchema.safeParse({ artifact_id: 1, gauge_level: 'not-a-number' }).success).toBe(false);
    });

    it('accepts valid input', () => {
      const r = updateArtifactSchema.safeParse({
        artifact_id: 3,
        gauge_level: 5,
      });
      expect(r.success).toBe(true);
    });

    it('rejects gauge_level > 5', () => {
      const r = updateArtifactSchema.safeParse({
        artifact_id: 3,
        gauge_level: 6,
      });
      expect(r.success).toBe(false);
    });

    it('accepts gauge_level 0', () => {
      const r = updateArtifactSchema.safeParse({
        artifact_id: 3,
        gauge_level: 0,
      });
      expect(r.success).toBe(true);
    });
  });

  describe('addHeroSchema', () => {
    it('accepts valid hero', () => {
      const r = addHeroSchema.safeParse({
        name: 'Arby',
        class: 'thief',
        element: 'dark',
        star_rating: 5,
      });
      expect(r.success).toBe(true);
    });

    it('defaults star_rating to 5', () => {
      const r = addHeroSchema.safeParse({
        name: 'Arby',
        class: 'thief',
        element: 'dark',
      });
      expect(r.success).toBe(true);
      if (r.success) expect(r.data.star_rating).toBe(5);
    });

    it('rejects empty name', () => {
      const r = addHeroSchema.safeParse({
        name: '  ',
        class: 'thief',
        element: 'dark',
      });
      expect(r.success).toBe(false);
    });

    it('rejects invalid class', () => {
      const r = addHeroSchema.safeParse({
        name: 'Test',
        class: 'berserker',
        element: 'dark',
      });
      expect(r.success).toBe(false);
    });

    it('rejects invalid element', () => {
      const r = addHeroSchema.safeParse({
        name: 'Test',
        class: 'warrior',
        element: 'wind',
      });
      expect(r.success).toBe(false);
    });

    it('accepts null base_hero_id', () => {
      const r = addHeroSchema.safeParse({
        name: 'Test',
        class: 'warrior',
        element: 'fire',
        base_hero_id: null,
      });
      expect(r.success).toBe(true);
      if (r.success) expect(r.data.base_hero_id).toBeNull();
    });
  });

  describe('addArtifactSchema', () => {
    it('accepts valid artifact (including universal class)', () => {
      const r = addArtifactSchema.safeParse({
        name: 'Proof of Valor',
        class: 'universal',
        star_rating: 5,
      });
      expect(r.success).toBe(true);
    });

    it('rejects star_rating > 5', () => {
      const r = addArtifactSchema.safeParse({
        name: 'Test',
        class: 'warrior',
        star_rating: 6,
      });
      expect(r.success).toBe(false);
    });
  });

  describe('id-only schemas', () => {
    it.each([
      { name: 'deleteHeroSchema', schema: deleteHeroSchema, key: 'hero_id' },
      { name: 'deleteArtifactSchema', schema: deleteArtifactSchema, key: 'artifact_id' },
      { name: 'switchAccountSchema', schema: switchAccountSchema, key: 'account_id' },
      { name: 'deleteAccountSchema', schema: deleteAccountSchema, key: 'account_id' },
    ])('$name accepts a positive id and rejects zero or negative', ({ schema, key }) => {
      expect(schema.safeParse({ [key]: 1 }).success).toBe(true);
      expect(schema.safeParse({ [key]: 0 }).success).toBe(false);
      expect(schema.safeParse({ [key]: -1 }).success).toBe(false);
    });
  });

  describe('updateHeroDetailsSchema', () => {
    it('accepts valid full update', () => {
      const r = updateHeroDetailsSchema.safeParse({
        hero_id: 1,
        name: 'New Name',
        class: 'mage',
        element: 'ice',
        star_rating: 4,
      });
      expect(r.success).toBe(true);
    });
  });

  describe('updateArtifactDetailsSchema', () => {
    it('accepts valid full update', () => {
      const r = updateArtifactDetailsSchema.safeParse({
        artifact_id: 2,
        name: 'New Artifact',
        class: 'soulweaver',
        star_rating: 3,
      });
      expect(r.success).toBe(true);
    });
  });

  describe('addAccountSchema', () => {
    it('accepts valid name', () => {
      const r = addAccountSchema.safeParse({ account_name: 'Main' });
      expect(r.success).toBe(true);
    });
    it('rejects blank name', () => {
      expect(addAccountSchema.safeParse({ account_name: '' }).success).toBe(false);
    });
  });

  describe('name length limits', () => {
    it('rejects hero names over MAX_EPIC7_NAME_LENGTH', () => {
      expect(
        addHeroSchema.safeParse({
          name: 'x'.repeat(MAX_EPIC7_NAME_LENGTH + 1),
          class: 'warrior',
          element: 'fire',
        }).success,
      ).toBe(false);
    });

    it('rejects account names over MAX_EPIC7_ACCOUNT_NAME_LENGTH', () => {
      expect(addAccountSchema.safeParse({ account_name: 'a'.repeat(MAX_EPIC7_ACCOUNT_NAME_LENGTH + 1) }).success).toBe(
        false,
      );
    });
  });
});

import { positiveInt, z } from '@dark-avian-labs/server-kit';

import { ARTIFACT_PROMOTION_MAX, DEMON_LEVEL_MIN, HERO_AWAKENING_MAX } from '../config.ts';

const MAX_WOR_ACCOUNT_NAME_LENGTH = 128;

const worAccountName = z
  .string()
  .trim()
  .min(1, 'Account name is required.')
  .max(
    MAX_WOR_ACCOUNT_NAME_LENGTH,
    `Account name must be at most ${MAX_WOR_ACCOUNT_NAME_LENGTH} characters.`,
  );

export const updateOwnedSchema = z.object({
  owned: z.coerce.number().int().min(0).max(1),
});

export const updateHeroGaugeSchema = z.object({
  hero_id: positiveInt,
  gauge_level: z.coerce.number().int().min(0).max(HERO_AWAKENING_MAX),
});

export const updateArtifactGaugeSchema = z.object({
  artifact_id: positiveInt,
  gauge_level: z.coerce.number().int().min(0).max(ARTIFACT_PROMOTION_MAX),
});

export const updateDemonGaugeSchema = z.object({
  demon_id: positiveInt,
  gauge_level: z.coerce.number().int().min(DEMON_LEVEL_MIN).max(20),
});

export const switchAccountSchema = z.object({
  account_id: positiveInt,
});

export const addAccountSchema = z.object({
  account_name: worAccountName,
});

export const updateAccountSchema = z.object({
  account_id: positiveInt,
  account_name: worAccountName,
});

export const deleteAccountSchema = z.object({
  account_id: positiveInt,
});

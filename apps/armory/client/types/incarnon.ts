export type {
  IncarnonData,
  IncarnonEvolutionTier,
  IncarnonPerkOption,
  IncarnonStatModifier,
} from '@dark-avian-labs/warframe-catalog';

export interface IncarnonSelection {
  tier: number;
  perkName: string | null;
  unlocked: boolean;
}

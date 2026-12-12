import { initAppI18n } from '@dark-avian-labs/ui';

import de from './locales/de.json';
import en from './locales/en.json';

// Outfitter strings live in the default "translation" namespace; shared chrome comes from "ui".
// English is the source of truth and the fallback for anything without a German translation.
// Game terms (stats, sets, slots, classes, hero and artifact names) are display-only English.
initAppI18n({ resources: { en, de } });

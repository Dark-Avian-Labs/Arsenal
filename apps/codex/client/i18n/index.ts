import { initAppI18n } from '@dark-avian-labs/ui';

import de from './locales/de.json';
import en from './locales/en.json';

// Codex strings live in the default "translation" namespace; shared chrome comes from "ui".
// English is the fallback for anything without a German translation, and all game data,
// comparison logic and stored keys stay English: German is a display layer on top.
initAppI18n({ resources: { en, de } });

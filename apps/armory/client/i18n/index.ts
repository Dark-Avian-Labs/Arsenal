import { initAppI18n } from '@dark-avian-labs/ui';

import de from './locales/de.json';
import en from './locales/en.json';

// Armory strings live in the default "translation" namespace; shared chrome comes from "ui".
// English is the source of truth and the fallback for anything without a German translation.
initAppI18n({ resources: { en, de } });

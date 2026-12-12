import { initAppI18n } from '@dark-avian-labs/ui';

import de from './locales/de.json';
import en from './locales/en.json';

// Sentinel strings live in the default "translation" namespace; shared chrome comes from "ui".
// English is the source of truth and the fallback for anything without a German translation.
// German is display only: ids, process names, hostnames and all comparison logic stay English.
initAppI18n({ resources: { en, de } });

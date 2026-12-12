import { initAppI18n } from '@dark-avian-labs/ui';

import de from './locales/de.json';
import en from './locales/en.json';

// Budget Planner strings live in the default "translation" namespace; shared chrome comes from
// "ui". English is the fallback for anything without a German translation. The saved language
// moves from the old "budgetplanner.locale" key to the shared "dal.locale" automatically.
initAppI18n({ resources: { en, de } });

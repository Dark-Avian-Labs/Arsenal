import { SelectDropdown } from '../components/SelectDropdown';
import { setLocale, useLocale, useUiTranslation } from './instance';
import { LOCALE_LABELS, SUPPORTED_LOCALES, isLocale, type Locale } from './locale';

export interface LocaleSwitcherProps {
  /** Runs after the language changed, e.g. to save it on the server. */
  onLocaleChange?: (locale: Locale) => void | Promise<void>;
  id?: string;
}

/** Language selector for the user menu, styled like the UI style selector. */
export function LocaleSwitcher({ onLocaleChange, id = 'locale-select' }: LocaleSwitcherProps) {
  const { t } = useUiTranslation();
  const locale = useLocale();

  return (
    <div
      className="user-menu-appearance"
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <span className="user-menu-appearance-label" id={id + '-label'}>
        {t('locale.label')}
      </span>
      <SelectDropdown
        id={id}
        value={locale}
        options={SUPPORTED_LOCALES.map((value) => ({ value, label: LOCALE_LABELS[value] }))}
        onChange={(value) => {
          if (!isLocale(value)) return;
          void setLocale(value)
            .then(() => onLocaleChange?.(value))
            .catch(() => {});
        }}
        buttonAriaLabel={t('locale.label')}
      />
    </div>
  );
}

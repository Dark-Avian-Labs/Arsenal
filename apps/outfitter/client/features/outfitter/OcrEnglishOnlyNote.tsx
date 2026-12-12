import { useLocale } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';

/**
 * Screenshot recognition only reads the English game UI. Shown only while another display
 * language is selected, so English users never see it.
 */
export function OcrEnglishOnlyNote() {
  const { t } = useTranslation();
  const locale = useLocale();
  if (locale === 'en') return null;
  return (
    <span
      className="text-muted rounded-ui-sm ml-2 inline-block border-[length:var(--border-ui)] border-[color-mix(in_oklab,currentColor_35%,transparent)] px-1.5 py-0.5 align-middle text-xs"
      title={t('ocr.englishOnlyHint')}
    >
      {t('ocr.englishOnly')}
    </span>
  );
}

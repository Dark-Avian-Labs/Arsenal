import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { formatDescriptionText } from '../../utils/formatDescriptionText';

type BuildDescriptionPanelProps = {
  value: string;
  onChange: (next: string) => void;
  readOnly: boolean;
  className?: string;
};

export function BuildDescriptionPanel({
  value,
  onChange,
  readOnly,
  className = '',
}: BuildDescriptionPanelProps) {
  const { t } = useTranslation();
  const footer: ReactNode = readOnly ? null : (
    <p className="text-muted shrink-0 text-[10px] leading-snug">{t('builder.notesHint')}</p>
  );

  if (readOnly && !value.trim()) return null;

  return (
    <div className={`glass-shell flex min-h-0 flex-1 flex-col gap-2 p-4 ${className}`.trim()}>
      <h3 className="text-foreground shrink-0 text-sm font-semibold">{t('builder.notes')}</h3>
      {readOnly ? (
        <div className="text-foreground/90 min-h-[4.5rem] flex-1 overflow-auto text-sm leading-relaxed break-words whitespace-pre-wrap">
          {formatDescriptionText(value)}
        </div>
      ) : (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t('builder.notesPlaceholder')}
          spellCheck
          className="border-glass-border bg-glass/40 text-foreground placeholder:text-muted/50 focus:border-accent/50 focus:ring-accent/30 rounded-ui min-h-[6rem] flex-1 resize-none border px-[var(--pad-field-x)] py-[var(--pad-field-y)] text-sm leading-relaxed outline-none focus:ring-1"
          aria-label={t('builder.notes')}
        />
      )}
      {footer}
    </div>
  );
}

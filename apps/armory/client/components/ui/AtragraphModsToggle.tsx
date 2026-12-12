import { MaterialSymbol } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';

import { useAtragraphMods } from '../../context/AtragraphModsContext';

export function AtragraphModsToggle() {
  const { t } = useTranslation();
  const { atragraphModsEnabled, toggleAtragraphMods } = useAtragraphMods();

  return (
    <button
      type="button"
      className="user-menu-item flex items-center justify-between text-left"
      role="menuitemcheckbox"
      aria-checked={atragraphModsEnabled}
      onMouseDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        toggleAtragraphMods();
      }}
    >
      <span>{t('layout.atragraphMods')}</span>
      {atragraphModsEnabled ? (
        <MaterialSymbol
          name="check"
          className="text-accent shrink-0"
          style={{ fontSize: 18 }}
          aria-hidden
        />
      ) : null}
    </button>
  );
}

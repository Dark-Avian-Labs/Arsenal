import { MenuToggle } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';

import { useAtragraphMods } from '../../context/AtragraphModsContext';

export function AtragraphModsToggle() {
  const { t } = useTranslation();
  const { atragraphModsEnabled, toggleAtragraphMods } = useAtragraphMods();

  return (
    <MenuToggle
      label={t('layout.atragraphMods')}
      checked={atragraphModsEnabled}
      onToggle={toggleAtragraphMods}
    />
  );
}

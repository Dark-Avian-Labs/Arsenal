import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { EquipmentType } from '../../types/warframe';
import { EquipmentGridModal } from '../Layout/EquipmentGridModal';
import { ArtifactSlotsEditorModal } from './ArtifactSlotsEditorModal';

type EditorTarget = {
  equipmentType: EquipmentType;
  uniqueName: string;
  displayName: string;
};

export function ArtifactSlotsAdminTool() {
  const { t } = useTranslation();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editor, setEditor] = useState<EditorTarget | null>(null);

  return (
    <section className="glass-surface space-y-3 p-4 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">{t('admin.slots.title')}</h2>
        <p className="text-muted mt-1 text-sm">{t('admin.slots.description')}</p>
      </div>
      <button type="button" className="btn btn-secondary" onClick={() => setPickerOpen(true)}>
        {t('admin.slots.edit')}
      </button>

      {pickerOpen ? (
        <EquipmentGridModal
          onClose={() => setPickerOpen(false)}
          onSelect={(equipmentType, uniqueName, displayName) => {
            setPickerOpen(false);
            setEditor({
              equipmentType: equipmentType as EquipmentType,
              uniqueName,
              displayName: displayName ?? uniqueName,
            });
          }}
        />
      ) : null}

      {editor ? (
        <ArtifactSlotsEditorModal
          equipmentType={editor.equipmentType}
          uniqueName={editor.uniqueName}
          displayName={editor.displayName}
          onClose={() => setEditor(null)}
        />
      ) : null}
    </section>
  );
}

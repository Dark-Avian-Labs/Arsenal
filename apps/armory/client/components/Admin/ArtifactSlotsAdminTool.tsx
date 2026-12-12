import { useState } from 'react';

import type { EquipmentType } from '../../types/warframe';
import { EquipmentGridModal } from '../Layout/EquipmentGridModal';
import { ArtifactSlotsEditorModal } from './ArtifactSlotsEditorModal';

type EditorTarget = {
  equipmentType: EquipmentType;
  uniqueName: string;
  displayName: string;
};

export function ArtifactSlotsAdminTool() {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [editor, setEditor] = useState<EditorTarget | null>(null);

  return (
    <section className="glass-surface space-y-3 p-4 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">Artifact slots &amp; polarity</h2>
        <p className="text-muted mt-1 text-sm">
          Manually edit slots and polarities for warframes, weapons, and companions when the game
          data is wrong or missing.
        </p>
      </div>
      <button type="button" className="btn btn-secondary" onClick={() => setPickerOpen(true)}>
        Edit slots / polarity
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

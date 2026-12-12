import { useUiTranslation } from '../i18n/instance';
import { Modal } from './Modal';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const { t } = useUiTranslation();
  return (
    <Modal
      open={open}
      onClose={onCancel}
      className="glass-modal-surface max-w-md p-5 shadow-2xl"
      ariaLabelledBy="confirm-dialog-title"
    >
      <h2 id="confirm-dialog-title">{title}</h2>
      <p className="text-muted text-sm">{message}</p>
      <div className="modal-actions">
        <button type="button" className="btn btn-cancel" onClick={onCancel}>
          {t('common.cancel')}
        </button>
        <button type="button" className="btn btn-danger" onClick={onConfirm}>
          {confirmLabel ?? t('common.confirm')}
        </button>
      </div>
    </Modal>
  );
}

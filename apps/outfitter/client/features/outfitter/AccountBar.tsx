import { apiFetch, Button, Menu, Modal } from '@dark-avian-labs/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { GameAccount } from './types';

export function AccountBar({
  accounts,
  currentId,
  onChange,
}: {
  accounts: GameAccount[];
  currentId: number | null;
  onChange: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = useMemo(
    () => accounts.find((account) => account.id === currentId) ?? null,
    [accounts, currentId],
  );

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  async function switchAccount(id: number): Promise<void> {
    try {
      const response = await apiFetch('/api/accounts/switch', {
        method: 'POST',
        body: JSON.stringify({ account_id: id }),
      });
      if (!response.ok) {
        setError(t('account.switchFailed'));
        return;
      }
      setError(null);
      await onChange();
      setOpen(false);
    } catch {
      setError(t('account.switchFailed'));
    }
  }

  async function createAccount(): Promise<void> {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      const response = await apiFetch('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({ account_name: trimmed }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? t('account.createFailed'));
        return;
      }
      setError(null);
      setName('');
      setModalOpen(false);
      await onChange();
    } catch {
      setError(t('account.createFailed'));
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button type="button" className="header-link" onClick={() => setOpen((value) => !value)}>
        {current?.account_name ?? t('account.accounts')}
      </button>
      {open ? (
        <Menu>
          {accounts.length === 0 ? (
            <p className="text-muted px-[var(--pad-menu-x)] py-[var(--pad-menu-y)] text-sm">
              {t('account.none')}
            </p>
          ) : null}
          {error ? (
            <p className="text-danger px-[var(--pad-menu-x)] py-[var(--pad-menu-y)] text-sm">
              {error}
            </p>
          ) : null}
          {accounts.map((account) => (
            <button
              key={account.id}
              type="button"
              className={`header-link w-full ${account.id === currentId ? 'active' : ''}`}
              onClick={() => void switchAccount(account.id)}
            >
              {account.account_name}
            </button>
          ))}
          <div className="user-menu-divider" role="separator" />
          <button type="button" className="header-link w-full" onClick={() => setModalOpen(true)}>
            {t('account.add')}
          </button>
        </Menu>
      ) : null}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        className="glass-modal-surface max-w-md"
      >
        <h2>{t('account.new')}</h2>
        <label className="form-group mt-4 block">
          <span>{t('account.name')}</span>
          <input
            className="form-input mt-1 w-full"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {error ? <p className="text-danger mt-2 text-sm">{error}</p> : null}
        <div className="modal-actions">
          <Button variant="cancel" onClick={() => setModalOpen(false)}>
            {t('common.cancel')}
          </Button>
          <Button variant="accent" onClick={() => void createAccount()}>
            {t('account.create')}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

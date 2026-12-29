import { apiFetch, i18n } from '@dark-avian-labs/ui';
import type { RerollToolId } from '@shared/gearReroll';
import type { Plan } from '@shared/workshop';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AccountBar } from './AccountBar';
import { ArtifactFormModal, type ArtifactDraft } from './ArtifactFormModal';
import { ArtifactsTab } from './ArtifactsTab';
import { EquipmentTab } from './EquipmentTab';
import { GearFormModal, type GearDraft } from './GearFormModal';
import { GearTab } from './GearTab';
import { type GearView } from './GearTile';
import { ImportModal } from './ImportModal';
import { OutfitTab } from './OutfitTab';
import { RerollTab } from './RerollTab';
import { OutfitterSkeleton } from './skeletons';
import type { ArtifactView, CatalogArtifact, GameAccount, HeroRow } from './types';

type Tab = 'gear' | 'artifacts' | 'reroll' | 'equipment' | 'outfit';

export function OutfitterPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('gear');
  const [focus, setFocus] = useState<{ id: number; tool: RerollToolId } | undefined>();
  const [activeHero, setActiveHero] = useState<string>();
  useEffect(() => {
    const button = document.getElementById('outfitter-tab-' + tab);
    if (button?.parentElement)
      button.parentElement.scrollLeft = button.offsetLeft - button.parentElement.offsetLeft - 8;
  }, [tab]);
  function openHero(slug: string, destination: 'equipment' | 'outfit') {
    setActiveHero(slug);
    setTab(destination);
    window.scrollTo(0, 0);
  }
  const [accounts, setAccounts] = useState<GameAccount[]>([]);
  const [currentAccountId, setCurrentAccountId] = useState<number | null>(null);
  const [heroes, setHeroes] = useState<HeroRow[]>([]);
  const [gear, setGear] = useState<GearView[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactView[]>([]);
  const [artifactCatalog, setArtifactCatalog] = useState<CatalogArtifact[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [gearFormOpen, setGearFormOpen] = useState(false);
  const [editingGear, setEditingGear] = useState<GearView | null>(null);
  const [artifactFormOpen, setArtifactFormOpen] = useState(false);
  const [editingArtifact, setEditingArtifact] = useState<ArtifactView | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const loadAccounts = useCallback(async () => {
    const response = await apiFetch('/api/accounts');
    if (!response.ok) throw new Error(i18n.t('page.errors.loadAccounts'));
    const body = (await response.json()) as {
      accounts?: GameAccount[];
      current_account_id?: number | null;
    };
    setAccounts(body.accounts ?? []);
    setCurrentAccountId(body.current_account_id ?? null);
    return body.current_account_id ?? null;
  }, []);

  const reload = useCallback(async () => {
    setLoadError(null);
    try {
      const accountId = await loadAccounts();
      if (accountId == null) {
        setHeroes([]);
        setGear([]);
        setArtifacts([]);
        setArtifactCatalog([]);
        return;
      }
      const [heroesRes, gearRes, artifactsRes] = await Promise.all([
        apiFetch('/api/heroes'),
        apiFetch('/api/gear'),
        apiFetch('/api/artifacts'),
      ]);
      if (!heroesRes.ok) throw new Error(i18n.t('page.errors.loadHeroes'));
      if (!gearRes.ok) throw new Error(i18n.t('page.errors.loadGear'));
      if (!artifactsRes.ok) throw new Error(i18n.t('page.errors.loadArtifacts'));
      const heroesBody = (await heroesRes.json()) as { heroes?: HeroRow[] };
      const gearBody = (await gearRes.json()) as { gear?: GearView[] };
      const artifactsBody = (await artifactsRes.json()) as {
        artifacts?: ArtifactView[];
        catalog?: CatalogArtifact[];
      };
      setHeroes(heroesBody.heroes ?? []);
      setGear(gearBody.gear ?? []);
      setArtifacts(artifactsBody.artifacts ?? []);
      setArtifactCatalog(artifactsBody.catalog ?? []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : i18n.t('page.errors.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [loadAccounts]);

  useEffect(() => {
    void reload();
  }, [reload]);

  function openGear(piece: GearView | null): void {
    setEditingGear(piece);
    setFormError(null);
    setGearFormOpen(true);
  }

  function openArtifact(row: ArtifactView | null): void {
    setEditingArtifact(row);
    setFormError(null);
    setArtifactFormOpen(true);
  }

  async function saveGear(draft: GearDraft): Promise<void> {
    setFormError(null);
    const payload = {
      ...draft,
      exclusive_hero_slug: draft.exclusive_hero_slug || null,
      exclusive_faction: draft.exclusive_faction || null,
      equipped_hero_slug: draft.equipped_hero_slug || null,
    };
    const response = await apiFetch(editingGear ? `/api/gear/${editingGear.id}` : '/api/gear', {
      method: editingGear ? 'PATCH' : 'POST',
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setFormError(body?.error ?? t('page.errors.saveGear'));
      return;
    }
    setGearFormOpen(false);
    setEditingGear(null);
    await reload();
  }

  async function deleteItem(kind: 'gear' | 'artifacts', id: number): Promise<void> {
    const response = await apiFetch('/api/' + kind + '/' + id, { method: 'DELETE' });
    if (!response.ok)
      throw new Error(t(kind === 'gear' ? 'page.errors.deleteGear' : 'page.errors.deleteArtifact'));
    await reload();
  }
  async function deleteEditing(kind: 'gear' | 'artifacts', id: number) {
    try {
      await deleteItem(kind, id);
      if (kind === 'gear') {
        setGearFormOpen(false);
        setEditingGear(null);
      } else {
        setArtifactFormOpen(false);
        setEditingArtifact(null);
      }
    } catch {
      setFormError(t(kind === 'gear' ? 'page.errors.deleteGear' : 'page.errors.deleteArtifact'));
    }
  }

  async function saveArtifact(draft: ArtifactDraft): Promise<void> {
    setFormError(null);
    const payload = {
      ...draft,
      secondary_stat: draft.secondary_stat || null,
      secondary_value: draft.secondary_stat ? draft.secondary_value : null,
    };
    const response = await apiFetch(
      editingArtifact ? `/api/artifacts/${editingArtifact.id}` : '/api/artifacts',
      {
        method: editingArtifact ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      },
    );
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      setFormError(body?.error ?? t('page.errors.saveArtifact'));
      return;
    }
    setArtifactFormOpen(false);
    setEditingArtifact(null);
    await reload();
  }

  async function savePlan(id: number, plan: Plan | null) {
    const response = await apiFetch('/api/gear/' + id + '/shortlist', {
      method: 'PUT',
      body: JSON.stringify({ plan }),
    });
    if (!response.ok) throw new Error(t('workshop.failed'));
    setGear((previous) =>
      previous.map((g) =>
        g.id === id ? { ...g, workshop_plan: plan ? JSON.stringify(plan) : null } : g,
      ),
    );
  }
  const shownTab = loading ? null : tab;

  return (
    <div>
      <div className="outfitter-nav">
        <div className="outfitter-switch" role="tablist" aria-label={t('tabs.label')}>
          {(['gear', 'artifacts', 'reroll', 'equipment', 'outfit'] as const).map((item) => (
            <button
              key={item}
              id={`outfitter-tab-${item}`}
              type="button"
              role="tab"
              aria-selected={tab === item}
              onClick={() => {
                setFocus(undefined);
                setActiveHero(undefined);
                setTab(item);
              }}
            >
              {t(`tabs.${item}`)}
            </button>
          ))}
        </div>
        <div className="outfitter-actions flex items-center gap-2">
          <button
            type="button"
            className="header-link"
            disabled={currentAccountId == null}
            onClick={() => setImportOpen(true)}
          >
            {t('page.import')}
          </button>
          <AccountBar
            accounts={accounts}
            currentId={currentAccountId}
            onChange={async () => {
              setActiveHero(undefined);
              await reload();
            }}
          />
        </div>
      </div>

      {loadError ? <p className="text-danger mb-4 text-sm">{loadError}</p> : null}
      {loading ? <OutfitterSkeleton chrome={false} label={t('common.loading')} /> : null}
      {!loading && accounts.length === 0 ? (
        <p className="text-muted text-sm">{t('page.noAccounts')}</p>
      ) : null}

      {shownTab === 'gear' && currentAccountId != null ? (
        <GearTab
          key={currentAccountId}
          onDelete={(id) => deleteItem('gear', id)}
          gear={gear}
          onWorkshop={(id, tool) => {
            setFocus({ id, tool });
            setTab('reroll');
            window.scrollTo(0, 0);
          }}
          onAdd={() => openGear(null)}
          onEdit={openGear}
        />
      ) : null}
      {shownTab === 'artifacts' && currentAccountId != null ? (
        <ArtifactsTab
          key={currentAccountId}
          onDelete={(id) => deleteItem('artifacts', id)}
          artifacts={artifacts}
          onAdd={() => openArtifact(null)}
          onEdit={openArtifact}
        />
      ) : null}
      {shownTab === 'reroll' ? (
        <RerollTab
          key={currentAccountId}
          gear={gear}
          focus={focus}
          onOpenGear={openGear}
          onSave={savePlan}
        />
      ) : null}
      {shownTab === 'equipment' ? (
        <EquipmentTab
          key={currentAccountId}
          initialHero={activeHero}
          onOptimize={(slug) => openHero(slug, 'outfit')}
          heroes={heroes}
          gear={gear}
          artifacts={artifacts}
          onSaved={reload}
        />
      ) : null}
      {shownTab === 'outfit' ? (
        <OutfitTab
          key={currentAccountId}
          initialHero={activeHero}
          onEquipment={(slug) => openHero(slug, 'equipment')}
          artifacts={artifacts}
          heroes={heroes}
          gear={gear}
          onSaved={reload}
        />
      ) : null}

      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} onImported={reload} />
      <GearFormModal
        open={gearFormOpen}
        gear={editingGear}
        existingGear={gear}
        heroes={heroes}
        error={formError}
        onClose={() => setGearFormOpen(false)}
        onSave={saveGear}
        onDelete={editingGear ? () => deleteEditing('gear', editingGear.id) : undefined}
      />

      <ArtifactFormModal
        open={artifactFormOpen}
        artifact={editingArtifact}
        catalog={artifactCatalog}
        existingArtifacts={artifacts}
        error={formError}
        onClose={() => setArtifactFormOpen(false)}
        onSave={saveArtifact}
        onDelete={
          editingArtifact ? () => deleteEditing('artifacts', editingArtifact.id) : undefined
        }
      />
    </div>
  );
}

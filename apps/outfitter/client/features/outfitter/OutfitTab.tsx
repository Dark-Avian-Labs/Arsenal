import { apiFetch, Button, MaterialSymbol, Modal, SelectDropdown } from '@dark-avian-labs/ui';
import { GEAR_SLOTS, gearSetBadgeSrc } from '@shared/catalog';
import { computeFinalStats } from '@shared/formulas';
import {
  OUTFIT_ROLES,
  SCORE_STAT_KEYS,
  SCORE_STAT_LABELS,
  type OutfitRoleId,
  type ScoreStatKey,
} from '@shared/optimizer';
import { loadoutStatBag } from '@shared/pieceStats';
import { LEFT_SETS, RIGHT_SETS, setsSortedByTier } from '@shared/sets';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FieldSelect } from './FieldSelect';
import { GearTile, type GearView } from './GearTile';
import type { OptimizerWorkerMessage, OptimizerWorkerRequest } from './optimizer.worker';
import { OutfitStatsList, gearToPieceInput, heroBase } from './tabShared';
import type { ArtifactView, HeroRow, OutfitResult } from './types';
import { WorIcon, classIconSrc } from './worIcons';

const DAMAGE_ROLE = OUTFIT_ROLES[0];

function OutfitCheck({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="stats-bar-toggle"
      aria-pressed={checked}
      onClick={() => onChange(!checked)}
    >
      <span className={`stats-bar-toggle-indicator ${checked ? 'is-on' : ''}`} aria-hidden="true">
        <MaterialSymbol
          name={checked ? 'check' : 'close'}
          filled={checked}
          className="leading-none"
          style={{ fontSize: 14 }}
        />
      </span>
      <span>{label}</span>
    </button>
  );
}

export function OutfitTab({
  heroes,
  gear,
  artifacts,
  initialHero,
  onEquipment,
  onSaved,
}: {
  heroes: HeroRow[];
  gear: GearView[];
  artifacts: ArtifactView[];
  initialHero?: string;
  onEquipment: (slug: string) => void;
  onSaved: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [outfitHero, setOutfitHero] = useState(initialHero ?? '');
  const [roleId, setRoleId] = useState<OutfitRoleId>(DAMAGE_ROLE.id);
  const [weights, setWeights] = useState<Partial<Record<ScoreStatKey, number>>>({
    ...DAMAGE_ROLE.weights,
  });
  const [minimums, setMinimums] = useState<Partial<Record<ScoreStatKey, number>>>({
    ...DAMAGE_ROLE.minimums,
  });
  const [desiredLeft, setDesiredLeft] = useState('');
  const [desiredRight, setDesiredRight] = useState('');
  const [forceSets, setForceSets] = useState(false);
  const [includeEquipped, setIncludeEquipped] = useState(true);
  const [includeOthersEquipped, setIncludeOthersEquipped] = useState(false);
  const [results, setResults] = useState<OutfitResult[]>([]);
  const [saving, setSaving] = useState(false);
  const [calcMessage, setCalcMessage] = useState<string | null>(null);
  const [calcProgress, setCalcProgress] = useState<number | null>(null);
  const [calcSearching, setCalcSearching] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const calcSeqRef = useRef(0);
  const [heroDraft, setHeroDraft] = useState<HeroRow | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);

  const outfitHeroRow = heroes.find((hero) => hero.slug === outfitHero) ?? null;

  const worn = gear
    .filter((p) => p.equipped_hero_slug === outfitHero)
    .sort((a, b) => GEAR_SLOTS.indexOf(a.slot) - GEAR_SLOTS.indexOf(b.slot));
  const artifact = artifacts.find((a) => a.equipped_hero_slug === outfitHero);
  const baseline =
    outfitHeroRow && (worn.length || artifact)
      ? computeFinalStats(
          heroBase(outfitHeroRow),
          loadoutStatBag(worn.map(gearToPieceInput), artifact),
        )
      : undefined;

  useEffect(() => {
    setHeroDraft(outfitHeroRow);
    setStatsError(null);
  }, [outfitHeroRow]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  function applyRole(id: OutfitRoleId): void {
    const role = OUTFIT_ROLES.find((entry) => entry.id === id);
    if (!role) return;
    setRoleId(id);
    setWeights({ ...role.weights });
    setMinimums({ ...role.minimums });
  }

  function cancelCalculate(): void {
    calcSeqRef.current += 1;
    workerRef.current?.terminate();
    workerRef.current = null;
    setCalcProgress(null);
    setCalcSearching(false);
  }

  function calculate(): void {
    if (!outfitHero || !outfitHeroRow || calcProgress != null) return;
    const runId = calcSeqRef.current + 1;
    calcSeqRef.current = runId;
    setCalcMessage(null);
    setResults([]);
    setCalcProgress(0);
    setCalcSearching(true);

    workerRef.current?.terminate();
    const worker = new Worker(new URL('./optimizer.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    const finish = () => {
      if (workerRef.current === worker) {
        worker.terminate();
        workerRef.current = null;
      }
      if (calcSeqRef.current === runId) {
        setCalcProgress(null);
        setCalcSearching(false);
      }
    };

    worker.onmessage = (event: MessageEvent<OptimizerWorkerMessage>) => {
      const msg = event.data;
      if (msg.id !== runId) return;
      if (msg.type === 'progress') {
        setCalcProgress(msg.total > 0 ? msg.done / msg.total : 1);
        return;
      }
      if (msg.type === 'error') {
        setCalcMessage(msg.error);
        finish();
        return;
      }
      setResults(msg.results);
      if (msg.results.length === 0) {
        setCalcMessage(t('outfit.noMatch'));
      }
      finish();
    };

    worker.onerror = () => {
      if (calcSeqRef.current !== runId) return;
      setCalcMessage(t('outfit.calcFailed'));
      finish();
    };

    const payload: OptimizerWorkerRequest = {
      id: runId,
      request: {
        hero: heroBase(outfitHeroRow),
        artifact,
        pieces: gear.map(gearToPieceInput),
        weights,
        minimums,
        desiredLeftSet: desiredLeft || null,
        desiredRightSet: desiredRight || null,
        forceSets,
        includeEquippedHeroSlug: includeEquipped ? outfitHero : null,
        includeOthersEquipped,
        heroSlug: outfitHero,
      },
    };
    worker.postMessage(payload);
  }

  async function saveResult(result: OutfitResult): Promise<void> {
    if (saving) return;
    setSaving(true);
    const response = await apiFetch('/api/outfit/save', {
      method: 'POST',
      body: JSON.stringify({
        hero_slug: outfitHero,
        piece_ids: result.pieces.map((piece) => piece.id),
      }),
    }).catch(() => null);
    if (!response?.ok) {
      setSaving(false);
      setCalcMessage(t('outfit.saveFailed'));
      return;
    }
    await onSaved();
    setSaving(false);
    if (initialHero) onEquipment(outfitHero);
    else {
      setResults([]);
      setCalcMessage(t('outfit.saved'));
    }
  }

  async function saveHeroStats(): Promise<void> {
    if (!heroDraft || !outfitHeroRow) return;
    const stats = {
      hp: heroDraft.hp,
      atk: heroDraft.atk,
      def: heroDraft.def,
      atk_interval: heroDraft.atk_interval,
      rr_auto: heroDraft.rr_auto,
      rr_attack: heroDraft.rr_attack,
      rr_attacked: heroDraft.rr_attacked,
    };
    if (Object.values(stats).some((value) => Number.isNaN(value))) {
      setHeroDraft(outfitHeroRow);
      return;
    }
    const keys = Object.keys(stats) as (keyof typeof stats)[];
    if (keys.every((key) => stats[key] === outfitHeroRow[key])) return;
    setStatsError(null);
    setResults([]);
    const response = await apiFetch(`/api/heroes/${heroDraft.slug}/stats`, {
      method: 'PATCH',
      body: JSON.stringify(stats),
    }).catch(() => null);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setStatsError(body?.error ?? t('outfit.statsFailed'));
      return;
    }
    await onSaved();
  }

  return (
    <>
      <div className="table-container p-4">
        <div className="grid gap-6 lg:grid-cols-[28rem_minmax(0,1fr)]">
          <div className="min-w-0">
            {initialHero && (
              <button
                className="btn btn-secondary outfit-back mb-3"
                onClick={() => onEquipment(initialHero)}
                disabled={saving}
              >
                <MaterialSymbol name="arrow_back" />
                {t('tabs.equipment')}
              </button>
            )}
            <FieldSelect
              className="w-full min-w-0"
              label={t('outfit.hero')}
              value={outfitHero}
              options={[
                { value: '', label: t('outfit.selectHero') },
                ...heroes.map((hero) => ({ value: hero.slug, label: hero.name })),
              ]}
              onChange={(v) => {
                if (saving) return;
                setResults([]);
                setCalcMessage(null);
                setOutfitHero(v);
              }}
            />
            {heroDraft ? (
              <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
                {(
                  [
                    ['hp', 'HP'],
                    ['atk', 'ATK'],
                    ['def', 'DEF'],
                    ['atk_interval', 'Interval'],
                    ['rr_auto', 'RR Auto'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="form-group block">
                    <span>{label}</span>
                    <input
                      className="form-input mt-1 w-full"
                      type="number"
                      value={Number.isNaN(heroDraft[key]) ? '' : heroDraft[key]}
                      onChange={(event) =>
                        setHeroDraft({ ...heroDraft, [key]: event.target.valueAsNumber })
                      }
                      onBlur={() => void saveHeroStats()}
                    />
                  </label>
                ))}
              </div>
            ) : null}
            {statsError ? <p className="text-danger mt-2 text-sm">{statsError}</p> : null}
            <div className="mt-4 grid grid-cols-2 gap-3">
              <FieldSelect
                className="min-w-0"
                label={t('outfit.leftSet')}
                value={desiredLeft}
                options={[
                  { value: '', label: t('common.any') },
                  ...setsSortedByTier(LEFT_SETS).map((set) => ({
                    value: set.key,
                    label: set.name,
                    iconSrc: gearSetBadgeSrc(set.key),
                  })),
                ]}
                onChange={setDesiredLeft}
              />
              <FieldSelect
                className="min-w-0"
                label={t('outfit.rightSet')}
                value={desiredRight}
                options={[
                  { value: '', label: t('common.any') },
                  ...setsSortedByTier(RIGHT_SETS).map((set) => ({
                    value: set.key,
                    label: set.name,
                    iconSrc: gearSetBadgeSrc(set.key),
                  })),
                ]}
                onChange={setDesiredRight}
              />
            </div>
            <div className="outfit-checks">
              <OutfitCheck
                checked={forceSets}
                label={t('outfit.forceSets')}
                onChange={setForceSets}
              />
              <OutfitCheck
                checked={includeEquipped}
                label={t('outfit.includeEquipped')}
                onChange={setIncludeEquipped}
              />
              <OutfitCheck
                checked={includeOthersEquipped}
                label={t('outfit.includeOthers')}
                onChange={setIncludeOthersEquipped}
              />
            </div>
            <h3 className="mt-5 text-sm font-semibold">{t('outfit.role')}</h3>
            <div className="outfit-roles" role="group" aria-label={t('outfit.role')}>
              {OUTFIT_ROLES.map((role) => (
                <button
                  key={role.id}
                  type="button"
                  className={roleId === role.id ? 'outfit-role active' : 'outfit-role'}
                  aria-pressed={roleId === role.id}
                  onClick={() => applyRole(role.id)}
                >
                  <WorIcon src={classIconSrc(role.classKey)} alt="" size={28} />
                  <span>{t(`outfit.roles.${role.id}`, { defaultValue: role.label })}</span>
                </button>
              ))}
            </div>
            <h3 className="mt-5 text-sm font-semibold">{t('outfit.weights')}</h3>
            <p className="text-muted mt-1 text-xs">{t('outfit.weightsHint')}</p>
            {SCORE_STAT_KEYS.filter((key) => (weights[key] ?? 0) > 0).map((key) => (
              <label key={key} className="mt-2 block text-xs">
                <span className="text-muted flex justify-between">
                  {SCORE_STAT_LABELS[key]}
                  <span>{weights[key] ?? 0}</span>
                </span>
                <input
                  className="w-full"
                  type="range"
                  min={0}
                  max={10}
                  step={1}
                  value={weights[key] ?? 0}
                  aria-label={SCORE_STAT_LABELS[key]}
                  onChange={(event) => {
                    const next = { ...weights };
                    const value = Number(event.target.value);
                    if (value <= 0) delete next[key];
                    else next[key] = value;
                    setWeights(next);
                  }}
                />
              </label>
            ))}
            <SelectDropdown
              className="mt-2 w-full"
              value=""
              placeholder={t('outfit.addStat')}
              buttonAriaLabel={t('outfit.addStat')}
              preserveOrder
              disabled={SCORE_STAT_KEYS.every((key) => (weights[key] ?? 0) > 0)}
              options={SCORE_STAT_KEYS.filter((key) => (weights[key] ?? 0) <= 0).map((key) => ({
                value: key,
                label: SCORE_STAT_LABELS[key],
              }))}
              onChange={(value) => {
                if (!value) return;
                setWeights({ ...weights, [value as ScoreStatKey]: 5 });
              }}
            />
            <h3 className="mt-5 text-sm font-semibold">{t('outfit.minimums')}</h3>
            <p className="text-muted mt-1 text-xs">{t('outfit.minimumsHint')}</p>
            {SCORE_STAT_KEYS.filter((key) => minimums[key] != null).map((key) => (
              <label key={key} className="form-group mt-2 block text-sm">
                <span>{SCORE_STAT_LABELS[key]}</span>
                <input
                  className="form-input mt-1 w-full"
                  type="number"
                  value={Number.isNaN(minimums[key]) ? '' : minimums[key]}
                  aria-label={t('outfit.minimumAria', { stat: SCORE_STAT_LABELS[key] })}
                  onChange={(event) => {
                    const next = { ...minimums };
                    if (event.target.value === '') delete next[key];
                    else next[key] = Number(event.target.value);
                    setMinimums(next);
                  }}
                />
              </label>
            ))}
            <SelectDropdown
              className="mt-2 w-full"
              value=""
              placeholder={t('outfit.addLimit')}
              buttonAriaLabel={t('outfit.addLimit')}
              preserveOrder
              disabled={SCORE_STAT_KEYS.every((key) => minimums[key] != null)}
              options={SCORE_STAT_KEYS.filter((key) => minimums[key] == null).map((key) => ({
                value: key,
                label: SCORE_STAT_LABELS[key],
              }))}
              onChange={(value) => {
                if (!value) return;
                setMinimums({ ...minimums, [value as ScoreStatKey]: Number.NaN });
              }}
            />
            <Button
              className="mt-4 w-full"
              variant="accent"
              disabled={!outfitHero || saving || calcProgress != null}
              onClick={() => void calculate()}
            >
              {t('outfit.calculate')}
            </Button>
          </div>
          <div className="min-w-0">
            {baseline && outfitHeroRow && (
              <section className="outfit-current glass-shell">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold">
                    {outfitHeroRow.name} · {t('equipment.current')}
                  </h3>
                  <button
                    disabled={saving}
                    className="btn btn-secondary"
                    onClick={() => onEquipment(outfitHero)}
                  >
                    <MaterialSymbol name="arrow_back" />
                    {t('tabs.equipment')}
                  </button>
                </div>
                <div className="outfit-result-body">
                  <OutfitStatsList stats={baseline} />
                  <div>
                    <div className="outfit-result-gear">
                      {worn.map((piece) => (
                        <GearTile key={piece.id} gear={piece} showEquipped={false} />
                      ))}
                    </div>
                    {artifact && (
                      <p className="text-muted mt-2 text-sm">
                        {t('equipment.artifact')} · {artifact.name} +{artifact.level}
                      </p>
                    )}
                  </div>
                </div>
                {results.length > 0 && (
                  <p className="text-muted mt-3 text-sm">{t('equipment.compare')}</p>
                )}
              </section>
            )}
            {calcMessage ? <p className="text-muted mb-3 text-sm">{calcMessage}</p> : null}
            <div className="grid gap-4">
              {results.map((result, index) => (
                <section key={index} className="outfit-option glass-shell min-w-0 p-4">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold">{t('outfit.result', { n: index + 1 })}</h3>
                    <Button
                      variant="accent"
                      disabled={saving}
                      onClick={() => void saveResult(result)}
                    >
                      {initialHero ? t('equipment.equip') : t('common.save')}
                    </Button>
                  </div>
                  <div className="outfit-result-body">
                    {outfitHeroRow ? (
                      <OutfitStatsList stats={result.stats} baseline={baseline} />
                    ) : null}
                    <div className="outfit-result-gear">
                      {result.pieces.map((piece) => {
                        const full = gear.find((row) => row.id === piece.id);
                        return full ? (
                          <div
                            key={piece.id}
                            className={
                              baseline && full.equipped_hero_slug !== outfitHero
                                ? 'outfit-change'
                                : undefined
                            }
                          >
                            <GearTile gear={full} />
                          </div>
                        ) : null;
                      })}
                    </div>
                  </div>
                </section>
              ))}
            </div>
          </div>
        </div>
      </div>
      <Modal
        open={calcProgress != null}
        onClose={cancelCalculate}
        className="glass-modal-surface max-w-md"
        ariaLabelledBy="outfit-calc-title"
      >
        <h2 id="outfit-calc-title">{t('outfit.calculating')}</h2>
        <p className="text-muted mt-2 text-sm">
          {calcSearching
            ? t('outfit.searching', { percent: Math.round((calcProgress ?? 0) * 100) })
            : t('outfit.preparing')}
        </p>
        <div
          className="outfit-calc-progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round((calcProgress ?? 0) * 100)}
        >
          {calcSearching ? (
            <div
              className="outfit-calc-progress__fill"
              style={{ width: `${Math.max(Math.round((calcProgress ?? 0) * 100), 4)}%` }}
            />
          ) : (
            <div className="outfit-calc-progress__fill outfit-calc-progress__fill--busy" />
          )}
        </div>
        <div className="modal-actions">
          <Button variant="cancel" onClick={cancelCalculate}>
            {t('common.cancel')}
          </Button>
        </div>
      </Modal>
    </>
  );
}

import { apiFetch, Button, MaterialSymbol, Modal, SelectDropdown } from '@dark-avian-labs/ui';
import {
  GEAR_SLOTS,
  gearSetBadgeSrc,
  CLASS_DISPLAY_NAMES,
  FACTION_DISPLAY_NAMES,
  SLOT_LABELS,
  type GearSlot,
  trimNumber,
} from '@shared/catalog';
import { computeFinalStats, BASE_CRIT_DMG } from '@shared/formulas';
import {
  OUTFIT_ROLES,
  SCORE_STAT_KEYS,
  SCORE_STAT_LABELS,
  type OutfitRoleId,
  type ScoreStatKey,
} from '@shared/optimizer';
import { loadoutStatBag } from '@shared/pieceStats';
import { LEFT_SETS, RIGHT_SETS, SET_BY_KEY, setsSortedByTier } from '@shared/sets';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FieldSelect } from './FieldSelect';
import { EmptySlotTile, GearTile, type GearView } from './GearTile';
import type { OptimizerWorkerMessage, OptimizerWorkerRequest } from './optimizer.worker';
import { statRows, gearToPieceInput, heroBase } from './tabShared';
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
  const [outfitHero, setOutfitHero] = useState(
    () =>
      initialHero ??
      heroes.find((h) => gear.some((g) => g.equipped_hero_slug === h.slug))?.slug ??
      heroes[0]?.slug ??
      '',
  );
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
  const [locked, setLocked] = useState<Partial<Record<GearSlot, number>>>({});
  const [picker, setPicker] = useState(false);
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState(false);
  const [selected, setSelected] = useState(0);
  const [lastRun, setLastRun] = useState('');
  const [run, setRun] = useState<{ gear: GearView[]; results: OutfitResult[] } | null>(null);
  const results = run?.gear === gear ? run.results : [];
  const board = useRef<HTMLElement>(null);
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
  const baseline = outfitHeroRow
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

  const signature = JSON.stringify([
    locked,
    weights,
    minimums,
    desiredLeft,
    desiredRight,
    forceSets,
    includeEquipped,
    includeOthersEquipped,
  ]);
  const stale = signature !== lastRun;
  function toggle(piece: GearView) {
    const next = { ...locked };
    if (next[piece.slot] === piece.id) delete next[piece.slot];
    else next[piece.slot] = piece.id;
    setLocked(next);
    setCalcMessage(null);
  }
  function calculate(): void {
    if (!outfitHero || !outfitHeroRow || calcProgress != null) return;
    const runId = calcSeqRef.current + 1;
    calcSeqRef.current = runId;
    setCalcMessage(null);
    setRun(null);
    setLastRun(signature);
    setSelected(0);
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
      setRun({ gear, results: msg.results });
      requestAnimationFrame(() => board.current?.scrollIntoView({ block: 'nearest' }));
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
        locked,
        // The solver measures bonus crit damage. The UI shows total crit damage.
        minimums:
          minimums.critDmg == null
            ? minimums
            : { ...minimums, critDmg: minimums.critDmg - BASE_CRIT_DMG },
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
    if (saving || stale) return;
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
      setRun(null);
      setLocked({});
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
    if (keys.every((key) => stats[key] === outfitHeroRow[key])) {
      setEdit(false);
      return;
    }
    setStatsError(null);
    setSaving(true);
    setRun(null);
    const response = await apiFetch(`/api/heroes/${heroDraft.slug}/stats`, {
      method: 'PATCH',
      body: JSON.stringify(stats),
    }).catch(() => null);
    if (!response?.ok) {
      const body = (await response?.json().catch(() => null)) as { error?: string } | null;
      setSaving(false);
      setStatsError(body?.error ?? t('outfit.statsFailed'));
      return;
    }
    await onSaved();
    setSaving(false);
    setEdit(false);
  }
  const hero = outfitHeroRow;
  if (!hero || !baseline) return <p className="glass-shell p-6">{t('outfit.noHeroes')}</p>;
  const pinned = GEAR_SLOTS.flatMap((slot) => (locked[slot] ? [slot] : []));
  const priorities = SCORE_STAT_KEYS.filter((key) => weights[key] != null || minimums[key] != null);
  const columns = [
    { pieces: worn, stats: baseline },
    ...results.map((result) => ({
      pieces: result.pieces.map((p) => gear.find((g) => g.id === p.id)!),
      stats: result.stats,
    })),
  ];
  const bonusKeys = SCORE_STAT_KEYS.slice(9).filter(
    (key) => priorities.includes(key) || columns.some((c) => c.stats[key] !== 0),
  );
  const rows = columns.map(({ stats }) => [
    ...statRows(stats),
    ...bonusKeys.map(
      (key) =>
        [SCORE_STAT_LABELS[key], key === 'damageTaken' ? -stats[key] : stats[key], '%'] as const,
    ),
  ]);
  const names = [t('outfit.equipped'), ...results.map((_, i) => t('outfit.result', { n: i + 1 }))];
  const lockedConflict = pinned.some((slot) => {
    const item = gear.find((g) => g.id === locked[slot]);
    const set = slot === 'weapon' || slot === 'armor' ? desiredLeft : desiredRight;
    return (
      !item ||
      (forceSets && set && item.set_key !== set) ||
      (!includeOthersEquipped && item.equipped_hero_slug && item.equipped_hero_slug !== outfitHero)
    );
  });
  const visibility = (index: number) =>
    index === 0 || index === selected + 1 ? '' : 'opt-alternate';
  function slots(pieces: GearView[]) {
    return (
      <div className="opt-slots" data-hover-group>
        {GEAR_SLOTS.map((slot) => {
          const piece = pieces.find((p) => p.slot === slot);
          const active = piece && locked[slot] === piece.id;
          const label = piece
            ? t(active ? 'outfit.unlock' : 'outfit.lock', {
                slot: SLOT_LABELS[slot],
                set: SET_BY_KEY[piece.set_key]?.name,
              })
            : '';
          return (
            <div key={slot} className="opt-piece" data-locked={active}>
              {piece ? (
                <>
                  <GearTile gear={piece} size={48} showEquipped={false} />
                  <button
                    title={label}
                    aria-label={label}
                    aria-pressed={active}
                    disabled={saving}
                    onClick={() => toggle(piece)}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      aria-hidden="true"
                    >
                      <rect x="4" y="10" width="16" height="12" rx="3" />
                      <path d={active ? 'M7 10V7a5 5 0 0 1 10 0v3' : 'M7 10V7a5 5 0 0 1 10 0'} />
                    </svg>
                  </button>
                </>
              ) : (
                <EmptySlotTile slot={slot} size={48} />
              )}
            </div>
          );
        })}
      </div>
    );
  }
  function sets(pieces: GearView[]) {
    return (
      <div className="opt-sets">
        {[GEAR_SLOTS.slice(0, 2), GEAR_SLOTS.slice(2)].map((side) => {
          const key = pieces.find((p) => p.slot === side[0])?.set_key;
          return (
            <span key={side[0]}>
              {key &&
              side.every((slot) => pieces.some((p) => p.slot === slot && p.set_key === key)) ? (
                <>
                  <img src={gearSetBadgeSrc(key)} alt="" />
                  {SET_BY_KEY[key]?.name}
                </>
              ) : (
                '—'
              )}
            </span>
          );
        })}
      </div>
    );
  }
  return (
    <>
      <div className="opt-header glass-shell">
        <button
          className="opt-hero"
          onClick={() => {
            setSearch('');
            setPicker(true);
          }}
          disabled={saving}
          aria-label={t('outfit.selectHero')}
        >
          <span className="opt-portrait">
            {hero.portrait_path && (
              <img
                key={hero.slug}
                src={hero.portrait_path}
                alt=""
                onError={(e) => (e.currentTarget.hidden = true)}
              />
            )}
            <WorIcon className="invert-on-light" src={classIconSrc(hero.class)} alt="" size={36} />
          </span>
          <span>
            <strong>
              {hero.name}
              <MaterialSymbol name="keyboard_arrow_down" />
            </strong>
            <span className="text-muted text-sm">
              {CLASS_DISPLAY_NAMES[hero.class]} · {FACTION_DISPLAY_NAMES[hero.faction]}
            </span>
          </span>
        </button>
        {sets(worn)}
        {artifact && (
          <span className="text-sm">
            <small className="text-muted block">{t('equipment.artifact')}</small>
            {artifact.name} +{artifact.level}
          </span>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            className="btn btn-secondary"
            disabled={saving}
            onClick={() => {
              setEdit(true);
              setHeroDraft(hero);
              setStatsError(null);
            }}
          >
            <MaterialSymbol name="edit_document" />
            {t('outfit.base')}
          </button>
          {(worn.length > 0 || artifact || initialHero) && (
            <button
              disabled={saving}
              className="btn btn-secondary"
              onClick={() => onEquipment(worn.length || artifact ? outfitHero : initialHero!)}
            >
              <MaterialSymbol name="arrow_back" />
              {t('tabs.equipment')}
            </button>
          )}
        </div>
      </div>
      <div className="opt-workspace">
        <aside className="opt-controls glass-shell">
          <h2>{t('outfit.role')}</h2>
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

          <div className="opt-priority-title">
            <h2>{t('outfit.weights')}</h2>
            <span>{t('outfit.minimums')}</span>
          </div>
          {priorities.map((key) => (
            <div className="opt-priority" key={key}>
              <label>
                <span>
                  {SCORE_STAT_LABELS[key]}
                  <b>{weights[key] ?? 0}</b>
                </span>
                <input
                  type="range"
                  min="0"
                  max="10"
                  value={weights[key] ?? 0}
                  aria-label={SCORE_STAT_LABELS[key]}
                  onChange={(e) => setWeights({ ...weights, [key]: Number(e.target.value) })}
                />
              </label>
              <input
                className="form-input"
                type="number"
                step="any"
                min={0}
                placeholder="—"
                value={minimums[key] ?? ''}
                aria-label={t('outfit.minimumAria', { stat: SCORE_STAT_LABELS[key] })}
                onChange={(e) =>
                  setMinimums({
                    ...minimums,
                    [key]: e.target.value === '' ? undefined : e.target.valueAsNumber,
                  })
                }
              />
              <button
                aria-label={t('outfit.remove', { stat: SCORE_STAT_LABELS[key] })}
                onClick={() => {
                  setMinimums({ ...minimums, [key]: undefined });
                  setWeights({ ...weights, [key]: undefined });
                }}
              >
                <MaterialSymbol name="close" />
              </button>
            </div>
          ))}
          <SelectDropdown
            className="mt-2 w-full"
            value=""
            placeholder={t('outfit.addStat')}
            buttonAriaLabel={t('outfit.addStat')}
            preserveOrder
            disabled={priorities.length === SCORE_STAT_KEYS.length}
            options={SCORE_STAT_KEYS.filter((key) => !priorities.includes(key)).map((value) => ({
              value,
              label: SCORE_STAT_LABELS[value],
            }))}
            onChange={(v) => {
              if (v) setWeights({ ...weights, [v]: 5 });
            }}
          />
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

          <div className="opt-run">
            <Button
              className="w-full"
              variant="accent"
              disabled={saving || calcProgress != null || lockedConflict}
              onClick={calculate}
            >
              {t('outfit.calculate')}
            </Button>
          </div>
        </aside>
        <section ref={board} className="opt-board glass-shell" aria-label={t('tabs.outfit')}>
          <div className="opt-summary">
            <h2>{results.length ? t('outfit.compare') : t('equipment.current')}</h2>
            {pinned.length > 0 ? (
              <button
                className="text-accent text-sm"
                onClick={() => {
                  setLocked({});
                  setCalcMessage(null);
                }}
              >
                {t('outfit.clear')}
              </button>
            ) : null}
          </div>
          {pinned.length > 0 ? (
            <div className="opt-pins">
              {pinned.map((slot) => {
                const piece = gear.find((p) => p.id === locked[slot]);
                return (
                  <button
                    key={slot}
                    onClick={() => {
                      const next = { ...locked };
                      delete next[slot];
                      setCalcMessage(null);
                      setLocked(next);
                    }}
                  >
                    {piece && (
                      <img
                        src={gearSetBadgeSrc(piece.set_key)}
                        alt={SET_BY_KEY[piece.set_key]?.name}
                      />
                    )}{' '}
                    {SLOT_LABELS[slot]} <MaterialSymbol name="close" />
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-muted text-sm">{t('outfit.pinHint')}</p>
          )}
          <p role="status" className="opt-message">
            {lockedConflict
              ? t('outfit.conflict')
              : (calcMessage ?? (results.length && stale ? t('outfit.rerun') : ''))}
          </p>
          {!results.length ? (
            <div className="opt-start">
              {slots(worn)}
              <dl>
                {rows[0]!.map(([label, value, unit]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      {trimNumber(value)}
                      {unit}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : (
            <>
              <div className="opt-choose">
                {results.map((_, i) => (
                  <button key={i} aria-pressed={selected === i} onClick={() => setSelected(i)}>
                    {names[i + 1]}
                  </button>
                ))}
              </div>
              <table className="opt-table">
                <thead>
                  <tr>
                    <th></th>
                    {names.map((name, i) => (
                      <th key={name} scope="col" className={visibility(i)}>
                        {name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr className="opt-gear-row">
                    <th scope="row">{t('tabs.gear')}</th>
                    {columns.map((col, i) => (
                      <td key={i} className={visibility(i)}>
                        {slots(col.pieces)}
                        {sets(col.pieces)}
                      </td>
                    ))}
                  </tr>
                  {rows[0]!.map(([label, base, unit], k) => {
                    const values = rows.map((row) => Number(trimNumber(row[k]![1])));
                    const best = Math.max(...values);
                    return (
                      <tr key={label}>
                        <th scope="row">{label}</th>
                        {values.map((value, i) => {
                          const delta = Number(trimNumber(value - Number(trimNumber(base))));
                          return (
                            <td
                              key={i}
                              className={visibility(i)}
                              data-best={best === value && values.some((v) => v < best)}
                            >
                              <strong>
                                {value}
                                {unit}
                              </strong>
                              {i > 0 && delta !== 0 && (
                                <small className={delta > 0 ? 'text-success' : 'text-danger'}>
                                  {delta > 0 ? '+' : ''}
                                  {delta}
                                  {unit}
                                </small>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                  <tr className="opt-actions">
                    <td />
                    <td />
                    {results.map((result, i) => {
                      const used = columns[i + 1]!.pieces.filter(
                        (p) => p.equipped_hero_slug && p.equipped_hero_slug !== outfitHero,
                      );
                      return (
                        <td key={i} className={visibility(i + 1)}>
                          {used.length ? (
                            <div className="text-warning text-xs">
                              {t('outfit.borrowed')}
                              {used.map((p) => (
                                <div key={p.id}>
                                  {SLOT_LABELS[p.slot]} ·{' '}
                                  {p.equipped_hero_name ?? p.equipped_hero_slug}
                                </div>
                              ))}
                            </div>
                          ) : (
                            <Button
                              disabled={saving || stale}
                              variant="accent"
                              onClick={() => void saveResult(result)}
                            >
                              {initialHero ? t('equipment.equip') : t('common.save')}
                            </Button>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </>
          )}
        </section>
      </div>
      <Modal
        open={picker}
        onClose={() => setPicker(false)}
        className="glass-modal-surface max-w-xl"
        ariaLabelledBy="opt-pick"
      >
        <h2 id="opt-pick">{t('outfit.selectHero')}</h2>
        <input
          type="search"
          autoFocus
          className="form-input my-3 w-full"
          placeholder={t('equipment.search')}
          aria-label={t('equipment.search')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="opt-roster">
          {heroes
            .filter((h) => h.name.toLowerCase().includes(search.trim().toLowerCase()))
            .map((h) => (
              <button
                key={h.slug}
                aria-pressed={h.slug === outfitHero}
                onClick={() => {
                  if (h.slug !== outfitHero) {
                    setLocked({});
                    setRun(null);
                    setCalcMessage(null);
                    setOutfitHero(h.slug);
                  }
                  setPicker(false);
                }}
              >
                <WorIcon src={classIconSrc(h.class)} className="invert-on-light" alt="" size={24} />
                {h.name}
              </button>
            ))}
        </div>
        <div className="modal-actions">
          <Button variant="cancel" onClick={() => setPicker(false)}>
            {t('common.close')}
          </Button>
        </div>
      </Modal>
      <Modal
        open={edit}
        onClose={() => setEdit(false)}
        className="glass-modal-surface max-w-2xl"
        ariaLabelledBy="opt-edit"
      >
        <h2 id="opt-edit">
          {hero.name} · {t('outfit.base')}
        </h2>
        {heroDraft ? (
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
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
                  step="any"
                />
              </label>
            ))}
          </div>
        ) : null}
        {statsError ? <p className="text-danger mt-2 text-sm">{statsError}</p> : null}

        <div className="modal-actions">
          <Button variant="cancel" onClick={() => setEdit(false)}>
            {t('common.cancel')}
          </Button>
          <Button disabled={saving} variant="accent" onClick={() => void saveHeroStats()}>
            {t('common.save')}
          </Button>
        </div>
      </Modal>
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

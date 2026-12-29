import { MaterialSymbol, SelectDropdown } from '@dark-avian-labs/ui';
import {
  GEAR_SLOTS,
  GEAR_STAT_LABELS,
  SLOT_LABELS,
  SUBSTAT_RANGE,
  PERCENT_STATS,
  formatStatValue,
  gaugeRatio,
  gaugeColor,
  type GearStatKey,
} from '@shared/catalog';
import { GEAR_RANKS, rateGear, RANK_SCORE } from '@shared/gearRating';
import {
  REROLL_TOOLS,
  fitForTool,
  suggestReroll,
  type RerollToolId,
  type RerollSuggestion,
} from '@shared/gearReroll';
import { SET_BY_KEY, setsSortedByTier, ALL_SETS } from '@shared/sets';
import {
  availableTools,
  destinations,
  lines,
  hammerExample,
  initialPlan,
  nextRankTarget,
  replacements,
  simulate,
  type Plan,
} from '@shared/workshop';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { GearTile, GearMainStat, type GearView } from './GearTile';
import { Inventory } from './Inventory';

type Save = (id: number, plan: Plan | null) => Promise<void>;
type Choice = RerollToolId | 'saved';
const order: Choice[] = [
  'saved',
  'advanced_refining_crystal',
  'advanced_recasting_hammer',
  'transmutation_gem',
  'refining_crystal',
  'recasting_hammer',
  'evolution_gem',
  'kukulkans_spirit',
  'primitive_spirit',
  'enchantress_spirit',
];
function material(id: RerollToolId) {
  return REROLL_TOOLS.find((tool) => tool.id === id)!;
}
function Icon({ id }: { id: Choice }) {
  if (id === 'saved') return <MaterialSymbol name="favorite" filled />;
  if (id === 'evolution_gem') return <span className="font-semibold">T2/3</span>;
  return <img src={material(id).icon} alt="" />;
}

export function RerollTab({
  gear,
  focus,
  onOpenGear,
  onSave,
}: {
  gear: GearView[];
  focus?: { id: number; tool: RerollToolId };
  onOpenGear: (piece: GearView) => void;
  onSave: Save;
}) {
  const { t } = useTranslation();
  const pieces = useMemo(
    () =>
      gear.map((piece) => ({
        ...piece,
        tools: availableTools(piece),
        suggestions: suggestReroll(piece),
        current: rateGear(piece),
        saved: piece.workshop_plan ? (JSON.parse(piece.workshop_plan) as Plan) : null,
      })),
    [gear],
  );
  const [choice, choose] = useState<Choice>(
    focus && !pieces.find((p) => p.id === focus.id)?.tools.includes(focus.tool)
      ? 'saved'
      : (focus?.tool ?? (pieces.some((p) => p.saved) ? 'saved' : 'advanced_refining_crystal')),
  );
  const [direct, setDirect] = useState(focus?.id);
  const [all, setAll] = useState(!!focus);
  const [slot, setSlot] = useState('');
  const [set, filterSet] = useState('');
  const [rank, setRank] = useState('');
  function reset() {
    setSlot('');
    filterSet('');
    setRank('');
    setAll(false);
    setDirect(undefined);
  }
  const candidates = pieces
    .flatMap((piece) => {
      const tool = choice === 'saved' ? piece.saved?.tool : choice;
      if (!tool || (!piece.tools.includes(tool) && choice !== 'saved')) return [];
      const suggestion = piece.suggestions.find((s) => s.tool === tool);
      const projected =
        choice === 'saved' && piece.saved
          ? rateGear(simulate(piece, piece.saved))
          : tool.endsWith('hammer') && suggestion
            ? rateGear(
                simulate(piece, {
                  ...initialPlan(piece, tool),
                  rolls: hammerExample(piece, piece.current.ruleName),
                }),
              )
            : suggestion?.projected;
      const fit = suggestion ? fitForTool(piece, suggestion) : null;
      const ideal = tool === 'evolution_gem' || !!fit?.ideal;
      return [
        {
          ...piece,
          tool,
          suggestion,
          projected,
          ideal,
          score: fit?.score ?? RANK_SCORE[piece.current.rank],
        },
      ];
    })
    .sort((a, b) => Number(b.ideal) - Number(a.ideal) || b.score - a.score);
  const rows = candidates.filter(
    (p) =>
      (all || p.ideal || choice === 'saved') &&
      (!slot || slot === p.slot) &&
      (!rank || rank === p.current.rank) &&
      (!set || p.set_key === set),
  );
  const label = (id: Choice) => (id === 'saved' ? t('workshop.saved') : material(id).label);
  const count = (id: Choice) =>
    pieces.filter((p) => (id === 'saved' ? p.saved : p.tools.includes(id))).length;
  const toolbar = (
    <>
      <div className="workshop-tools">
        {order.map((id) => (
          <button
            key={id}
            title={label(id)}
            aria-label={label(id)}
            aria-pressed={choice === id}
            onClick={() => {
              reset();
              choose(id);
            }}
          >
            <Icon id={id} />
            <span>{count(id)}</span>
          </button>
        ))}
      </div>
      <div className="workshop-caption">
        <div>
          <h2 className="font-semibold">{label(choice)}</h2>
          <p className="text-muted text-xs">
            {choice === 'saved'
              ? t('workshop.savedHelp')
              : t('reroll.hints.' + choice, { defaultValue: material(choice).hint })}
          </p>
        </div>
        {choice !== 'saved' && choice !== 'evolution_gem' && (
          <label className="shrink-0 text-sm">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />{' '}
            {t('workshop.all')}
          </label>
        )}
      </div>
      {choice !== 'saved' && (choice.endsWith('hammer') || choice.endsWith('crystal')) && (
        <p className="text-muted mt-1 text-xs">
          {t(choice.endsWith('hammer') ? 'workshop.hammer' : 'workshop.scenario')}
        </p>
      )}
      {candidates.length > 0 &&
        !rows.length &&
        !all &&
        choice !== 'saved' &&
        !candidates.some((p) => p.ideal) && <p className="mt-2 text-sm">{t('workshop.noFit')}</p>}
    </>
  );
  return (
    <div className="workshop">
      <Inventory
        key={choice}
        kind="reroll"
        initialId={direct}
        toolbar={toolbar}
        items={rows}
        total={candidates.length}
        empty={choice === 'saved' ? t('workshop.saveHelp') : t('workshop.none')}
        reset={reset}
        onEdit={onOpenGear}
        filters={
          <>
            <SelectDropdown
              buttonAriaLabel={t('filters.type')}
              value={slot}
              onChange={setSlot}
              options={[
                { value: '', label: t('workshop.slots') },
                ...GEAR_SLOTS.map((value) => ({ value, label: SLOT_LABELS[value] })),
              ]}
            />
            <SelectDropdown
              buttonAriaLabel={t('filters.set')}
              value={set}
              onChange={filterSet}
              options={[
                { value: '', label: t('filters.allSets') },
                ...setsSortedByTier(ALL_SETS)
                  .filter((s) => candidates.some((p) => p.set_key === s.key))
                  .map((s) => ({ value: s.key, label: s.name })),
              ]}
            />
            <SelectDropdown
              buttonAriaLabel={t('filters.rating')}
              value={rank}
              onChange={setRank}
              options={[
                { value: '', label: t('inventory.rank') },
                ...GEAR_RANKS.map((value) => ({ value, label: value })),
              ]}
            />
          </>
        }
        renderTile={(piece) => (
          <>
            <span className="gear-stamp__face">
              <GearTile gear={piece} size={88} hover={false} />
              {piece.saved && (
                <span className="gear-stamp__rank text-accent">
                  <MaterialSymbol name="favorite" filled />
                </span>
              )}
            </span>
            <strong className="gear-stamp__set">{SET_BY_KEY[piece.set_key]?.name}</strong>
            <span className="text-muted text-xs">
              <GearMainStat
                stat={piece.main_stat}
                value={piece.main_value}
                bonus={piece.main_bonus}
              />
            </span>
            <span className="workshop-rank">
              <b data-rank={piece.current.rank} className="gear-rating__rank">
                {piece.current.rank}
              </b>
              {piece.projected && piece.projected.rank !== piece.current.rank && (
                <>
                  {' '}
                  →{' '}
                  <b className="gear-rating__rank" data-rank={piece.projected.rank}>
                    {piece.projected.rank}
                  </b>
                </>
              )}
              {choice === 'saved' && <Icon id={piece.tool} />}
            </span>
          </>
        )}
        renderDetails={(piece) => (
          <Simulator
            piece={piece}
            gear={gear}
            tool={piece.tool}
            saved={piece.saved}
            suggestion={piece.suggestion}
            onSave={onSave}
          />
        )}
      />
    </div>
  );
}

function Simulator({
  piece,
  gear,
  tool,
  saved,
  suggestion,
  onSave,
}: {
  piece: GearView;
  gear: GearView[];
  tool: RerollToolId;
  saved: Plan | null;
  suggestion?: RerollSuggestion;
  onSave: Save;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const options = destinations(piece, tool);
  const original = lines(piece);
  const supported = availableTools(piece).includes(tool);
  const initial = initialPlan(piece, tool, suggestion);
  const matches = saved?.tool === tool;
  const valid =
    matches &&
    supported &&
    Object.keys(saved.rolls).every((stat) => original.some((l) => l.stat === stat)) &&
    (!saved.stat || original.some((l) => l.stat === saved.stat)) &&
    (!saved.replacement || replacements(piece, saved.stat).includes(saved.replacement)) &&
    (!saved.set || options.some((s) => s.key === saved.set));
  const [plan, change] = useState<Plan>(valid ? saved : initial);
  const simulated = simulate(piece, plan);
  const current = rateGear(piece),
    after = rateGear(simulated);
  const rolls = lines(simulated);
  const fit = suggestion && fitForTool(piece, suggestion);
  const gem = tool === 'transmutation_gem';
  const crystal = tool.endsWith('crystal');
  const hammer = tool.endsWith('hammer');
  const target = useMemo(
    () => (crystal && plan.stat ? nextRankTarget(piece, plan.stat) : null),
    [piece, crystal, plan.stat],
  );
  const changed = JSON.stringify(plan) !== JSON.stringify(saved);
  const example = plan.set
    ? gear
        .filter(
          (g) =>
            g.slot === piece.slot &&
            g.main_stat === piece.main_stat &&
            SET_BY_KEY[g.set_key]?.tier === SET_BY_KEY[plan.set!]?.tier,
        )
        .reduce((max, g) => Math.max(max, g.main_value), 0)
    : 0;
  async function save(value: Plan | null) {
    setBusy(true);
    setFailed(false);
    try {
      await onSave(piece.id, value);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="inventory-art">
        <GearTile gear={piece} size={92} hover={false} showEquipped={false} />
      </div>
      <div className="text-center">
        <h2 id="inspector-name">
          {SET_BY_KEY[piece.set_key]?.name} · {SLOT_LABELS[piece.slot]}
        </h2>
        <GearMainStat stat={piece.main_stat} value={piece.main_value} bonus={piece.main_bonus} />
      </div>
      <div className="workshop-action">
        <Icon id={tool} />
        <strong>{material(tool).label}</strong>
      </div>
      {!supported || (matches && !valid) ? (
        <p className="text-warning text-sm">{t('workshop.stale')}</p>
      ) : null}
      {supported && (
        <>
          {saved && !matches && (
            <p className="text-accent text-xs">
              {t('workshop.savedFor', { name: material(saved.tool).label })}
            </p>
          )}
          {!fit && !plan.set && <p className="text-muted text-sm">{t('workshop.manual')}</p>}
          {fit && !plan.set && (
            <p className="text-muted text-sm">
              {t('workshop.fit', { wanted: fit.wanted, high: fit.high })}{' '}
              {fit.ideal && t('workshop.match')}
            </p>
          )}
          {tool.endsWith('_spirit') && piece.prefix !== 'none' && (
            <p className="text-warning text-sm">{t('reroll.needsBullion')}</p>
          )}
          {options.length > 0 && (
            <>
              <SelectDropdown
                buttonAriaLabel={t('workshop.destination')}
                value={plan.set ?? ''}
                onChange={(set) => change({ ...plan, set })}
                options={options.map((s) => ({
                  value: s.key,
                  label: 'T' + s.tier + ' · ' + s.name,
                }))}
              />
              {!example && <p className="text-muted text-sm">{t('workshop.noExample')}</p>}
              {!!example && (
                <p className="text-sm">
                  {t('workshop.example', { value: formatStatValue(piece.main_stat, example) })}
                </p>
              )}
            </>
          )}
          {(gem || crystal) && (
            <SelectDropdown
              buttonAriaLabel={t('workshop.line')}
              value={plan.stat ?? ''}
              onChange={(v) => {
                const stat = v as GearStatKey;
                change({
                  ...plan,
                  stat,
                  replacement: gem ? (replacements(piece, stat)[0] ?? null) : null,
                  rolls: {},
                });
              }}
              options={original.map((l) => ({ value: l.stat, label: GEAR_STAT_LABELS[l.stat] }))}
            />
          )}
          {gem && (
            <SelectDropdown
              buttonAriaLabel={t('workshop.replace')}
              value={plan.replacement ?? ''}
              onChange={(v) => change({ ...plan, replacement: v as GearStatKey })}
              options={replacements(piece, plan.stat).map((value) => ({
                value,
                label: '→ ' + GEAR_STAT_LABELS[value],
              }))}
            />
          )}
          {hammer && suggestion && (
            <button
              className="text-accent text-sm hover:underline"
              onClick={() => change({ ...plan, rolls: hammerExample(piece, current.ruleName) })}
            >
              {t('workshop.try', { value: '2 × 75%' })}
            </button>
          )}
          <div className="inventory-rolls">
            {original.map((l, i) => {
              const next = rolls[i];
              const adjustable = hammer || (crystal && plan.stat === l.stat);
              const diff = next.value !== l.value || next.stat !== l.stat;
              const ratio = gaugeRatio(next.stat, next.value);
              return (
                <div key={l.slot}>
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span>
                      {GEAR_STAT_LABELS[l.stat]}
                      {next.stat !== l.stat ? ' → ' + GEAR_STAT_LABELS[next.stat] : ''}
                    </span>
                    <span>
                      {formatStatValue(l.stat, l.value)}
                      {diff && (
                        <b className="text-accent"> → {formatStatValue(next.stat, next.value)}</b>
                      )}
                    </span>
                  </div>
                  {adjustable ? (
                    <input
                      type="range"
                      className="w-full"
                      aria-label={GEAR_STAT_LABELS[l.stat]}
                      min={SUBSTAT_RANGE[l.stat].min}
                      max={SUBSTAT_RANGE[l.stat].max}
                      step={PERCENT_STATS.has(l.stat) ? 0.1 : 1}
                      value={next.value}
                      onChange={(e) =>
                        change({
                          ...plan,
                          rolls: { ...plan.rolls, [l.stat]: Number(e.target.value) },
                        })
                      }
                    />
                  ) : (
                    <div className="stat-gauge__track">
                      <div
                        className="stat-gauge__fill"
                        style={{ width: ratio * 100 + '%', background: gaugeColor(ratio) }}
                      />
                    </div>
                  )}
                  {crystal && adjustable && (
                    <p className="text-muted text-xs">
                      {target ? (
                        <button
                          className="text-accent hover:underline"
                          onClick={() => change({ ...plan, rolls: { [l.stat]: target } })}
                        >
                          {t('workshop.target', { value: formatStatValue(l.stat, target) })}
                        </button>
                      ) : (
                        t('workshop.noTarget')
                      )}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-between">
            <strong>
              {current.rank} →{' '}
              <span className="gear-rating__rank" data-rank={after.rank}>
                {after.rank}
              </span>
            </strong>
            <button className="text-accent text-xs" onClick={() => change(initial)}>
              {t('workshop.reset')}
            </button>
          </div>
          <p className="text-muted text-xs">
            {current.ruleName ?? t('filters.noRule')}
            {current.ruleName !== after.ruleName && <> → {after.ruleName ?? t('filters.noRule')}</>}
          </p>
          {current.ruleName && !after.ruleName && (
            <p className="text-warning text-sm">{t('reroll.drops', { rule: current.ruleName })}</p>
          )}
          <p className="text-muted text-xs">{t('workshop.preview')}</p>
        </>
      )}
      <div className="flex gap-2">
        {supported && (!matches || changed || !valid) && (
          <button disabled={busy} className="btn btn-accent flex-1" onClick={() => void save(plan)}>
            {t(saved ? 'workshop.update' : 'workshop.save')}
          </button>
        )}
        {saved && (
          <button
            className="btn btn-secondary flex-1"
            disabled={busy}
            onClick={() => void save(null)}
          >
            {t('workshop.remove')}
          </button>
        )}
      </div>
      {failed && <p role="alert">{t('workshop.failed')}</p>}
    </>
  );
}

import { MaterialSymbol, Modal } from '@dark-avian-labs/ui';
import { useTranslation } from 'react-i18next';

import { useCompare, type CompareSnapshot } from '../../context/CompareContext';
import { formatPercent } from '../../utils/damage';
import { getElementColor } from '../../utils/elements';

interface CompareModalProps {
  onClose: () => void;
}

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(1)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(2)}k`;
  if (n >= 100) return n.toFixed(1);
  return n.toFixed(2);
}

type BestDir = 'high' | 'low';

interface StatRow {
  label: string;
  getValue: (s: CompareSnapshot) => number;
  format: (n: number) => string;
  best: BestDir;
}

const STAT_ROWS: StatRow[] = [
  {
    label: 'Total Damage',
    getValue: (s) => s.calc.modded.totalDamage,
    format: (n) => n.toFixed(1),
    best: 'high',
  },
  {
    label: 'Critical Chance',
    getValue: (s) => s.calc.modded.critChance,
    format: formatPercent,
    best: 'high',
  },
  {
    label: 'Critical Multiplier',
    getValue: (s) => s.calc.modded.critMultiplier,
    format: (n) => `${n.toFixed(1)}x`,
    best: 'high',
  },
  {
    label: 'Status Chance',
    getValue: (s) => s.calc.modded.statusChance,
    format: formatPercent,
    best: 'high',
  },
  {
    label: 'Fire Rate',
    getValue: (s) => s.calc.modded.fireRate,
    format: (n) => n.toFixed(2),
    best: 'high',
  },
  {
    label: 'Multishot',
    getValue: (s) => s.calc.modded.multishot,
    format: (n) => n.toFixed(2),
    best: 'high',
  },
  {
    label: 'Magazine',
    getValue: (s) => s.calc.modded.magazineSize,
    format: (n) => String(Math.round(n)),
    best: 'high',
  },
  {
    label: 'Reload',
    getValue: (s) => s.calc.modded.reloadTime,
    format: (n) => `${n.toFixed(2)}s`,
    best: 'low',
  },
];

const DPS_ROWS: StatRow[] = [
  {
    label: 'Avg Hit',
    getValue: (s) => s.calc.averageHit,
    format: fmt,
    best: 'high',
  },
  {
    label: 'Burst DPS',
    getValue: (s) => s.calc.burstDps,
    format: fmt,
    best: 'high',
  },
  {
    label: 'Sustained DPS',
    getValue: (s) => s.calc.sustainedDps,
    format: fmt,
    best: 'high',
  },
  {
    label: 'Status/sec',
    getValue: (s) => s.calc.statusPerSec,
    format: (n) => n.toFixed(2),
    best: 'high',
  },
];

function bestIndex(values: number[], dir: BestDir): number {
  if (values.length === 0) return -1;
  let best = 0;
  for (let i = 1; i < values.length; i++) {
    if (dir === 'high' ? values[i] > values[best] : values[i] < values[best]) {
      best = i;
    }
  }
  const allEqual = values.every((v) => Math.abs(v - values[best]) < 0.001);
  return allEqual ? -1 : best;
}

export function CompareModal({ onClose }: CompareModalProps) {
  const { t } = useTranslation();
  const { snapshots } = useCompare();

  if (snapshots.length < 2) return null;
  const cols = snapshots.length;

  const allElements = new Set<string>();
  for (const snap of snapshots) {
    for (const e of snap.elementBreakdown) allElements.add(e.type);
  }
  const elementTypes = [...allElements];

  return (
    <Modal
      open
      onClose={onClose}
      className="glass-modal-surface max-h-[calc(100vh-6rem)] w-full max-w-4xl overflow-y-auto p-6 shadow-2xl"
      ariaLabelledBy="compare-modal-title"
    >
      <div className="mb-6 flex items-center justify-between">
        <h2 id="compare-modal-title" className="text-foreground text-lg font-semibold">
          {t('compare.modalTitle')}
        </h2>
        <button
          type="button"
          className="text-muted hover:text-foreground rounded-ui-sm flex items-center justify-center p-1 transition-colors"
          onClick={onClose}
          aria-label={t('compare.close')}
        >
          <MaterialSymbol name="close" style={{ fontSize: 24 }} />
        </button>
      </div>

      <div
        className={`mb-4 grid gap-3`}
        style={{ gridTemplateColumns: `160px repeat(${cols}, 1fr)` }}
      >
        <div />
        {snapshots.map((snap) => (
          <div key={snap.id} className="text-center">
            {snap.weaponImage && (
              <img
                src={`/images${snap.weaponImage}`}
                alt={snap.weaponName}
                className="rounded-ui mx-auto mb-2 h-14 w-14 object-cover"
                onError={(e) => {
                  (e.target as HTMLImageElement).style.display = 'none';
                }}
              />
            )}
            <div className="text-foreground text-sm font-semibold">{snap.label}</div>
            <div className="text-muted text-xs">{snap.weaponName}</div>
          </div>
        ))}
      </div>

      <SectionLabel>{t('compare.moddedStats')}</SectionLabel>
      <div className="space-y-0.5">
        {STAT_ROWS.map((row) => {
          const values = snapshots.map(row.getValue);
          const best = bestIndex(values, row.best);
          return (
            <StatRowView
              key={row.label}
              label={row.label}
              values={values}
              format={row.format}
              bestIdx={best}
              cols={cols}
            />
          );
        })}
      </div>

      <SectionLabel>DPS</SectionLabel>
      <div className="space-y-0.5">
        {DPS_ROWS.map((row) => {
          const values = snapshots.map(row.getValue);
          const best = bestIndex(values, row.best);
          return (
            <StatRowView
              key={row.label}
              label={row.label}
              values={values}
              format={row.format}
              bestIdx={best}
              cols={cols}
            />
          );
        })}
      </div>

      {elementTypes.length > 0 && (
        <>
          <SectionLabel>{t('compare.elementBreakdown')}</SectionLabel>
          <div className="space-y-0.5">
            {elementTypes.map((elType) => {
              const values = snapshots.map((s) => {
                const entry = s.elementBreakdown.find((e) => e.type === elType);
                return entry?.value ?? 0;
              });
              const best = bestIndex(values, 'high');
              const color = getElementColor(elType);
              return (
                <div
                  key={elType}
                  className="rounded-ui-sm grid items-center gap-3 px-2 py-1.5"
                  style={{
                    gridTemplateColumns: `160px repeat(${cols}, 1fr)`,
                  }}
                >
                  <span className="text-xs font-medium" style={{ color }}>
                    {elType}
                  </span>
                  {values.map((v, i) => (
                    <span
                      key={i}
                      className={`text-center font-mono text-xs tabular-nums ${
                        i === best ? 'text-success font-bold' : 'text-foreground'
                      }`}
                    >
                      {v > 0 ? fmt(v) : '-'}
                    </span>
                  ))}
                </div>
              );
            })}
            <div
              className="border-glass-divider grid items-center gap-3 border-t px-2 pt-1.5"
              style={{ gridTemplateColumns: `160px repeat(${cols}, 1fr)` }}
            >
              <span className="text-muted text-xs font-semibold">{t('compare.total')}</span>
              {(() => {
                const vals = snapshots.map((ss) => ss.totalElementDamage);
                const bestTotalIdx = bestIndex(vals, 'high');
                return snapshots.map((s, i) => (
                  <span
                    key={i}
                    className={`text-center font-mono text-xs font-semibold tabular-nums ${
                      i === bestTotalIdx ? 'text-success' : 'text-foreground'
                    }`}
                  >
                    {fmt(s.totalElementDamage)}
                  </span>
                ));
              })()}
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="text-muted mt-5 mb-2 text-[10px] font-semibold tracking-wider uppercase">
      {children}
    </div>
  );
}

function StatRowView({
  label,
  values,
  format,
  bestIdx,
  cols,
}: {
  label: string;
  values: number[];
  format: (n: number) => string;
  bestIdx: number;
  cols: number;
}) {
  return (
    <div
      className="rounded-ui-sm grid items-center gap-3 px-2 py-1.5 even:bg-white/[0.02]"
      style={{ gridTemplateColumns: `160px repeat(${cols}, 1fr)` }}
    >
      <span className="text-muted text-xs">{label}</span>
      {values.map((v, i) => (
        <span
          key={i}
          className={`text-center font-mono text-xs tabular-nums ${
            i === bestIdx ? 'text-success font-bold' : 'text-foreground'
          }`}
        >
          {format(v)}
        </span>
      ))}
    </div>
  );
}

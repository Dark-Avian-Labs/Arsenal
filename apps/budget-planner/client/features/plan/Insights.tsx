import { useTranslation } from 'react-i18next';

import { computeMonthTotals, frequencyMonths, amountForMonth } from '../../../shared/dueThisMonth';
import {
  shiftMonth,
  formatMonthLabel,
  type PlanMonth,
  isSameMonth,
} from '../../../shared/planMonth';
import { formatMoney } from '../../lib/format';
import type { PlanDetail } from '../../lib/types';

export function Insights({
  data,
  onSelect,
}: {
  data: PlanDetail;
  onSelect: (m: PlanMonth) => void;
}) {
  const {
    t,
    i18n: { language: locale },
  } = useTranslation();
  const money = (n: number, signed = false) => formatMoney(n, data.plan.currency, locale, signed);
  const { year, month } = data.month;
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(year, month, i)).filter(
    (m, i, all) => !i || !isSameMonth(m, all[i - 1]!),
  );
  const series = months.map((m) => ({
    ...m,
    ...computeMonthTotals(data.entries, m.year, m.month),
  }));
  const max = Math.max(1, ...series.flatMap((m) => [m.expenseCents, m.incomeCents]));
  const costs = data.categories
    .map((c) => ({
      name: c.name,
      value: computeMonthTotals(
        data.entries.filter((e) => e.category_id === c.id),
        year,
        month,
      ).expenseCents,
    }))
    .filter((c) => c.value)
    .sort((a, b) => b.value - a.value);
  const reserves = data.entries
    .filter((e) => e.kind !== 'income' && frequencyMonths(e.frequency) > 1)
    .map((e) => ({
      name: e.name,
      value: months.reduce((sum, m) => sum + (amountForMonth(e, m.year, m.month) ?? 0), 0),
    }))
    .filter((e) => e.value)
    .sort((a, b) => b.value - a.value);
  return (
    <div className="grid gap-4">
      <section className="glass-shell budget-card">
        <header>
          <h2>{t('budget.forecast')}</h2>
          <span className="text-muted text-sm">{t('budget.planned')}</span>
        </header>
        <div className="flex gap-4 text-sm">
          <span className="text-success">● {t('plan.income')}</span>
          <span className="text-accent">● {t('plan.expenses')}</span>
        </div>
        <div className="budget-chart">
          {series.map((m) => {
            const label = formatMonthLabel(m.year, m.month, locale);
            return (
              <button
                key={label}
                onClick={() => onSelect({ year: m.year, month: m.month })}
                title={[
                  label,
                  t('plan.income') + ' ' + money(m.incomeCents),
                  t('plan.expenses') + ' ' + money(m.expenseCents),
                ].join(' · ')}
              >
                <span>
                  <i style={{ height: (m.incomeCents / max) * 100 + '%' }} />
                  <i style={{ height: (m.expenseCents / max) * 100 + '%' }} />
                </span>
                {label.split(' ')[0]?.slice(0, 3)}
                <small className={m.netCents < 0 ? 'text-danger' : ''}>
                  {money(m.netCents, true)}
                </small>
              </button>
            );
          })}
        </div>
      </section>
      <div className="budget-pair">
        {[costs, reserves].map((items, i) => (
          <section key={i} className="glass-shell budget-card">
            <header>
              <h2>{t(i ? 'budget.reserve' : 'budget.byCategory')}</h2>
              <strong>
                {money(
                  Math.round(items.reduce((sum, e) => sum + e.value, 0) / (i ? months.length : 1)),
                )}
              </strong>
            </header>
            {i === 1 && <p className="text-muted text-sm">{t('budget.reserveHint')}</p>}
            <dl>
              {items.map((e, j) => (
                <div key={j}>
                  <dt>{e.name}</dt>
                  <dd>{money(i ? Math.round(e.value / months.length) : e.value)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}

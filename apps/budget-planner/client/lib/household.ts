import { computeMonthTotals } from '../../shared/dueThisMonth';
import { monthKey } from '../../shared/planMonth';
import type { Contribution, PlanDetail } from './types';

export function household(data: PlanDetail, draft?: Contribution) {
  const { year, month } = data.month;
  const key = monthKey(year, month);
  const rows = [...data.accounts, null].map((account) => {
    const entries = data.entries.filter((e) => e.account_id === (account?.id ?? null));
    return {
      account,
      transfer: 0,
      payments: [] as { name: string; cents: number }[],
      ...computeMonthTotals(entries, year, month),
    };
  });
  for (const row of rows) {
    const id = row.account?.id;
    if (!id) continue;
    const rules = data.contributions?.filter((c) => c.account_id === id);
    const rule =
      draft?.account_id === id
        ? draft
        : (rules?.find((c) => c.period === key) ?? rules?.find((c) => !c.period));
    if (!rule) continue;
    const left = rows.find((r) => r.account?.id === rule.first_id),
      right = rows.find((r) => r.account?.id === rule.second_id);
    if (!left?.account || !right?.account || left === right) continue;
    const needed = Math.max(0, -row.netCents);
    const first = Math.min(needed, rule.first_cents ?? Math.round((needed * rule.share) / 10000));
    left.transfer -= first;
    right.transfer -= needed - first;
    row.transfer += needed;
    row.payments = [
      { name: left.account.name, cents: first },
      { name: right.account.name, cents: needed - first },
    ];
  }
  return rows.filter((r) => r.account || r.expenseCents || r.incomeCents);
}

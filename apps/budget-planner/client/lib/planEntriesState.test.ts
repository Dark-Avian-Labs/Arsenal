import { describe, expect, it } from 'vitest';

import { household } from './household';
import { applyEntryToPlan, removeEntryFromPlan } from './planEntriesState';
import type { Entry, PlanDetail } from './types';

function entry(overrides: Partial<Entry> & Pick<Entry, 'id' | 'name'>): Entry {
  return {
    plan_id: 'p1',
    category_id: 'cat1',
    account_id: null,
    amount_cents: 1000,
    kind: 'expense',
    frequency: 'monthly',
    due_day: 1,
    due_month: null,
    due_year: null,
    comment: null,
    provider: null,
    end_date: null,
    final_amount_cents: null,
    archived_at: null,
    sort_order: 0,
    ...overrides,
  };
}

function plan(entries: Entry[]): PlanDetail {
  return {
    plan: { id: 'p1', name: 'Home', currency: 'EUR', owner_user_id: 'u1' },
    role: 'owner',
    categories: [],
    archivedEntryCounts: {},
    accounts: [],
    entries,
    totals: { expenseCents: 0, incomeCents: 0, netCents: 0 },
    month: { year: 2026, month: 8 },
    members: [],
    pendingInvites: [],
  };
}

describe('applyEntryToPlan', () => {
  it('inserts and updates entries in place while recomputing totals', () => {
    const inserted = applyEntryToPlan(plan([]), entry({ id: 'e1', name: 'Rent', amount_cents: 500 }));
    expect(inserted.entries.map((row) => row.id)).toEqual(['e1']);
    expect(inserted.totals.expenseCents).toBe(500);

    const updated = applyEntryToPlan(inserted, entry({ id: 'e1', name: 'Rent', amount_cents: 800 }));
    expect(updated.entries).toHaveLength(1);
    expect(updated.totals.expenseCents).toBe(800);
  });

  it('drops a once entry archived for a different month', () => {
    const current = entry({ id: 'e1', name: 'July fee', frequency: 'once', due_month: 7, due_year: 2026 });
    const archived = {
      ...current,
      archived_at: '2026-08-01 00:00:00',
    };
    const next = applyEntryToPlan(plan([current]), archived);
    expect(next.entries).toEqual([]);
    expect(next.totals.expenseCents).toBe(0);
  });

  it('keeps an archived once entry when viewing its due month', () => {
    const archived = entry({
      id: 'e1',
      name: 'August fee',
      frequency: 'once',
      due_month: 8,
      due_year: 2026,
      archived_at: '2026-09-01 00:00:00',
      amount_cents: 250,
    });
    const next = applyEntryToPlan(plan([]), archived);
    expect(next.entries).toHaveLength(1);
    expect(next.totals.expenseCents).toBe(250);
  });
});

describe('removeEntryFromPlan', () => {
  it('removes the row and recomputes totals', () => {
    const keep = entry({ id: 'keep', name: 'Keep', amount_cents: 100, sort_order: 0 });
    const gone = entry({ id: 'gone', name: 'Gone', amount_cents: 400, sort_order: 1 });
    const next = removeEntryFromPlan(plan([keep, gone]), 'gone');
    expect(next.entries.map((row) => row.id)).toEqual(['keep']);
    expect(next.totals.expenseCents).toBe(100);
  });
});

it('splits the joint shortfall to the cent, with an exact override for only one month', () => {
  const data = plan([
    entry({ id: 'a', name: 'Power', amount_cents: 1201, account_id: 'joint' }),
    entry({ id: 'b', name: 'Credit', amount_cents: 200, kind: 'income', account_id: 'joint' }),
  ]);
  data.accounts = ['left', 'right', 'joint'].map((id) => ({
    id,
    name: id,
    plan_id: 'p1',
    color: 'blue',
    sort_order: 0,
    purpose: id === 'joint' ? 'shared' : 'personal',
  }));
  const rule = {
    account_id: 'joint',
    first_id: 'left',
    second_id: 'right',
    share: 5000,
    first_cents: null,
    period: '',
  };
  data.contributions = [rule, { ...rule, period: '2026-08', first_cents: 300 }];
  const balances = () => household(data).map((r) => r.netCents + r.transfer);
  expect(balances()).toEqual([-300, -701, 0]);
  data.month.month++;
  expect(balances()).toEqual([-501, -500, 0]);
});

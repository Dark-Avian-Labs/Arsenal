import type { EntryFrequency, EntryKind } from '../../shared/schemas';

export type { EntryFrequency, EntryKind };

export type MemberRole = 'owner' | 'editor' | 'viewer';

export interface PlanSummary {
  id: string;
  name: string;
  currency: string;
  owner_user_id: string;
  role: MemberRole;
}

export interface Category {
  id: string;
  plan_id: string;
  name: string;
  sort_order: number;
}

export interface Contribution {
  account_id: string;
  period: string;
  first_id: string;
  second_id: string;
  share: number;
  first_cents: number | null;
}
export interface Account {
  purpose?: 'personal' | 'shared' | 'savings';
  id: string;
  plan_id: string;
  name: string;
  color: string;
  sort_order: number;
}

export interface Entry {
  id: string;
  plan_id: string;
  category_id: string;
  account_id: string | null;
  name: string;
  amount_cents: number;
  kind: EntryKind;
  frequency: EntryFrequency;
  due_day: number;
  due_month: number | null;
  due_year: number | null;
  comment: string | null;
  provider: string | null;
  start_date?: string | null;
  amount_history?: Record<string, number>;
  end_date: string | null;
  final_amount_cents: number | null;
  archived_at: string | null;
  sort_order: number;
}

interface MonthTotals {
  expenseCents: number;
  incomeCents: number;
  netCents: number;
}

export interface PlanDetail {
  plan: {
    id: string;
    name: string;
    currency: string;
    owner_user_id: string;
  };
  role: MemberRole;
  categories: Category[];
  archivedEntryCounts: Record<string, number>;
  accounts: Account[];
  contributions?: Contribution[];
  entries: Entry[];
  totals: MonthTotals;
  month: { year: number; month: number };
  members: PlanMember[];
  pendingInvites: PendingInvite[];
}

interface PlanMember {
  id: string;
  email: string;
  role: MemberRole;
}

interface PendingInvite {
  id: string;
  email: string;
  role: 'editor' | 'viewer';
  expires_at: string;
}

export interface Me {
  id: string;
  email: string;
  locale: string;
  defaultPlanId: string | null;
}

export function canEdit(role: MemberRole): boolean {
  return role === 'owner' || role === 'editor';
}

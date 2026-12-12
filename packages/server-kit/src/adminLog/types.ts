export const ADMIN_EVENT_CATEGORIES = [
  'auth',
  'admin_change',
  'sync',
  'import',
  'ops',
  'security',
] as const;
export type AdminEventCategory = (typeof ADMIN_EVENT_CATEGORIES)[number];

export const ADMIN_EVENT_LEVELS = ['info', 'warn', 'error'] as const;
export type AdminEventLevel = (typeof ADMIN_EVENT_LEVELS)[number];

export const ADMIN_RUN_STATUSES = ['running', 'succeeded', 'failed'] as const;
export type AdminRunStatus = (typeof ADMIN_RUN_STATUSES)[number];
export type AdminRunFinalStatus = Exclude<AdminRunStatus, 'running'>;

/** Injectable clock so retention, dedupe, and lease rules are testable. */
export type AdminLogClock = () => Date;

export const systemClock: AdminLogClock = () => new Date();

export interface AdminEvent {
  id: number;
  ts: string;
  appId: string;
  category: AdminEventCategory;
  action: string;
  level: AdminEventLevel;
  actorHash: string | null;
  actorMasked: string | null;
  target: string | null;
  summary: string;
  details: unknown;
  runId: number | null;
  dedupeKey: string | null;
  count: number;
}

export interface AdminRun {
  id: number;
  appId: string;
  kind: string;
  status: AdminRunStatus;
  actorHash: string | null;
  actorMasked: string | null;
  startedAt: string;
  finishedAt: string | null;
  heartbeatAt: string | null;
  summary: unknown;
  error: string | null;
}

export type RunLogLineLevel = 'progress' | AdminEventLevel;

export interface RunLogLine {
  ts: string;
  level: RunLogLineLevel;
  message: string;
}

export type AdminLogUpdate =
  | { type: 'event'; event: AdminEvent }
  | { type: 'run'; run: AdminRun }
  | { type: 'line'; appId: string; runId: number; line: RunLogLine };

export interface AdminLogPage<T> {
  items: T[];
  /** Opaque cursor for the next (older) page, or null on the last page. */
  nextCursor: string | null;
}

export function isAdminEventCategory(value: unknown): value is AdminEventCategory {
  return typeof value === 'string' && (ADMIN_EVENT_CATEGORIES as readonly string[]).includes(value);
}

export function isAdminEventLevel(value: unknown): value is AdminEventLevel {
  return typeof value === 'string' && (ADMIN_EVENT_LEVELS as readonly string[]).includes(value);
}

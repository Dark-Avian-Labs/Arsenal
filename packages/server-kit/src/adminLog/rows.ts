import { maskActorHash } from './actor.ts';
import type {
  AdminEvent,
  AdminEventCategory,
  AdminEventLevel,
  AdminRun,
  AdminRunStatus,
} from './types.ts';

export interface AdminEventRow {
  id: number;
  ts: string;
  app_id: string;
  category: string;
  action: string;
  level: string;
  actor_hash: string | null;
  target: string | null;
  summary: string;
  details_json: string | null;
  run_id: number | null;
  dedupe_key: string | null;
  count: number;
}

export interface AdminRunRow {
  id: number;
  app_id: string;
  kind: string;
  status: string;
  actor_hash: string | null;
  started_at: string;
  finished_at: string | null;
  heartbeat_at: string | null;
  summary_json: string | null;
  error_text: string | null;
  lock_token: string | null;
}

export const ADMIN_EVENT_COLUMNS =
  'id, ts, app_id, category, action, level, actor_hash, target, summary, details_json, run_id, dedupe_key, count';

export const ADMIN_RUN_COLUMNS =
  'id, app_id, kind, status, actor_hash, started_at, finished_at, heartbeat_at, summary_json, error_text, lock_token';

const MAX_SUMMARY_CHARS = 500;
const MAX_DETAILS_BYTES = 16 * 1024;
const MAX_ERROR_CHARS = 4000;

function parseJson(value: string | null): unknown {
  if (value == null) return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

export function toAdminEvent(row: AdminEventRow): AdminEvent {
  return {
    id: row.id,
    ts: row.ts,
    appId: row.app_id,
    category: row.category as AdminEventCategory,
    action: row.action,
    level: row.level as AdminEventLevel,
    actorHash: row.actor_hash,
    actorMasked: row.actor_hash ? maskActorHash(row.actor_hash) : null,
    target: row.target,
    summary: row.summary,
    details: parseJson(row.details_json),
    runId: row.run_id,
    dedupeKey: row.dedupe_key,
    count: row.count,
  };
}

export function toAdminRun(row: AdminRunRow): AdminRun {
  return {
    id: row.id,
    appId: row.app_id,
    kind: row.kind,
    status: row.status as AdminRunStatus,
    actorHash: row.actor_hash,
    actorMasked: row.actor_hash ? maskActorHash(row.actor_hash) : null,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    heartbeatAt: row.heartbeat_at,
    summary: parseJson(row.summary_json),
    error: row.error_text,
  };
}

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export function normalizeSummary(summary: string, fallback: string): string {
  const trimmed = summary.trim();
  return truncate(trimmed === '' ? fallback : trimmed, MAX_SUMMARY_CHARS);
}

export function normalizeErrorText(error: string | null | undefined): string | null {
  if (error == null) return null;
  const trimmed = error.trim();
  return trimmed === '' ? null : truncate(trimmed, MAX_ERROR_CHARS);
}

/** Serializes details for storage; oversized payloads are replaced by a marker, never cut mid-JSON. */
export function serializeJson(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  let json: string | undefined;
  try {
    json = JSON.stringify(value);
  } catch {
    return JSON.stringify({ unserializable: true });
  }
  if (json === undefined) return null;
  if (Buffer.byteLength(json, 'utf8') > MAX_DETAILS_BYTES) {
    return JSON.stringify({ truncated: true, bytes: Buffer.byteLength(json, 'utf8') });
  }
  return json;
}

export function toIso(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) {
    throw new TypeError(`Invalid timestamp: ${String(value)}`);
  }
  return date.toISOString();
}

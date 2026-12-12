import type { SqliteDatabase } from '../db/sqlite.ts';
import { resolveActorHash } from './actor.ts';
import type { AdminLogBus } from './bus.ts';
import { clampLimit, decodeCursor, encodeCursor } from './pagination.ts';
import {
  ADMIN_EVENT_COLUMNS,
  normalizeSummary,
  serializeJson,
  toAdminEvent,
  toIso,
  type AdminEventRow,
} from './rows.ts';
import {
  isAdminEventCategory,
  isAdminEventLevel,
  systemClock,
  type AdminEvent,
  type AdminEventCategory,
  type AdminEventLevel,
  type AdminLogClock,
  type AdminLogPage,
} from './types.ts';

export const DEFAULT_DEDUPE_WINDOW_MS = 10 * 60 * 1000;

export interface RecordAdminEventInput {
  appId: string;
  category: AdminEventCategory;
  /** Stable machine name, e.g. "epic7.hero.update" or "catalog.sync". */
  action: string;
  level?: AdminEventLevel;
  /** Raw user id; hashed before storage and never persisted. */
  actorUserId?: string | null;
  /** Precomputed hashActor() value; wins over actorUserId. */
  actorHash?: string | null;
  target?: string | null;
  summary: string;
  /** JSON-safe context. Must not contain secrets or PII. */
  details?: unknown;
  runId?: number | null;
  /** Repeats with the same key inside the window collapse into one row with a count. */
  dedupeKey?: string | null;
}

export interface RecordAdminEventOptions {
  now?: AdminLogClock;
  dedupeWindowMs?: number;
  bus?: AdminLogBus;
}

export interface RecordAdminEventResult {
  event: AdminEvent;
  deduped: boolean;
}

function requireText(name: string, value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new TypeError(`admin event ${name} must be a non-empty string.`);
  }
  return value.trim();
}

function getEventRow(db: SqliteDatabase, id: number): AdminEventRow {
  return db
    .prepare(`SELECT ${ADMIN_EVENT_COLUMNS} FROM admin_events WHERE id = ?`)
    .get(id) as AdminEventRow;
}

/**
 * Inserts an admin event. When dedupeKey matches an event for the same app whose last
 * occurrence is inside the window, that row's count goes up, its ts moves to now, its
 * level keeps the most severe value, and summary/details take the latest values.
 */
export function recordAdminEvent(
  db: SqliteDatabase,
  input: RecordAdminEventInput,
  options: RecordAdminEventOptions = {},
): RecordAdminEventResult {
  const appId = requireText('appId', input.appId);
  const action = requireText('action', input.action);
  if (!isAdminEventCategory(input.category)) {
    throw new TypeError(`Unknown admin event category: ${String(input.category)}`);
  }
  const level = input.level ?? 'info';
  if (!isAdminEventLevel(level)) {
    throw new TypeError(`Unknown admin event level: ${String(level)}`);
  }
  const now = (options.now ?? systemClock)();
  const ts = now.toISOString();
  const windowMs = options.dedupeWindowMs ?? DEFAULT_DEDUPE_WINDOW_MS;
  const actorHash = resolveActorHash(input);
  const summary = normalizeSummary(input.summary ?? '', action);
  const detailsJson = serializeJson(input.details);
  const target = input.target?.trim() || null;
  const dedupeKey = input.dedupeKey?.trim() || null;
  const runId = input.runId ?? null;

  const write = db.transaction((): { id: number; deduped: boolean } => {
    if (dedupeKey && windowMs > 0) {
      const since = new Date(now.getTime() - windowMs).toISOString();
      const existing = db
        .prepare(
          `SELECT id FROM admin_events
           WHERE app_id = ? AND dedupe_key = ? AND ts >= ?
           ORDER BY ts DESC, id DESC LIMIT 1`,
        )
        .get(appId, dedupeKey, since) as { id: number } | undefined;
      if (existing) {
        db.prepare(
          `UPDATE admin_events SET
             count = count + 1,
             ts = ?,
             level = CASE
               WHEN level = 'error' OR ? = 'error' THEN 'error'
               WHEN level = 'warn' OR ? = 'warn' THEN 'warn'
               ELSE 'info' END,
             summary = ?,
             details_json = ?,
             actor_hash = COALESCE(?, actor_hash),
             target = COALESCE(?, target),
             run_id = COALESCE(?, run_id)
           WHERE id = ?`,
        ).run(ts, level, level, summary, detailsJson, actorHash, target, runId, existing.id);
        return { id: existing.id, deduped: true };
      }
    }
    const inserted = db
      .prepare(
        `INSERT INTO admin_events
           (ts, app_id, category, action, level, actor_hash, target, summary, details_json, run_id, dedupe_key, count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .run(
        ts,
        appId,
        input.category,
        action,
        level,
        actorHash,
        target,
        summary,
        detailsJson,
        runId,
        dedupeKey,
      );
    return { id: Number(inserted.lastInsertRowid), deduped: false };
  });

  const { id, deduped } = write();
  const event = toAdminEvent(getEventRow(db, id));
  options.bus?.publish({ type: 'event', event });
  return { event, deduped };
}

export interface AdminEventFilter {
  appId?: string;
  category?: AdminEventCategory;
  level?: AdminEventLevel;
  action?: string;
  runId?: number;
  /** Inclusive lower bound on ts. */
  since?: string | Date;
  /** Exclusive upper bound on ts. */
  until?: string | Date;
  limit?: number;
  /** Opaque cursor from a previous page; takes precedence over offset. */
  cursor?: string | null;
  offset?: number;
}

/** Newest first (by last occurrence), keyset-paginated. */
export function queryAdminEvents(
  db: SqliteDatabase,
  filter: AdminEventFilter = {},
): AdminLogPage<AdminEvent> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filter.appId) {
    where.push('app_id = ?');
    params.push(filter.appId);
  }
  if (filter.category) {
    where.push('category = ?');
    params.push(filter.category);
  }
  if (filter.level) {
    where.push('level = ?');
    params.push(filter.level);
  }
  if (filter.action) {
    where.push('action = ?');
    params.push(filter.action);
  }
  if (filter.runId !== undefined) {
    where.push('run_id = ?');
    params.push(filter.runId);
  }
  if (filter.since !== undefined) {
    where.push('ts >= ?');
    params.push(toIso(filter.since));
  }
  if (filter.until !== undefined) {
    where.push('ts < ?');
    params.push(toIso(filter.until));
  }
  const useCursor = Boolean(filter.cursor);
  if (filter.cursor) {
    const cursor = decodeCursor(filter.cursor);
    where.push('(ts < ? OR (ts = ? AND id < ?))');
    params.push(cursor.ts, cursor.ts, cursor.id);
  }
  const limit = clampLimit(filter.limit);
  const offset = useCursor ? 0 : Math.max(0, Math.trunc(filter.offset ?? 0));
  const sql = `SELECT ${ADMIN_EVENT_COLUMNS} FROM admin_events
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY ts DESC, id DESC LIMIT ? OFFSET ?`;
  const rows = db.prepare(sql).all(...params, limit + 1, offset) as AdminEventRow[];
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(toAdminEvent),
    nextCursor: rows.length > limit && last ? encodeCursor({ ts: last.ts, id: last.id }) : null,
  };
}

import { randomUUID } from 'node:crypto';

import type { SqliteDatabase } from '../db/sqlite.ts';
import { resolveActorHash } from './actor.ts';
import type { AdminLogBus } from './bus.ts';
import { clampLimit, decodeCursor, encodeCursor } from './pagination.ts';
import {
  ADMIN_RUN_COLUMNS,
  normalizeErrorText,
  serializeJson,
  toAdminRun,
  toIso,
  type AdminRunRow,
} from './rows.ts';
import {
  systemClock,
  type AdminLogClock,
  type AdminLogPage,
  type AdminRun,
  type AdminRunFinalStatus,
  type AdminRunStatus,
} from './types.ts';

/** A running run whose heartbeat is older than this can be taken over. */
export const DEFAULT_RUN_STALE_AFTER_MS = 15 * 60 * 1000;

export class AdminRunAlreadyActiveError extends Error {
  readonly activeRun: AdminRun;

  constructor(activeRun: AdminRun) {
    super(`A "${activeRun.kind}" run is already in progress (run ${activeRun.id}).`);
    this.name = 'AdminRunAlreadyActiveError';
    this.activeRun = activeRun;
  }
}

export class AdminRunLeaseLostError extends Error {
  readonly runId: number;

  constructor(runId: number) {
    super(`Run ${runId} no longer holds its lease (finished, taken over, or missing).`);
    this.name = 'AdminRunLeaseLostError';
    this.runId = runId;
  }
}

export interface StartAdminRunInput {
  appId: string;
  kind: string;
  actorUserId?: string | null;
  actorHash?: string | null;
}

export interface StartAdminRunOptions {
  now?: AdminLogClock;
  staleAfterMs?: number;
  bus?: AdminLogBus;
}

export interface AdminRunLease {
  run: AdminRun;
  /** Proof of ownership for renewAdminRun and finishAdminRun. */
  lockToken: string;
  /** The stale run this start replaced, already marked failed. */
  takenOver: AdminRun | null;
}

function getRunRow(db: SqliteDatabase, id: number): AdminRunRow | undefined {
  return db.prepare(`SELECT ${ADMIN_RUN_COLUMNS} FROM admin_runs WHERE id = ?`).get(id) as
    | AdminRunRow
    | undefined;
}

export function getAdminRun(db: SqliteDatabase, id: number): AdminRun | null {
  const row = getRunRow(db, id);
  return row ? toAdminRun(row) : null;
}

/**
 * Starts a run for (appId, kind). Only one run per kind can be running: a live one makes
 * this throw AdminRunAlreadyActiveError; one whose heartbeat is older than staleAfterMs is
 * marked failed and replaced.
 */
export function startAdminRun(
  db: SqliteDatabase,
  input: StartAdminRunInput,
  options: StartAdminRunOptions = {},
): AdminRunLease {
  const appId = input.appId?.trim();
  const kind = input.kind?.trim();
  if (!appId || !kind) {
    throw new TypeError('startAdminRun requires appId and kind.');
  }
  const now = (options.now ?? systemClock)();
  const ts = now.toISOString();
  const staleAfterMs = options.staleAfterMs ?? DEFAULT_RUN_STALE_AFTER_MS;
  const actorHash = resolveActorHash(input);
  const lockToken = randomUUID();

  const begin = db.transaction((): { runId: number; takenOverId: number | null } => {
    const active = db
      .prepare(
        `SELECT ${ADMIN_RUN_COLUMNS} FROM admin_runs
         WHERE app_id = ? AND kind = ? AND status = 'running' LIMIT 1`,
      )
      .get(appId, kind) as AdminRunRow | undefined;
    let takenOverId: number | null = null;
    if (active) {
      const lastBeat = Date.parse(active.heartbeat_at ?? active.started_at);
      const ageMs = now.getTime() - lastBeat;
      if (!Number.isNaN(lastBeat) && ageMs < staleAfterMs) {
        throw new AdminRunAlreadyActiveError(toAdminRun(active));
      }
      db.prepare(
        `UPDATE admin_runs
         SET status = 'failed', finished_at = ?, lock_token = NULL, error_text = ?
         WHERE id = ?`,
      ).run(
        ts,
        `Lease expired after ${Math.round(ageMs / 1000)}s without a heartbeat; taken over by a new run.`,
        active.id,
      );
      takenOverId = active.id;
    }
    const inserted = db
      .prepare(
        `INSERT INTO admin_runs (app_id, kind, status, actor_hash, started_at, heartbeat_at, lock_token)
         VALUES (?, ?, 'running', ?, ?, ?, ?)`,
      )
      .run(appId, kind, actorHash, ts, ts, lockToken);
    return { runId: Number(inserted.lastInsertRowid), takenOverId };
  });

  const { runId, takenOverId } = begin.immediate();
  const run = getAdminRun(db, runId)!;
  const takenOver = takenOverId === null ? null : getAdminRun(db, takenOverId);
  if (takenOver) options.bus?.publish({ type: 'run', run: takenOver });
  options.bus?.publish({ type: 'run', run });
  return { run, lockToken, takenOver };
}

/** Refreshes the heartbeat. Returns false when the lease is gone, so the caller should stop writing. */
export function renewAdminRun(
  db: SqliteDatabase,
  runId: number,
  lockToken: string,
  options: { now?: AdminLogClock } = {},
): boolean {
  const ts = (options.now ?? systemClock)().toISOString();
  const result = db
    .prepare(
      `UPDATE admin_runs SET heartbeat_at = ?
       WHERE id = ? AND status = 'running' AND lock_token = ?`,
    )
    .run(ts, runId, lockToken);
  return result.changes === 1;
}

export interface FinishAdminRunResult {
  status: AdminRunFinalStatus;
  summary?: unknown;
  error?: string | null;
  /** When given, the run only finishes if it still holds this lease. */
  lockToken?: string;
}

export function finishAdminRun(
  db: SqliteDatabase,
  runId: number,
  result: FinishAdminRunResult,
  options: { now?: AdminLogClock; bus?: AdminLogBus } = {},
): AdminRun {
  if (result.status !== 'succeeded' && result.status !== 'failed') {
    throw new TypeError(`Invalid final run status: ${String(result.status)}`);
  }
  const ts = (options.now ?? systemClock)().toISOString();
  const lockToken = result.lockToken ?? null;
  const updated = db
    .prepare(
      `UPDATE admin_runs
       SET status = ?, finished_at = ?, heartbeat_at = ?, summary_json = ?, error_text = ?, lock_token = NULL
       WHERE id = ? AND status = 'running' AND (? IS NULL OR lock_token = ?)`,
    )
    .run(
      result.status,
      ts,
      ts,
      serializeJson(result.summary),
      normalizeErrorText(result.error),
      runId,
      lockToken,
      lockToken,
    );
  if (updated.changes !== 1) {
    throw new AdminRunLeaseLostError(runId);
  }
  const run = getAdminRun(db, runId)!;
  options.bus?.publish({ type: 'run', run });
  return run;
}

export interface AdminRunFilter {
  appId?: string;
  kind?: string;
  status?: AdminRunStatus;
  since?: string | Date;
  limit?: number;
  cursor?: string | null;
  offset?: number;
}

/** Newest first by started_at, keyset-paginated. */
export function queryAdminRuns(
  db: SqliteDatabase,
  filter: AdminRunFilter = {},
): AdminLogPage<AdminRun> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filter.appId) {
    where.push('app_id = ?');
    params.push(filter.appId);
  }
  if (filter.kind) {
    where.push('kind = ?');
    params.push(filter.kind);
  }
  if (filter.status) {
    where.push('status = ?');
    params.push(filter.status);
  }
  if (filter.since !== undefined) {
    where.push('started_at >= ?');
    params.push(toIso(filter.since));
  }
  const useCursor = Boolean(filter.cursor);
  if (filter.cursor) {
    const cursor = decodeCursor(filter.cursor);
    where.push('(started_at < ? OR (started_at = ? AND id < ?))');
    params.push(cursor.ts, cursor.ts, cursor.id);
  }
  const limit = clampLimit(filter.limit);
  const offset = useCursor ? 0 : Math.max(0, Math.trunc(filter.offset ?? 0));
  const sql = `SELECT ${ADMIN_RUN_COLUMNS} FROM admin_runs
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY started_at DESC, id DESC LIMIT ? OFFSET ?`;
  const rows = db.prepare(sql).all(...params, limit + 1, offset) as AdminRunRow[];
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(toAdminRun),
    nextCursor:
      rows.length > limit && last ? encodeCursor({ ts: last.started_at, id: last.id }) : null,
  };
}

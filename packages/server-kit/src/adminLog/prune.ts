import type { SqliteDatabase } from '../db/sqlite.ts';
import { systemClock, type AdminLogClock } from './types.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface PruneAdminLogsOptions {
  /** Limit pruning to one app; defaults to every app in the database. */
  appId?: string;
  now?: AdminLogClock;
  infoRetentionDays?: number;
  warnErrorRetentionDays?: number;
  keepRunsPerKind?: number;
  failedRunRetentionDays?: number;
}

export interface PruneAdminLogsResult {
  eventsDeleted: number;
  runsDeleted: number;
}

/**
 * Retention: info events 30 days, warn/error events 90 days. Runs: the newest 50 per
 * (app, kind), plus any failed run from the last 90 days. Running runs are never pruned.
 */
export function pruneAdminLogs(
  db: SqliteDatabase,
  options: PruneAdminLogsOptions = {},
): PruneAdminLogsResult {
  const now = (options.now ?? systemClock)().getTime();
  const infoCutoff = new Date(now - (options.infoRetentionDays ?? 30) * DAY_MS).toISOString();
  const warnCutoff = new Date(now - (options.warnErrorRetentionDays ?? 90) * DAY_MS).toISOString();
  const failedCutoff = new Date(
    now - (options.failedRunRetentionDays ?? 90) * DAY_MS,
  ).toISOString();
  const keepRuns = Math.max(0, Math.trunc(options.keepRunsPerKind ?? 50));
  const appId = options.appId ?? null;

  const prune = db.transaction((): PruneAdminLogsResult => {
    const events = db
      .prepare(
        `DELETE FROM admin_events
         WHERE (? IS NULL OR app_id = ?)
           AND ((level = 'info' AND ts < ?) OR (level IN ('warn', 'error') AND ts < ?))`,
      )
      .run(appId, appId, infoCutoff, warnCutoff);
    const runs = db
      .prepare(
        `DELETE FROM admin_runs WHERE id IN (
           SELECT id FROM (
             SELECT id, status, started_at,
               ROW_NUMBER() OVER (PARTITION BY app_id, kind ORDER BY started_at DESC, id DESC) AS rn
             FROM admin_runs
             WHERE (? IS NULL OR app_id = ?)
           )
           WHERE rn > ?
             AND status <> 'running'
             AND NOT (status = 'failed' AND started_at >= ?)
         )`,
      )
      .run(appId, appId, keepRuns, failedCutoff);
    return { eventsDeleted: events.changes, runsDeleted: runs.changes };
  });
  return prune();
}

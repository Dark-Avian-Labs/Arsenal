import type { Router } from 'express';

import type { SqliteDatabase } from '../db/sqlite.ts';
import { log } from '../logger.ts';
import { AdminLogBus } from './bus.ts';
import { recordAdminEvent, type RecordAdminEventInput } from './events.ts';
import { pruneAdminLogs, type PruneAdminLogsResult } from './prune.ts';
import { createAdminLogsRouter } from './router.ts';
import { createRunLogger, type RunLogger } from './runLogger.ts';
import { finishAdminRun, startAdminRun } from './runs.ts';
import { ensureAdminLogSchema } from './schema.ts';
import type { AdminEvent, AdminEventCategory } from './types.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

export type AppAdminEventInput = Omit<RecordAdminEventInput, 'appId'>;

export interface AppAdminRunInput {
  kind: string;
  actorUserId?: string | null;
  actorHash?: string | null;
  category?: AdminEventCategory;
  action?: string;
  /** Lease age after which a leftover running row is taken over. Boot syncs pass 0. */
  staleAfterMs?: number;
}

export interface AppAdminLogOptions {
  appId: string;
  getDb: () => SqliteDatabase;
  bus?: AdminLogBus;
}

export interface AppAdminLog {
  readonly appId: string;
  readonly bus: AdminLogBus;
  /** Creates the admin log tables on the app database (once per connection). */
  ensureSchema(): SqliteDatabase;
  /** Records an event. Never throws: a logging failure must not break the mutation it describes. */
  record(input: AppAdminEventInput): AdminEvent | null;
  /**
   * Runs a synchronous job as an admin run. Progress lines stay in memory; milestones, warnings
   * and errors are persisted. The run finishes as succeeded or failed and the error is rethrown.
   */
  run<T>(
    input: AppAdminRunInput,
    job: (logger: RunLogger) => T,
    summarize?: (result: T) => unknown,
  ): T;
  /** Read-only GET /, /runs, /stream. Mount behind the app's admin gate at /api/admin/logs. */
  router(): Router;
  prune(): PruneAdminLogsResult | null;
  /** Prunes now and then once a day. Returns a stop function. */
  startDailyPrune(): () => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Console-only stand-in used when the admin run cannot be started. */
function detachedRunLogger(appId: string, kind: string): RunLogger {
  const write = (level: 'info' | 'warn' | 'error', message: string, details?: unknown) => {
    log(level, message, { appId, kind, ...(details === undefined ? {} : { details }) });
    return null as unknown as AdminEvent;
  };
  return {
    runId: -1,
    progress: () => {},
    milestone: (message, details) => write('info', message, details),
    warn: (message, details) => write('warn', message, details),
    error: (message, details) => write('error', message, details),
    lines: () => [],
    subscribe: () => () => {},
  };
}

/** One app's admin log: schema, event writer, run wrapper, read router, and retention. */
export function createAppAdminLog(options: AppAdminLogOptions): AppAdminLog {
  const appId = options.appId.trim();
  if (!appId) throw new TypeError('createAppAdminLog requires an appId.');
  const bus = options.bus ?? new AdminLogBus();
  const ready = new WeakSet<SqliteDatabase>();

  const ensureSchema = (): SqliteDatabase => {
    const db = options.getDb();
    if (!ready.has(db)) {
      ensureAdminLogSchema(db);
      ready.add(db);
    }
    return db;
  };

  const prune = (): PruneAdminLogsResult | null => {
    try {
      return pruneAdminLogs(ensureSchema(), { appId });
    } catch (error) {
      log('warn', 'admin log prune failed', { appId, error: errorMessage(error) });
      return null;
    }
  };

  return {
    appId,
    bus,
    ensureSchema,
    record(input) {
      try {
        return recordAdminEvent(ensureSchema(), { ...input, appId }, { bus }).event;
      } catch (error) {
        log('warn', 'admin event not recorded', {
          appId,
          action: input.action,
          error: errorMessage(error),
        });
        return null;
      }
    },
    run<T>(
      input: AppAdminRunInput,
      job: (logger: RunLogger) => T,
      summarize?: (result: T) => unknown,
    ): T {
      let db: SqliteDatabase | null = null;
      let runId: number | null = null;
      let lockToken: string | undefined;
      let logger: RunLogger;
      try {
        db = ensureSchema();
        const lease = startAdminRun(
          db,
          {
            appId,
            kind: input.kind,
            actorUserId: input.actorUserId ?? null,
            actorHash: input.actorHash ?? null,
          },
          { bus, staleAfterMs: input.staleAfterMs },
        );
        runId = lease.run.id;
        lockToken = lease.lockToken;
        logger = createRunLogger(db, runId, {
          bus,
          category: input.category,
          action: input.action,
        });
      } catch (error) {
        log('warn', 'admin run not recorded', {
          appId,
          kind: input.kind,
          error: errorMessage(error),
        });
        db = null;
        runId = null;
        logger = detachedRunLogger(appId, input.kind);
      }

      const finish = (status: 'succeeded' | 'failed', summary: unknown, error?: string) => {
        if (!db || runId === null) return;
        try {
          finishAdminRun(db, runId, { status, summary, error, lockToken }, { bus });
        } catch (finishError) {
          log('warn', 'admin run not finished', {
            appId,
            kind: input.kind,
            error: errorMessage(finishError),
          });
        }
      };

      let result: T;
      try {
        result = job(logger);
      } catch (error) {
        const message = errorMessage(error);
        try {
          logger.error(message);
        } catch {
          // The run row is still marked failed below.
        }
        finish('failed', undefined, message);
        throw error;
      }
      let summary: unknown;
      try {
        summary = summarize ? summarize(result) : result;
      } catch {
        summary = undefined;
      }
      finish('succeeded', summary);
      return result;
    },
    router() {
      return createAdminLogsRouter({ getDb: ensureSchema, appId, bus });
    },
    prune,
    startDailyPrune() {
      prune();
      const timer = setInterval(prune, DAY_MS);
      timer.unref?.();
      return () => clearInterval(timer);
    },
  };
}

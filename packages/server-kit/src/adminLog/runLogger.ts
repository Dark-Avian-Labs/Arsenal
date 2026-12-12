import { EventEmitter } from 'node:events';

import type { SqliteDatabase } from '../db/sqlite.ts';
import type { AdminLogBus } from './bus.ts';
import { recordAdminEvent } from './events.ts';
import { getAdminRun } from './runs.ts';
import {
  systemClock,
  type AdminEvent,
  type AdminEventCategory,
  type AdminEventLevel,
  type AdminLogClock,
  type RunLogLine,
} from './types.ts';

export const DEFAULT_RUN_LOG_MAX_LINES = 500;
const MAX_LINE_CHARS = 2000;

export interface RunLoggerOptions {
  /** Category for persisted run events. Defaults to 'sync'. */
  category?: AdminEventCategory;
  /** Action for persisted run events. Defaults to the run kind. */
  action?: string;
  /** In-memory progress buffer size. Defaults to 500. */
  maxLines?: number;
  now?: AdminLogClock;
  bus?: AdminLogBus;
}

export interface RunLogger {
  readonly runId: number;
  /** Verbose line kept in memory and streamed, never written to the database. */
  progress(message: string): void;
  /** Info event linked to the run, persisted and streamed. */
  milestone(message: string, details?: unknown): AdminEvent;
  warn(message: string, details?: unknown): AdminEvent;
  error(message: string, details?: unknown): AdminEvent;
  /** Snapshot of the buffered lines, oldest first. */
  lines(): RunLogLine[];
  subscribe(listener: (line: RunLogLine) => void): () => void;
}

export function createRunLogger(
  db: SqliteDatabase,
  runId: number,
  options: RunLoggerOptions = {},
): RunLogger {
  const run = getAdminRun(db, runId);
  if (!run) {
    throw new Error(`Admin run ${runId} does not exist.`);
  }
  const clock = options.now ?? systemClock;
  const maxLines = Math.max(1, Math.trunc(options.maxLines ?? DEFAULT_RUN_LOG_MAX_LINES));
  const category = options.category ?? 'sync';
  const action = options.action ?? run.kind;
  const buffer: RunLogLine[] = [];
  const emitter = new EventEmitter();
  emitter.setMaxListeners(0);

  const push = (level: RunLogLine['level'], message: string): void => {
    const text =
      message.length > MAX_LINE_CHARS ? `${message.slice(0, MAX_LINE_CHARS - 1)}…` : message;
    const line: RunLogLine = { ts: clock().toISOString(), level, message: text };
    buffer.push(line);
    if (buffer.length > maxLines) buffer.splice(0, buffer.length - maxLines);
    emitter.emit('line', line);
    options.bus?.publish({ type: 'line', appId: run.appId, runId, line });
  };

  const persist = (level: AdminEventLevel, message: string, details?: unknown): AdminEvent => {
    push(level, message);
    return recordAdminEvent(
      db,
      {
        appId: run.appId,
        category,
        action,
        level,
        actorHash: run.actorHash,
        summary: message,
        details,
        runId,
      },
      { now: clock, bus: options.bus },
    ).event;
  };

  return {
    runId,
    progress: (message) => push('progress', message),
    milestone: (message, details) => persist('info', message, details),
    warn: (message, details) => persist('warn', message, details),
    error: (message, details) => persist('error', message, details),
    lines: () => buffer.map((line) => ({ ...line })),
    subscribe: (listener) => {
      emitter.on('line', listener);
      return () => {
        emitter.off('line', listener);
      };
    },
  };
}

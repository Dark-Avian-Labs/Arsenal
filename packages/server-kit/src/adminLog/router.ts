import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import type { SqliteDatabase } from '../db/sqlite.ts';
import type { AdminLogBus } from './bus.ts';
import { queryAdminEvents } from './events.ts';
import { AdminLogCursorError, MAX_PAGE_LIMIT } from './pagination.ts';
import { queryAdminRuns } from './runs.ts';
import {
  ADMIN_EVENT_CATEGORIES,
  ADMIN_EVENT_LEVELS,
  ADMIN_RUN_STATUSES,
  type AdminLogUpdate,
} from './types.ts';

export const DEFAULT_SSE_HEARTBEAT_MS = 25_000;

export interface AdminLogsRouterOptions {
  getDb: () => SqliteDatabase;
  /** When set, every query and stream is scoped to this app. */
  appId?: string;
  /** Live updates for GET /stream; without a bus the stream route answers 404. */
  bus?: AdminLogBus;
  heartbeatMs?: number;
}

const timestamp = z
  .string()
  .trim()
  .min(1)
  .refine((value) => !Number.isNaN(Date.parse(value)), { error: 'Must be a timestamp' })
  .transform((value) => new Date(value).toISOString());

const pageFields = {
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).optional(),
  cursor: z.string().trim().min(1).max(512).optional(),
  offset: z.coerce.number().int().min(0).max(1_000_000).optional(),
};

const eventsQuery = z.object({
  category: z.enum(ADMIN_EVENT_CATEGORIES).optional(),
  level: z.enum(ADMIN_EVENT_LEVELS).optional(),
  action: z.string().trim().min(1).max(200).optional(),
  runId: z.coerce.number().int().positive().optional(),
  since: timestamp.optional(),
  until: timestamp.optional(),
  ...pageFields,
});

const runsQuery = z.object({
  kind: z.string().trim().min(1).max(200).optional(),
  status: z.enum(ADMIN_RUN_STATUSES).optional(),
  since: timestamp.optional(),
  ...pageFields,
});

const streamQuery = z.object({
  runId: z.coerce.number().int().positive().optional(),
});

function badQuery(res: Response, error: z.ZodError): void {
  res.status(400).json({ error: 'Invalid query', details: z.flattenError(error).fieldErrors });
}

function updateAppId(update: AdminLogUpdate): string {
  switch (update.type) {
    case 'event':
      return update.event.appId;
    case 'run':
      return update.run.appId;
    case 'line':
      return update.appId;
  }
}

function updateRunId(update: AdminLogUpdate): number | null {
  switch (update.type) {
    case 'event':
      return update.event.runId;
    case 'run':
      return update.run.id;
    case 'line':
      return update.runId;
  }
}

function updatePayload(update: AdminLogUpdate): unknown {
  switch (update.type) {
    case 'event':
      return update.event;
    case 'run':
      return update.run;
    case 'line':
      return { runId: update.runId, ...update.line };
  }
}

/**
 * Read-only admin log API. Mount it behind the app's admin middleware, e.g.
 * apiRouter.use('/admin/logs', requireAppAdmin, createAdminLogsRouter({ getDb, appId, bus })).
 *
 * GET /        events, newest first: category, level, action, runId, since, until, limit, cursor, offset
 * GET /runs    runs, newest first: kind, status, since, limit, cursor, offset
 * GET /stream  SSE of "event", "run", and "line" updates, optionally for one runId
 */
export function createAdminLogsRouter(options: AdminLogsRouterOptions): Router {
  const router = Router();
  const heartbeatMs = options.heartbeatMs ?? DEFAULT_SSE_HEARTBEAT_MS;

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  router.get('/', (req: Request, res: Response) => {
    const parsed = eventsQuery.safeParse(req.query);
    if (!parsed.success) {
      badQuery(res, parsed.error);
      return;
    }
    try {
      res.json(queryAdminEvents(options.getDb(), { ...parsed.data, appId: options.appId }));
    } catch (error) {
      if (error instanceof AdminLogCursorError) {
        res.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }
  });

  router.get('/runs', (req: Request, res: Response) => {
    const parsed = runsQuery.safeParse(req.query);
    if (!parsed.success) {
      badQuery(res, parsed.error);
      return;
    }
    try {
      res.json(queryAdminRuns(options.getDb(), { ...parsed.data, appId: options.appId }));
    } catch (error) {
      if (error instanceof AdminLogCursorError) {
        res.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }
  });

  router.get('/stream', (req: Request, res: Response) => {
    const bus = options.bus;
    if (!bus) {
      res.status(404).json({ error: 'Live admin log updates are not enabled.' });
      return;
    }
    const parsed = streamQuery.safeParse(req.query);
    if (!parsed.success) {
      badQuery(res, parsed.error);
      return;
    }
    const runId = parsed.data.runId ?? null;

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write('retry: 5000\n\n');
    res.write(`event: ready\ndata: ${JSON.stringify({ runId })}\n\n`);

    let closed = false;
    const unsubscribe = bus.subscribe((update) => {
      if (closed) return;
      if (options.appId && updateAppId(update) !== options.appId) return;
      if (runId !== null && updateRunId(update) !== runId) return;
      res.write(`event: ${update.type}\ndata: ${JSON.stringify(updatePayload(update))}\n\n`);
    });
    const heartbeat = setInterval(() => {
      if (!closed) res.write(': ping\n\n');
    }, heartbeatMs);
    heartbeat.unref?.();

    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearInterval(heartbeat);
      unsubscribe();
    };
    req.on('close', cleanup);
    res.on('close', cleanup);
  });

  return router;
}

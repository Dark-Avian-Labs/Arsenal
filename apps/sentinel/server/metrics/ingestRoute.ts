import { timingSafeEqualString } from '@dark-avian-labs/server-kit';
import type { NextFunction, Request, Response } from 'express';
import { Router } from 'express';

import { errorBody } from '../apiError.ts';
import { SENTINEL_INGEST_TOKEN } from '../config.ts';
import { evaluateIngestAlerts } from './alerts.ts';
import { getMetricsDb } from './db.ts';
import { parseIngestBody } from './ingestSchema.ts';
import { writeIngestSamples } from './writer.ts';

export const ingestRouter = Router();

export function hasIngestToken(req: Request): boolean {
  const header = req.headers.authorization;
  const bearer =
    typeof header === 'string' && header.startsWith('Bearer ')
      ? header.slice('Bearer '.length).trim()
      : '';
  const alt =
    typeof req.headers['x-sentinel-token'] === 'string' ? req.headers['x-sentinel-token'] : '';
  const token = bearer || alt;
  return Boolean(token) && timingSafeEqualString(token, SENTINEL_INGEST_TOKEN);
}

function requireIngestToken(req: Request, res: Response, next: NextFunction): void {
  if (!SENTINEL_INGEST_TOKEN) {
    res.status(503).json(errorBody('ingest_not_configured'));
    return;
  }
  if (!hasIngestToken(req)) {
    res.status(401).json(errorBody('unauthorized'));
    return;
  }
  next();
}

ingestRouter.post('/', requireIngestToken, (req: Request, res: Response) => {
  const parsed = parseIngestBody(req.body);
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error, code: parsed.code });
    return;
  }
  const written = writeIngestSamples(getMetricsDb(), parsed.value.samples);
  evaluateIngestAlerts(parsed.value.samples);
  res.status(204).end();
  void written;
});

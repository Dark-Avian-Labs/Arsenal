import { z } from 'zod';

export type ExitKind = 'graceful' | 'crash';

export type ProcessSample = {
  kind: 'process';
  appId: string;
  displayName?: string;
  pm2Name?: string;
  pmxModule?: boolean;
  ts?: number;
  cpu?: number;
  rssMb?: number;
  heapMb?: number;
  heapTotalMb?: number;
  heapExternalMb?: number;
  lagP50Ms?: number;
  lagP95Ms?: number;
  lagMaxMs?: number;
  elu?: number;
  uptimeSec?: number;
  gcP95Ms?: number;
  status?: string;
};

export type HttpSample = {
  kind: 'http';
  appId: string;
  displayName?: string;
  ts?: number;
  method: string;
  routePattern: string;
  statusClass: string;
  count: number;
  latencyP50Ms?: number;
  latencyP95Ms?: number;
  latencyMaxMs?: number;
};

export type ExitEvent = {
  kind: 'exit';
  appId: string;
  displayName?: string;
  ts?: number;
  exitKind: ExitKind;
  exitCode?: number;
  signal?: string;
  message?: string;
  source?: string;
};

const FORBIDDEN_KEYS = new Set([
  'ip',
  'userid',
  'user_id',
  'email',
  'cookie',
  'cookies',
  'authorization',
  'query',
  'url',
  'body',
  'headers',
  'path',
  'sessionid',
  'session_id',
]);

const BEARER_RE = /\bbearer\s+\S+/gi;
const URL_RE = /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi;
const QUERY_STRING_RE = /\?\S+/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+\b/g;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const IPV6_RE = /(?:[0-9a-fA-F]{1,4}:){2,7}[0-9a-fA-F]{0,4}|::(?:[0-9a-fA-F]{1,4}:?){1,7}/g;

function redactTelemetryText(raw: string): string {
  return raw
    .replace(BEARER_RE, 'Bearer [redacted]')
    .replace(URL_RE, '[url]')
    .replace(QUERY_STRING_RE, '')
    .replace(EMAIL_RE, '[email]')
    .replace(IPV4_RE, '[ip]')
    .replace(IPV6_RE, '[ip]');
}

const STATUS_CLASS_RE = /^[1-5]xx$/;
const METHOD_RE = /^[A-Z]{1,16}$/;
const ROUTE_RE = /^\/[A-Za-z0-9_.:\-/{}$*]*$/;
const APP_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

const optionalNumber = z.preprocess(
  (value) => (typeof value === 'number' && Number.isFinite(value) ? value : undefined),
  z.number().optional(),
);

const optionalText = z.preprocess(
  (value) => (typeof value === 'string' ? redactTelemetryText(value).trim() : undefined),
  z.string().max(128).optional(),
);

export const INGEST_MAX_AGE_MS = 10 * 60 * 1000;
const INGEST_MAX_SKEW_MS = 60 * 1000;

function clampTs(ts: number | undefined, now: number): number | undefined {
  if (ts == null) return undefined;
  if (ts > now + INGEST_MAX_SKEW_MS) return now;
  return Math.max(ts, now - INGEST_MAX_AGE_MS);
}

const appIdSchema = z.string().trim().regex(APP_ID_RE);

const processSampleSchema = z.object({
  kind: z.literal('process'),
  appId: appIdSchema,
  displayName: optionalText,
  pm2Name: optionalText,
  ts: optionalNumber,
  cpu: optionalNumber,
  rssMb: optionalNumber,
  heapMb: optionalNumber,
  heapTotalMb: optionalNumber,
  heapExternalMb: optionalNumber,
  lagP50Ms: optionalNumber,
  lagP95Ms: optionalNumber,
  lagMaxMs: optionalNumber,
  elu: optionalNumber,
  uptimeSec: optionalNumber,
  gcP95Ms: optionalNumber,
  status: optionalText,
});

const httpSampleSchema = z.object({
  kind: z.literal('http'),
  appId: appIdSchema,
  displayName: optionalText,
  ts: optionalNumber,
  method: z.string().trim().regex(METHOD_RE),
  routePattern: z
    .string()
    .trim()
    .refine((value) => !value.includes('?') && ROUTE_RE.test(value)),
  statusClass: z.string().trim().regex(STATUS_CLASS_RE),
  count: z.number().gte(1).lte(1_000_000),
  latencyP50Ms: optionalNumber,
  latencyP95Ms: optionalNumber,
  latencyMaxMs: optionalNumber,
});

const exitSampleSchema = z.object({
  kind: z.literal('exit'),
  appId: appIdSchema,
  displayName: optionalText,
  ts: optionalNumber,
  exitKind: z.enum(['graceful', 'crash']),
  exitCode: optionalNumber,
  signal: z.preprocess(
    (value) => (typeof value === 'string' ? value.trim().slice(0, 32) : undefined),
    z.string().optional(),
  ),
  message: z.preprocess((value) => {
    if (typeof value !== 'string') return undefined;
    const trimmed = redactTelemetryText(value).replace(/\s+/g, ' ').trim().slice(0, 200);
    return trimmed.length > 0 ? trimmed : undefined;
  }, z.string().optional()),
  source: optionalText,
});

const sampleSchema = z.discriminatedUnion('kind', [
  processSampleSchema,
  httpSampleSchema,
  exitSampleSchema,
]);

export type ParsedIngest = {
  samples: Array<ProcessSample | HttpSample | ExitEvent>;
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function forbiddenField(obj: Record<string, unknown>): string | null {
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(key) || FORBIDDEN_KEYS.has(key.toLowerCase())) {
      return `forbidden field: ${key}`;
    }
  }
  return null;
}

/** Machine-readable reasons for a rejected ingest body; the client translates them (errors.<code>). */
export const INGEST_ERROR_CODES = [
  'ingest_body_invalid',
  'ingest_forbidden_field',
  'ingest_samples_invalid',
  'ingest_samples_length',
  'ingest_sample_invalid',
  'ingest_http_method_invalid',
  'ingest_route_pattern_invalid',
  'ingest_status_class_invalid',
  'ingest_http_count_invalid',
  'ingest_exit_kind_invalid',
  'ingest_app_id_invalid',
  'ingest_sample_kind_invalid',
] as const;

type IngestErrorCode = (typeof INGEST_ERROR_CODES)[number];

export type IngestFailure = { ok: false; error: string; code: IngestErrorCode };

function fail(code: IngestErrorCode, error: string): IngestFailure {
  return { ok: false, error, code };
}

function sampleError(error: z.ZodError): IngestFailure {
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (field === 'method') return fail('ingest_http_method_invalid', 'invalid http method');
    if (field === 'routePattern') {
      return fail('ingest_route_pattern_invalid', 'invalid routePattern');
    }
    if (field === 'statusClass') return fail('ingest_status_class_invalid', 'invalid statusClass');
    if (field === 'count') return fail('ingest_http_count_invalid', 'invalid http count');
    if (field === 'exitKind') return fail('ingest_exit_kind_invalid', 'invalid exitKind');
    if (field === 'appId') return fail('ingest_app_id_invalid', 'invalid appId');
  }
  return fail('ingest_sample_kind_invalid', 'invalid sample kind');
}

export function parseIngestBody(
  body: unknown,
  now = Date.now(),
): { ok: true; value: ParsedIngest } | IngestFailure {
  if (!isPlainObject(body)) {
    return fail('ingest_body_invalid', 'body must be an object');
  }
  const forbidden = forbiddenField(body);
  if (forbidden) return fail('ingest_forbidden_field', forbidden);

  const rawSamples = body.samples;
  if (!Array.isArray(rawSamples)) {
    return fail('ingest_samples_invalid', 'samples must be an array');
  }
  if (rawSamples.length === 0 || rawSamples.length > 200) {
    return fail('ingest_samples_length', 'samples length must be 1..200');
  }

  const samples: Array<ProcessSample | HttpSample | ExitEvent> = [];
  for (const item of rawSamples) {
    if (!isPlainObject(item)) {
      return fail('ingest_sample_invalid', 'each sample must be an object');
    }
    const itemForbidden = forbiddenField(item);
    if (itemForbidden) return fail('ingest_forbidden_field', itemForbidden);
    const parsed = sampleSchema.safeParse(item);
    if (!parsed.success) return sampleError(parsed.error);
    const ts = clampTs(parsed.data.ts, now);
    if (parsed.data.kind === 'exit') {
      samples.push({ ...parsed.data, ts, source: parsed.data.source ?? 'agent' });
      continue;
    }
    samples.push({ ...parsed.data, ts });
  }

  return { ok: true, value: { samples } };
}

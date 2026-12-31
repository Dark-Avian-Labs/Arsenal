import { FORGEJO_BASE_URL, FORGEJO_TOKEN } from '../config.ts';
import type { ForgejoRunPayload } from './map.ts';

export type ForgejoRepoRef = {
  owner: string;
  name: string;
  archived: boolean;
  hasActions: boolean;
};

type ForgejoRepoPayload = {
  name?: string;
  archived?: boolean;
  has_actions?: boolean;
  owner?: { login?: string };
};

type ListRunsResponse = {
  workflow_runs?: ForgejoRunPayload[];
  total_count?: number;
};

export class ForgejoApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ForgejoApiError';
    this.status = status;
  }
}

export class ForgejoTransportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ForgejoTransportError';
  }
}

type ErrorFields = Error & {
  code?: unknown;
  syscall?: unknown;
  address?: unknown;
  port?: unknown;
  cause?: unknown;
};

function errorBits(err: Error): string[] {
  const extra = err as ErrorFields;
  const bits: string[] = [];
  if (err.name !== 'Error' && err.name !== 'TypeError') bits.push(err.name);
  if (err.message) bits.push(err.message);
  if (typeof extra.code === 'string') bits.push(extra.code);
  if (typeof extra.syscall === 'string') bits.push(extra.syscall);
  if (typeof extra.address === 'string') {
    bits.push(typeof extra.port === 'number' ? `${extra.address}:${extra.port}` : extra.address);
  }
  return bits;
}

export function describeTransportError(err: unknown): string {
  const seen = new Set<unknown>();
  const walk = (value: unknown): string[] => {
    if (value == null || seen.has(value)) return [];
    seen.add(value);
    if (value instanceof AggregateError) {
      return [...errorBits(value), ...value.errors.flatMap((item) => walk(item))];
    }
    if (value instanceof Error) {
      return [...errorBits(value), ...walk((value as ErrorFields).cause)];
    }
    return [String(value)];
  };
  const text = walk(err).filter(Boolean).join(' ');
  return text || String(err);
}

export function isForgejoConfigured(): boolean {
  return Boolean(FORGEJO_TOKEN);
}

const FETCH_TIMEOUT_MS = 15_000;

async function forgejoFetch(path: string): Promise<Response> {
  const url = `${FORGEJO_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  try {
    return await fetch(url, {
      headers: {
        Accept: 'application/json',
        Authorization: `token ${FORGEJO_TOKEN}`,
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    const host = new URL(url).host;
    throw new ForgejoTransportError(`${describeTransportError(err)} (${host})`);
  }
}

async function listOwnerRepos(owner: string, kind: 'orgs' | 'users'): Promise<ForgejoRepoRef[]> {
  const repos: ForgejoRepoRef[] = [];
  for (let page = 1; page <= 50; page += 1) {
    const res = await forgejoFetch(
      `/api/v1/${kind}/${encodeURIComponent(owner)}/repos?limit=50&page=${page}`,
    );
    if (res.status === 404) return [];
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new ForgejoApiError(res.status, body || `list repos failed (${res.status})`);
    }
    const batch = (await res.json()) as ForgejoRepoPayload[];
    if (!Array.isArray(batch) || batch.length === 0) break;
    for (const repo of batch) {
      const name = repo.name?.trim();
      if (!name) continue;
      repos.push({
        owner: repo.owner?.login?.trim() || owner,
        name,
        archived: Boolean(repo.archived),
        hasActions: repo.has_actions !== false,
      });
    }
    if (batch.length < 50) break;
  }
  return repos;
}

export async function listReposForOwner(owner: string): Promise<ForgejoRepoRef[]> {
  const asOrg = await listOwnerRepos(owner, 'orgs');
  if (asOrg.length > 0) return asOrg;
  try {
    return await listOwnerRepos(owner, 'users');
  } catch (err) {
    if (err instanceof ForgejoApiError && /read:user/i.test(err.message)) {
      throw new ForgejoApiError(
        err.status,
        `Listing repos for ${owner} needs a token with read:user (personal accounts). ${err.message}`,
      );
    }
    throw err;
  }
}

export async function listActionRuns(
  owner: string,
  repo: string,
  options: { page: number; limit: number },
): Promise<{ runs: ForgejoRunPayload[]; totalCount: number }> {
  const qs = new URLSearchParams({
    page: String(options.page),
    limit: String(options.limit),
  });
  const res = await forgejoFetch(
    `/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs?${qs}`,
  );
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new ForgejoApiError(res.status, body || `list runs failed (${res.status})`);
  }
  const payload = (await res.json()) as ListRunsResponse;
  return {
    runs: Array.isArray(payload.workflow_runs) ? payload.workflow_runs : [],
    totalCount: typeof payload.total_count === 'number' ? payload.total_count : 0,
  };
}

export async function getActionRun(
  owner: string,
  repo: string,
  runId: number,
): Promise<ForgejoRunPayload> {
  const res = await forgejoFetch(
    `/api/v1/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/runs/${runId}`,
  );
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new ForgejoApiError(res.status, body || `get run failed (${res.status})`);
  }
  return (await res.json()) as ForgejoRunPayload;
}

type JobPayload = {
  id: number;
  name: string;
  status: string;
  runs_on?: string[];
  steps?: { started?: string; stopped?: string }[];
};
const localLabels = new Set([
  'light',
  'light-node26',
  'build-node26',
  'build',
  'build-docker',
  'build-t3',
]);
export function jobTiming(job: JobPayload) {
  const labels = job.runs_on ?? [];
  const location = labels.includes('windows-2025')
    ? 'Windows'
    : labels.length && labels.every((label) => localLabels.has(label))
      ? 'Shockwave'
      : 'unknown';
  const steps = job.steps ?? [];
  const starts = steps.map((s) => Date.parse(s.started ?? '')).filter((t) => t > 0);
  const stops = steps.map((s) => Date.parse(s.stopped ?? '')).filter((t) => t > 0);
  const start = starts.length ? Math.min(...starts) : null;
  const end = job.status !== 'running' && stops.length ? Math.max(...stops) : null;
  return { name: job.name, status: job.status, location, labels, start, end };
}
export async function fetchJobs(owner: string, repo: string, runId: number) {
  const base =
    '/api/v1/repos/' + encodeURIComponent(owner) + '/' + encodeURIComponent(repo) + '/actions/';
  async function read<T>(path: string): Promise<T> {
    const res = await forgejoFetch(base + path);
    if (!res.ok) throw new ForgejoApiError(res.status, 'Job query failed (' + res.status + ')');
    return res.json() as Promise<T>;
  }
  const jobs = await read<JobPayload[]>('runs/' + runId + '/jobs');
  const results = [];
  for (const job of jobs) {
    if (!Number.isSafeInteger(job.id)) throw new Error('Invalid job id');
    const detail = ['waiting', 'blocked', 'skipped'].includes(job.status)
      ? job
      : await read<JobPayload>('jobs/' + job.id);
    results.push(jobTiming({ ...job, ...detail }));
  }
  return results;
}

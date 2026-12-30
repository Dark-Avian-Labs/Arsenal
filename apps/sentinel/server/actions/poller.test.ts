import type { SqliteDatabase } from '@dark-avian-labs/server-kit';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { FORGEJO_OWNERS } from '../config.ts';
import type { ForgejoRepoRef } from './client.ts';
import type { ForgejoRunPayload } from './map.ts';
const state = vi.hoisted(() => ({
  db: null as SqliteDatabase | null,
  configured: true,
}));
const forgejo = vi.hoisted(() => ({
  fetchJobs: vi.fn<typeof import('./client.ts').fetchJobs>(),
  listReposForOwner: vi.fn<(owner: string) => Promise<ForgejoRepoRef[]>>(),
  listActionRuns:
    vi.fn<
      (owner: string, repo: string, opts: { page: number; limit: number }) => Promise<{ runs: ForgejoRunPayload[] }>
    >(),
  getActionRun: vi.fn<(owner: string, repo: string, runId: number) => Promise<ForgejoRunPayload>>(),
}));
vi.mock('./client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./client.ts')>();
  return {
    ...actual,
    fetchJobs: forgejo.fetchJobs,
    isForgejoConfigured: () => state.configured,
    listReposForOwner: forgejo.listReposForOwner,
    listActionRuns: forgejo.listActionRuns,
    getActionRun: forgejo.getActionRun,
  };
});
import { getSyncStatus } from './query.ts';
import { setPollerMeta } from './writer.ts';

type ClientModule = typeof import('./client.ts');
type DbModule = typeof import('./db.ts');
let ForgejoApiError: ClientModule['ForgejoApiError'];
let ForgejoTransportError: ClientModule['ForgejoTransportError'];
let pollActionsOnce: typeof import('./poller.ts').pollActionsOnce;
let actionsDb: DbModule;

// Sentinel runs vitest with isolate: false, so another file may already have loaded poller.ts
// against the real client. Load fresh copies so this file's client mock is the one in use.
beforeAll(async () => {
  vi.resetModules();
  const client = await import('./client.ts');
  ForgejoApiError = client.ForgejoApiError;
  ForgejoTransportError = client.ForgejoTransportError;
  ({ pollActionsOnce } = await import('./poller.ts'));
  actionsDb = await import('./db.ts');
});

// Sentinel polls the owners from FORGEJO_OWNERS in order; the tests use the first two.
const [ORG, USER] = FORGEJO_OWNERS as [string, string];

afterAll(() => {
  vi.resetModules();
});
const HOUR = 60 * 60 * 1000;
function repo(owner: string, name: string, extra: Partial<ForgejoRepoRef> = {}): ForgejoRepoRef {
  return { owner, name, archived: false, hasActions: true, ...extra };
}
function run(id: number, status: string, ageMs = HOUR): ForgejoRunPayload {
  const started = new Date(Date.now() - ageMs).toISOString();
  return {
    id,
    title: 'Run ' + id,
    workflow_id: 'ci.yml',
    index_in_repo: id,
    status,
    event: 'push',
    started,
    created: started,
    updated: started,
  };
}
function runs(): Array<{ owner: string; repo: string; run_id: number; status: string }> {
  return state.db!.prepare('SELECT owner, repo, run_id, status FROM runs ORDER BY owner, repo, run_id').all() as Array<{
    owner: string;
    repo: string;
    run_id: number;
    status: string;
  }>;
}
function status() {
  return getSyncStatus(state.db!, true);
}
describe('Sentinel Forgejo actions poller (pollActionsOnce)', () => {
  beforeEach(() => {
    // db.ts opens a fresh in-memory database under NODE_ENV=test.
    state.db = actionsDb.getActionsDb();
    state.configured = true;
    forgejo.fetchJobs.mockReset().mockResolvedValue([]);
    forgejo.listReposForOwner.mockReset();
    forgejo.listActionRuns.mockReset();
    forgejo.getActionRun.mockReset();
  });
  afterEach(() => {
    actionsDb.closeActionsDb();
    state.db = null;
  });
  it('records running steps and updates their end when a workflow finishes', async () => {
    const start = Date.now() - 60000;
    const job = { name: 'Build', status: 'running', start, end: null, location: 'Shockwave', labels: ['build'] };
    forgejo.listReposForOwner.mockImplementation(async (owner) => (owner === ORG ? [repo(ORG, 'Arsenal')] : []));
    forgejo.listActionRuns
      .mockResolvedValueOnce({ runs: [run(20, 'running')] })
      .mockResolvedValue({ runs: [run(20, 'success')] });
    forgejo.fetchJobs
      .mockResolvedValueOnce([job])
      .mockResolvedValue([{ ...job, status: 'success', end: start + 30000 }]);
    const { jobsInRange } = await import('./jobs.ts');
    await pollActionsOnce();
    expect(jobsInRange(state.db!, start, Date.now())).toMatchObject([{ name: 'Build', status: 'running' }]);
    await pollActionsOnce();
    expect(jobsInRange(state.db!, start, Date.now())).toMatchObject([
      { name: 'Build', end: start + 30000, status: 'success' },
    ]);
  });
  it('does nothing when Forgejo is not configured', async () => {
    state.configured = false;
    await pollActionsOnce();
    expect(forgejo.listReposForOwner).not.toHaveBeenCalled();
    expect(status()).toMatchObject({ bootstrapped: false, lastPollAt: null });
  });
  it('bootstraps every owner, skips archived and actions-less repos, and records sync state', async () => {
    forgejo.listReposForOwner.mockImplementation(async (owner) =>
      owner === ORG
        ? [repo(ORG, 'Arsenal'), repo(ORG, 'Old', { archived: true }), repo(ORG, 'Docs', { hasActions: false })]
        : [repo(USER, 'dotfiles')],
    );
    forgejo.listActionRuns.mockImplementation(async (owner, name) =>
      owner === ORG && name === 'Arsenal'
        ? { runs: [run(1, 'success'), run(2, 'running')] }
        : { runs: [run(7, 'failure')] },
    );
    await pollActionsOnce();
    expect(forgejo.listReposForOwner.mock.calls.map(([owner]) => owner)).toEqual([ORG, USER]);
    expect(forgejo.listActionRuns.mock.calls.map(([owner, name]) => owner + '/' + name)).toEqual([
      ORG + '/Arsenal',
      USER + '/dotfiles',
    ]);
    expect(runs()).toEqual([
      { owner: ORG, repo: 'Arsenal', run_id: 1, status: 'success' },
      { owner: ORG, repo: 'Arsenal', run_id: 2, status: 'running' },
      { owner: USER, repo: 'dotfiles', run_id: 7, status: 'failure' },
    ]);
    const sync = status();
    expect(sync.bootstrapped).toBe(true);
    expect(sync.lastPollError).toBeNull();
    expect(sync.lastPollAt).toEqual(expect.any(Number));
    expect(sync.repos.map((r) => [r.owner, r.repo, r.lastError])).toEqual([
      [ORG, 'Arsenal', null],
      [USER, 'dotfiles', null],
    ]);
    // Bootstrap does not refresh open runs; that starts on the next poll.
    expect(forgejo.getActionRun).not.toHaveBeenCalled();
  });
  it('pages through history while bootstrapping and stops at a short page', async () => {
    forgejo.listReposForOwner.mockImplementation(async (owner) => (owner === ORG ? [repo(ORG, 'Arsenal')] : []));
    forgejo.listActionRuns.mockImplementation(async (_owner, _repo, { page }) => {
      if (page === 1) return { runs: Array.from({ length: 50 }, (_, i) => run(1000 - i, 'success')) };
      return { runs: [run(1, 'success')] };
    });
    await pollActionsOnce();
    expect(forgejo.listActionRuns.mock.calls.map(([, , opts]) => opts.page)).toEqual([1, 2]);
    expect(runs()).toHaveLength(51);
  });
  it('stops bootstrap paging once runs are older than the 30 day lookback', async () => {
    forgejo.listReposForOwner.mockImplementation(async (owner) => (owner === ORG ? [repo(ORG, 'Arsenal')] : []));
    forgejo.listActionRuns.mockResolvedValue({
      runs: Array.from({ length: 50 }, (_, i) => run(100 - i, 'success', (31 + i) * 24 * HOUR)),
    });
    await pollActionsOnce();
    expect(forgejo.listActionRuns).toHaveBeenCalledTimes(1);
  });
  it('after bootstrap, reads one page per repo and refreshes runs that are still open', async () => {
    setPollerMeta(state.db!, 'bootstrapped', '1');
    forgejo.listReposForOwner.mockImplementation(async (owner) => (owner === ORG ? [repo(ORG, 'Arsenal')] : []));
    forgejo.listActionRuns.mockResolvedValue({
      runs: Array.from({ length: 50 }, (_, i) => run(500 - i, i === 0 ? 'running' : 'success')),
    });
    forgejo.getActionRun.mockImplementation(async (_owner, _repo, runId) => ({ ...run(runId, 'success') }));
    await pollActionsOnce();
    expect(forgejo.listActionRuns).toHaveBeenCalledTimes(1);
    expect(forgejo.getActionRun.mock.calls).toEqual([[ORG, 'Arsenal', 500]]);
    expect(runs().find((row) => row.run_id === 500)?.status).toBe('success');
  });
  it('records a per-repo API error, keeps syncing other repos, and does not mark bootstrap done', async () => {
    forgejo.listReposForOwner.mockImplementation(async (owner) =>
      owner === ORG ? [repo(ORG, 'Broken'), repo(ORG, 'Arsenal')] : [],
    );
    forgejo.listActionRuns.mockImplementation(async (_owner, name) => {
      if (name === 'Broken') throw new ForgejoApiError(404, 'Not Found');
      return { runs: [run(1, 'success')] };
    });
    await pollActionsOnce();
    expect(runs()).toEqual([{ owner: ORG, repo: 'Arsenal', run_id: 1, status: 'success' }]);
    const sync = status();
    expect(sync.bootstrapped).toBe(false);
    expect(sync.lastPollError).toBe('HTTP 404: Not Found');
    expect(sync.repos).toEqual([
      expect.objectContaining({ repo: 'Arsenal', lastError: null, lastOkAt: expect.any(Number) }),
      expect.objectContaining({ repo: 'Broken', lastError: 'HTTP 404: Not Found', lastOkAt: null }),
    ]);
  });
  it('stops the whole poll on a transport error so a down host is not hammered', async () => {
    forgejo.listReposForOwner.mockImplementation(async (owner) =>
      owner === ORG ? [repo(ORG, 'A'), repo(ORG, 'B')] : [repo(USER, 'C')],
    );
    forgejo.listActionRuns.mockRejectedValue(new ForgejoTransportError('fetch failed ECONNREFUSED'));
    await pollActionsOnce();
    expect(forgejo.listActionRuns).toHaveBeenCalledTimes(1);
    expect(forgejo.listReposForOwner).toHaveBeenCalledTimes(1);
    expect(status()).toMatchObject({ bootstrapped: false, lastPollError: 'fetch failed ECONNREFUSED' });
  });
  it('skips open-run refresh when the host is down even after bootstrap', async () => {
    setPollerMeta(state.db!, 'bootstrapped', '1');
    state
      .db!.prepare(
        `INSERT INTO runs (owner, repo, run_id, workflow_id, title, status, event, run_number, html_url, created_at, updated_at, synced_at)
         VALUES (?, 'A', 9, 'ci.yml', 'open', 'running', 'push', 9, 'https://example.test', ?, ?, ?)`,
      )
      .run(ORG, Date.now(), Date.now(), Date.now());
    forgejo.listReposForOwner.mockRejectedValue(new ForgejoTransportError('timeout'));
    await pollActionsOnce();
    expect(forgejo.listReposForOwner).toHaveBeenCalledTimes(1);
    expect(forgejo.getActionRun).not.toHaveBeenCalled();
    expect(status().lastPollError).toBe('timeout');
  });
  it('continues with the next owner when listing one owner fails with an API error', async () => {
    forgejo.listReposForOwner.mockImplementation(async (owner) => {
      if (owner === ORG) throw new ForgejoApiError(500, 'boom');
      return [repo(USER, 'dotfiles')];
    });
    forgejo.listActionRuns.mockResolvedValue({ runs: [run(3, 'success')] });
    await pollActionsOnce();
    expect(runs()).toEqual([{ owner: USER, repo: 'dotfiles', run_id: 3, status: 'success' }]);
    expect(status()).toMatchObject({ bootstrapped: false, lastPollError: 'boom' });
  });
  it('clears the last error after a clean poll and is idempotent across polls', async () => {
    setPollerMeta(state.db!, 'last_poll_error', 'old failure');
    forgejo.listReposForOwner.mockImplementation(async (owner) => (owner === ORG ? [repo(ORG, 'Arsenal')] : []));
    forgejo.listActionRuns.mockResolvedValue({ runs: [run(1, 'success'), run(2, 'failure')] });
    await pollActionsOnce();
    await pollActionsOnce();
    expect(runs()).toHaveLength(2);
    expect(status()).toMatchObject({ bootstrapped: true, lastPollError: null });
  });
  it('keeps going when refreshing one open run fails with an API error', async () => {
    setPollerMeta(state.db!, 'bootstrapped', '1');
    forgejo.listReposForOwner.mockImplementation(async (owner) => (owner === ORG ? [repo(ORG, 'Arsenal')] : []));
    forgejo.listActionRuns.mockResolvedValue({ runs: [run(1, 'running'), run(2, 'waiting')] });
    forgejo.getActionRun.mockImplementation(async (_owner, _repo, runId) => {
      if (runId === 1) throw new ForgejoApiError(404, 'gone');
      return run(runId, 'success');
    });
    await pollActionsOnce();
    expect(forgejo.getActionRun).toHaveBeenCalledTimes(2);
    expect(runs().map((row) => [row.run_id, row.status])).toEqual([
      [1, 'running'],
      [2, 'success'],
    ]);
  });
  it('ignores a second poll that starts while one is still running', async () => {
    let release!: () => void;
    forgejo.listReposForOwner.mockResolvedValue([]);
    forgejo.listReposForOwner.mockImplementationOnce(
      () => new Promise<ForgejoRepoRef[]>((resolve) => (release = () => resolve([]))),
    );
    const first = pollActionsOnce();
    await pollActionsOnce();
    expect(forgejo.listReposForOwner).toHaveBeenCalledTimes(1);
    release();
    await first;
    // Both owners were listed by the first poll only.
    expect(forgejo.listReposForOwner).toHaveBeenCalledTimes(2);
    expect(status().bootstrapped).toBe(true);
  });
});

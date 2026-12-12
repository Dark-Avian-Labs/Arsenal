import { openMemorySqlite, type SqliteDatabase } from '@dark-avian-labs/server-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ForgejoRepoRef } from './client.ts';
import type { ForgejoRunPayload } from './map.ts';
import { migrateActionsSchema } from './schema.ts';

const state = vi.hoisted(() => ({
  db: null as SqliteDatabase | null,
  configured: true,
}));

const forgejo = vi.hoisted(() => ({
  listReposForOwner: vi.fn<(owner: string) => Promise<ForgejoRepoRef[]>>(),
  listActionRuns:
    vi.fn<
      (owner: string, repo: string, opts: { page: number; limit: number }) => Promise<{ runs: ForgejoRunPayload[] }>
    >(),
  getActionRun: vi.fn<(owner: string, repo: string, runId: number) => Promise<ForgejoRunPayload>>(),
}));

vi.mock('../config.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../config.ts')>();
  return { ...actual, FORGEJO_OWNERS: ['org', 'user'] };
});

vi.mock('./client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./client.ts')>();
  return {
    ...actual,
    isForgejoConfigured: () => state.configured,
    listReposForOwner: forgejo.listReposForOwner,
    listActionRuns: forgejo.listActionRuns,
    getActionRun: forgejo.getActionRun,
  };
});

vi.mock('./db.ts', () => ({
  getActionsDb: () => {
    if (!state.db) throw new Error('Test DB not initialized');
    return state.db;
  },
  closeActionsDb: () => {},
}));

import { ForgejoApiError, ForgejoTransportError } from './client.ts';
import { pollActionsOnce } from './poller.ts';
import { getSyncStatus } from './query.ts';
import { setPollerMeta } from './writer.ts';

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
    state.db = openMemorySqlite();
    migrateActionsSchema(state.db);
    state.configured = true;
    forgejo.listReposForOwner.mockReset();
    forgejo.listActionRuns.mockReset();
    forgejo.getActionRun.mockReset();
  });

  afterEach(() => {
    state.db?.close();
    state.db = null;
  });

  it('does nothing when Forgejo is not configured', async () => {
    state.configured = false;
    await pollActionsOnce();
    expect(forgejo.listReposForOwner).not.toHaveBeenCalled();
    expect(status()).toMatchObject({ bootstrapped: false, lastPollAt: null });
  });

  it('bootstraps every owner, skips archived and actions-less repos, and records sync state', async () => {
    forgejo.listReposForOwner.mockImplementation(async (owner) =>
      owner === 'org'
        ? [repo('org', 'Arsenal'), repo('org', 'Old', { archived: true }), repo('org', 'Docs', { hasActions: false })]
        : [repo('user', 'dotfiles')],
    );
    forgejo.listActionRuns.mockImplementation(async (owner, name) =>
      owner === 'org' && name === 'Arsenal'
        ? { runs: [run(1, 'success'), run(2, 'running')] }
        : { runs: [run(7, 'failure')] },
    );

    await pollActionsOnce();

    expect(forgejo.listReposForOwner.mock.calls.map(([owner]) => owner)).toEqual(['org', 'user']);
    expect(forgejo.listActionRuns.mock.calls.map(([owner, name]) => owner + '/' + name)).toEqual([
      'org/Arsenal',
      'user/dotfiles',
    ]);
    expect(runs()).toEqual([
      { owner: 'org', repo: 'Arsenal', run_id: 1, status: 'success' },
      { owner: 'org', repo: 'Arsenal', run_id: 2, status: 'running' },
      { owner: 'user', repo: 'dotfiles', run_id: 7, status: 'failure' },
    ]);
    const sync = status();
    expect(sync.bootstrapped).toBe(true);
    expect(sync.lastPollError).toBeNull();
    expect(sync.lastPollAt).toEqual(expect.any(Number));
    expect(sync.repos.map((r) => [r.owner, r.repo, r.lastError])).toEqual([
      ['org', 'Arsenal', null],
      ['user', 'dotfiles', null],
    ]);
    // Bootstrap does not refresh open runs; that starts on the next poll.
    expect(forgejo.getActionRun).not.toHaveBeenCalled();
  });

  it('pages through history while bootstrapping and stops at a short page', async () => {
    forgejo.listReposForOwner.mockImplementation(async (owner) => (owner === 'org' ? [repo('org', 'Arsenal')] : []));
    forgejo.listActionRuns.mockImplementation(async (_owner, _repo, { page }) => {
      if (page === 1) return { runs: Array.from({ length: 50 }, (_, i) => run(1000 - i, 'success')) };
      return { runs: [run(1, 'success')] };
    });

    await pollActionsOnce();

    expect(forgejo.listActionRuns.mock.calls.map(([, , opts]) => opts.page)).toEqual([1, 2]);
    expect(runs()).toHaveLength(51);
  });

  it('stops bootstrap paging once runs are older than the 30 day lookback', async () => {
    forgejo.listReposForOwner.mockImplementation(async (owner) => (owner === 'org' ? [repo('org', 'Arsenal')] : []));
    forgejo.listActionRuns.mockResolvedValue({
      runs: Array.from({ length: 50 }, (_, i) => run(100 - i, 'success', (31 + i) * 24 * HOUR)),
    });
    await pollActionsOnce();
    expect(forgejo.listActionRuns).toHaveBeenCalledTimes(1);
  });

  it('after bootstrap, reads one page per repo and refreshes runs that are still open', async () => {
    setPollerMeta(state.db!, 'bootstrapped', '1');
    forgejo.listReposForOwner.mockImplementation(async (owner) => (owner === 'org' ? [repo('org', 'Arsenal')] : []));
    forgejo.listActionRuns.mockResolvedValue({
      runs: Array.from({ length: 50 }, (_, i) => run(500 - i, i === 0 ? 'running' : 'success')),
    });
    forgejo.getActionRun.mockImplementation(async (_owner, _repo, runId) => ({ ...run(runId, 'success') }));

    await pollActionsOnce();

    expect(forgejo.listActionRuns).toHaveBeenCalledTimes(1);
    expect(forgejo.getActionRun.mock.calls).toEqual([['org', 'Arsenal', 500]]);
    expect(runs().find((row) => row.run_id === 500)?.status).toBe('success');
  });

  it('records a per-repo API error, keeps syncing other repos, and does not mark bootstrap done', async () => {
    forgejo.listReposForOwner.mockImplementation(async (owner) =>
      owner === 'org' ? [repo('org', 'Broken'), repo('org', 'Arsenal')] : [],
    );
    forgejo.listActionRuns.mockImplementation(async (_owner, name) => {
      if (name === 'Broken') throw new ForgejoApiError(404, 'Not Found');
      return { runs: [run(1, 'success')] };
    });

    await pollActionsOnce();

    expect(runs()).toEqual([{ owner: 'org', repo: 'Arsenal', run_id: 1, status: 'success' }]);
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
      owner === 'org' ? [repo('org', 'A'), repo('org', 'B')] : [repo('user', 'C')],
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
         VALUES ('org', 'A', 9, 'ci.yml', 'open', 'running', 'push', 9, 'https://example.test', ?, ?, ?)`,
      )
      .run(Date.now(), Date.now(), Date.now());
    forgejo.listReposForOwner.mockRejectedValue(new ForgejoTransportError('timeout'));

    await pollActionsOnce();

    expect(forgejo.listReposForOwner).toHaveBeenCalledTimes(1);
    expect(forgejo.getActionRun).not.toHaveBeenCalled();
    expect(status().lastPollError).toBe('timeout');
  });

  it('continues with the next owner when listing one owner fails with an API error', async () => {
    forgejo.listReposForOwner.mockImplementation(async (owner) => {
      if (owner === 'org') throw new ForgejoApiError(500, 'boom');
      return [repo('user', 'dotfiles')];
    });
    forgejo.listActionRuns.mockResolvedValue({ runs: [run(3, 'success')] });

    await pollActionsOnce();

    expect(runs()).toEqual([{ owner: 'user', repo: 'dotfiles', run_id: 3, status: 'success' }]);
    expect(status()).toMatchObject({ bootstrapped: false, lastPollError: 'boom' });
  });

  it('clears the last error after a clean poll and is idempotent across polls', async () => {
    setPollerMeta(state.db!, 'last_poll_error', 'old failure');
    forgejo.listReposForOwner.mockImplementation(async (owner) => (owner === 'org' ? [repo('org', 'Arsenal')] : []));
    forgejo.listActionRuns.mockResolvedValue({ runs: [run(1, 'success'), run(2, 'failure')] });

    await pollActionsOnce();
    await pollActionsOnce();

    expect(runs()).toHaveLength(2);
    expect(status()).toMatchObject({ bootstrapped: true, lastPollError: null });
  });

  it('keeps going when refreshing one open run fails with an API error', async () => {
    setPollerMeta(state.db!, 'bootstrapped', '1');
    forgejo.listReposForOwner.mockImplementation(async (owner) => (owner === 'org' ? [repo('org', 'Arsenal')] : []));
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

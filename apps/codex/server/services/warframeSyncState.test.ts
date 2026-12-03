import { SqliteDatabase } from '@dark-avian-labs/server-kit';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../games/warframe/db/schema.ts', async () => {
  const actual = await vi.importActual<typeof import('../games/warframe/db/schema.ts')>(
    '../games/warframe/db/schema.ts',
  );
  let sessionDb: SqliteDatabase | null = null;
  return {
    ...actual,
    getDb: () => {
      if (!sessionDb) {
        sessionDb = new SqliteDatabase(':memory:');
        sessionDb.pragma('foreign_keys = ON');
      }
      return sessionDb;
    },
  };
});

import { ensureWarframeSyncJobsSchema } from './warframeSyncJobs.ts';
import {
  forceReleaseWarframeSyncSlot,
  isWarframeSyncRunning,
  runWarframeSyncGuarded,
  SyncAlreadyRunningError,
  waitForWarframeSyncIdle,
} from './warframeSyncState.ts';

beforeAll(() => {
  ensureWarframeSyncJobsSchema();
});

describe('runWarframeSyncGuarded', () => {
  it('keeps running true until an async callback completes', async () => {
    let runningDuringAsync = false;
    const result = await runWarframeSyncGuarded(async () => {
      runningDuringAsync = isWarframeSyncRunning();
      await Promise.resolve();
      return 'done';
    });
    expect(result).toBe('done');
    expect(runningDuringAsync).toBe(true);
    expect(isWarframeSyncRunning()).toBe(false);
  });

  it('rejects concurrent syncs', async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = runWarframeSyncGuarded(async () => {
      await gate;
      return 1;
    });
    await Promise.resolve();
    expect(isWarframeSyncRunning()).toBe(true);
    await expect(runWarframeSyncGuarded(async () => 2)).rejects.toBeInstanceOf(SyncAlreadyRunningError);
    release?.();
    await expect(first).resolves.toBe(1);
    expect(isWarframeSyncRunning()).toBe(false);
  });

  it('refuses force-release while an in-process sync is running', async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sync = runWarframeSyncGuarded(async () => {
      await gate;
    });
    await Promise.resolve();
    expect(forceReleaseWarframeSyncSlot()).toBe('busy');
    release?.();
    await sync;
    expect(isWarframeSyncRunning()).toBe(false);
  });
});

describe('waitForWarframeSyncIdle', () => {
  it('resolves true immediately when no sync is running', async () => {
    await expect(waitForWarframeSyncIdle(100)).resolves.toBe(true);
  });

  it('resolves true when sync stops before timeout', async () => {
    const sync = runWarframeSyncGuarded(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    const idle = await waitForWarframeSyncIdle(500);
    await sync;
    expect(idle).toBe(true);
  });

  it('resolves false when sync does not finish in time', async () => {
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const sync = runWarframeSyncGuarded(async () => {
      await gate;
    });
    await Promise.resolve();
    await expect(waitForWarframeSyncIdle(30)).resolves.toBe(false);
    release?.();
    await sync;
  });
});

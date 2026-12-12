import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { snapshotSyncState, sha256File } from './snapshotSyncState.ts';
import { openMemorySqlite } from './sqlite.ts';

describe('snapshotSyncState', () => {
  it('returns null until a hash is recorded, then the latest hash', () => {
    const db = openMemorySqlite();
    const state = snapshotSyncState('demo_catalog_sync_state');
    expect(state.lastSourceSha256(db)).toBeNull();
    state.recordSourceSha256(db, 'a');
    state.recordSourceSha256(db, 'b');
    expect(state.lastSourceSha256(db)).toBe('b');
    db.close();
  });

  it('rejects table names that are not plain identifiers', () => {
    expect(() => snapshotSyncState('x; DROP TABLE y')).toThrow(/Invalid/);
  });

  it('hashes file contents', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'snapshot-sync-')), 'a.db');
    fs.writeFileSync(file, 'abc');
    expect(sha256File(file)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    fs.rmSync(path.dirname(file), { recursive: true, force: true });
  });
});

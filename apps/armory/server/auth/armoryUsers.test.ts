import { SqliteDatabase } from '@dark-avian-labs/server-kit';
import { describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ current: null as SqliteDatabase | null }));

vi.mock('@clerk/express', () => ({ clerkClient: {} }));
vi.mock('../db/connection.ts', () => ({ getCatalogDb: () => db.current }));

import { markArmoryUserDeleted, resolveClerkUserIdByUsername, upsertArmoryUser } from './armoryUsers.ts';

describe('armory users', () => {
  it('lets a username move to a new owner after delete or rename', () => {
    db.current = new SqliteDatabase(':memory:');
    db.current.exec(`
      CREATE TABLE armory_users (
        clerk_user_id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        deleted_at TEXT
      );
      INSERT INTO armory_users VALUES ('user_old', 'ghost', datetime('now'));
    `);

    upsertArmoryUser('user_new', 'Ghost');
    expect(resolveClerkUserIdByUsername('ghost')).toBe('user_new');

    upsertArmoryUser('user_a', 'alice');
    markArmoryUserDeleted('user_a');
    upsertArmoryUser('user_b', 'Alice');
    expect(resolveClerkUserIdByUsername('alice')).toBe('user_b');

    upsertArmoryUser('user_c', 'bob');
    upsertArmoryUser('user_d', 'BOB');
    expect(resolveClerkUserIdByUsername('bob')).toBe('user_d');
    expect(db.current.prepare("SELECT username FROM armory_users WHERE clerk_user_id = 'user_c'").get()).toEqual({
      username: null,
    });
  });

  it('ignores out-of-order updates and keeps deletion tombstones intact', () => {
    db.current = new SqliteDatabase(':memory:');

    // Delete arriving before any profile row creates a tombstone that blocks a late create/update.
    markArmoryUserDeleted('user_deleted_first', 2_000);
    upsertArmoryUser('user_deleted_first', 'stale_name', 1_000);
    expect(resolveClerkUserIdByUsername('stale_name')).toBeNull();

    // Deleting an active user blocks a delayed user.updated from resurrecting or stealing a username.
    upsertArmoryUser('user_x', 'shared_name', 1_000);
    markArmoryUserDeleted('user_x', 2_000);
    upsertArmoryUser('user_y', 'shared_name', 3_000);
    upsertArmoryUser('user_x', 'shared_name', 1_500);
    upsertArmoryUser('user_x', null, 2_500);
    expect(resolveClerkUserIdByUsername('shared_name')).toBe('user_y');

    // Out-of-order older username update does not overwrite a newer username.
    upsertArmoryUser('user_z', 'new_name', 5_000);
    upsertArmoryUser('user_z', 'old_name', 4_000);
    expect(resolveClerkUserIdByUsername('new_name')).toBe('user_z');
    expect(resolveClerkUserIdByUsername('old_name')).toBeNull();
  });
});

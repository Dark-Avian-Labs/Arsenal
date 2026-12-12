import { clerkClient } from '@clerk/express';
import { hashActor, log, maskActorHash } from '@dark-avian-labs/server-kit';

import { armoryAdminLog } from '../adminLog.ts';
import { getCatalogDb } from '../db/connection.ts';

const DELETED_USER_LABEL = '[Deleted User]';
const initializedDbs = new WeakSet<object>();

function isDuplicateColumnError(err: unknown): boolean {
  return err instanceof Error && err.message.toLowerCase().includes('duplicate column');
}

function ensureSchemaOnce(db: ReturnType<typeof getCatalogDb>): void {
  if (initializedDbs.has(db)) return;
  ensureArmoryUsersSchema(db);
  initializedDbs.add(db);
}

export function ensureArmoryUsersSchema(db: ReturnType<typeof getCatalogDb>): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS armory_users (
      clerk_user_id TEXT PRIMARY KEY,
      username TEXT UNIQUE COLLATE NOCASE,
      deleted_at TEXT,
      last_event_at INTEGER
    );
  `);
  const cols = db.prepare('PRAGMA table_info(armory_users)').all() as {
    name: string;
    notnull: number;
  }[];
  if (!cols.some((c) => c.name === 'deleted_at')) {
    try {
      db.exec('ALTER TABLE armory_users ADD COLUMN deleted_at TEXT');
    } catch (err) {
      if (!isDuplicateColumnError(err)) throw err;
      log('warn', 'armory_users.deleted_at already exists (benign)', {
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }
  if (!cols.some((c) => c.name === 'last_event_at')) {
    try {
      db.exec('ALTER TABLE armory_users ADD COLUMN last_event_at INTEGER');
    } catch (err) {
      if (!isDuplicateColumnError(err)) throw err;
      log('warn', 'armory_users.last_event_at already exists (benign)', {
        err: err instanceof Error ? err.message : String(err),
      });
    }
  }
  if (cols.find((c) => c.name === 'username')?.notnull) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE armory_users_new (
          clerk_user_id TEXT PRIMARY KEY,
          username TEXT UNIQUE COLLATE NOCASE,
          deleted_at TEXT,
          last_event_at INTEGER
        );
        INSERT INTO armory_users_new (clerk_user_id, username, deleted_at, last_event_at)
          SELECT clerk_user_id, CASE WHEN deleted_at IS NULL THEN username END, deleted_at, last_event_at
          FROM armory_users;
        DROP TABLE armory_users;
        ALTER TABLE armory_users_new RENAME TO armory_users;
      `);
    })();
  }
}

export function upsertArmoryUser(
  clerkUserId: string,
  username: string | null,
  eventTimestampMs?: number | null,
): void {
  const db = getCatalogDb();
  ensureSchemaOnce(db);
  const trimmed = typeof username === 'string' ? username.trim() : '';
  const eventAt =
    typeof eventTimestampMs === 'number' && Number.isFinite(eventTimestampMs)
      ? Math.trunc(eventTimestampMs)
      : null;

  db.transaction(() => {
    const existing = db
      .prepare('SELECT deleted_at, last_event_at FROM armory_users WHERE clerk_user_id = ?')
      .get(clerkUserId) as { deleted_at: string | null; last_event_at: number | null } | undefined;

    // Never resurrect a deleted user or overwrite with an older out-of-order webhook event.
    if (existing?.deleted_at != null) return;
    if (eventAt !== null && existing?.last_event_at != null && eventAt < existing.last_event_at) {
      return;
    }

    const nextEventAt =
      eventAt !== null
        ? Math.max(eventAt, existing?.last_event_at ?? eventAt)
        : (existing?.last_event_at ?? null);

    if (trimmed.length > 0) {
      db.prepare(
        'UPDATE armory_users SET username = NULL WHERE username = ? AND clerk_user_id <> ?',
      ).run(trimmed, clerkUserId);
      db.prepare(
        `INSERT INTO armory_users (clerk_user_id, username, deleted_at, last_event_at)
         VALUES (?, ?, NULL, ?)
         ON CONFLICT(clerk_user_id) DO UPDATE SET
           username = excluded.username,
           last_event_at = excluded.last_event_at
         WHERE deleted_at IS NULL`,
      ).run(clerkUserId, trimmed, nextEventAt);
      return;
    }

    if (existing && nextEventAt !== existing.last_event_at) {
      db.prepare(
        `UPDATE armory_users SET last_event_at = ? WHERE clerk_user_id = ? AND deleted_at IS NULL`,
      ).run(nextEventAt, clerkUserId);
    }
  })();
}

export function markArmoryUserDeleted(clerkUserId: string, eventTimestampMs?: number | null): void {
  const db = getCatalogDb();
  ensureSchemaOnce(db);
  const eventAt =
    typeof eventTimestampMs === 'number' && Number.isFinite(eventTimestampMs)
      ? Math.trunc(eventTimestampMs)
      : null;

  db.prepare(
    `INSERT INTO armory_users (clerk_user_id, username, deleted_at, last_event_at)
     VALUES (?, NULL, datetime('now'), ?)
     ON CONFLICT(clerk_user_id) DO UPDATE SET
       deleted_at = COALESCE(deleted_at, datetime('now')),
       username = NULL,
       last_event_at = CASE
         WHEN excluded.last_event_at IS NULL THEN last_event_at
         WHEN last_event_at IS NULL OR excluded.last_event_at >= last_event_at THEN excluded.last_event_at
         ELSE last_event_at
       END`,
  ).run(clerkUserId, eventAt);
  armoryAdminLog.record({
    category: 'auth',
    action: 'user.deleted',
    target: `user:${maskActorHash(hashActor(clerkUserId))}`,
    summary: 'Clerk user deleted; Armory profile marked deleted',
  });
}

const CLERK_SYNC_TIMEOUT_MS = 5_000;
const CLERK_FANOUT_MAX_PER_REQUEST = 25;

export function hasActiveArmoryUser(clerkUserId: string): boolean {
  try {
    const db = getCatalogDb();
    ensureSchemaOnce(db);
    const row = db
      .prepare('SELECT 1 FROM armory_users WHERE clerk_user_id = ? AND deleted_at IS NULL')
      .get(clerkUserId);
    return row !== undefined;
  } catch {
    return false;
  }
}

export async function syncArmoryUserFromClerk(clerkUserId: string): Promise<string | null> {
  const now = Date.now();
  if ((clerkSyncCooldown.get(clerkUserId) ?? 0) > now) return null;
  const username = await fetchArmoryUserFromClerk(clerkUserId);
  if (username) {
    clerkSyncCooldown.delete(clerkUserId);
  } else {
    clerkSyncCooldown.set(clerkUserId, now + CLERK_SYNC_COOLDOWN_MS);
    pruneClerkSyncCooldown(now);
  }
  return username;
}

async function fetchArmoryUserFromClerk(clerkUserId: string): Promise<string | null> {
  let timeoutTimer: NodeJS.Timeout | undefined;
  try {
    const user = await Promise.race([
      clerkClient.users.getUser(clerkUserId),
      new Promise<never>((_, reject) => {
        timeoutTimer = setTimeout(() => {
          const err = new Error(`Clerk getUser timed out after ${CLERK_SYNC_TIMEOUT_MS}ms`);
          err.name = 'TimeoutError';
          reject(err);
        }, CLERK_SYNC_TIMEOUT_MS);
      }),
    ]);
    const username = user.username?.trim();
    if (!username) return null;
    upsertArmoryUser(clerkUserId, username);
    return username;
  } catch (err) {
    log('warn', 'Failed to sync armory_users from Clerk', {
      clerkUserId,
      err: err instanceof Error ? err.message : String(err),
    });
    return null;
  } finally {
    if (timeoutTimer) clearTimeout(timeoutTimer);
  }
}

export function resolveClerkUserIdByUsername(username: string): string | null {
  const db = getCatalogDb();
  ensureArmoryUsersSchema(db);
  const row = db
    .prepare(
      `SELECT clerk_user_id FROM armory_users
       WHERE lower(username) = lower(?) AND deleted_at IS NULL`,
    )
    .get(username.trim()) as { clerk_user_id: string } | undefined;
  return row?.clerk_user_id ?? null;
}

export function getOwnerDisplayName(
  clerkUserId: string,
  map: Map<string, string | null>,
): string | null {
  const entry = map.get(clerkUserId);
  if (entry === DELETED_USER_LABEL) return DELETED_USER_LABEL;
  if (typeof entry === 'string' && entry.length > 0) return entry;
  return null;
}

const CLERK_SYNC_COOLDOWN_MS = 5 * 60 * 1000;
const CLERK_SYNC_COOLDOWN_MAX_ENTRIES = 2000;
const clerkSyncCooldown = new Map<string, number>();

function pruneClerkSyncCooldown(now: number): void {
  if (clerkSyncCooldown.size <= CLERK_SYNC_COOLDOWN_MAX_ENTRIES) return;
  for (const [id, retryAt] of clerkSyncCooldown) {
    if (retryAt <= now) {
      clerkSyncCooldown.delete(id);
    }
  }
  while (clerkSyncCooldown.size > CLERK_SYNC_COOLDOWN_MAX_ENTRIES) {
    const oldest = clerkSyncCooldown.keys().next().value;
    if (oldest === undefined) break;
    clerkSyncCooldown.delete(oldest);
  }
}

export async function resolveOwnerUsernames(
  clerkUserIds: string[],
): Promise<Map<string, string | null>> {
  const map = getOwnerUsernames(clerkUserIds);
  const missing = [...new Set(clerkUserIds)].filter(
    (id) => typeof id === 'string' && id.length > 0 && !map.has(id),
  );
  if (missing.length === 0) return map;

  const now = Date.now();
  const toSync = missing
    .filter((id) => (clerkSyncCooldown.get(id) ?? 0) <= now)
    .slice(0, CLERK_FANOUT_MAX_PER_REQUEST);
  if (toSync.length === 0) return map;

  await Promise.all(
    toSync.map(async (clerkUserId) => {
      const username = await syncArmoryUserFromClerk(clerkUserId);
      if (username) map.set(clerkUserId, username);
    }),
  );

  return map;
}

export function getOwnerUsernames(clerkUserIds: string[]): Map<string, string | null> {
  const map = new Map<string, string | null>();
  const unique = [...new Set(clerkUserIds)].filter((id) => typeof id === 'string' && id.length > 0);
  if (unique.length === 0) return map;

  try {
    const db = getCatalogDb();
    ensureArmoryUsersSchema(db);
    const placeholders = unique.map(() => '?').join(',');
    const rows = db
      .prepare(
        `SELECT clerk_user_id, username, deleted_at FROM armory_users WHERE clerk_user_id IN (${placeholders})`,
      )
      .all(...unique) as Array<{
      clerk_user_id: string;
      username: string | null;
      deleted_at: string | null;
    }>;
    for (const r of rows) {
      if (r.deleted_at) map.set(r.clerk_user_id, DELETED_USER_LABEL);
      else if (r.username) map.set(r.clerk_user_id, r.username);
    }
  } catch (err) {
    log('error', 'Armory user username lookup failed', {
      err: err instanceof Error ? err.message : String(err),
    });
  }

  return map;
}

export { DELETED_USER_LABEL };

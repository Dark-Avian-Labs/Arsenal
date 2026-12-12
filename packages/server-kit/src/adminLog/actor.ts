import { createHash } from 'node:crypto';

/**
 * One-way actor id for admin logs. Raw Clerk user ids and other PII never reach
 * admin_events or admin_runs. Matches the sha256 hex Codex import runs already store.
 */
export function hashActor(userId: string): string {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new TypeError('hashActor requires a non-empty user id.');
  }
  return createHash('sha256').update(userId).digest('hex');
}

/** Short display form of an actor hash, e.g. "****9f3a". */
export function maskActorHash(actorHash: string): string {
  if (actorHash.length <= 4) return '****';
  return `****${actorHash.slice(-4)}`;
}

export function resolveActorHash(input: {
  actorUserId?: string | null;
  actorHash?: string | null;
}): string | null {
  if (input.actorHash) return input.actorHash;
  if (input.actorUserId) return hashActor(input.actorUserId);
  return null;
}

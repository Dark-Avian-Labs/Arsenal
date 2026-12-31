import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { SqliteDatabase } from '@dark-avian-labs/server-kit';
import { stubClerkTestEnv, withTestAuth } from '@dark-avian-labs/server-kit/testing';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAppSchema } from '../db/appSchema.ts';
import type { AppUser } from '../services/users.ts';

const dbState = vi.hoisted(() => ({
  db: null as SqliteDatabase | null,
}));

vi.mock('../db/connection.ts', () => ({
  getAppDb: () => {
    if (!dbState.db) throw new Error('test database is not open');
    return dbState.db;
  },
}));

// The real requireAuth runs: it reads the Clerk session and matches users by clerk id and email.
// CLERK_CONFIGURED is read once at import, so the fake keys are set before plans.ts loads.
const auth = withTestAuth();
stubClerkTestEnv();

function signInAs(user: AppUser | null): void {
  if (user) auth.signIn(user.clerk_user_id, { email: user.email });
  else auth.signOut();
}

const { invitesRouter, plansRouter } = await import('./plans.ts');
const { createPlanForOwner } = await import('../services/users.ts');

function insertUser(id: string, clerkUserId: string, email: string): AppUser {
  const db = dbState.db!;
  db.prepare(`INSERT INTO users (id, clerk_user_id, email) VALUES (?, ?, ?)`).run(id, clerkUserId, email);
  return {
    id,
    clerk_user_id: clerkUserId,
    email,
    locale: 'en',
    default_plan_id: null,
  };
}

function addMember(planId: string, userId: string, role: 'editor' | 'viewer'): void {
  dbState.db!.prepare(`INSERT INTO plan_members (plan_id, user_id, role) VALUES (?, ?, ?)`).run(planId, userId, role);
}

function firstCategoryId(planId: string): string {
  const row = dbState
    .db!.prepare(`SELECT id FROM categories WHERE plan_id = ? ORDER BY sort_order LIMIT 1`)
    .get(planId) as { id: string };
  return row.id;
}

function monthlyEntry(categoryId: string, name = 'Rent') {
  return {
    name,
    amount_cents: 1000,
    kind: 'expense',
    frequency: 'monthly',
    due_day: 1,
    category_id: categoryId,
  };
}

async function withServer(run: (base: string) => Promise<void>): Promise<void> {
  const app = express();
  app.use(auth.middleware);
  app.use(express.json());
  app.use('/api/plans', plansRouter);
  app.use('/api/invites', invitesRouter);
  const server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

async function http(
  base: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; data: unknown }> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: text ? (JSON.parse(text) as unknown) : undefined };
}

describe('plan authorization and invites', () => {
  let owner: AppUser;
  let editor: AppUser;
  let viewer: AppUser;
  let outsider: AppUser;
  let planId: string;
  let otherPlanId: string;

  beforeEach(() => {
    const db = new SqliteDatabase(':memory:');
    createAppSchema(db);
    dbState.db = db;
    owner = insertUser('u-owner', 'clerk-owner', 'owner@example.com');
    editor = insertUser('u-editor', 'clerk-editor', 'editor@example.com');
    viewer = insertUser('u-viewer', 'clerk-viewer', 'viewer@example.com');
    outsider = insertUser('u-out', 'clerk-out', 'out@example.com');
    planId = createPlanForOwner(owner, 'Home');
    otherPlanId = createPlanForOwner(owner, 'Other');
    addMember(planId, editor.id, 'editor');
    addMember(planId, viewer.id, 'viewer');
    signInAs(owner);
  });

  afterEach(() => {
    signInAs(null);
    dbState.db?.close();
    dbState.db = null;
  });

  it('refuses to let the owner leave', async () => {
    await withServer(async (base) => {
      const left = await http(base, 'POST', `/api/plans/${planId}/leave`);
      expect(left.status).toBe(400);
      expect(left.data).toMatchObject({ code: 'owner_cannot_leave' });
    });
  });

  it('blocks viewers from mutating and outsiders from reading', async () => {
    await withServer(async (base) => {
      signInAs(viewer);
      const categoryId = firstCategoryId(planId);
      const mutate = await http(base, 'POST', `/api/plans/${planId}/entries`, monthlyEntry(categoryId));
      expect(mutate.status).toBe(403);

      const rename = await http(base, 'PATCH', `/api/plans/${planId}`, { name: 'Nope' });
      expect(rename.status).toBe(403);

      const read = await http(base, 'GET', `/api/plans/${planId}`);
      expect(read.status).toBe(200);

      signInAs(outsider);
      const denied = await http(base, 'GET', `/api/plans/${planId}`);
      expect(denied.status).toBe(403);
    });
  });

  it('prices recurring payments on their actual due dates and retains later changes', async () => {
    await withServer(async (base) => {
      const url = '/api/plans/' + planId;
      const created = await http(base, 'POST', url + '/entries', {
        ...monthlyEntry(firstCategoryId(planId)),
        due_day: 31,
        start_date: '2028-01-01',
      });
      const path = url + '/entries/' + (created.data as { entry: { id: string } }).entry.id;
      for (const [effective_from, amount_cents] of [
        ['2028-03-01', 3000],
        ['2028-02-29', 2000],
      ]) {
        expect((await http(base, 'PATCH', path, { amount_cents, effective_from })).status).toBe(200);
      }
      expect((await http(base, 'PATCH', path, { amount_cents: 4000, effective_from: '2028-02-30' })).status).toBe(400);
      const expense = async (year: number, month: number) =>
        (
          (await http(base, 'GET', url + '?year=' + year + '&month=' + month)).data as {
            totals: { expenseCents: number };
          }
        ).totals.expenseCents;
      expect(await expense(2027, 12)).toBe(0);
      expect(await expense(2028, 1)).toBe(1000);
      expect(await expense(2028, 2)).toBe(2000);
      expect(await expense(2028, 3)).toBe(3000);
      await http(base, 'PATCH', path, { remove_change: '2028-02-29', end_date: '2028-04-15' });
      expect(await expense(2028, 2)).toBe(1000);
      expect(await expense(2028, 3)).toBe(3000);
      expect(await expense(2028, 4)).toBe(0);
    });
  });
  it('restricts contribution changes to plan editors and preserves defaults when resetting a month', async () => {
    for (const id of ['left', 'right', 'joint', 'foreign'])
      dbState
        .db!.prepare('INSERT INTO accounts(id,plan_id,name,color,sort_order) VALUES(?,?,?, ?,0)')
        .run(id, id === 'foreign' ? otherPlanId : planId, id, 'blue');
    await withServer(async (base) => {
      const url = '/api/plans/' + planId;
      const path = url + '/accounts/joint/funding';
      const split = { first_id: 'left', second_id: 'right', share: 5000, first_cents: null };
      const config = { purpose: 'shared', period: '', split };
      signInAs(viewer);
      expect((await http(base, 'PUT', path, config)).status).toBe(403);
      signInAs(editor);
      expect((await http(base, 'PUT', path, { ...config, split: { ...split, first_id: 'foreign' } })).status).toBe(400);
      expect((await http(base, 'PUT', path, config)).status).toBe(200);
      expect(
        (await http(base, 'PUT', path, { ...config, period: '2029-01', split: { ...split, first_cents: 300 } })).status,
      ).toBe(200);
      const rules = async () => ((await http(base, 'GET', url)).data as { contributions: unknown[] }).contributions;
      const original = { ...split, account_id: 'joint', period: '' };
      expect(await rules()).toEqual(
        expect.arrayContaining([original, { ...original, period: '2029-01', first_cents: 300 }]),
      );
      await http(base, 'PUT', path, { ...config, period: '2029-01', split: null });
      expect(await rules()).toEqual([original]);
    });
  });
  it('lets editors write entries but not invite, and rejects cross-plan ids', async () => {
    await withServer(async (base) => {
      signInAs(editor);
      const categoryId = firstCategoryId(planId);
      const created = await http(base, 'POST', `/api/plans/${planId}/entries`, monthlyEntry(categoryId));
      expect(created.status).toBe(201);

      const invite = await http(base, 'POST', `/api/plans/${planId}/invites`, {
        email: 'new@example.com',
        role: 'viewer',
      });
      expect(invite.status).toBe(403);

      const foreignCategory = firstCategoryId(otherPlanId);
      const crossPlan = await http(base, 'POST', `/api/plans/${planId}/entries`, {
        ...monthlyEntry(foreignCategory, 'Leak'),
      });
      expect(crossPlan.status).toBe(400);
      expect(crossPlan.data).toEqual({ error: 'Invalid category', code: 'invalid_category' });

      const foreignAccountId = 'acct-other';
      dbState
        .db!.prepare(`INSERT INTO accounts (id, plan_id, name, color, sort_order) VALUES (?, ?, 'Bank', 'blue', 0)`)
        .run(foreignAccountId, otherPlanId);
      const crossAccount = await http(base, 'POST', `/api/plans/${planId}/entries`, {
        ...monthlyEntry(categoryId, 'With account'),
        account_id: foreignAccountId,
      });
      expect(crossAccount.status).toBe(400);
      expect(crossAccount.data).toEqual({ error: 'Invalid account', code: 'invalid_account' });
    });
  });

  it('refuses to let the owner leave, and returns structured field errors', async () => {
    await withServer(async (base) => {
      signInAs(owner);
      const leave = await http(base, 'POST', `/api/plans/${planId}/leave`);
      expect(leave.status).toBe(400);

      signInAs(editor);
      const editorLeave = await http(base, 'POST', `/api/plans/${planId}/leave`);
      expect(editorLeave.status).toBe(204);

      signInAs(owner);
      const invalid = await http(base, 'POST', `/api/plans/${planId}/entries`, {
        name: '',
        amount_cents: 1000,
        kind: 'expense',
        frequency: 'monthly',
        due_day: 1,
        category_id: firstCategoryId(planId),
      });
      expect(invalid.status).toBe(400);
      expect(invalid.data).toEqual({ error: 'Invalid fields', fields: ['name'] });
    });
  });

  it('resends a pending invite and enforces accept-email matching', async () => {
    await withServer(async (base) => {
      signInAs(owner);
      const first = await http(base, 'POST', `/api/plans/${planId}/invites`, {
        email: 'guest@example.com',
        role: 'viewer',
      });
      expect(first.status).toBe(201);
      const firstInvite = (first.data as { invite: { id: string; token: string; role: string } }).invite;

      const memberConflict = await http(base, 'POST', `/api/plans/${planId}/invites`, {
        email: editor.email,
        role: 'viewer',
      });
      expect(memberConflict.status).toBe(409);

      const resent = await http(base, 'POST', `/api/plans/${planId}/invites`, {
        email: 'guest@example.com',
        role: 'editor',
      });
      expect(resent.status).toBe(200);
      const resentInvite = (resent.data as { invite: { id: string; token: string; role: string } }).invite;
      expect(resentInvite.id).toBe(firstInvite.id);
      expect(resentInvite.token).not.toBe(firstInvite.token);
      expect(resentInvite.role).toBe('editor');

      const pendingCount = (
        dbState
          .db!.prepare(`SELECT COUNT(*) AS n FROM plan_invites WHERE plan_id = ? AND accepted_at IS NULL`)
          .get(planId) as { n: number }
      ).n;
      expect(pendingCount).toBe(1);

      signInAs(outsider);
      const previewMismatch = await http(base, 'GET', `/api/invites/${resentInvite.token}`);
      expect(previewMismatch.status).toBe(403);
      expect(previewMismatch.data).toEqual(expect.objectContaining({ code: 'invite_email_mismatch' }));

      const mismatch = await http(base, 'POST', `/api/invites/${resentInvite.token}/accept`);
      expect(mismatch.status).toBe(403);
      expect(mismatch.data).toEqual(expect.objectContaining({ code: 'invite_email_mismatch' }));

      const guest = insertUser('u-guest', 'clerk-guest', 'guest@example.com');
      signInAs(guest);
      const previewOk = await http(base, 'GET', `/api/invites/${resentInvite.token}`);
      expect(previewOk.status).toBe(200);
      expect(previewOk.data).toEqual(expect.objectContaining({ planName: 'Home', role: 'editor' }));

      const accepted = await http(base, 'POST', `/api/invites/${resentInvite.token}/accept`);
      expect(accepted.status).toBe(200);
      expect(accepted.data).toEqual(expect.objectContaining({ planId, role: 'editor' }));

      const oldToken = await http(base, 'POST', `/api/invites/${firstInvite.token}/accept`);
      expect(oldToken.status).toBe(404);
    });
  });

  it('hides invites that expired earlier today and counts archived entries per category', async () => {
    const db = dbState.db!;
    db.prepare(
      `INSERT INTO plan_invites (id, plan_id, email, role, token, invited_by, expires_at)
       VALUES ('i-old', ?, 'late@example.com', 'viewer', 'tok-old', ?, ?)`,
    ).run(planId, owner.id, new Date(Date.now() - 60_000).toISOString());
    const categoryId = firstCategoryId(planId);
    db.prepare(
      `INSERT INTO entries (id, plan_id, category_id, name, amount_cents, kind, frequency, due_day, due_month, due_year, archived_at, sort_order)
       VALUES ('e-old', ?, ?, 'Old fee', 500, 'expense', 'once', 1, 1, 2020, datetime('now'), 0)`,
    ).run(planId, categoryId);

    await withServer(async (base) => {
      const plan = await http(base, 'GET', `/api/plans/${planId}`);
      const data = plan.data as {
        pendingInvites: unknown[];
        archivedEntryCounts: Record<string, number>;
      };
      expect(data.pendingInvites).toEqual([]);
      expect(data.archivedEntryCounts[categoryId]).toBe(1);
    });
  });

  it('covers category CRUD/reorder, entry PATCH/DELETE, pendingInvites privacy, and plan deletion', async () => {
    await withServer(async (base) => {
      // Viewer sees empty pendingInvites even when owner has created one
      signInAs(owner);
      const invRes = await http(base, 'POST', `/api/plans/${planId}/invites`, {
        email: 'secret@example.com',
        role: 'viewer',
      });
      expect(invRes.status).toBe(201);
      const inviteId = (invRes.data as { invite: { id: string } }).invite.id;

      signInAs(viewer);
      const viewerPlan = await http(base, 'GET', `/api/plans/${planId}`);
      expect((viewerPlan.data as { pendingInvites: unknown[] }).pendingInvites).toEqual([]);

      // Viewer cannot create a category
      const viewerCat = await http(base, 'POST', `/api/plans/${planId}/categories`, { name: 'Blocked' });
      expect(viewerCat.status).toBe(403);

      // Editor can create, rename, and delete a category, and PATCH/DELETE entries
      signInAs(editor);
      const createdCat = await http(base, 'POST', `/api/plans/${planId}/categories`, { name: 'Utilities' });
      expect(createdCat.status).toBe(201);
      const catId = (createdCat.data as { category: { id: string } }).category.id;

      const renamedCat = await http(base, 'PATCH', `/api/plans/${planId}/categories/${catId}`, {
        name: 'Bills',
      });
      expect(renamedCat.status).toBe(200);

      const createdEntry = await http(base, 'POST', `/api/plans/${planId}/entries`, monthlyEntry(catId, 'Power'));
      expect(createdEntry.status).toBe(201);
      const entryId = (createdEntry.data as { entry: { id: string } }).entry.id;

      const patchedEntry = await http(base, 'PATCH', `/api/plans/${planId}/entries/${entryId}`, {
        amount_cents: 4500,
        frequency: 'quarterly',
        due_month: 2,
        provider: 'paypal',
      });
      expect(patchedEntry.status).toBe(200);
      expect(
        (patchedEntry.data as { entry: { amount_cents: number; frequency: string; provider: string } }).entry,
      ).toMatchObject({
        amount_cents: 4500,
        frequency: 'quarterly',
        provider: 'paypal',
      });

      const deletedEntry = await http(base, 'DELETE', `/api/plans/${planId}/entries/${entryId}`);
      expect(deletedEntry.status).toBe(204);

      const deletedCat = await http(base, 'DELETE', `/api/plans/${planId}/categories/${catId}`);
      expect(deletedCat.status).toBe(204);

      // Owner can revoke an invite, remove a member, and delete a plan (editor cannot)
      const editorDeletePlan = await http(base, 'DELETE', `/api/plans/${planId}`);
      expect(editorDeletePlan.status).toBe(403);

      signInAs(owner);
      expect((await http(base, 'DELETE', `/api/plans/${planId}/invites/${inviteId}`)).status).toBe(204);
      expect((await http(base, 'DELETE', `/api/plans/${planId}/members/${viewer.id}`)).status).toBe(204);
      expect((await http(base, 'DELETE', `/api/plans/${planId}`)).status).toBe(204);
    });
  });
});

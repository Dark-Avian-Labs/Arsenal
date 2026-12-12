import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { requireAdmin, SqliteDatabase } from '@dark-avian-labs/server-kit';
import { stubClerkTestEnv, withTestAuth } from '@dark-avian-labs/server-kit/testing';
import express from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAppSchema } from '../db/appSchema.ts';

const dbState = vi.hoisted(() => ({ db: null as SqliteDatabase | null }));

vi.mock('../db/connection.ts', () => ({
  getAppDb: () => {
    if (!dbState.db) throw new Error('test database is not open');
    return dbState.db;
  },
}));

const auth = withTestAuth();
stubClerkTestEnv();

const { plansRouter } = await import('./plans.ts');
const { budgetAdminLog } = await import('../adminLog.ts');
const { createPlanForOwner } = await import('../services/users.ts');

async function withServer(run: (base: string) => Promise<void>): Promise<void> {
  const app = express();
  app.locals.appId = 'budgetplanner';
  app.use(auth.middleware);
  app.use(express.json());
  app.use('/api/admin/logs', requireAdmin, budgetAdminLog.router());
  app.use('/api/plans', plansRouter);
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

const write = { 'Content-Type': 'application/json', Authorization: 'Bearer test' };

describe('BudgetPlanner admin log', () => {
  beforeEach(() => {
    stubClerkTestEnv();
    dbState.db = new SqliteDatabase(':memory:');
    createAppSchema(dbState.db);
    dbState.db
      .prepare(`INSERT INTO users (id, clerk_user_id, email) VALUES (?, ?, ?)`)
      .run('u-owner', 'user_owner_raw', 'owner@example.com');
  });

  afterEach(() => {
    dbState.db?.close();
    dbState.db = null;
    auth.signOut();
  });

  it('gates /api/admin/logs to BudgetPlanner admins', async () => {
    await withServer(async (base) => {
      auth.signOut();
      expect((await fetch(`${base}/api/admin/logs`)).status).toBe(401);
      auth.asUser('user_owner_raw', 'budgetplanner');
      expect((await fetch(`${base}/api/admin/logs`)).status).toBe(403);
      auth.asAdmin('budgetplanner');
      expect((await fetch(`${base}/api/admin/logs`)).status).toBe(200);
    });
  });

  it('records invites and plan deletion without emails or raw user ids', async () => {
    const planId = createPlanForOwner(
      {
        id: 'u-owner',
        clerk_user_id: 'user_owner_raw',
        email: 'owner@example.com',
        locale: 'en',
        default_plan_id: null,
      },
      'Household',
    );
    await withServer(async (base) => {
      auth.signIn('user_owner_raw', { email: 'owner@example.com' });
      const invite = await fetch(`${base}/api/plans/${planId}/invites`, {
        method: 'POST',
        headers: write,
        body: JSON.stringify({ email: 'guest@example.com', role: 'editor' }),
      });
      expect(invite.status).toBe(201);
      const del = await fetch(`${base}/api/plans/${planId}`, { method: 'DELETE', headers: write });
      expect(del.status).toBe(204);

      auth.asAdmin('budgetplanner');
      const res = await fetch(`${base}/api/admin/logs`);
      const body = (await res.json()) as { items: { action: string; target: string }[] };
      expect(body.items.map((e) => e.action)).toEqual(['plan.delete', 'plan.invite.create']);
      expect(body.items[0]!.target).toBe(`plan:${planId}`);
      const raw = JSON.stringify(body);
      expect(raw).not.toContain('guest@example.com');
      expect(raw).not.toContain('user_owner_raw');
    });
  });
});

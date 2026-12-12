import { expect, test } from '@playwright/test';

const MOUNTED_APPS = ['codex', 'armory', 'outfitter', 'budget-planner'] as const;

test('readiness probe reports every mounted app ready', async ({ request }) => {
  const res = await request.get('/readyz');
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { ok: boolean; apps: Record<string, boolean> };
  expect(body.ok).toBe(true);
  for (const app of MOUNTED_APPS) {
    expect(body.apps[app], app).toBe(true);
  }
});

for (const app of MOUNTED_APPS) {
  test(app + ' SPA boots through the host without runtime errors', async ({ browser, baseURL }) => {
    const context = await browser.newContext({
      baseURL,
      extraHTTPHeaders: { 'x-arsenal-app': app },
    });
    try {
      const page = await context.newPage();
      const errors: Error[] = [];
      page.on('pageerror', (err) => errors.push(err));
      const res = await page.goto('/');
      expect(res?.status()).toBe(200);
      await expect(page.locator('#root')).not.toBeEmpty();
      expect(errors).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

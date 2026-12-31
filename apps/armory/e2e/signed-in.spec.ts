import { expect, test } from '@playwright/test';

test('created loadout is still there after reload', async ({ page }) => {
  const name = 'E2E Loadout';
  await page.goto('/builder/my-builds');
  await page.getByRole('button', { name: /^Loadouts/ }).click();
  await expect(page.getByRole('button', { name: 'New Loadout' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'New Loadout' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('Loadout name...').fill(name);
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name })).toBeVisible();
});

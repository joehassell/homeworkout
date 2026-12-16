// The (i) sheet: a summary at the top and the full how-to guide below it,
// for main exercises and yoga poses, from the library and the timer.
const { test, expect } = require('@playwright/test');
const { App } = require('./helpers/app');

async function openFromLibrary(page, app, name) {
  await app.navTo('library');
  await page.click('.lib-tab[data-tab="exercises"]');
  await page.fill('#exlib-search', name);
  await page.dispatchEvent('#exlib-search', 'input');
  const item = page.locator(`.exlib-item[data-name="${name}"] .exlib-item-name`);
  await item.waitFor({ state: 'attached', timeout: 5000 });
  if (!(await item.isVisible())) {
    await page.locator('.exlib-section', { has: item }).locator('.exlib-section-header').click();
  }
  await item.click();
  await page.waitForSelector('#info-modal.active', { timeout: 3000 });
}

test.describe('Exercise guide sheet', () => {
  let app;

  test.beforeEach(async ({ page }) => {
    app = new App(page);
    await app.launch();
  });

  test('main exercise shows summary, steps and mistakes', async ({ page }) => {
    await openFromLibrary(page, app, 'Air Squat');
    const body = page.locator('#modal-body');
    await expect(page.locator('#modal-title')).toHaveText('Air Squat');
    await expect(body.locator('.guide-summary')).toContainText('Sit your hips back');
    await expect(body).toContainText('Setup');
    await expect(body).toContainText('How to do it');
    await expect(body).toContainText('Common mistakes');
    expect(await body.locator('ol li').count()).toBeGreaterThanOrEqual(2);
  });

  test('yoga pose opens from the library with its guide', async ({ page }) => {
    await openFromLibrary(page, app, 'Warrior II');
    const body = page.locator('#modal-body');
    await expect(page.locator('#modal-title')).toHaveText('Warrior II');
    await expect(page.locator('#modal-meta')).toContainText('Virabhadrasana II');
    await expect(body).toContainText('Getting into the pose');
  });

  test('yoga timer has an (i) button that opens the pose guide', async ({ page }) => {
    await app.selectType('yoga');
    await app.generate();
    await app.startWorkout();
    const btn = page.locator('#t-name .info-btn');
    await expect(btn).toBeVisible();
    await btn.click();
    await page.waitForSelector('#info-modal.active', { timeout: 3000 });
    const name = await page.evaluate(() => App.state.workout[App.state.timerState.idx].exercise.name);
    await expect(page.locator('#modal-title')).toHaveText(name);
    await expect(page.locator('#modal-body .guide-summary')).not.toBeEmpty();
  });
});

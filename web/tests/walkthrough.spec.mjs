import { expect, test } from '@playwright/test';

const button = (root, name) => root.getByRole('button', { name, exact: true });
const walkthrough = (page) => page.getByRole('complementary', { name: 'Interactive walkthrough' });

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

test('the walkthrough drives the live sensor plan through both locks and into its guide', async ({
  page,
}) => {
  await page.goto('/');
  await button(page, 'Walkthrough').click();
  const tour = walkthrough(page);
  const action = (name) => button(tour, name).click();
  await action('Find the sensor');
  await expect(page.locator('.viewer.xray canvas.visible')).toBeVisible();
  await action('Compare routes');
  const active = page.locator('.schematic-node[data-active=true]');
  await expect(active).toHaveCount(4);
  await action('Play rear route');
  await expect(page.locator('.viewer.model canvas.visible')).toBeVisible();
  await action('Skip processor board');
  await expect(tour.getByRole('status').filter({ hasText: /processor/i })).toBeVisible();

  await action('Inspect failed step in Relate');
  await expect(page.locator('.verification-failure')).toContainText('processor');
  await button(page, 'Close').click();
  await action('Lock rear plate');
  await expect(active).toHaveCount(10);
  await expect(page.locator('.schematic-node[data-part=back]')).toHaveAttribute('data-locked', 'true');
  await action('Lock hand grip');
  const locks = page.locator('.schematic-node[data-locked=true]');
  await expect(locks).toHaveCount(2);
  await action('Back');
  await expect(locks).toHaveCount(1);
  await expect(active).toHaveCount(10);
  await action('Lock hand grip');
  await action('Unlock hand grip');
  await action('Open service guide');
  const guide = page.getByRole('dialog', { name: 'Service guide' });
  await expect(guide.locator('.manual-step')).toHaveCount(10);
  await expect(guide.locator('.manual-locked')).toContainText('Rear plate');
  await button(guide, 'Close service guide').click();

  await action('Explore this plan');
  await expect(tour).toHaveCount(0);
  await expect(button(page, 'Front route 10')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('complementary').getByTitle('Unlock Rear plate')).toBeVisible();
  await expect(page.locator('.step')).toHaveCount(10);
});

test('exiting or pressing Escape restores the target, selected exit, view and locks', async ({ page }) => {
  await page.goto('/#target=battery&locks=back&route=left&view=xray');
  const tour = walkthrough(page);
  for (const exit of ['button', 'keyboard']) {
    await expect(button(page, 'Select target part, Battery pack')).toBeVisible();
    await button(page, 'Walkthrough').click();
    await button(tour, 'Find the sensor').click();
    await button(tour, 'Compare routes').click();
    await expect(page.locator('.schematic-node[data-part=sensor]')).toBeVisible();
    if (exit === 'button') await button(tour, 'Exit walkthrough').click();
    else await page.keyboard.press('Escape');
    await expect(tour).toHaveCount(0);
    await expect(button(page, 'Select target part, Battery pack')).toBeVisible();
    await expect(button(page, /^Left route/)).toHaveAttribute('aria-pressed', 'true');
    await expect(button(page, 'X-ray')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('complementary').getByTitle('Unlock Rear plate')).toBeVisible();
  }
});

test.describe('mobile walkthrough', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('the direct link opens the intro with visible touch controls', async ({ page }) => {
    await page.goto('/#walkthrough');
    const tour = walkthrough(page);
    await expect(button(tour, 'Find the sensor')).toBeInViewport();
    await button(tour, 'Find the sensor').tap();
    await expect(page.locator('.viewer.xray canvas.visible')).toBeInViewport();
    await expect(button(tour, 'Compare routes')).toBeInViewport();
    await button(tour, 'Back').tap();
    await expect(button(tour, 'Find the sensor')).toBeInViewport();
    await button(tour, 'Exit walkthrough').tap();
    await expect(button(page, 'Disassemble')).toBeInViewport();
  });
});

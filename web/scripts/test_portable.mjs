import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    offline: true,
    reducedMotion: 'reduce',
  });
  const network = [];
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) network.push(request.url());
  });
  page.on('console', (msg) => {
    if (['error', 'warning'].includes(msg.type())) console.log(msg.text().slice(0, 250));
  });
  page.on('pageerror', (error) => console.log(error.message));
  await page.goto(new URL('../../docs/UNBUILD.html', import.meta.url).href);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const tour = page.getByRole('complementary', { name: 'Interactive walkthrough' });
  for (const name of [
    'Find the sensor',
    'Compare routes',
    'Play rear route',
    'Lock rear plate',
    'Lock hand grip',
    'Unlock hand grip',
  ]) {
    await tour.getByRole('button', { name, exact: true }).click();
  }
  await tour.getByRole('button', { name: 'Exit walkthrough' }).click();
  await expect(button('Disassemble')).toBeEnabled({ timeout: 12000 });
  await expect(page.locator('canvas.visible')).toBeVisible();
  await button('Explode').click();
  await button('Graph').click();
  await page.locator('.sidebar [aria-label="Lock Rear plate"]').click();
  await expect(button('Front route 10')).toHaveAttribute('aria-pressed', 'true');
  await button('Inspect Cypher').click();
  await page.getByLabel('Skip a step').selectOption('grip');
  await expect(page.locator('.verification-failure')).toContainText('front');
  await button('Close').click();
  await button('Service guide').click();
  await expect(page.locator('.manual-paper[aria-busy=false]')).toBeVisible({ timeout: 30000 });
  const sources = await page
    .locator('.manual-paper img')
    .evaluateAll((list) => list.map((img) => img.src.split(';')[0]));
  assert.equal(sources.length, 11);
  assert(sources.every((source) => source.startsWith('data:image/')));
  assert.deepEqual(network, []);
  assert.deepEqual(await page.pageErrors(), []);
  console.log(
    'Offline file opened with no HTTP requests. 3D, lock, graph, skipped step and 10-step guide passed.'
  );
} finally {
  await browser.close();
}

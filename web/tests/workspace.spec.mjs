import { expect, test } from '@playwright/test';
import { pathToFileURL } from 'node:url';

const button = (page, name) => page.getByRole('button', { name, exact: true });

async function openCamera(page) {
  await page.goto('/');
  // This becomes available only after both the 3D scene and the WASM plan load.
  await expect(button(page, 'Disassemble')).toBeEnabled();
}

test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([]);
});

test('the sensor plan carries over from exploded view to the graph and Cypher results', async ({ page }) => {
  await openCamera(page);
  await button(page, 'Explode').click();
  await expect(page.getByRole('slider', { name: 'Exploded view' })).toHaveValue('1000');
  await button(page, 'Next step').click();
  await expect(page.getByRole('slider', { name: 'Disassembly progress' })).toHaveValue('250');

  await button(page, 'Graph').click();
  await button(page, 'Plan only').click();
  await expect(button(page, /^Select Rear display .*Removed/)).toBeVisible();
  await expect(button(page, /^Target Image sensor/)).toBeVisible();
  await expect(button(page, /^Select Front element/)).toHaveCount(0);

  await button(page, 'Inspect Cypher').click();
  const inspector = page.getByRole('dialog', { name: 'Relate inspector' });
  await expect(inspector).toContainText('24 parts · 87 relationships');
  await expect(inspector.getByRole('row', { name: /4 sensor rear true false/ })).toBeVisible();
  await button(inspector, 'Parameters').click();
  await expect(inspector).toContainText('"id": "sensor"');
  await button(inspector, /^Count graph/).click();
  await button(inspector, 'Results (1)').click();
  await expect(inspector.getByRole('row', { name: '24 87' })).toBeVisible();
});

test('locks reroute the sensor, block both exits and release only the necessary part', async ({ page }) => {
  await openCamera(page);
  await expect(button(page, 'Rear route 4')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Lock Rear plate').click();
  await expect(button(page, 'Front route 10')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Lock Hand grip').click();
  await expect(page.getByRole('heading', { name: 'No clear path' })).toBeVisible();
  await expect(button(page, 'Route blocked')).toBeDisabled();
  await expect(button(page, 'Service guide')).toBeDisabled();

  await button(page, 'Unlock part').click();
  await expect(button(page, 'Rear route 4')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTitle('Unlock Hand grip')).toBeVisible();
  await expect(button(page, 'Disassemble')).toBeEnabled();
});

test('agent links restore the plan on first load and when the hash changes', async ({ page }) => {
  await page.goto('/#target=sensor&locks=back&route=front&view=graph');
  await expect(button(page, 'Graph')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Front route 10')).toHaveAttribute('aria-pressed', 'true');
  const planner = page.getByRole('complementary');
  await expect(planner.getByTitle('Unlock Rear plate')).toBeVisible();
  await expect(button(page, 'Service guide')).toBeEnabled();
  await button(page, 'Inspect Cypher').click();
  await expect(button(page, /^Verify front route/)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('row', { name: /10 sensor front true false/ })).toBeVisible();
  await button(page, 'Close').click();

  await page.goto('/#target=battery&route=left&view=xray');
  await expect(button(page, 'X-ray')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Select target part, Battery pack')).toBeVisible();
  await expect(button(page, /^Left route/)).toHaveAttribute('aria-pressed', 'true');
  await expect(planner.getByTitle('Unlock Rear plate')).toHaveCount(0);
  // The battery's default exit is the bottom. The inspector must follow the selected exit.
  await button(planner, /Relate by Neo4j.*Inspect/).click();
  await expect(button(page, /^Verify left route/)).toHaveAttribute('aria-pressed', 'true');
});

test('the downloaded reassembly guide opens with its diagrams offline', async ({ page }, info) => {
  await openCamera(page);
  await button(page, 'Service guide').click();
  await button(page, 'Reassembly').click();
  const pending = page.waitForEvent('download');
  await button(page, 'Download offline guide as HTML').click();
  const download = await pending;
  const file = info.outputPath(download.suggestedFilename());
  await download.saveAs(file);

  await page.goto('about:blank');
  await page.context().setOffline(true);
  await page.goto(pathToFileURL(file).href);
  await expect(page).toHaveTitle(/Image sensor.*Reassembly/);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Image sensor',
    'Processor board',
    'Rear plate',
    'Rear display',
  ]);
  await expect(page.locator('figure img')).toHaveCount(4);
  const broken = await page
    .locator('img')
    .evaluateAll((images) =>
      images.filter((image) => !image.naturalWidth).map((image) => image.getAttribute('src')?.slice(0, 100))
    );
  expect(broken).toEqual([]);
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('choose a battery by touch and finish its plan from the graph', async ({ page }) => {
    await openCamera(page);
    await button(page, 'All parts').tap();
    await page.getByRole('searchbox').fill('battery');
    await button(page, 'Choose Battery pack').tap();
    await expect(button(page, 'Select target part, Battery pack')).toBeInViewport();
    await button(page, 'Graph').tap();
    await button(page, 'Next step').tap();
    await button(page, 'Next step').tap();
    await expect(button(page, /^Target Battery pack .*Removed/)).toBeInViewport();
    await expect(button(page, 'Reassemble')).toBeInViewport();
    await expect(button(page, 'Next step')).toBeDisabled();
  });
});

test('a skipped processor fails replay without changing the actual plan', async ({ page }) => {
  await openCamera(page);
  await page.getByTitle('Inspect live Cypher queries').click();
  await page.getByRole('combobox', { name: 'Skip a step' }).selectOption('processor');
  await expect(page.locator('.experiment [role=status]')).toHaveText(
    'Image sensor still needs the processor board.'
  );
  await expect(page.locator('.verification-failure')).toContainText('sensor');
  await button(page, 'Reset experiment').click();
  await expect(page.locator('.experiment [role=status]')).toHaveText('4 steps verified');
  await button(page, 'Close').click();
  await expect(page.locator('.step')).toHaveCount(4);
});

test('the graph and part illustrations still work without WebGL 2', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      if (type === 'webgl2') return null;
      return original.call(this, type, ...args);
    };
  });
  await page.goto('/');
  await expect(button(page, 'Graph')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, '3D view')).toBeDisabled();
  await page.keyboard.press('x');
  await expect(button(page, 'Graph')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Service guide').click();
  await expect(page.locator('.manual-step figure img')).toHaveCount(4);
  await expect(page.locator('.manual-step figure img').first()).toHaveJSProperty('complete', true);
});

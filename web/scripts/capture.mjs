import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import fs from 'node:fs/promises';
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
});
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
try {
  await server.listen();
  await fs.mkdir('public/parts', { recursive: true });
  const page = await browser.newPage();
  page.on('pageerror', (err) => console.error(err));
  page.on('console', (msg) => {
    if (['warning', 'error'].includes(msg.type())) console.warn(msg.text());
  });
  await page.route('**/asset-studio.html', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<canvas></canvas><svg></svg>' })
  );
  await page.goto(server.resolvedUrls.local[0] + 'asset-studio.html');
  const ids = await page.evaluate(async () => {
    const { Studio } = await import('/src/model/studio.ts');
    const { IDS } = await import('/src/engine/types.ts');
    window.studio = new Studio(
      document.querySelector('canvas'),
      document.querySelector('svg'),
      {
        mode: 'model',
        target: 'sensor',
        locks: [],
        explode: 0,
        progress: 0,
        isolated: false,
        playing: false,
      },
      { hover() {}, select() {}, ready() {} }
    );
    return IDS;
  });
  for (const id of ['camera', ...ids]) {
    const uri = await page.evaluate(
      (id) =>
        id === 'camera' ? window.studio.capture(undefined, undefined, true) : window.studio.capture(id),
      id
    );
    if (!uri.startsWith('data:image/webp;')) throw Error('Expected WebP');
    await fs.writeFile('public/parts/' + id + '.webp', Buffer.from(uri.split(',')[1], 'base64'));
  }
  console.log('Rendered camera and ' + ids.length + ' modules.');
} finally {
  await server.close();
  await browser.close();
}

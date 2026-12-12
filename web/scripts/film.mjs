// A repeatable screen recording of the built application. All actions use the
// actual controls. The surrounding frame adds captions and shows tap locations.
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { cues, timeline, mixNarration, subtitles } from './narration.mjs';
import { writeScore } from './score.mjs';

const fps = Number(process.env.FILM_FPS || 30);
const work = mkdtempSync(join(tmpdir(), 'unbuild-'));
const output = resolve('../docs');
mkdirSync(output, { recursive: true });
const server = await preview({ preview: { port: 5198, host: '127.0.0.1' } });
const app = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
});
const encode = (args, input = 'ignore') =>
  spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    stdio: [input, 'inherit', 'inherit'],
  });
const movie = encode(
  [
    '-f',
    'image2pipe',
    '-r',
    String(fps),
    '-vcodec',
    'mjpeg',
    '-i',
    'pipe:0',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '15',
    '-preset',
    'fast',
    join(work, 'picture.mp4'),
  ],
  'pipe'
);
const events = [];
let count = 0,
  last,
  picture;
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.2 });
  page.setDefaultTimeout(10000);
  page.on('pageerror', (err) => console.error(err));
  await page.route('**/screen.html', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: `<!doctype html>
  <style>
    *{box-sizing:border-box}
    body{margin:0;background:#191b1c;color:white;font-family:'Inter Variable',Arial,sans-serif}
    #crop{width:1600px;height:820px;overflow:hidden}
    #stage{position:relative;width:100%;height:100%}
    iframe{display:block;width:100%;height:820px;border:0}
    footer{display:flex;gap:28px;align-items:center;height:80px;background:#191b1c;padding:0 36px}
    strong{font-size:25px;font-weight:480;letter-spacing:-.029em}
    b{font:500 17px 'IBM Plex Mono',monospace;letter-spacing:.01em;color:#ff794b;text-transform:uppercase;display:flex;align-items:center;gap:13px}
    b:before{content:'';display:inline-block;height:9px;width:9px;border-radius:50%;background:#ff6126}
    i{height:23px;width:1px;background:#ffffff3a}
    #tap{position:absolute;width:54px;height:54px;border-radius:50%;border:2px solid #fa541c;background:#ff581814;
      box-shadow:0 0 0 2px #fff8;pointer-events:none;opacity:0;left:0;top:0}
  </style><div id="crop"><div id="stage"><iframe src="/"></iframe><div id="tap"></div></div></div><footer><b></b><i></i><strong></strong></footer>`,
    })
  );
  await page.goto(app + 'screen.html');
  const frame = page.frames()[1];
  await frame.waitForSelector('.viewer canvas.visible');
  await frame.waitForSelector('.step');
  await page.evaluate(async () => {
    const sheet = document.createElement('style');
    sheet.textContent = [...document.querySelector('iframe').contentDocument.styleSheets]
      .flatMap((s) => [...s.cssRules].filter((r) => r instanceof CSSFontFaceRule).map((r) => r.cssText))
      .join('\n');
    document.head.append(sheet);
    await Promise.all([
      document.fonts.load('480 25px "Inter Variable"'),
      document.fonts.load('500 17px "IBM Plex Mono"'),
    ]);
  });
  await page.waitForTimeout(700);
  // Advance app animation frames with a consistent elapsed time even when
  // rendering a frame on the recording machine takes longer than 1/30 second.
  await frame.evaluate(() => {
    const callbacks = new Map();
    let next = 1,
      clock = performance.now();
    window.requestAnimationFrame = (fn) => {
      callbacks.set(next, fn);
      return next++;
    };
    window.cancelAnimationFrame = (id) => callbacks.delete(id);
    const starts = new WeakMap();
    window.advance = async (ms) => {
      clock += ms;
      const batch = [...callbacks.values()];
      callbacks.clear();
      batch.forEach((fn) => fn(clock));
      await new Promise((r) => setTimeout(r, 0));
      for (const a of document.getAnimations()) {
        if (!starts.has(a)) {
          a.pause();
          starts.set(a, clock);
        }
        const elapsed = clock - starts.get(a);
        if (elapsed >= a.effect.getComputedTiming().endTime) {
          a.finish();
          continue;
        }
        a.currentTime = elapsed;
      }
    };
  });
  let pulse;
  let cueIndex = 0;
  const emit = async (seconds, { still = false, rate = 1, each } = {}) => {
    const frames = Math.round(seconds * fps);
    for (let i = 0; i < frames; i++) {
      const next = cues[cueIndex];
      const change = next && (cueIndex === 0 || count / fps >= timeline(next[0]));
      if (change) {
        await caption(next[1], next[2]);
        cueIndex++;
      }
      if (!still || !i || change || pulse) {
        if (each) await each(i / Math.max(1, frames - 1));
        const steps = Math.max(1, Math.ceil((1000 * rate) / fps / 110));
        for (let j = 0; j < steps; j++)
          await frame.evaluate((ms) => window.advance(ms), (1000 * rate) / fps / steps);
        if (pulse) {
          const d = (count - pulse.f) / (fps * 0.55);
          await page.evaluate(
            ({ x, y, d }) => {
              const tap = document.getElementById('tap');
              tap.style.opacity = String(Math.max(0, 1 - d * d));
              tap.style.transform =
                'translate(' + (x - 27) + 'px,' + (y - 27) + 'px) scale(' + (0.48 + d * 0.88) + ')';
            },
            { ...pulse, d }
          );
          if (d >= 1) pulse = null;
        }
        last = await page.screenshot({ type: 'jpeg', quality: 96 });
      }
      if (!movie.stdin.write(last)) await once(movie.stdin, 'drain');
      count++;
    }
  };
  const event = (kind) => events.push({ time: count / fps, kind });
  const caption = async (chapter, words) => {
    console.log((count / fps).toFixed(1), words);
    await page.evaluate(
      ({ chapter, words }) => {
        document.querySelector('b').textContent = chapter;
        document.querySelector('strong').textContent = words;
      },
      { chapter, words }
    );
  };
  async function tap(selector, kind = 'click', value) {
    const item = frame.locator(selector).first();
    const box = await item.boundingBox();
    if (!box) throw Error('Missing control ' + selector);
    pulse = { x: box.x + box.width / 2, y: box.y + box.height / 2, f: count };
    event(kind);
    if (value) await item.selectOption(value);
    else
      await item.evaluate((el) => {
        if (el.disabled) throw Error('Disabled ' + el.innerText);
        el.click();
      });
  }
  const mode = async (n) => tap('.modes button:nth-child(' + n + ')', n === 2 ? 'scan' : 'click');
  const ease = (t) => t * t * (3 - 2 * t);
  const until = (second, opts) => emit(Math.max(0, timeline(second) - count / fps), opts);
  const rest = (second) => until(second, { still: true });
  const zoom = async (scale, x = 800, y = 410) =>
    page.evaluate(
      ({ scale, x, y }) => {
        const stage = document.querySelector('#stage');
        stage.style.transformOrigin = x + 'px ' + y + 'px';
        stage.style.transform = 'scale(' + scale + ')';
      },
      { scale, x, y }
    );
  const hover = async (selector) => {
    const box = await frame.locator(selector).first().boundingBox();
    if (!box) throw Error('Missing camera part ' + selector);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  };
  const away = () => page.mouse.move(10, 10);
  const playUntil = async (length, end, reverse = false) => {
    await tap('.cta', 'move');
    const duration = timeline(end) - count / fps;
    const lead = reverse ? 0.06 : 0.66;
    const rate = (lead + length * 1.53 + 0.26) / duration;
    for (let j = 1; j <= length; j++)
      events.push({
        time: count / fps + (lead + j * 1.53) / rate,
        kind: j === length ? 'done' : 'move',
      });
    await until(end, { rate });
    await frame.waitForFunction(
      (text) => document.querySelector('.cta')?.textContent === text,
      reverse ? 'Disassemble' : 'Reassemble',
      { polling: 50, timeout: 3000 }
    );
  };

  // Set up the puzzle with a real hover on the grip. Repeat this highlight
  // when the same part reappears in the dependency graph.
  await rest(0.35);
  await page.mouse.move(300, 420);
  await until(1.9);
  await page.mouse.down();
  await until(4.48, {
    each: (t) =>
      page.mouse.move(300 + 106 * Math.sin(ease(t) * Math.PI), 420 + 19 * Math.sin(ease(t) * Math.PI * 2)),
  });
  await page.mouse.up();
  await away();
  await until(5.36);
  await tap('.tool-label', 'expand');
  await until(6.95);
  await rest(8.61);
  await tap('.tool-label', 'move');
  await until(9.84);
  await mode(2);
  await until(11.5);
  await rest(14.78);
  await mode(3);
  await until(16.7);
  await rest(19.94);
  await tap('.route-tabs button:nth-child(2)');
  await until(20.9);
  await rest(22.49);
  await tap('.route-tabs button:nth-child(1)');
  await until(23.02);
  await mode(1);
  await until(23.72);
  await playUntil(4, 28.53);
  await until(28.94);
  await tap('.engine-footer');
  await until(30.05);
  await rest(31.85);
  await tap('[aria-label="Skip a step"]', 'lock', 'processor');
  await until(32.68);
  await frame.waitForSelector('.verification-failure');
  await until(34.17, { each: (t) => zoom(1 + 0.38 * ease(t), 752, 507) });
  await rest(37.02);
  await until(37.99, { each: (t) => zoom(1 + 0.38 * (1 - ease(t)), 752, 507) });
  await tap('.modal-header button');
  await until(38.27);
  await mode(3);
  await until(39.48);
  await hover('[data-part="back"] .schematic-name');
  await until(40.78);
  await tap('[data-part="back"] .schematic-lock', 'lock');
  await away();
  await frame.waitForSelector('.step:nth-child(10)');
  await until(42.1);
  await rest(44.51);
  await frame.evaluate(() => document.querySelector('.toast')?.click());
  await hover('[data-part="grip"] .schematic-name');
  await until(46.13);
  await tap('[data-part="grip"] .schematic-lock', 'lock');
  await away();
  await frame.waitForSelector('.notice');
  await until(48.03);
  await hover('[data-part="grip"] .schematic-name');
  await until(49.37, { each: (t) => zoom(1 + ease(t) * 0.85, 537, 726) });
  await until(53.54);
  await until(54.76, { each: (t) => zoom(1 + (1 - ease(t)) * 0.85, 537, 726) });
  await tap('[data-part="grip"] .schematic-lock', 'lock');
  await away();
  await frame.waitForSelector('.step:nth-child(10)');
  await until(56.31);
  await frame.evaluate(() => document.querySelector('.toast')?.click());
  await mode(1);
  await until(57.46);
  await playUntil(10, 64.19);
  await until(64.58);
  await tap('.manual-btn');
  await until(65.72);
  await frame.waitForSelector('.manual-paper[aria-busy=false]');
  await until(67.82, {
    each: (t) =>
      frame.evaluate((t) => {
        const v = document.querySelector('.manual-viewport');
        v.scrollTop = (v.scrollHeight - v.clientHeight) * t;
      }, ease(t)),
  });
  await rest(68.11);
  await tap('.manual-switch button:nth-child(2)');
  await until(69.09);
  await rest(70.96);
  await tap('.manual-titlebar button');
  await until(71.3);
  await playUntil(10, 75.97, true);
  await until(76.32);
  await tap('.tour-launch');
  await until(77.61);
  await rest(81.93);
  movie.stdin.end();
  if ((await once(movie, 'exit'))[0]) throw Error('Video encoding failed');
  picture = true;
  writeScore(join(work, 'score.wav'), count / fps, events);
  const filename = join(output, process.env.FILM_NAME || 'UNBUILD.mp4');
  mixNarration(work, count / fps, filename);
  writeFileSync(filename.replace(/\.mp4$/i, '.srt'), subtitles());
  console.log(count, 'frames,', count / fps, 'seconds.');
} finally {
  if (!picture) movie.stdin.end();
  await browser.close();
  await server.close();
  rmSync(work, { recursive: true, force: true });
}

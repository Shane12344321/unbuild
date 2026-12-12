import { build } from 'esbuild';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { notices } from './notices.mjs';

const data = (file, mime) => 'data:' + mime + ';base64,' + readFileSync('public/' + file).toString('base64');
const images = { 'mark.svg': data('mark.svg', 'image/svg+xml') };
for (const file of readdirSync('public/parts').filter((name) => name.endsWith('.webp'))) {
  images['parts/' + file] = data('parts/' + file, 'image/webp');
}
const shared = {
  bundle: true,
  write: false,
  minify: true,
  platform: 'browser',
  target: 'es2022',
  legalComments: 'inline',
  format: 'esm',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
};

// Only the delivery of the WASM bytes changes. Both builds use the same
// worker entry point, Relate JS bindings, catalog, queries and optimizer.
const worker = await build({
  ...shared,
  entryPoints: ['src/worker/relate.worker.ts'],
  format: 'iife',
  define: { ...shared.define, 'import.meta.url': 'self.location.href' },
  plugins: [
    {
      name: 'embedded-wasm',
      setup(b) {
        b.onLoad({ filter: /worker[/\\]runtime\.ts$/ }, () => ({
          resolveDir: process.cwd(),
          contents: `
      import init, {RelateDb} from '@relate/relate-wasm';
      import gzip from '@relate/relate-wasm/relate_bg.wasm';
      export async function loadRuntime(){
        const decoded=new Blob([gzip]).stream().pipeThrough(new DecompressionStream('gzip'));
        await init({module_or_path:await new Response(decoded).arrayBuffer()});
        return new RelateDb();
      }`,
        }));
        b.onLoad({ filter: /relate_bg\.wasm$/ }, ({ path }) => ({
          contents: gzipSync(readFileSync(path), { level: 9 }),
          loader: 'binary',
        }));
      },
    },
  ],
});
const app = await build({
  ...shared,
  entryPoints: ['src/main.tsx'],
  outdir: 'dist',
  loader: { '.woff2': 'dataurl', '.woff': 'dataurl' },
  define: {
    ...shared.define,
    'import.meta.env.UNBUILD_PORTABLE': 'true',
    'import.meta.env.UNBUILD_IMAGES': JSON.stringify(images),
  },
  plugins: [
    {
      name: 'inline-assets',
      setup(b) {
        b.onResolve({ filter: /\.css\?inline$/ }, (a) => ({
          path: resolve(a.resolveDir, a.path.split('?')[0]),
          namespace: 'css-text',
        }));
        b.onLoad({ filter: /.*/, namespace: 'css-text' }, (a) => ({
          contents: readFileSync(a.path, 'utf8'),
          loader: 'text',
        }));
        b.onResolve({ filter: /\.ts\?worker$/ }, (a) => ({ path: a.path, namespace: 'inline-worker' }));
        b.onLoad({ filter: /.*/, namespace: 'inline-worker' }, () => ({
          contents: `
      const url=URL.createObjectURL(new Blob([${JSON.stringify(worker.outputFiles[0].text)}],{type:'text/javascript'}));
      export default class extends Worker {
        constructor(options){super(url,options)}
      }`,
        }));
      },
    },
  ],
});
const output = (ext) => app.outputFiles.find((f) => f.path.endsWith(ext)).text;
const html = readFileSync('index.html', 'utf8')
  .replace('./mark.svg', images['mark.svg'])
  .replace('</head>', () => '<style>' + output('.css') + '</style></head>')
  .replace(
    '<script type="module" src="/src/main.tsx"></script>',
    () => '<script type="module">' + output('.js').replace(/<\/script/gi, '<\\/script') + '</script>'
  )
  .replace(
    '</body>',
    () => '<pre hidden>' + notices().replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</pre></body>'
  );
mkdirSync('../docs', { recursive: true });
writeFileSync('../docs/UNBUILD.html', html);
console.log('Portable viewer · ' + (Buffer.byteLength(html) / 1e6).toFixed(2) + ' MB');

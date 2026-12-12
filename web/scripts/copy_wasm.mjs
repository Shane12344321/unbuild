// Copy the matching glue, WebAssembly module and imports as one versioned unit.
import { cpSync, mkdirSync } from 'node:fs';
mkdirSync('public/relate', { recursive: true });
for (const entry of ['relate.js', 'relate_bg.wasm', 'trap.js', 'snippets']) {
  cpSync('node_modules/@relate/relate-wasm/' + entry, 'public/relate/' + entry, { recursive: true });
}

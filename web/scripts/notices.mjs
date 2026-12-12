import { readFileSync } from 'node:fs';

const read = (file) => readFileSync(file, 'utf8');
const packages = [
  'react',
  'react-dom',
  'scheduler',
  'three',
  'lucide-react',
  '@fontsource-variable/inter',
  '@fontsource/ibm-plex-mono',
];

export function notices() {
  const licenses = packages.map((name) => name + '\n\n' + read('node_modules/' + name + '/LICENSE'));
  // Relate's WASM package specifies Apache-2.0 but ships no license text.
  const apache = read('node_modules/typescript/LICENSE.txt');
  return [
    'UNBUILD\n\n' + read('../LICENSE'),
    '@relate/relate-wasm 1.6.0\nhttps://github.com/relatedb/relate\n\n' + apache,
    ...licenses,
  ].join('\n\n');
}

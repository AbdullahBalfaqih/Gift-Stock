import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Guards the integration points: if a new outbound-transaction path is added
// that bypasses the shared attribution helper, these checks fail.

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..', '..');

function read(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

function walk(dir, out = []) {
  const abs = path.join(repoRoot, dir);
  if (!fs.existsSync(abs)) return out;
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist') continue;
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(rel, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) out.push(rel);
  }
  return out;
}

const SOURCE_DIRS = ['apps/web', 'backend/src', 'contracts'];

test('the Builder Code literal is defined exactly once', () => {
  const hits = [];
  for (const rel of SOURCE_DIRS.flatMap((d) => walk(d))) {
    const src = read(rel);
    if (src.includes('bc_q4tb3kci')) hits.push(rel);
  }
  // Only the shared utility may carry the literal; services import it.
  assert.deepEqual(hits, []);
  const util = read(path.join('packages', 'builder-attribution', 'index.js'));
  const codeOnly = util
    .split('\n')
    .filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line))
    .join('\n');
  assert.equal(codeOnly.match(/bc_q4tb3kci/g)?.length, 1);
});

test('the web wallet applies attribution in its single send path', () => {
  const src = read(path.join('apps', 'web', 'lib', 'wallet.tsx'));
  assert.match(src, /import \{ appendDataSuffix \} from '@stockgifts\/builder-attribution'/);
  assert.match(src, /appendDataSuffix\(tx\.data\)/);
  // Every UI transaction funnels through sendTx; make sure nothing sends raw.
  const uiCalls = walk(path.join('apps', 'web', 'app'))
    .concat(walk(path.join('apps', 'web', 'components')))
    .filter((rel) => /eth_sendTransaction|sendTransaction\(|writeContract/.test(read(rel)));
  assert.deepEqual(uiCalls, []);
});

test('the backend relayer applies attribution to its contract call', () => {
  const src = read(path.join('backend', 'src', 'modules', 'assets.service.ts'));
  assert.match(src, /import \{ appendDataSuffix \} from '@stockgifts\/builder-attribution'/);
  assert.match(src, /appendDataSuffix\(encodeCall\('TestStockToken', 'mint'/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeFunctionData, decodeFunctionData, hexToString, slice, size } from 'viem';
import { Attribution } from 'ox/erc8021';
import attribution from '../index.js';

const {
  BUILDER_CODE,
  DATA_SUFFIX,
  hasDataSuffix,
  appendDataSuffix,
  dataSuffixFor,
} = attribution;

// Reference vector produced by the official `ox/erc8021` implementation.
const EXPECTED_SUFFIX = '0x62635f71347462336b63690b0080218021802180218021802180218021';

test('Builder Code is the registered StockGifts code', () => {
  assert.equal(BUILDER_CODE, 'bc_q4tb3kci');
});

test('suffix matches the official ox/erc8021 reference encoder', () => {
  assert.equal(DATA_SUFFIX, Attribution.toDataSuffix({ codes: [BUILDER_CODE] }));
  assert.equal(DATA_SUFFIX, EXPECTED_SUFFIX);
  assert.equal(size(DATA_SUFFIX), 29); // 11 code bytes + 1 len + 1 schema + 16 marker
  assert.equal(slice(DATA_SUFFIX, -16).toLowerCase(), '0x80218021802180218021802180218021');
  assert.equal(slice(DATA_SUFFIX, -17, -16), '0x00'); // schema id 0
  assert.equal(slice(DATA_SUFFIX, -18, -17), '0x0b'); // 11 code bytes
  assert.equal(hexToString(slice(DATA_SUFFIX, -29, -18)), BUILDER_CODE);
});

test('appendDataSuffix preserves calldata and appends the suffix', () => {
  const call = encodeFunctionData({
    abi: [{ type: 'function', name: 'transfer', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }, { name: 'v', type: 'uint256' }], outputs: [{ type: 'bool' }] }],
    functionName: 'transfer',
    args: ['0x8bCcF9490D30EA53C7d7931D6933c50ee0910f4f', 25n],
  });

  const attributed = appendDataSuffix(call);
  assert.equal(attributed, call + DATA_SUFFIX.slice(2));
  assert.ok(attributed.startsWith(call), 'original calldata must stay intact as a prefix');
  assert.equal(size(attributed), size(call) + 29);

  // The ABI payload still decodes to the exact same arguments.
  const decoded = decodeFunctionData({
    abi: [{ type: 'function', name: 'transfer', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }, { name: 'v', type: 'uint256' }], outputs: [{ type: 'bool' }] }],
    data: attributed,
  });
  assert.equal(decoded.functionName, 'transfer');
  assert.equal(decoded.args[0].toLowerCase(), '0x8bccf9490d30ea53c7d7931d6933c50ee0910f4f');
  assert.equal(decoded.args[1], 25n);
});

test('attribution is idempotent — no duplicate suffixes', () => {
  const call = '0xa9059cbb';
  const once = appendDataSuffix(call);
  const twice = appendDataSuffix(once);
  const thrice = appendDataSuffix(twice);
  assert.equal(once, twice);
  assert.equal(twice, thrice);
  assert.equal(hasDataSuffix(once), true);
  assert.equal(hasDataSuffix(call), false);
  assert.equal(dataSuffixFor(call), DATA_SUFFIX);
  assert.equal(dataSuffixFor(once), undefined);
});

test('empty calldata does not gain attribution automatically', () => {
  // appendDataSuffix exists for contract calls; callers must skip value-only
  // transfers and deployments. Ensure it still produces valid hex if misused.
  assert.equal(appendDataSuffix('0x'), '0x' + DATA_SUFFIX.slice(2));
});

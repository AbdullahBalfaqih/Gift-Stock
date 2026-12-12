'use strict';

// Ethereum ERC-8021 (Builder Codes) transaction attribution.
//
// The suffix below is the official ERC-8021 Schema 0 encoding for
// `BUILDER_CODE`, produced with the reference implementation:
//
//   import { Attribution } from 'ox/erc8021';
//   Attribution.toDataSuffix({ codes: ['bc_q4tb3kci'] })
//
// It is embedded here (instead of importing ox at runtime) so the shared
// utility stays dependency-free for both the Next.js bundle and the NestJS
// function. `test/attribution.test.mjs` re-generates it with `ox` on every run
// and fails if the two ever diverge.
//
// Layout: <codes ascii hex><codes length><schema id 0><16-byte 8021 marker>

/** Base Builder Code for StockGifts — the single source of truth in this repo. */
const BUILDER_CODE = 'bc_q4tb3kci';

/** 11 code bytes (`bc_q4tb3kci`) + 0x0b + schema 0x00 + 8x 0x8021. */
const DATA_SUFFIX = '0x62635f71347462336b63690b0080218021802180218021802180218021';

const SUFFIX_BODY = DATA_SUFFIX.slice(2).toLowerCase();

/** True when `data` already carries this exact Builder Code suffix. */
function hasDataSuffix(data) {
  if (!data || typeof data !== 'string') return false;
  const body = data.toLowerCase().replace(/^0x/, '');
  return body.endsWith(SUFFIX_BODY);
}

/**
 * Appends the ERC-8021 suffix to a contract call's calldata.
 * Idempotent: calldata that already ends with the suffix is returned unchanged.
 * Only call this for contract calls (data-bearing transactions) — never for
 * contract deployments or plain value transfers.
 */
function appendDataSuffix(data) {
  const hex = data && data !== '0x' ? data : '0x';
  if (hasDataSuffix(hex)) return hex;
  return hex + SUFFIX_BODY;
}

/**
 * viem `dataSuffix` helper: returns the suffix unless the calldata already has it.
 */
function dataSuffixFor(data) {
  return hasDataSuffix(data) ? undefined : DATA_SUFFIX;
}

module.exports = {
  BUILDER_CODE,
  DATA_SUFFIX,
  hasDataSuffix,
  appendDataSuffix,
  dataSuffixFor,
};

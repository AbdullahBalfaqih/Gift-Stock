import fs from 'node:fs';
import path from 'node:path';

function loadEnv() {
  const p = path.join(process.cwd(), '..', '.env');
  const p2 = path.join(process.cwd(), '.env');
  for (const f of [p, p2]) {
    if (fs.existsSync(f)) {
      for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
        const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
        if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
      }
    }
  }
}
loadEnv();

export const config = {
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://stockgifts:stockgifts@127.0.0.1:5434/stockgifts',
  redisUrl: process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret',
  apiPort: Number(process.env.API_PORT ?? 4000),
  webUrl: process.env.WEB_URL ?? 'http://localhost:3000',
  settlementChainId: Number(process.env.SETTLEMENT_CHAIN_ID ?? 84532),
  settlementRpcUrl: process.env.SETTLEMENT_RPC_URL ?? 'https://sepolia.base.org',
  catalogChainId: Number(process.env.CATALOG_CHAIN_ID ?? 8453),
  catalogRpcUrl: process.env.CATALOG_RPC_URL ?? 'https://mainnet.base.org',
  coinbaseApi: process.env.COINBASE_STOCKS_API ?? 'https://api.coinbase.com/v1/tokenized-stocks',
  confirmations: Number(process.env.CONFIRMATIONS_REQUIRED ?? 5),
  indexerPollMs: Number(process.env.INDEXER_POLL_MS ?? 12000),
  adminAddresses: (process.env.ADMIN_ADDRESSES ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  /** Exact SIWE domains allowed to sign in (in addition to the built-in localhost / Vercel-preview hosts). */
  allowedDomains: (process.env.ALLOWED_DOMAINS ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
};

export const PROVIDER_DISCLOSURE = {
  'coinbase-b20': 'REAL regulated tokenized equities (Coinbase B20) on Base MAINNET (8453). Issuer: Coinbase Onchain SPV Ltd (ADGM). Read-only catalog: real prices via Chainlink total-return feeds. Secondary transfers are permissionless but policy-gated; mint/redeem requires KYC (Authorized Participants). Gifting these tokens requires a mainnet deployment of StockGifts escrow — not enabled in this demo.',
  'stockgifts-test': 'TEST tokens on Base SEPOLIA (84532) or a local dev chain, issued by the StockGifts test issuer for demonstrating the gift/escrow/club mechanics. NOT real securities, NOT redeemable, NO economic value. Every transfer shown for these assets is a real on-chain transaction on the TEST network, clearly labeled as such.',
};

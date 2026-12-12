/** @type {import('next').NextConfig} */
const fs = require('fs');
const path = require('path');

// Load the monorepo root .env so the browser RPC proxy always points at the
// configured settlement network (Base Sepolia public testnet by default).
try {
  const envPath = path.join(__dirname, '..', '..', '.env');
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch {}

const SETTLEMENT_RPC_URL = process.env.SETTLEMENT_RPC_URL || 'https://sepolia.base.org';

// Local dev: the browser calls /api/* and Next.js proxies it to the backend on
// port 4000 (keeping the /api prefix, which the backend serves). On Vercel the
// top-level vercel.json rewrite sends /api/* straight to the backend service,
// so the proxy is skipped to avoid routing the same path twice.
const BACKEND_URL = process.env.BACKEND_URL || 'http://127.0.0.1:4000';
const IS_VERCEL = Boolean(process.env.VERCEL);

const nextConfig = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_SETTLEMENT_CHAIN_ID: process.env.SETTLEMENT_CHAIN_ID || '84532',
    NEXT_PUBLIC_SETTLEMENT_RPC_URL: SETTLEMENT_RPC_URL,
    NEXT_PUBLIC_EXPLORER_URL: process.env.EXPLORER_URL || 'https://sepolia.basescan.org',
  },
  async rewrites() {
    const rules = [{ source: '/rpc', destination: SETTLEMENT_RPC_URL }];
    if (!IS_VERCEL) {
      rules.unshift({ source: '/api/:path*', destination: `${BACKEND_URL}/api/:path*` });
    }
    return rules;
  },
};
module.exports = nextConfig;

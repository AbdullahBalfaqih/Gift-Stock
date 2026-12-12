// Seed the demo catalog (test issuer + Base Sepolia deployments) into any database.
// Usage: DATABASE_URL=postgres://... node infrastructure/scripts/seed-demo.mjs
import pg from 'pg';
import fs from 'node:fs';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is required');
  process.exit(1);
}

const depl = JSON.parse(fs.readFileSync('contracts/deployments.base-sepolia.json', 'utf8'));
const c = new pg.Client({ connectionString });

const NAMES = { sgNVDA: 'NVIDIA Corp. (Base Sepolia)', sgAAPL: 'Apple Inc. (Base Sepolia)' };

async function run() {
  await c.connect();

  await c.query(
    `INSERT INTO asset_providers(id, name, kind, chain_id, api_url, policy_registry, disclosure)
     VALUES ('stockgifts-test', 'StockGifts Test Issuer', 'test_issuer', 84532, NULL, NULL, 'TEST tokens on Base Sepolia')
     ON CONFLICT (id) DO UPDATE SET chain_id=EXCLUDED.chain_id, disclosure=EXCLUDED.disclosure;`
  );

  for (const [k, v] of Object.entries(depl.contracts ?? {})) {
    const contractType = k.split(':')[0];
    await c.query(
      `INSERT INTO deployments(chain_id, contract_type, address, deployer, tx_hash, label, meta)
       VALUES(84532, $1, $2, $3, $4, 'core', '{}')
       ON CONFLICT (chain_id, lower(address)) DO NOTHING;`,
      [contractType, v.address, depl.deployer, v.txHash]
    );
  }

  for (const [sym, v] of Object.entries(depl.tokens ?? {})) {
    await c.query(
      `INSERT INTO assets(provider_id, chain_id, address, symbol, name, decimals, transferable, escrowable, giftable, kyc_required, policy_restricted, status, description)
       VALUES('stockgifts-test', 84532, $1, $2, $3, 8, true, true, true, false, false, 'active', 'Real Base Sepolia tokenized stock')
       ON CONFLICT (chain_id, lower(address)) DO UPDATE SET giftable=true, status='active';`,
      [v.address, sym, NAMES[sym] ?? `${sym} (Base Sepolia)`]
    );
  }

  const { rows } = await c.query(
    `SELECT chain_id, symbol, address FROM assets ORDER BY chain_id, symbol`
  );
  console.log(`SEEDED ${rows.length} assets`);
  console.table(rows);
  await c.end();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

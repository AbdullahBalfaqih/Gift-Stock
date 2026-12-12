import pg from 'pg';
import fs from 'node:fs';

const depl = JSON.parse(fs.readFileSync('contracts/deployments.base-sepolia.json', 'utf8'));
const c = new pg.Client({ connectionString: 'postgres://stockgifts:stockgifts@localhost:5434/stockgifts' });

async function run() {
  await c.connect();
  await c.query(`INSERT INTO asset_providers(id, name, kind, chain_id, api_url, policy_registry, disclosure)
                 VALUES ('stockgifts-test', 'StockGifts Test Issuer', 'test_issuer', 84532, NULL, NULL, 'TEST tokens on Base Sepolia')
                 ON CONFLICT (id) DO UPDATE SET chain_id=84532;`);

  for (const [k, v] of Object.entries(depl.contracts)) {
    const name = k.split(':')[0];
    await c.query(
      `INSERT INTO deployments(chain_id, contract_type, address, deployer, tx_hash, label, meta)
       VALUES(84532, $1, $2, $3, $4, 'core', '{}')
       ON CONFLICT (chain_id, lower(address)) DO NOTHING;`,
      [name, v.address, depl.deployer, v.txHash]
    );
  }

  for (const [k, v] of Object.entries(depl.tokens)) {
    const sym = k;
    const name = k === 'sgNVDA' ? 'NVIDIA Corp. (Base Sepolia)' : 'Apple Inc. (Base Sepolia)';
    await c.query(
      `INSERT INTO assets(provider_id, chain_id, address, symbol, name, decimals, transferable, escrowable, giftable, kyc_required, policy_restricted, status, description)
       VALUES('stockgifts-test', 84532, $1, $2, $3, 8, true, true, true, false, false, 'active', 'Real Base Sepolia tokenized stock')
       ON CONFLICT (chain_id, lower(address)) DO UPDATE SET giftable=true;`,
      [v.address, sym, name]
    );
  }

  console.log('SYNCED_BASE_SEPOLIA_SUCCESS');
  await c.end();
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});

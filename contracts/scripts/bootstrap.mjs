// Bootstrap the TEST demo chain: deploy contracts, mint test tokens, register in Postgres.
// This is the TEST ISSUER bootstrap on a local demo chain — no real value, no user keys.
import { createPublicClient, createWalletClient, http, defineChain, formatUnits, parseUnits } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';

const RPC = process.env.SETTLEMENT_RPC_URL ?? 'http://127.0.0.1:8545';
const CHAIN_ID = Number(process.env.SETTLEMENT_CHAIN_ID ?? 1337);
const DB = process.env.DATABASE_URL ?? 'postgres://stockgifts:stockgifts@127.0.0.1:5434/stockgifts';
const ADMIN_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
const ALICE_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d';
const BOB_KEY = '0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba';
const ALICE = privateKeyToAccount(ALICE_KEY).address;
const BOB = privateKeyToAccount(BOB_KEY).address;

const chain = defineChain({ id: CHAIN_ID, name: 'StockGifts Demo Chain (TEST)', nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const pub = createPublicClient({ chain, transport: http(RPC) });
const admin = privateKeyToAccount(ADMIN_KEY);
const wallet = createWalletClient({ account: admin, chain, transport: http(RPC) });
const art = (n) => JSON.parse(fs.readFileSync(path.join(process.cwd(), 'contracts', 'artifacts', n + '.json'), 'utf8'));
const pool = new pg.Pool({ connectionString: DB });

await pool.query(`INSERT INTO asset_providers(id, name, kind, chain_id, api_url, policy_registry, disclosure) VALUES
  ('coinbase-b20','Coinbase Tokenized Stocks (B20)','regulated_b20',8453,'https://api.coinbase.com/v1/tokenized-stocks','0x8453000000000000000000000000000000000002','REAL regulated tokenized equities on Base mainnet. Read-only catalog.'),
  ('stockgifts-test','StockGifts Test Issuer','test_issuer',$1,NULL,NULL,'TEST tokens on a local demo chain. Not securities, no economic value.')
  ON CONFLICT (id) DO NOTHING`, [CHAIN_ID]);

async function deploy(name, args = [], label = 'demo-bootstrap') {
  const existing = await pool.query('SELECT address FROM deployments WHERE chain_id=$1 AND contract_type=$2 AND label=$3 ORDER BY created_at DESC LIMIT 1', [CHAIN_ID, name, label]);
  if (existing.rows[0]) { console.log('reuse', name, label, existing.rows[0].address); return existing.rows[0].address; }
  const a = art(name);
  const hash = await wallet.deployContract({ abi: a.abi, bytecode: a.bytecode, args, chain });
  const rc = await pub.waitForTransactionReceipt({ hash });
  if (rc.status !== 'success') throw new Error(name + ' deploy failed');
  console.log('deployed', name, label, rc.contractAddress);
  await pool.query(
    `INSERT INTO deployments(chain_id, contract_type, address, deployer, tx_hash, label, meta) VALUES($1,$2,$3,$4,$5,$6,'{}')
     ON CONFLICT (chain_id, lower(address)) DO NOTHING`,
    [CHAIN_ID, name, rc.contractAddress, admin.address, hash, label]);
  return rc.contractAddress;
}

async function registerAsset(address, symbol, name, decimals) {
  await pool.query(
    `INSERT INTO assets(provider_id, chain_id, address, symbol, name, decimals, transferable, escrowable, giftable, kyc_required, policy_restricted, status, description)
     VALUES('stockgifts-test',$1,$2,$3,$4,$5,true,true,true,false,false,'active',$6)
     ON CONFLICT (chain_id, lower(address)) DO UPDATE SET giftable=true`,
    [CHAIN_ID, address, symbol, name, decimals, 'TEST token mirroring ' + symbol.replace(/^t/, '') + ' mechanics. Not a security, no economic value.']);
}

const escrow = await deploy('GiftEscrow');
const registry = await deploy('ClubRegistry');
const membership = await deploy('MembershipManager', [registry]);
const campaign = await deploy('CampaignManager', [escrow]);

const tNVDA = await deploy('TestStockToken', ['TEST NVIDIA (Testnet)', 'tNVDA', 8, admin.address], 'demo-tNVDA');
const tAAPL = await deploy('TestStockToken', ['TEST Apple (Testnet)', 'tAAPL', 8, admin.address], 'demo-tAAPL');
await registerAsset(tNVDA, 'tNVDA', 'TEST NVIDIA (Testnet)', 8);
await registerAsset(tAAPL, 'tAAPL', 'TEST Apple (Testnet)', 8);

// Mint test tokens to demo wallets (test issuer faucet).
for (const [token, who, amt] of [[tNVDA, ALICE, '100'], [tNVDA, BOB, '5'], [tAAPL, ALICE, '50']]) {
  const a = art('TestStockToken');
  const hash = await wallet.writeContract({ address: token, abi: a.abi, functionName: 'mint', args: [who, parseUnits(amt, 8)], chain });
  await pub.waitForTransactionReceipt({ hash });
  console.log('minted', amt, 'to', who);
}

console.log('BOOTSTRAP_OK', JSON.stringify({ escrow, registry, membership, campaign, tNVDA, tAAPL, admin: admin.address }));
await pool.end();

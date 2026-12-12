// Deploy StockGifts to a REAL public testnet (Base Sepolia, chainId 84532).
// Every address printed here is a real on-chain deployment, verifiable on https://sepolia.basescan.org
//
//   node contracts/scripts/deploy-testnet.mjs            # deploy + register in Postgres
//   node contracts/scripts/deploy-testnet.mjs --check    # only report deployer balance
//
// The deployer key lives in contracts/.deployer.json (never commit it).
import { createPublicClient, createWalletClient, http, formatEther, formatUnits, parseUnits } from 'viem';
import { baseSepolia } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const RPC = process.env.SETTLEMENT_RPC_URL ?? 'https://sepolia.base.org';
const CHAIN_ID = Number(process.env.SETTLEMENT_CHAIN_ID ?? 84532);
const DB = process.env.DATABASE_URL ?? 'postgres://stockgifts:stockgifts@127.0.0.1:5434/stockgifts';
const EXPLORER = CHAIN_ID === 84532 ? 'https://sepolia.basescan.org' : 'https://sepolia.basescan.org';
const CHECK_ONLY = process.argv.includes('--check');

if (CHAIN_ID !== 84532) {
  console.error('This script targets Base Sepolia (84532). Set SETTLEMENT_CHAIN_ID=84532.');
  process.exit(1);
}

const keyFile = path.join(ROOT, 'contracts', '.deployer.json');
if (!fs.existsSync(keyFile)) { console.error('Missing contracts/.deployer.json'); process.exit(1); }
const { key } = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
const account = privateKeyToAccount(key);

const chain = { ...baseSepolia, rpcUrls: { default: { http: [RPC] } } };
const pub = createPublicClient({ chain, transport: http(RPC, { timeout: 60_000 }) });
const wallet = createWalletClient({ account, chain, transport: http(RPC, { timeout: 60_000 }) });
const art = (n) => JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts', 'artifacts', n + '.json'), 'utf8'));

const liveChainId = await pub.getChainId();
if (liveChainId !== CHAIN_ID) { console.error(`RPC chain mismatch: got ${liveChainId}, want ${CHAIN_ID}`); process.exit(1); }

const balance = await pub.getBalance({ address: account.address });
console.log('network    :', 'Base Sepolia (84532) via', RPC);
console.log('deployer   :', account.address);
console.log('balance    :', formatEther(balance), 'ETH');
console.log('explorer   :', `${EXPLORER}/address/${account.address}`);

if (CHECK_ONLY) process.exit(0);

if (balance === 0n) {
  console.error('\nNO GAS. Fund the deployer above with Base Sepolia ETH from any faucet, then re-run.');
  console.error('Faucets: https://portal.cdp.coinbase.com/products/faucet | https://www.alchemy.com/faucets/base-sepolia | https://faucets.chain.link/base-sepolia');
  process.exit(2);
}

const pool = new pg.Pool({ connectionString: DB });
const record = { chainId: CHAIN_ID, rpc: RPC, deployer: account.address, startedAt: new Date().toISOString(), contracts: {}, tokens: {}, funding: [] };

async function persistDeployment(contractType, address, txHash, label, meta = {}) {
  await pool.query(
    `INSERT INTO deployments(chain_id, contract_type, address, deployer, tx_hash, label, meta)
     VALUES($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (chain_id, lower(address)) DO UPDATE SET label=EXCLUDED.label, meta=EXCLUDED.meta`,
    [CHAIN_ID, contractType, address, account.address, txHash, label, JSON.stringify(meta)],
  );
}

async function deploy(name, args = [], label = 'core') {
  const keyName = label === 'core' ? name : `${name}:${label}`;
  const existing = await pool.query(
    'SELECT address, tx_hash FROM deployments WHERE chain_id=$1 AND contract_type=$2 AND label=$3 ORDER BY created_at DESC LIMIT 1',
    [CHAIN_ID, name, label],
  );
  if (existing.rows[0]) {
    const code = await pub.getCode({ address: existing.rows[0].address });
    if (code && code !== '0x') {
      console.log(`reuse    ${name} (${label}) ${existing.rows[0].address}`);
      record.contracts[keyName] = { address: existing.rows[0].address, txHash: existing.rows[0].tx_hash, reused: true, explorer: `${EXPLORER}/address/${existing.rows[0].address}`, txExplorer: `${EXPLORER}/tx/${existing.rows[0].tx_hash}` };
      return existing.rows[0].address;
    }
  }
  const a = art(name);
  const nonce = await pub.getTransactionCount({ address: account.address, blockTag: 'pending' });
  const hash = await wallet.deployContract({ abi: a.abi, bytecode: a.bytecode, args, chain, account, nonce });
  console.log(`sent     ${name} (${label}) tx ${hash}`);
  const rc = await pub.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 180_000 });
  if (rc.status !== 'success') throw new Error(`${name} deployment reverted: ${EXPLORER}/tx/${hash}`);
  const address = rc.contractAddress;
  const code = await pub.getCode({ address });
  if (!code || code === '0x') throw new Error(`${name}: no code at ${address}`);
  await persistDeployment(name, address, hash, label, { blockNumber: rc.blockNumber.toString(), gasUsed: rc.gasUsed.toString() });
  record.contracts[keyName] = { address, txHash: hash, blockNumber: rc.blockNumber.toString(), gasUsed: rc.gasUsed.toString(), explorer: `${EXPLORER}/address/${address}`, txExplorer: `${EXPLORER}/tx/${hash}` };
  console.log(`DEPLOYED ${name} (${label}) -> ${address}  (block ${rc.blockNumber}, gas ${rc.gasUsed})`);
  return address;
}

// ---- Core protocol contracts -------------------------------------------------
const escrow = await deploy('GiftEscrow', [], 'core');
const registry = await deploy('ClubRegistry', [], 'core');
const membership = await deploy('MembershipManager', [registry], 'core');
const campaign = await deploy('CampaignManager', [escrow], 'core');

// ---- Testnet share units -----------------------------------------------------
// Base Sepolia has NO real tokenized equities (Coinbase B20 is Base MAINNET + KYC).
// These are honestly-labelled TESTNET instruments used to exercise the escrow/club
// mechanics with real transactions on a real public network. They are NOT securities.
const TOKENS = [
  { symbol: 'sgNVDA', name: 'StockGifts Testnet Share Unit - NVDA', label: 'testnet-sgNVDA', mirror: 'NVDA' },
  { symbol: 'sgAAPL', name: 'StockGifts Testnet Share Unit - AAPL', label: 'testnet-sgAAPL', mirror: 'AAPL' },
];

await pool.query(
  `INSERT INTO asset_providers(id, name, kind, chain_id, api_url, policy_registry, disclosure) VALUES
   ('stockgifts-test','StockGifts Testnet Issuer','test_issuer',$1,NULL,NULL,$2)
   ON CONFLICT (id) DO UPDATE SET chain_id=EXCLUDED.chain_id, disclosure=EXCLUDED.disclosure`,
  [CHAIN_ID, 'TESTNET share units issued by StockGifts on Base Sepolia (84532). NOT securities, NOT redeemable, NO economic value. Every transfer is a real transaction on the public Base Sepolia network, verifiable on sepolia.basescan.org. Real tokenized equities (Coinbase B20) exist only on Base MAINNET and require KYC.'],
);

for (const t of TOKENS) {
  const address = await deploy('TestStockToken', [t.name, t.symbol, 8, account.address], t.label);
  record.tokens[t.symbol] = { address, ...record.contracts[`TestStockToken:${t.label}`] };
  await pool.query(
    `INSERT INTO assets(provider_id, chain_id, address, symbol, name, decimals, transferable, escrowable, giftable, kyc_required, policy_restricted, status, description)
     VALUES('stockgifts-test',$1,$2,$3,$4,8,true,true,true,false,false,'active',$5)
     ON CONFLICT (chain_id, lower(address)) DO UPDATE SET giftable=true, name=EXCLUDED.name, description=EXCLUDED.description`,
    [CHAIN_ID, address, t.symbol, t.name,
     `TESTNET instrument mirroring ${t.mirror} share mechanics on Base Sepolia. Not a security, not redeemable, no economic value. Real on-chain transactions on a public testnet.`],
  );
  // Mint an initial testnet supply to the deployer so the gift flow can be exercised.
  const bal = await pub.readContract({ address, abi: art('TestStockToken').abi, functionName: 'balanceOf', args: [account.address] });
  if (bal === 0n) {
    const amount = parseUnits('1000', 8);
    const nonce = await pub.getTransactionCount({ address: account.address, blockTag: 'pending' });
    const hash = await wallet.writeContract({ address, abi: art('TestStockToken').abi, functionName: 'mint', args: [account.address, amount], chain, account, nonce });
    const rc = await pub.waitForTransactionReceipt({ hash, confirmations: 2, timeout: 180_000 });
    if (rc.status !== 'success') throw new Error(`mint ${t.symbol} reverted`);
    record.funding.push({ token: t.symbol, to: account.address, amount: formatUnits(amount, 8), txHash: hash, explorer: `${EXPLORER}/tx/${hash}` });
    console.log(`MINTED   1000 ${t.symbol} -> ${account.address}  tx ${hash}`);
  } else {
    console.log(`supply   ${t.symbol}: deployer already holds ${formatUnits(bal, 8)}`);
  }
}

record.finishedAt = new Date().toISOString();
record.explorer = EXPLORER;
fs.writeFileSync(path.join(ROOT, 'contracts', 'deployments.base-sepolia.json'), JSON.stringify(record, null, 2));

console.log('\n================ BASE SEPOLIA DEPLOYMENT ================');
for (const [name, c] of Object.entries(record.contracts)) console.log(`${name.padEnd(18)} ${c.address}  ${c.explorer}`);
console.log('\nDeployment transactions (proof):');
for (const [name, c] of Object.entries(record.contracts)) if (!c.reused) console.log(`${name.padEnd(18)} ${EXPLORER}/tx/${c.txHash}`);
console.log('\nSaved contracts/deployments.base-sepolia.json');
console.log('DEPLOY_OK');
await pool.end();

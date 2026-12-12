import ganache from 'ganache';

// Deterministic TEST chain. These keys are public demo keys (Hardhat/Anvil defaults) — NO real value.
const accounts = [
  { secretKey: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80', balance: '0x21e19e0c9bab2400000' }, // admin 0xf39F…
  { secretKey: '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d', balance: '0x21e19e0c9bab2400000' }, // alice 0x7099…
  { secretKey: '0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba', balance: '0x21e19e0c9bab2400000' }, // bob 0x3C44…
  { secretKey: '0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e', balance: '0x21e19e0c9bab2400000' }, // carol 0x90F7…
];

const server = ganache.server({
  chain: { chainId: 1337, networkId: 1337 },
  wallet: { accounts },
  logging: { quiet: true },
  miner: { blockGasLimit: 30_000_000 },
});

await server.listen(8545, '0.0.0.0');
const provider = server.provider;
const accts = await provider.request({ method: 'eth_accounts', params: [] });
console.log('GANACHE_READY port=8545 chainId=1337');
console.log('accounts:', JSON.stringify(accts));
setInterval(() => {}, 1 << 30);

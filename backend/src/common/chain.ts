import { createPublicClient, createWalletClient, http, defineChain, encodeFunctionData, decodeFunctionResult, keccak256, toBytes, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { base, baseSepolia } from 'viem/chains';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config';

const devChain = defineChain({
  id: 1337,
  name: 'StockGifts Dev Chain',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [config.settlementRpcUrl] } },
});

export function chainFor(chainId: number) {
  if (chainId === base.id) return base;
  if (chainId === baseSepolia.id) return baseSepolia;
  return { ...devChain, id: chainId };
}

export function clientFor(chainId: number) {
  const url = chainId === config.catalogChainId ? config.catalogRpcUrl
    : chainId === config.settlementChainId ? config.settlementRpcUrl
    : config.settlementRpcUrl;
  return createPublicClient({ chain: chainFor(chainId) as any, transport: http(url) });
}

export const settlement = () => clientFor(config.settlementChainId);
export const catalog = () => clientFor(config.catalogChainId);

// Testnet relayer (the deployer/owner of TEST tokens). Used ONLY by the demo faucet
// to mint test share-units and top up gas so any wallet can complete a gift.
let _relayer: ReturnType<typeof privateKeyToAccount> | null | undefined;
export function relayerAccount() {
  if (_relayer !== undefined) return _relayer;
  const candidates = [
    path.join(process.cwd(), '..', 'contracts', '.deployer.json'),
    path.join(process.cwd(), 'contracts', '.deployer.json'),
  ];
  for (const f of candidates) {
    if (fs.existsSync(f)) {
      const { key } = JSON.parse(fs.readFileSync(f, 'utf8'));
      _relayer = privateKeyToAccount((key.startsWith('0x') ? key : '0x' + key) as Hex);
      return _relayer;
    }
  }
  _relayer = null;
  return _relayer;
}

export function settlementWallet() {
  const account = relayerAccount();
  if (!account) return null;
  return createWalletClient({ account, chain: chainFor(config.settlementChainId) as any, transport: http(config.settlementRpcUrl) });
}

const artifactDir = path.join(process.cwd(), 'artifacts');
const cache: Record<string, any> = {};
export function artifact(name: string) {
  if (!cache[name]) cache[name] = JSON.parse(fs.readFileSync(path.join(artifactDir, name + '.json'), 'utf8'));
  return cache[name];
}

export function encodeCall(contract: string, functionName: string, args: any[]): Hex {
  return encodeFunctionData({ abi: artifact(contract).abi, functionName, args });
}

export function decodeResult(contract: string, functionName: string, data: Hex) {
  return decodeFunctionResult({ abi: artifact(contract).abi, functionName, data });
}

export interface TxRequest { to: Address; data: Hex; value: string; chainId: number; description: string }

export function txRequest(to: Address, data: Hex, chainId: number, description: string): TxRequest {
  return { to, data, value: '0', chainId, description };
}

export const ERC20_ABI = [
  { type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ name: 'a', type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'allowance', stateMutability: 'view', inputs: [{ name: 'o', type: 'address' }, { name: 's', type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'decimals', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint8' }] },
  { type: 'function', name: 'symbol', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] },
  { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ name: 's', type: 'address' }, { name: 'v', type: 'uint256' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'transfer', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }, { name: 'v', type: 'uint256' }], outputs: [{ type: 'bool' }] },
  { type: 'event', name: 'Transfer', inputs: [{ name: 'from', type: 'address', indexed: true }, { name: 'to', type: 'address', indexed: true }, { name: 'value', type: 'uint256', indexed: false }] },
] as const;

export function memoHash(giftPublicId: string): Hex {
  return keccak256(toBytes('stockgifts:' + giftPublicId));
}

export const CHAIN_LABEL: Record<number, string> = {
  8453: 'Base Mainnet (REAL assets)',
  84532: 'Base Sepolia (TESTNET)',
  1337: 'Local Dev Chain (TEST)',
};

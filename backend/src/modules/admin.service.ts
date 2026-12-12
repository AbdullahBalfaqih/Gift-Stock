import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { encodeDeployData, parseUnits, type Address, type Hex } from 'viem';
import { q, one } from '../common/db';
import { artifact, clientFor, encodeCall, txRequest } from '../common/chain';
import { config } from '../common/config';
import { audit } from '../common/audit';
import { AssetsService } from './assets.service';
import type { SessionUser } from '../common/auth';

const DEPLOYABLE = ['TestStockToken', 'GiftEscrow', 'ClubRegistry', 'MembershipManager', 'CampaignManager'];

@Injectable()
export class AdminService {
  constructor(private assets: AssetsService) {}

  deployPrepare(user: SessionUser, dto: { contractType: string; chainId?: number; name?: string; symbol?: string; decimals?: number; registryAddress?: string; escrowAddress?: string }) {
    if (!DEPLOYABLE.includes(dto.contractType)) throw new BadRequestException('Unknown contract type');
    const chainId = dto.chainId ?? config.settlementChainId;
    const a = artifact(dto.contractType);
    let args: any[] = [];
    if (dto.contractType === 'TestStockToken') {
      if (!dto.name || !dto.symbol) throw new BadRequestException('name and symbol required for TestStockToken');
      args = [dto.name, dto.symbol, dto.decimals ?? 8, user.address];
    } else if (dto.contractType === 'MembershipManager') {
      if (!dto.registryAddress) throw new BadRequestException('registryAddress required');
      args = [dto.registryAddress];
    } else if (dto.contractType === 'CampaignManager') {
      if (!dto.escrowAddress) throw new BadRequestException('escrowAddress required');
      args = [dto.escrowAddress];
    }
    const data = encodeDeployData({ abi: a.abi, bytecode: a.bytecode as Hex, args });
    return { deploy: true, data, value: '0', chainId, contractType: dto.contractType, description: `Deploy ${dto.contractType}` };
  }

  async registerDeployment(user: SessionUser, dto: { contractType: string; address: string; txHash: string; chainId?: number; label?: string; meta?: any }) {
    const chainId = dto.chainId ?? config.settlementChainId;
    const client = clientFor(chainId);
    const receipt = await client.getTransactionReceipt({ hash: dto.txHash as Hex }).catch(() => null);
    if (!receipt) throw new BadRequestException('Transaction not found on chain ' + chainId);
    if (receipt.status !== 'success') throw new BadRequestException('Deployment tx reverted');
    const deployed = (receipt as any).contractAddress?.toLowerCase();
    if (!deployed || deployed !== dto.address.toLowerCase()) throw new BadRequestException('Receipt contractAddress does not match');
    if (receipt.from.toLowerCase() !== user.address.toLowerCase()) throw new BadRequestException('You are not the deployer of this tx');
    const code = await client.getCode({ address: dto.address as Address });
    if (!code || code === '0x') throw new BadRequestException('No contract code at address');
    const rows = await q<any>(
      `INSERT INTO deployments(chain_id, contract_type, address, deployer, tx_hash, label, meta) VALUES($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (chain_id, lower(address)) DO UPDATE SET label=EXCLUDED.label RETURNING *`,
      [chainId, dto.contractType, dto.address, user.address, dto.txHash, dto.label ?? null, JSON.stringify(dto.meta ?? {})],
    );
    await audit(user.id, user.address, 'deployment_registered', 'deployments', rows[0].id, { contractType: dto.contractType, address: dto.address, txHash: dto.txHash });
    // Auto-register test tokens as giftable assets.
    if (dto.contractType === 'TestStockToken') await this.assets.registerTestAsset(user.id, dto.address, chainId);
    return rows[0];
  }

  async deployments() { return q('SELECT * FROM deployments ORDER BY created_at DESC'); }

  async mintPrepare(user: SessionUser, dto: { assetId: string; to: string; amountUnits: string }) {
    const asset = await one<any>('SELECT * FROM assets WHERE id=$1', [dto.assetId]);
    if (!asset) throw new NotFoundException('Asset not found');
    if (asset.provider_id !== 'stockgifts-test') throw new BadRequestException('Mint is only for TEST issuer tokens');
    const amount = parseUnits(dto.amountUnits, asset.decimals);
    const tx = txRequest(asset.address, encodeCall('TestStockToken', 'mint', [dto.to, amount]), asset.chain_id, `Mint ${dto.amountUnits} ${asset.symbol} (TEST) to ${dto.to.slice(0, 10)}…`);
    return { tx };
  }

  async stats() {
    const tables = ['users', 'wallets', 'assets', 'gifts', 'transfers', 'clubs', 'memberships', 'campaigns', 'blockchain_events', 'audit_logs', 'notifications', 'eligibility_checks'];
    const out: any = {};
    for (const t of tables) out[t] = Number((await one<any>(`SELECT count(*)::int AS n FROM ${t}`))?.n ?? 0);
    out.giftsByStatus = await q('SELECT status, count(*)::int AS n FROM gifts GROUP BY status ORDER BY status');
    out.settlementChainId = config.settlementChainId;
    out.catalogChainId = config.catalogChainId;
    out.confirmationsRequired = config.confirmations;
    return out;
  }

  async indexerState() {
    return q('SELECT s.*, d.contract_type FROM indexer_state s LEFT JOIN deployments d ON lower(d.address)=lower(s.contract_address) AND d.chain_id=s.chain_id ORDER BY s.updated_at DESC');
  }

  async events(limit = 100) {
    return q('SELECT * FROM blockchain_events ORDER BY id DESC LIMIT $1', [Math.min(500, limit)]);
  }
}

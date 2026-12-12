import { Injectable, BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { parseUnits, formatUnits, isAddress, type Address } from 'viem';
import { q, one } from '../common/db';
import { encodeCall, txRequest, clientFor, artifact, ERC20_ABI } from '../common/chain';
import { config } from '../common/config';
import { audit } from '../common/audit';
import { IndexerService } from './indexer.service';
import type { SessionUser } from '../common/auth';

@Injectable()
export class ClubsService {
  constructor(private indexer: IndexerService) {}

  private async deployment(type: string, chainId: number) {
    const d = await one<any>('SELECT address FROM deployments WHERE chain_id=$1 AND contract_type=$2 ORDER BY created_at DESC LIMIT 1', [chainId, type]);
    if (!d) throw new BadRequestException(`${type} not deployed on chain ${chainId}`);
    return d.address as Address;
  }

  async list() {
    return q(`SELECT c.*, a.symbol, a.name AS asset_name, a.provider_id,
      (SELECT count(*) FROM memberships m WHERE m.club_id=c.id AND m.status='ACTIVE') AS active_members,
      (SELECT count(*) FROM club_tiers t WHERE t.club_id=c.id) AS tier_count
      FROM clubs c LEFT JOIN assets a ON a.id=c.asset_id ORDER BY c.created_at DESC`);
  }

  async get(id: string) {
    const club = await one<any>('SELECT c.*, a.symbol, a.name AS asset_name, a.decimals, a.provider_id FROM clubs c LEFT JOIN assets a ON a.id=c.asset_id WHERE c.id=$1', [id]);
    if (!club) throw new NotFoundException();
    const tiers = await q('SELECT * FROM club_tiers WHERE club_id=$1 ORDER BY position ASC', [id]);
    const benefits = await q('SELECT b.*, t.onchain_id AS tier_onchain_id, t.name AS tier_name FROM benefits b LEFT JOIN club_tiers t ON t.id=b.tier_id WHERE b.club_id=$1 AND b.active=true ORDER BY b.onchain_id ASC', [id]);
    const members = await q("SELECT address, status, tier_id, activated_at, revoked_at, last_balance_units FROM memberships WHERE club_id=$1 ORDER BY updated_at DESC LIMIT 100", [id]);
    return { club, tiers, benefits, members };
  }

  async createPrepare(user: SessionUser, dto: { name: string; assetId: string; description?: string }) {
    const asset = await one<any>('SELECT * FROM assets WHERE id=$1', [dto.assetId]);
    if (!asset) throw new BadRequestException('Unknown asset');
    if (asset.chain_id !== config.settlementChainId) throw new BadRequestException('Clubs are created on the settlement chain; pick a settlement-chain asset');
    const registry = await this.deployment('ClubRegistry', asset.chain_id);
    const tx = txRequest(registry, encodeCall('ClubRegistry', 'createClub', [dto.name, asset.address, user.address]), asset.chain_id, `Create club "${dto.name}"`);
    return { tx, registryAddress: registry, asset };
  }

  async submitCreate(user: SessionUser, dto: { name: string; assetId: string; description?: string; txHash: string }) {
    const asset = await one<any>('SELECT * FROM assets WHERE id=$1', [dto.assetId]);
    if (!asset) throw new BadRequestException('Unknown asset');
    const registry = await this.deployment('ClubRegistry', asset.chain_id);
    await audit(user.id, user.address, 'club_create_submitted', 'clubs', null, { name: dto.name, txHash: dto.txHash });
    await this.indexer.processReceipt(asset.chain_id, dto.txHash);
    const club = await one<any>('SELECT * FROM clubs WHERE create_tx_hash=$1', [dto.txHash]);
    if (club && dto.description) await q('UPDATE clubs SET description=$2 WHERE id=$1', [club.id, dto.description]);
    return { ok: true, club };
  }

  async tierPrepare(user: SessionUser, clubId: string, dto: { name: string; minBalanceUnits: string }) {
    const { club, asset } = await this.adminClub(user, clubId);
    const minRaw = parseUnits(dto.minBalanceUnits, asset.decimals);
    const tx = txRequest(club.registry_address, encodeCall('ClubRegistry', 'addTier', [BigInt(club.onchain_id), dto.name, minRaw]), club.chain_id, `Add tier "${dto.name}" (min ${dto.minBalanceUnits})`);
    return { tx };
  }

  async submitTier(user: SessionUser, clubId: string, txHash: string) {
    const { club } = await this.adminClub(user, clubId);
    await this.indexer.processReceipt(club.chain_id, txHash);
    await audit(user.id, user.address, 'club_tier_added', 'clubs', clubId, { txHash });
    return { ok: true };
  }

  async benefitPrepare(user: SessionUser, clubId: string, dto: { tierOnchainId: number; name: string }) {
    const { club } = await this.adminClub(user, clubId);
    const tx = txRequest(club.registry_address, encodeCall('ClubRegistry', 'addBenefit', [BigInt(club.onchain_id), BigInt(dto.tierOnchainId), dto.name]), club.chain_id, `Add benefit "${dto.name}"`);
    return { tx };
  }

  async submitBenefit(user: SessionUser, clubId: string, txHash: string) {
    const { club } = await this.adminClub(user, clubId);
    await this.indexer.processReceipt(club.chain_id, txHash);
    await audit(user.id, user.address, 'club_benefit_added', 'clubs', clubId, { txHash });
    return { ok: true };
  }

  /** Live ownership proof straight from the chain — never from Postgres. */
  async membershipStatus(clubId: string, address: string) {
    const club = await one<any>('SELECT c.*, a.decimals FROM clubs c LEFT JOIN assets a ON a.id=c.asset_id WHERE c.id=$1', [clubId]);
    if (!club) throw new NotFoundException();
    if (!isAddress(address)) throw new BadRequestException('Invalid address');
    const manager = await this.deployment('MembershipManager', club.chain_id);
    const client = clientFor(club.chain_id);
    const r = await client.readContract({ address: manager, abi: artifact('MembershipManager').abi, functionName: 'check', args: [BigInt(club.onchain_id), address as Address] }) as any[];
    const decimals = club.decimals ?? 8;
    return {
      clubId, address, eligible: r[0], qualifyingTierOnchainId: Number(r[1]),
      balanceUnits: formatUnits(r[2], decimals), active: r[3], activeTierOnchainId: Number(r[4]),
      source: 'live on-chain ownership check (MembershipManager.check)',
    };
  }

  async activatePrepare(user: SessionUser, clubId: string) {
    const club = await one<any>('SELECT * FROM clubs WHERE id=$1', [clubId]);
    if (!club) throw new NotFoundException();
    const manager = await this.deployment('MembershipManager', club.chain_id);
    const status = await this.membershipStatus(clubId, user.address);
    if (!status.eligible) throw new BadRequestException({ message: 'Not eligible: live balance below every tier threshold', ...status });
    const tx = txRequest(manager, encodeCall('MembershipManager', 'activate', [BigInt(club.onchain_id)]), club.chain_id, `Activate membership in ${club.name}`);
    return { tx, status };
  }

  async submitActivate(user: SessionUser, clubId: string, txHash: string) {
    const club = await one<any>('SELECT * FROM clubs WHERE id=$1', [clubId]);
    if (!club) throw new NotFoundException();
    await this.indexer.processReceipt(club.chain_id, txHash);
    await audit(user.id, user.address, 'membership_activate_submitted', 'memberships', clubId, { txHash });
    return { ok: true };
  }

  async revokePrepare(user: SessionUser, clubId: string, member: string) {
    const { club } = await this.adminClub(user, clubId);
    const manager = await this.deployment('MembershipManager', club.chain_id);
    const tx = txRequest(manager, encodeCall('MembershipManager', 'revoke', [BigInt(club.onchain_id), member]), club.chain_id, `Revoke membership of ${member}`);
    return { tx };
  }

  async submitRevoke(user: SessionUser, clubId: string, txHash: string) {
    const { club } = await this.adminClub(user, clubId);
    await this.indexer.processReceipt(club.chain_id, txHash);
    await audit(user.id, user.address, 'membership_revoke_submitted', 'memberships', clubId, { txHash });
    return { ok: true };
  }

  private async adminClub(user: SessionUser, clubId: string) {
    const club = await one<any>('SELECT * FROM clubs WHERE id=$1', [clubId]);
    if (!club) throw new NotFoundException();
    if (club.admin_address.toLowerCase() !== user.address.toLowerCase() && user.role !== 'platform_admin') throw new ForbiddenException('Only the club admin can manage this club');
    const asset = await one<any>('SELECT * FROM assets WHERE id=$1', [club.asset_id]);
    return { club, asset };
  }
}

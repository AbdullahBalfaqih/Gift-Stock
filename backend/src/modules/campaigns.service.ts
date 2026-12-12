import { Injectable, BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { parseUnits, isAddress, encodeFunctionData, type Address } from 'viem';
import { q, one } from '../common/db';
import { encodeCall, txRequest, ERC20_ABI } from '../common/chain';
import { config } from '../common/config';
import { audit } from '../common/audit';
import { IndexerService } from './indexer.service';
import type { SessionUser } from '../common/auth';

@Injectable()
export class CampaignsService {
  constructor(private indexer: IndexerService) {}

  async createOrg(user: SessionUser, name: string) {
    const rows = await q<any>('INSERT INTO organizations(name, owner_user_id) VALUES($1,$2) RETURNING *', [name, user.id]);
    await q('INSERT INTO organization_members(organization_id, user_id, role) VALUES($1,$2,$3)', [rows[0].id, user.id, 'owner']);
    if (user.role === 'user') await q("UPDATE users SET role='business_admin' WHERE id=$1", [user.id]);
    await audit(user.id, user.address, 'org_create', 'organizations', rows[0].id, { name });
    return rows[0];
  }

  async myOrgs(user: SessionUser) {
    return q('SELECT o.* FROM organizations o JOIN organization_members m ON m.organization_id=o.id WHERE m.user_id=$1 ORDER BY o.created_at DESC', [user.id]);
  }

  private async orgAdmin(user: SessionUser, orgId: string) {
    const m = await one<any>('SELECT * FROM organization_members WHERE organization_id=$1 AND user_id=$2', [orgId, user.id]);
    if (!m && user.role !== 'platform_admin') throw new ForbiddenException('Not a member of this organization');
    return m;
  }

  async createPrepare(user: SessionUser, dto: { organizationId: string; name: string; assetId: string; budgetUnits: string; perGiftUnits: string; message?: string; expiresAt: string }) {
    await this.orgAdmin(user, dto.organizationId);
    const asset = await one<any>('SELECT * FROM assets WHERE id=$1', [dto.assetId]);
    if (!asset || !asset.giftable || asset.chain_id !== config.settlementChainId) throw new BadRequestException('Pick a giftable settlement-chain (TEST) asset');
    const budget = Number(dto.budgetUnits), per = Number(dto.perGiftUnits);
    if (!(budget > 0) || !(per > 0) || per > budget) throw new BadRequestException('Invalid budget/per-gift amounts');
    const endsAt = new Date(dto.expiresAt);
    if (endsAt.getTime() <= Date.now()) throw new BadRequestException('Campaign must end in the future');
    const mgr = await one<any>("SELECT address FROM deployments WHERE chain_id=$1 AND contract_type='CampaignManager' ORDER BY created_at DESC LIMIT 1", [asset.chain_id]);
    if (!mgr) throw new BadRequestException('CampaignManager not deployed');
    const budgetRaw = parseUnits(dto.budgetUnits, asset.decimals);
    const perRaw = parseUnits(dto.perGiftUnits, asset.decimals);
    const approve = txRequest(asset.address, encodeFunctionData({ abi: ERC20_ABI, functionName: 'approve', args: [mgr.address as Address, budgetRaw] }), asset.chain_id, `Approve campaign budget (${dto.budgetUnits} ${asset.symbol})`);
    const create = txRequest(mgr.address, encodeCall('CampaignManager', 'createCampaign', [asset.address, budgetRaw, perRaw, BigInt(Math.floor(endsAt.getTime() / 1000))]), asset.chain_id, `Create campaign "${dto.name}"`);
    return { txs: { approve, create }, managerAddress: mgr.address };
  }

  async submitCreate(user: SessionUser, dto: { organizationId: string; name: string; assetId: string; budgetUnits: string; perGiftUnits: string; message?: string; expiresAt: string; txHash: string }) {
    await this.orgAdmin(user, dto.organizationId);
    const asset = await one<any>('SELECT * FROM assets WHERE id=$1', [dto.assetId]);
    const mgr = await one<any>("SELECT address FROM deployments WHERE chain_id=$1 AND contract_type='CampaignManager' ORDER BY created_at DESC LIMIT 1", [asset.chain_id]);
    const rows = await q<any>(
      `INSERT INTO campaigns(organization_id, chain_id, name, asset_id, asset_address, budget_units, per_gift_units, message, expires_at, escrow_address, status, create_tx_hash)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'DRAFT',$11) RETURNING *`,
      [dto.organizationId, asset.chain_id, dto.name, asset.id, asset.address, dto.budgetUnits, dto.perGiftUnits, dto.message ?? null, new Date(dto.expiresAt), mgr.address, dto.txHash],
    );
    await this.indexer.processReceipt(asset.chain_id, dto.txHash);
    await audit(user.id, user.address, 'campaign_create_submitted', 'campaigns', rows[0].id, { txHash: dto.txHash });
    return { ok: true, campaign: await one('SELECT * FROM campaigns WHERE id=$1', [rows[0].id]) };
  }

  async list(user: SessionUser) {
    return q(`SELECT c.*, a.symbol, o.name AS org_name,
      (SELECT count(*) FROM campaign_recipients r WHERE r.campaign_id=c.id) AS recipient_count,
      (SELECT count(*) FROM campaign_recipients r WHERE r.campaign_id=c.id AND r.status='GIFT_CREATED') AS dispatched_count
      FROM campaigns c JOIN organizations o ON o.id=c.organization_id LEFT JOIN assets a ON a.id=c.asset_id
      WHERE c.organization_id IN (SELECT organization_id FROM organization_members WHERE user_id=$1) ORDER BY c.created_at DESC`, [user.id]);
  }

  async get(user: SessionUser, id: string) {
    const c = await one<any>('SELECT c.*, a.symbol, a.decimals FROM campaigns c LEFT JOIN assets a ON a.id=c.asset_id WHERE c.id=$1', [id]);
    if (!c) throw new NotFoundException();
    await this.orgAdmin(user, c.organization_id);
    const recipients = await q('SELECT * FROM campaign_recipients WHERE campaign_id=$1 ORDER BY created_at ASC', [id]);
    return { campaign: c, recipients };
  }

  async addRecipients(user: SessionUser, id: string, recipients: { address?: string; email?: string }[]) {
    const c = await one<any>('SELECT * FROM campaigns WHERE id=$1', [id]);
    if (!c) throw new NotFoundException();
    await this.orgAdmin(user, c.organization_id);
    let added = 0;
    for (const r of recipients.slice(0, 500)) {
      if (r.address && !isAddress(r.address)) throw new BadRequestException('Invalid address: ' + r.address);
      if (!r.address && !r.email) continue;
      await q('INSERT INTO campaign_recipients(campaign_id, address, email) VALUES($1,$2,$3)', [id, r.address ?? null, r.email ?? null]);
      added++;
    }
    await audit(user.id, user.address, 'campaign_recipients_added', 'campaigns', id, { added });
    return { added };
  }

  async dispatchPrepare(user: SessionUser, id: string, recipientId: string) {
    const c = await one<any>('SELECT c.*, a.decimals FROM campaigns c JOIN assets a ON a.id=c.asset_id WHERE c.id=$1', [id]);
    if (!c) throw new NotFoundException();
    await this.orgAdmin(user, c.organization_id);
    if (c.status !== 'READY' && c.status !== 'LAUNCHED') throw new BadRequestException('Campaign not ready on-chain');
    const r = await one<any>('SELECT * FROM campaign_recipients WHERE id=$1 AND campaign_id=$2', [recipientId, id]);
    if (!r) throw new NotFoundException('Recipient not found');
    if (!r.address) throw new BadRequestException('Recipient needs a wallet address for on-chain dispatch');
    if (r.gift_id) throw new BadRequestException('Already dispatched');
    const amountRaw = parseUnits(c.per_gift_units, c.decimals);
    const giftExpiry = BigInt(Math.floor(Math.min(new Date(c.expires_at).getTime(), Date.now() + 7 * 86400e3) / 1000));
    const tx = txRequest(c.escrow_address, encodeCall('CampaignManager', 'dispatch', [BigInt(c.onchain_id), r.address, amountRaw, giftExpiry]), c.chain_id, `Dispatch ${c.per_gift_units} ${c.symbol} to ${r.address.slice(0, 10)}…`);
    return { tx };
  }

  async submitDispatch(user: SessionUser, id: string, recipientId: string, txHash: string) {
    const c = await one<any>('SELECT * FROM campaigns WHERE id=$1', [id]);
    if (!c) throw new NotFoundException();
    await this.orgAdmin(user, c.organization_id);
    await q("UPDATE campaigns SET status='LAUNCHED' WHERE id=$1 AND status='READY'", [id]);
    await this.indexer.processReceipt(c.chain_id, txHash);
    await audit(user.id, user.address, 'campaign_dispatch_submitted', 'campaigns', id, { recipientId, txHash });
    return { ok: true };
  }

  async closePrepare(user: SessionUser, id: string) {
    const c = await one<any>('SELECT * FROM campaigns WHERE id=$1', [id]);
    if (!c) throw new NotFoundException();
    await this.orgAdmin(user, c.organization_id);
    const tx = txRequest(c.escrow_address, encodeCall('CampaignManager', 'close', [BigInt(c.onchain_id)]), c.chain_id, 'Close campaign + withdraw remaining budget');
    return { tx };
  }

  async submitClose(user: SessionUser, id: string, txHash: string) {
    const c = await one<any>('SELECT * FROM campaigns WHERE id=$1', [id]);
    if (!c) throw new NotFoundException();
    await this.orgAdmin(user, c.organization_id);
    await this.indexer.processReceipt(c.chain_id, txHash);
    await audit(user.id, user.address, 'campaign_close_submitted', 'campaigns', id, { txHash });
    return { ok: true };
  }
}

import { Injectable, BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { parseUnits, formatUnits, keccak256, toBytes, isAddress, encodeFunctionData, type Address, type Hex } from 'viem';
import { randomBytes } from 'node:crypto';
import { q, one } from '../common/db';
import { encodeCall, txRequest, settlement, artifact, ERC20_ABI, memoHash, type TxRequest } from '../common/chain';
import { config } from '../common/config';
import { audit } from '../common/audit';
import { EligibilityService } from './eligibility.service';
import { TransfersService } from './transfers.service';
import { IndexerService, newPublicId } from './indexer.service';
import type { SessionUser } from '../common/auth';

const DESIGNS = ['classic', 'confetti', 'blue', 'gold'];

@Injectable()
export class GiftsService {
  constructor(private eligibility: EligibilityService, private transfers: TransfersService, private indexer: IndexerService) {}

  private async escrowAddress(chainId: number): Promise<Address> {
    const d = await one<any>("SELECT address FROM deployments WHERE chain_id=$1 AND contract_type='GiftEscrow' ORDER BY created_at DESC LIMIT 1", [chainId]);
    if (!d) throw new BadRequestException('GiftEscrow not deployed on chain ' + chainId + '. Admin must deploy it first.');
    return d.address as Address;
  }

  async create(user: SessionUser, dto: {
    assetId: string; amountUnits: string; recipientAddress?: string; recipientEmail?: string;
    message?: string; design?: string; unlockAt?: string; expiresAt?: string;
  }) {
    const asset = await one<any>('SELECT * FROM assets WHERE id=$1', [dto.assetId]);
    if (!asset) throw new BadRequestException('Unknown asset');
    if (!asset.giftable) throw new BadRequestException('Asset is not giftable on the settlement chain. Real B20 mainnet stocks are catalog-only in this demo; use a TEST asset on the settlement chain.');
    if (asset.chain_id !== config.settlementChainId) throw new BadRequestException('Asset chain does not match settlement chain');
    const amount = Number(dto.amountUnits);
    if (!(amount > 0)) throw new BadRequestException('Amount must be positive');
    if (dto.design && !DESIGNS.includes(dto.design)) throw new BadRequestException('Unknown design');
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : new Date(Date.now() + 7 * 86400e3);
    if (expiresAt.getTime() <= Date.now() + 60e3) throw new BadRequestException('Expiry must be at least 1 minute in the future');
    if (expiresAt.getTime() > Date.now() + 30 * 86400e3) throw new BadRequestException('Max expiry window is 30 days');
    const unlockAt = dto.unlockAt ? new Date(dto.unlockAt) : null;
    if (unlockAt && unlockAt >= expiresAt) throw new BadRequestException('Unlock must be before expiry');
    if (dto.recipientAddress && !isAddress(dto.recipientAddress)) throw new BadRequestException('Invalid recipient address');

    const eligibility = await this.eligibility.check({
      subject: dto.recipientAddress ?? user.address, context: 'send',
      assetAddress: asset.address, chainId: asset.chain_id, amountUnits: dto.amountUnits, senderAddress: user.address,
    });
    // For open-link gifts the recipient is unknown; sender-side rules still apply.
    const blocking = eligibility.reasons.filter(r => !['RECIPIENT_MISMATCH'].includes(r));
    if (!eligibility.eligible && blocking.length && dto.recipientAddress) {
      throw new BadRequestException({ message: 'Recipient ineligible', reasons: blocking, checkId: eligibility.checkId });
    }
    if (!dto.recipientAddress && blocking.filter(r => !['SELF_SEND_NOT_ALLOWED'].includes(r)).length) {
      throw new BadRequestException({ message: 'Gift ineligible', reasons: blocking, checkId: eligibility.checkId });
    }

    const publicId = newPublicId();
    const secret = '0x' + randomBytes(32).toString('hex');
    const secretHash = keccak256(toBytes(secret)); // contract hashes the 32-byte secret value
    const messageHash: Hex = dto.message ? keccak256(toBytes(dto.message)) : ('0x' + '00'.repeat(32)) as Hex;
    const escrow = await this.escrowAddress(asset.chain_id);
    const amountRaw = parseUnits(dto.amountUnits, asset.decimals);

    const rows = await q<any>(
      `INSERT INTO gifts(public_id, chain_id, escrow_address, sender_user_id, sender_address, recipient_address, recipient_email, asset_id, asset_address, amount_units, message, message_hash, design, unlock_at, expires_at, status, claim_secret_hash)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'DRAFT',$16) RETURNING *`,
      [publicId, asset.chain_id, escrow, user.id, user.address, dto.recipientAddress ?? null, dto.recipientEmail ?? null,
       asset.id, asset.address, dto.amountUnits, dto.message ?? null, messageHash, dto.design ?? 'classic', unlockAt, expiresAt, secretHash],
    );
    const gift = rows[0];
    await q('INSERT INTO gift_events(gift_id, event, to_status, actor, detail) VALUES($1,$2,$3,$4,$5)', [gift.id, 'GiftDraftCreated', 'DRAFT', user.address, JSON.stringify({ asset: asset.symbol, amount: dto.amountUnits, eligibilityCheckId: eligibility.checkId })]);
    await audit(user.id, user.address, 'gift_create', 'gifts', gift.id, { publicId, asset: asset.symbol, amount: dto.amountUnits });

    const txs = await this.fundingTxs(gift, asset, escrow, amountRaw, secretHash, messageHash, unlockAt, expiresAt);
    return {
      gift: this.sanitize(gift),
      claimUrl: dto.recipientAddress ? null : `/claim/${publicId}#s=${secret}`,
      secret: dto.recipientAddress ? undefined : secret,
      eligibility, txs,
    };
  }

  private async fundingTxs(gift: any, asset: any, escrow: Address, amountRaw: bigint, secretHash: Hex, messageHash: Hex, unlockAt: Date | null, expiresAt: Date) {
    const client = settlement();
    const allowance = await client.readContract({ address: asset.address as Address, abi: ERC20_ABI, functionName: 'allowance', args: [gift.sender_address as Address, escrow] }) as bigint;
    const txs: Record<string, TxRequest> = {};
    if (allowance < amountRaw) {
      txs.approve = txRequest(asset.address, encodeFunctionData({ abi: ERC20_ABI, functionName: 'approve', args: [escrow, amountRaw] }), gift.chain_id, `Approve ${asset.symbol} for GiftEscrow`);
    }
    const data = encodeCall('GiftEscrow', 'createGift', [
      asset.address, gift.recipient_address ?? '0x0000000000000000000000000000000000000000', amountRaw,
      messageHash, gift.recipient_address ? '0x' + '00'.repeat(32) : secretHash,
      BigInt(Math.floor((unlockAt?.getTime() ?? Date.now()) / 1000)), BigInt(Math.floor(expiresAt.getTime() / 1000)),
    ]);
    txs.fund = txRequest(escrow, data, gift.chain_id, `Create + fund gift of ${gift.amount_units} ${asset.symbol}`);
    return txs;
  }

  async submitFund(user: SessionUser, id: string, txHash: string) {
    const gift = await this.owned(user, id);
    if (!['DRAFT', 'FAILED'].includes(gift.status)) throw new BadRequestException('Gift already funded');
    if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) throw new BadRequestException('Invalid tx hash');
    await q("UPDATE gifts SET status='FUNDING' WHERE id=$1", [id]);
    await this.transfers.record({ giftId: id, kind: 'fund', adapter: 'escrow', chainId: gift.chain_id, assetAddress: gift.asset_address, from: gift.sender_address, to: gift.escrow_address, amountUnits: gift.amount_units, txHash });
    await audit(user.id, user.address, 'gift_fund_submitted', 'gifts', id, { txHash });
    // Process receipt immediately so the caller sees the settled on-chain status right away.
    await this.indexer.processReceipt(gift.chain_id, txHash).catch(() => {});
    const updated = await one<any>('SELECT * FROM gifts WHERE id=$1', [id]);
    return { ok: true, status: updated?.status ?? 'FUNDING', onchain_id: updated?.onchain_id ?? null, txHash };
  }

  async sendPrepare(user: SessionUser, id: string, recipient: string) {
    const gift = await this.owned(user, id);
    if (gift.status !== 'FUNDED') throw new BadRequestException('Gift must be FUNDED (open link) to direct it');
    if (gift.recipient_address) throw new BadRequestException('Gift already has a recipient');
    if (!isAddress(recipient)) throw new BadRequestException('Invalid recipient');
    const elig = await this.eligibility.check({ subject: recipient, context: 'send', giftId: id, assetAddress: gift.asset_address, chainId: gift.chain_id, senderAddress: user.address });
    if (!elig.eligible) throw new BadRequestException({ message: 'Recipient ineligible', reasons: elig.reasons });
    const tx = txRequest(gift.escrow_address, encodeCall('GiftEscrow', 'sendTo', [BigInt(gift.onchain_id), recipient]), gift.chain_id, 'Direct gift to recipient');
    return { tx, eligibility: elig };
  }

  async submitSend(user: SessionUser, id: string, txHash: string) {
    const gift = await this.owned(user, id);
    await audit(user.id, user.address, 'gift_send_submitted', 'gifts', id, { txHash });
    await this.indexer.processReceipt(gift.chain_id, txHash).catch(() => {});
    return { ok: true, txHash };
  }

  /** Public claim preview + eligibility + prepared claim tx. */
  async claimInfo(publicId: string, secret: string | undefined, claimer: string | undefined) {
    const gift = await one<any>('SELECT g.*, a.symbol, a.name AS asset_name, a.decimals, a.provider_id FROM gifts g JOIN assets a ON a.id=g.asset_id WHERE g.public_id=$1', [publicId]);
    if (!gift) throw new NotFoundException('Gift not found');
    let eligibility: any = null; let tx: any = null;
    if (claimer && isAddress(claimer)) {
      eligibility = await this.eligibility.check({ subject: claimer, context: 'claim', giftId: gift.id, assetAddress: gift.asset_address, chainId: gift.chain_id, ...(secret ? { secret } : {}) } as any);
      if (eligibility.eligible && gift.onchain_id) {
        const secretArg = gift.recipient_address ? '0x' + '00'.repeat(32) : (secret ?? '0x' + '00'.repeat(32));
        tx = txRequest(gift.escrow_address, encodeCall('GiftEscrow', 'claim', [BigInt(gift.onchain_id), secretArg]), gift.chain_id, `Claim ${gift.amount_units} ${gift.symbol}`);
      }
    }
    return { gift: this.sanitize(gift, true), eligibility, tx, settlementChain: gift.chain_id };
  }

  async submitClaim(id: string, txHash: string, claimer: string) {
    const gift = await one<any>('SELECT * FROM gifts WHERE id=$1', [id]);
    if (!gift) throw new NotFoundException();
    if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) throw new BadRequestException('Invalid tx hash');
    await this.transfers.record({ giftId: id, kind: 'claim', adapter: 'escrow', chainId: gift.chain_id, assetAddress: gift.asset_address, from: gift.escrow_address, to: claimer, amountUnits: gift.amount_units, txHash });
    await q("UPDATE gifts SET status='CLAIMING' WHERE id=$1 AND status IN ('FUNDED','SENT')", [id]);
    await audit(null, claimer, 'gift_claim_submitted', 'gifts', id, { txHash });
    await this.indexer.processReceipt(gift.chain_id, txHash).catch(() => {});
    const updated = await one<any>('SELECT * FROM gifts WHERE id=$1', [id]);
    return { ok: true, status: updated?.status ?? 'CLAIMING', txHash };
  }

  async actionPrepare(user: SessionUser, id: string, action: 'cancel' | 'expire' | 'refund') {
    const gift = await one<any>('SELECT * FROM gifts WHERE id=$1', [id]);
    if (!gift) throw new NotFoundException();
    if (!gift.onchain_id) throw new BadRequestException('Gift is not on-chain yet');
    if (action === 'cancel' && gift.sender_address.toLowerCase() !== user.address.toLowerCase()) throw new ForbiddenException('Only the sender can cancel');
    // Read authoritative on-chain status so we never prepare a tx that would revert.
    const oc = await settlement().readContract({ address: gift.escrow_address as Address, abi: artifact('GiftEscrow').abi, functionName: 'gifts', args: [BigInt(gift.onchain_id)] }) as any[];
    const ocStatus = Number(oc[8]); // 0 None,1 Funded,2 Claimed,3 Cancelled,4 Expired,5 Refunded
    const ocExpires = Number(oc[7]);
    const nowSec = Math.floor(Date.now() / 1000);
    const mk = (fn: string) => txRequest(gift.escrow_address, encodeCall('GiftEscrow', fn, [BigInt(gift.onchain_id)]), gift.chain_id, `${fn} gift ${gift.public_id}`);
    if (action === 'cancel') {
      if (ocStatus !== 1) throw new BadRequestException('Gift is not funded on-chain (status ' + ocStatus + ')');
      return { tx: mk('cancel') };
    }
    if (action === 'expire') {
      if (ocStatus !== 1) throw new BadRequestException('Gift is not funded on-chain (status ' + ocStatus + ')');
      if (nowSec < ocExpires) throw new BadRequestException('Gift has not expired yet');
      return { tx: mk('expire') };
    }
    // refund
    if (ocStatus === 1 && nowSec >= ocExpires) {
      // DB may already say EXPIRED (time-derived) while chain is still Funded: expire first, then refund.
      return { tx: mk('refund'), expireTx: mk('expire') };
    }
    if (ocStatus !== 3 && ocStatus !== 4) throw new BadRequestException('Gift cannot be refunded yet (on-chain status ' + ocStatus + ')');
    return { tx: mk('refund') };
  }

  async submitAction(user: SessionUser | null, id: string, action: string, txHash: string) {
    const gift = await one<any>('SELECT * FROM gifts WHERE id=$1', [id]);
    if (!gift) throw new NotFoundException();
    if (action === 'refund') {
      await this.transfers.record({ giftId: id, kind: 'refund', adapter: 'escrow', chainId: gift.chain_id, assetAddress: gift.asset_address, from: gift.escrow_address, to: gift.sender_address, amountUnits: gift.amount_units, txHash });
    }
    await audit(user?.id ?? null, user?.address ?? null, `gift_${action}_submitted`, 'gifts', id, { txHash });
    await this.indexer.processReceipt(gift.chain_id, txHash).catch(() => {});
    const updated = await one<any>('SELECT * FROM gifts WHERE id=$1', [id]);
    return { ok: true, status: updated?.status, refund_tx_hash: updated?.refund_tx_hash, txHash };
  }

  async list(user: SessionUser) {
    const rows = await q<any>(
      `SELECT g.*, a.symbol, a.name AS asset_name, a.provider_id FROM gifts g LEFT JOIN assets a ON a.id=g.asset_id
       WHERE g.sender_user_id=$1 OR lower(g.recipient_address)=lower($2) ORDER BY g.created_at DESC LIMIT 200`,
      [user.id, user.address],
    );
    return rows.map(g => this.sanitize(g));
  }

  async get(id: string, user?: SessionUser) {
    const gift = await one<any>('SELECT g.*, a.symbol, a.name AS asset_name, a.provider_id, a.decimals FROM gifts g LEFT JOIN assets a ON a.id=g.asset_id WHERE g.id::text=$1 OR g.public_id=$1', [id]);
    if (!gift) throw new NotFoundException();
    const events = await q('SELECT * FROM gift_events WHERE gift_id=$1 ORDER BY id ASC', [gift.id]);
    const transfers = await q('SELECT * FROM transfers WHERE gift_id=$1 ORDER BY created_at ASC', [gift.id]);
    return { gift: this.sanitize(gift), events, transfers };
  }

  private async owned(user: SessionUser, id: string) {
    const gift = await one<any>('SELECT * FROM gifts WHERE id::text=$1 OR public_id=$1', [id]);
    if (!gift) throw new NotFoundException();
    if (gift.sender_user_id !== user.id && gift.sender_address.toLowerCase() !== user.address.toLowerCase() && user.role !== 'platform_admin') throw new ForbiddenException('Not your gift');
    return gift;
  }

  private sanitize(g: any, publicView = false) {
    const { claim_secret_hash, ...rest } = g;
    if (publicView) { delete rest.recipient_email; delete rest.sender_user_id; }
    return rest;
  }
}

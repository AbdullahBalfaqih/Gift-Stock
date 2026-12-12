import { Injectable, BadRequestException } from '@nestjs/common';
import { isAddress, parseUnits, formatUnits, type Address } from 'viem';
import { q, one } from '../common/db';
import { settlement, ERC20_ABI, artifact } from '../common/chain';
import { config } from '../common/config';

export interface EligibilityResult { eligible: boolean; reasons: string[]; evidence: any; checkId?: string }

@Injectable()
export class EligibilityService {
  /** Rule engine. Records every check with machine-readable reasons + on-chain evidence. */
  async check(opts: {
    subject: string; context: 'send' | 'claim' | 'refund';
    giftId?: string; assetAddress?: string; chainId?: number;
    amountUnits?: string; senderAddress?: string; persist?: boolean;
  }): Promise<EligibilityResult> {
    const reasons: string[] = [];
    const evidence: any = {};
    const chainId = opts.chainId ?? config.settlementChainId;

    if (!isAddress(opts.subject)) {
      reasons.push('ADDRESS_INVALID');
      return this.finish(opts, false, reasons, evidence);
    }
    const subject = opts.subject.toLowerCase();

    if (opts.assetAddress) {
      const asset = await one<any>('SELECT * FROM assets WHERE lower(address)=lower($1) AND chain_id=$2', [opts.assetAddress, chainId]);
      if (!asset) reasons.push('ASSET_UNKNOWN');
      else {
        evidence.asset = { symbol: asset.symbol, provider: asset.provider_id, chainId };
        if (asset.status !== 'active') reasons.push('ASSET_INACTIVE');
        if (opts.context !== 'refund' && !asset.giftable) reasons.push('ASSET_NOT_GIFTABLE_ON_THIS_CHAIN');
        if (asset.policy_restricted) evidence.policyRestricted = true;
        if (opts.amountUnits && asset.min_transfer_units && Number(opts.amountUnits) < Number(asset.min_transfer_units)) reasons.push('AMOUNT_BELOW_MINIMUM');
      }
    }

    if (opts.amountUnits !== undefined && !(Number(opts.amountUnits) > 0)) reasons.push('AMOUNT_NOT_POSITIVE');

    if (opts.context === 'send' && opts.senderAddress && opts.senderAddress.toLowerCase() === subject) {
      reasons.push('SELF_SEND_NOT_ALLOWED');
    }

    if (opts.giftId) {
      const gift = await one<any>('SELECT * FROM gifts WHERE id=$1', [opts.giftId]);
      if (!gift) reasons.push('GIFT_NOT_FOUND');
      else {
        evidence.gift = { publicId: gift.public_id, status: gift.status, onchainId: gift.onchain_id };
        if (opts.context === 'claim') {
          if (!['FUNDED', 'SENT'].includes(gift.status)) reasons.push('GIFT_NOT_CLAIMABLE_STATUS');
          if (new Date(gift.expires_at).getTime() <= Date.now()) reasons.push('GIFT_EXPIRED');
          if (gift.unlock_at && new Date(gift.unlock_at).getTime() > Date.now()) reasons.push('GIFT_LOCKED');
          if (gift.recipient_address && gift.recipient_address.toLowerCase() !== subject) reasons.push('RECIPIENT_MISMATCH');
          // Authoritative on-chain check when funded
          if (gift.onchain_id && gift.escrow_address && ['FUNDED', 'SENT'].includes(gift.status)) {
            try {
              const client = settlement();
              const secret = (opts as any).secret ?? '0x' + '00'.repeat(32);
              const r = await client.readContract({
                address: gift.escrow_address as Address, abi: artifact('GiftEscrow').abi,
                functionName: 'isClaimable', args: [BigInt(gift.onchain_id), opts.subject as Address, secret],
              }) as [boolean, string];
              evidence.onchain = { isClaimable: r[0], reason: r[1], block: (await client.getBlockNumber()).toString() };
              if (!r[0] && r[1]) reasons.push(r[1] === 'BAD_SECRET' ? 'SECRET_INVALID_OR_MISSING' : 'ONCHAIN_' + r[1]);
            } catch (e: any) { evidence.onchainError = String(e?.message ?? e).slice(0, 200); }
          }
        }
      }
    }

    // Live balance / allowance evidence for funding
    if (opts.context === 'send' && opts.senderAddress && opts.assetAddress && opts.amountUnits && Number(opts.amountUnits) > 0) {
      const asset = await one<any>('SELECT decimals FROM assets WHERE lower(address)=lower($1) AND chain_id=$2', [opts.assetAddress, chainId]);
      if (asset) {
        try {
          const client = settlement();
          const amount = parseUnits(opts.amountUnits, asset.decimals);
          const bal = await client.readContract({ address: opts.assetAddress as Address, abi: ERC20_ABI, functionName: 'balanceOf', args: [opts.senderAddress as Address] }) as bigint;
          evidence.senderBalance = formatUnits(bal, asset.decimals);
          if (bal < amount) reasons.push('INSUFFICIENT_BALANCE');
        } catch (e: any) { evidence.balanceError = String(e?.message ?? e).slice(0, 200); }
      }
    }

    return this.finish(opts, reasons.length === 0, reasons, evidence);
  }

  private async finish(opts: any, eligible: boolean, reasons: string[], evidence: any): Promise<EligibilityResult> {
    if (opts.persist !== false) {
      const rows = await q<{ id: string }>(
        'INSERT INTO eligibility_checks(subject_address, context, gift_id, asset_address, eligible, reasons, evidence) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',
        [opts.subject, opts.context, opts.giftId ?? null, opts.assetAddress ?? null, eligible, JSON.stringify(reasons), JSON.stringify(evidence, (_k,v)=>typeof v==='bigint'?v.toString():v)],
      );
      return { eligible, reasons, evidence, checkId: rows[0].id };
    }
    return { eligible, reasons, evidence };
  }
}

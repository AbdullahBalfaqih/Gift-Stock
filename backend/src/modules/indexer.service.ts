import { Injectable, Logger } from '@nestjs/common';
import { decodeEventLog, type Address, type Hex } from 'viem';
import { randomBytes } from 'node:crypto';
import { q, one } from '../common/db';
import { clientFor, artifact } from '../common/chain';
import { config } from '../common/config';
import { audit } from '../common/audit';

const CONTRACT_ARTIFACTS = ['GiftEscrow', 'ClubRegistry', 'MembershipManager', 'CampaignManager', 'TestStockToken'];

export function newPublicId() { return randomBytes(6).toString('base64url'); }

@Injectable()
export class IndexerService {
  private log = new Logger('Indexer');
  private running = false;

  async tick(): Promise<{ processed: number; contracts: number }> {
    if (this.running) return { processed: 0, contracts: 0 };
    this.running = true;
    let processed = 0, contracts = 0;
    try {
      const deployments = await q<any>('SELECT * FROM deployments ORDER BY created_at ASC');
      for (const d of deployments) {
        try { processed += await this.syncContract(d); contracts++; }
        catch (e: any) { this.log.warn(`sync ${d.contract_type} ${d.address}: ${String(e?.message ?? e).slice(0, 160)}`); }
      }
    } finally { this.running = false; }
    return { processed, contracts };
  }

  private async syncContract(d: any): Promise<number> {
    const client = clientFor(d.chain_id);
    const head = await client.getBlockNumber();
    const safeHead = head - BigInt(Math.max(0, config.confirmations - 1));
    if (safeHead < 0n) return 0;
    let state = await one<any>('SELECT * FROM indexer_state WHERE chain_id=$1 AND contract_address=$2', [d.chain_id, d.address]);
    const deployBlock = d.meta?.blockNumber ? BigInt(d.meta.blockNumber) - 1n : (safeHead > 200n ? safeHead - 200n : 0n);
    if (!state) {
      await q('INSERT INTO indexer_state(chain_id, contract_address, last_block) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [d.chain_id, d.address, deployBlock.toString()]);
      state = { last_block: deployBlock.toString(), last_block_hash: null };
    } else if (BigInt(state.last_block) < deployBlock) {
      await q('UPDATE indexer_state SET last_block=$3, last_block_hash=NULL WHERE chain_id=$1 AND contract_address=$2', [d.chain_id, d.address, deployBlock.toString()]);
      state = { last_block: deployBlock.toString(), last_block_hash: null };
    }
    let from = BigInt(state.last_block) + 1n;
    // Reorg check: stored hash must still match the chain.
    if (state.last_block_hash && BigInt(state.last_block) > 0n) {
      const blk = await client.getBlock({ blockNumber: BigInt(state.last_block) }).catch(() => null);
      if (!blk || blk.hash !== state.last_block_hash) {
        const rewind = BigInt(state.last_block) > 64n ? BigInt(state.last_block) - 64n : 0n;
        await q('UPDATE blockchain_events SET orphaned=true WHERE chain_id=$1 AND lower(contract_address)=lower($2) AND block_number>$3', [d.chain_id, d.address, rewind.toString()]);
        await q('UPDATE indexer_state SET last_block=$3, last_block_hash=NULL, updated_at=now() WHERE chain_id=$1 AND contract_address=$2', [d.chain_id, d.address, rewind.toString()]);
        this.log.warn(`reorg detected on ${d.address}, rewound to ${rewind}`);
        from = rewind + 1n;
      }
    }
    if (from > safeHead) return 0;
    // Public Base Sepolia RPC caps eth_getLogs at a 200-block window.
    // Fast-forward if the cursor fell far behind while the server was offline.
    if (safeHead - from > 900n) from = safeHead - 180n;
    let n = 0;
    while (from <= safeHead) {
      const to = safeHead - from > 180n ? from + 180n : safeHead;
      const logs = await client.getLogs({ address: d.address as Address, fromBlock: from, toBlock: to });
      for (const lg of logs) {
        const inserted = await this.ingestLog(d.chain_id, d.address, d.contract_type, lg);
        if (inserted) n++;
      }
      const lastBlk = await client.getBlock({ blockNumber: to });
      await q('UPDATE indexer_state SET last_block=$3, last_block_hash=$4, updated_at=now() WHERE chain_id=$1 AND contract_address=$2', [d.chain_id, d.address, to.toString(), lastBlk.hash]);
      from = to + 1n;
    }
    return n;
  }

  private async ingestLog(chainId: number, contractAddress: string, contractType: string, lg: any): Promise<boolean> {
    let decoded: any = null;
    for (const name of CONTRACT_ARTIFACTS) {
      try {
        decoded = decodeEventLog({ abi: artifact(name).abi, data: lg.data, topics: lg.topics });
        if (decoded) break;
      } catch { /* try next */ }
    }
    if (!decoded?.eventName) return false;
    const args = JSON.parse(JSON.stringify(decoded.args ?? {}, (_k, v) => typeof v === 'bigint' ? v.toString() : v));
    const block = await clientFor(chainId).getBlock({ blockNumber: lg.blockNumber });
    const rows = await q<{ id: string }>(
      `INSERT INTO blockchain_events(chain_id, contract_address, contract_type, event_name, tx_hash, log_index, block_number, block_hash, args, processed_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,now()) ON CONFLICT (chain_id, tx_hash, log_index) DO NOTHING RETURNING id`,
      [chainId, contractAddress, contractType, decoded.eventName, lg.transactionHash, Number(lg.logIndex), lg.blockNumber.toString(), block.hash, JSON.stringify(args)],
    );
    if (!rows.length) return false; // already processed
    await this.applyEvent(chainId, contractAddress, contractType, decoded.eventName, args, lg.transactionHash, Number(lg.blockNumber));
    return true;
  }

  /** Verify a submitted tx by processing its receipt logs immediately (idempotent with the poller). */
  async processReceipt(chainId: number, txHash: string) {
    const client = clientFor(chainId);
    const receipt = await client.getTransactionReceipt({ hash: txHash as Hex });
    if (receipt.status !== 'success') throw new Error('TX_REVERTED');
    const deployments = await q<any>('SELECT * FROM deployments WHERE chain_id=$1', [chainId]);
    const byAddr = new Map(deployments.map((d: any) => [d.address.toLowerCase(), d]));
    for (const lg of receipt.logs) {
      const d = byAddr.get(lg.address.toLowerCase());
      await this.ingestLog(chainId, lg.address, d?.contract_type ?? 'Unknown', lg);
    }
    return receipt;
  }

  /** Domain effects. Every status change here is backed by a verified on-chain event. */
  async applyEvent(chainId: number, contractAddress: string, contractType: string, eventName: string, args: any, txHash: string, blockNumber: number) {
    const ca = contractAddress.toLowerCase();
    if (contractType === 'GiftEscrow' || eventName.startsWith('Gift')) {
      await this.applyGiftEvent(chainId, ca, eventName, args, txHash, blockNumber);
    } else if (eventName === 'ClubCreated') {
      const asset = await one<any>('SELECT id FROM assets WHERE lower(address)=lower($1) AND chain_id=$2', [args.token, chainId]);
      const creator = await one<any>('SELECT user_id FROM wallets WHERE lower(address)=lower($1)', [args.admin]);
      await q(
        `INSERT INTO clubs(chain_id, registry_address, onchain_id, name, asset_id, asset_address, admin_address, creator_user_id, status, create_tx_hash)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,'ACTIVE',$9)
         ON CONFLICT (chain_id, lower(registry_address), onchain_id) DO UPDATE SET status='ACTIVE', name=EXCLUDED.name`,
        [chainId, contractAddress, args.id, args.name, asset?.id ?? null, args.token, args.admin, creator?.user_id ?? null, txHash],
      );
    } else if (eventName === 'TierAdded') {
      const club = await one<any>('SELECT id FROM clubs WHERE chain_id=$1 AND lower(registry_address)=lower($2) AND onchain_id=$3', [chainId, ca, args.clubId]);
      if (club) {
        const asset = await one<any>('SELECT decimals FROM assets a JOIN clubs c ON c.asset_id=a.id WHERE c.id=$1', [club.id]);
        const { formatUnits } = await import('viem');
        const minUnits = asset ? formatUnits(BigInt(args.minBalance), asset.decimals) : args.minBalance;
        await q('INSERT INTO club_tiers(club_id, onchain_id, name, min_balance_units, position) VALUES($1,$2::bigint,$3,$4,$2::int) ON CONFLICT DO NOTHING', [club.id, args.tierId, args.name, minUnits]);
      }
    } else if (eventName === 'BenefitAdded') {
      const club = await one<any>('SELECT id FROM clubs WHERE chain_id=$1 AND lower(registry_address)=lower($2) AND onchain_id=$3', [chainId, ca, args.clubId]);
      if (club) {
        const tier = await one<any>('SELECT id FROM club_tiers WHERE club_id=$1 AND onchain_id=$2', [club.id, args.tierId]);
        await q('INSERT INTO benefits(club_id, tier_id, onchain_id, name) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [club.id, tier?.id ?? null, args.benefitId, args.name]);
      }
    } else if (eventName === 'MembershipActivated' || eventName === 'MembershipRevoked') {
      const club = await one<any>('SELECT id FROM clubs WHERE chain_id=$1 AND onchain_id=$2', [chainId, args.clubId]);
      if (club) {
        const user = await one<any>('SELECT user_id FROM wallets WHERE lower(address)=lower($1)', [args.member]);
        const active = eventName === 'MembershipActivated';
        const tier = active ? await one<any>('SELECT id FROM club_tiers WHERE club_id=$1 AND onchain_id=$2', [club.id, args.tierId]) : null;
        const asset = await one<any>('SELECT a.decimals FROM clubs c JOIN assets a ON a.id=c.asset_id WHERE c.id=$1', [club.id]);
        const { formatUnits } = await import('viem');
        const balUnits = asset && args.balance !== undefined ? formatUnits(BigInt(args.balance), asset.decimals) : null;
        await q(
          `INSERT INTO memberships(club_id, user_id, address, tier_id, status, activated_at, revoked_at, last_checked_block, last_balance_units)
           VALUES($1,$2,$3,$4,$5, CASE WHEN $6 THEN now() ELSE NULL END, CASE WHEN $6 THEN NULL ELSE now() END, $7, $8)
           ON CONFLICT (club_id, lower(address)) DO UPDATE SET
             status=EXCLUDED.status, tier_id=COALESCE(EXCLUDED.tier_id, memberships.tier_id),
             activated_at=CASE WHEN $6 THEN now() ELSE memberships.activated_at END,
             revoked_at=CASE WHEN $6 THEN NULL ELSE now() END,
             last_checked_block=EXCLUDED.last_checked_block, last_balance_units=EXCLUDED.last_balance_units, updated_at=now()`,
          [club.id, user?.user_id ?? null, args.member, tier?.id ?? null, active ? 'ACTIVE' : 'INACTIVE', active, blockNumber, balUnits],
        );
      }
    } else if (eventName === 'CampaignCreated') {
      await q("UPDATE campaigns SET status='READY', onchain_id=$2, escrow_address=$3 WHERE create_tx_hash=$1", [txHash, args.id, contractAddress]);
    } else if (eventName === 'CampaignGiftDispatched') {
      await this.applyCampaignDispatch(chainId, ca, args, txHash, blockNumber);
    } else if (eventName === 'CampaignClosed') {
      await q("UPDATE campaigns SET status='COMPLETED' WHERE chain_id=$1 AND onchain_id=$2", [chainId, args.id]);
    }
    await audit(null, null, 'chain_event', contractType, `${chainId}:${txHash}`, { eventName, args, blockNumber });
  }

  private async applyGiftEvent(chainId: number, escrowAddr: string, eventName: string, args: any, txHash: string, blockNumber: number) {
    const giftId = args.id;
    let gift = await one<any>('SELECT * FROM gifts WHERE chain_id=$1 AND lower(escrow_address)=lower($2) AND onchain_id=$3', [chainId, escrowAddr, giftId]);

    if (eventName === 'GiftCreated') {
      // Match the draft gift by its funding tx (the draft has no onchain_id yet).
      if (!gift) {
        gift = await one<any>(
          `SELECT g.* FROM gifts g JOIN transfers t ON t.gift_id=g.id
           WHERE t.kind='fund' AND t.tx_hash=$1 AND g.chain_id=$2 AND g.status IN ('DRAFT','FUNDING','FAILED')
           ORDER BY g.created_at DESC LIMIT 1`, [txHash, chainId]);
      }
      // Fallback for the poller race: match an unfunded draft by sender/asset/amount/escrow.
      if (!gift) {
        const { formatUnits: fu } = await import('viem');
        const dec = (await one<any>('SELECT decimals FROM assets WHERE lower(address)=lower($1) AND chain_id=$2', [args.token, chainId]))?.decimals ?? 8;
        gift = await one<any>(
          `SELECT * FROM gifts WHERE chain_id=$1 AND lower(escrow_address)=lower($2) AND lower(sender_address)=lower($3)
           AND lower(asset_address)=lower($4) AND amount_units=$5 AND onchain_id IS NULL AND status IN ('DRAFT','FUNDING')
           ORDER BY created_at DESC LIMIT 1`, [chainId, escrowAddr, args.sender, args.token, fu(BigInt(args.amount), dec)]);
      }
      const asset = await one<any>('SELECT * FROM assets WHERE lower(address)=lower($1) AND chain_id=$2', [args.token, chainId]);
      const { formatUnits } = await import('viem');
      const amountUnits = asset ? formatUnits(BigInt(args.amount), asset.decimals) : args.amount;
      const senderUser = await one<any>('SELECT user_id FROM wallets WHERE lower(address)=lower($1)', [args.sender]);
      const recipUser = args.recipient !== '0x0000000000000000000000000000000000000000' ? await one<any>('SELECT user_id FROM wallets WHERE lower(address)=lower($1)', [args.recipient]) : null;
      if (!gift) {
        // Gift created externally (e.g. campaign dispatch or direct contract call) — index it.
        const rows = await q<any>(
          `INSERT INTO gifts(public_id, chain_id, onchain_id, escrow_address, sender_user_id, sender_address, recipient_address, asset_id, asset_address, amount_units, message_hash, unlock_at, expires_at, status, fund_tx_hash)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,to_timestamp($12),to_timestamp($13),$14,$15) RETURNING *`,
          [newPublicId(), chainId, giftId, escrowAddr, senderUser?.user_id ?? null, args.sender,
           args.recipient === '0x0000000000000000000000000000000000000000' ? null : args.recipient,
           asset?.id ?? null, args.token, amountUnits, args.messageHash,
           Number(args.unlockAt), Number(args.expiresAt), args.recipient === '0x0000000000000000000000000000000000000000' ? 'FUNDED' : 'SENT', txHash],
        );
        gift = rows[0];
      } else {
        const status = gift.recipient_address ? 'SENT' : 'FUNDED';
        await q('UPDATE gifts SET onchain_id=$2, escrow_address=$3, fund_tx_hash=$4, status=$5 WHERE id=$1', [gift.id, giftId, escrowAddr, txHash, status]);
        gift.status = status;
      }
      await q('INSERT INTO gift_events(gift_id, event, to_status, tx_hash, block_number, detail) VALUES($1,$2,$3,$4,$5,$6)', [gift.id, 'GiftCreated', gift.status, txHash, blockNumber, JSON.stringify(args)]);
      await this.settleTransfer(gift.id, 'fund', txHash, blockNumber);
    } else if (!gift) {
      this.log.warn(`${eventName} for unknown gift ${giftId} on ${escrowAddr}`);
      return;
    }

    if (eventName === 'GiftFunded' && gift) {
      await q('INSERT INTO gift_events(gift_id, event, to_status, tx_hash, block_number, detail) VALUES($1,$2,$3,$4,$5,$6)', [gift.id, 'GiftFunded', gift.status, txHash, blockNumber, JSON.stringify(args)]);
    } else if (eventName === 'GiftSent' && gift) {
      await q("UPDATE gifts SET recipient_address=$2, status='SENT' WHERE id=$1", [gift.id, args.recipient]);
      await q('INSERT INTO gift_events(gift_id, event, from_status, to_status, tx_hash, block_number, detail) VALUES($1,$2,$3,$4,$5,$6,$7)', [gift.id, 'GiftSent', gift.status, 'SENT', txHash, blockNumber, JSON.stringify(args)]);
    } else if (eventName === 'GiftClaimed' && gift) {
      await q("UPDATE gifts SET status='CLAIMED', claim_tx_hash=$2 WHERE id=$1", [gift.id, txHash]);
      await q('INSERT INTO gift_events(gift_id, event, from_status, to_status, tx_hash, block_number, actor, detail) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [gift.id, 'GiftClaimed', gift.status, 'CLAIMED', txHash, blockNumber, args.claimer, JSON.stringify(args)]);
      await this.settleTransfer(gift.id, 'claim', txHash, blockNumber);
      await this.notify(gift.sender_user_id, gift.sender_address, 'gift_claimed', 'Your gift was claimed 🎉', `Gift ${gift.public_id} was claimed on-chain.`, { giftId: gift.id, txHash });
      // Club hook: tell the claimer about clubs for this asset.
      const clubs = await q<any>('SELECT id, name FROM clubs WHERE lower(asset_address)=lower($1) AND chain_id=$2', [gift.asset_address, chainId]);
      for (const c of clubs) {
        await this.notify(null, args.claimer, 'club_eligible', `You may qualify for ${c.name}`, 'Your new holdings might unlock a stockholder club. Check your eligibility and activate.', { clubId: c.id, giftId: gift.id });
      }
    } else if (eventName === 'GiftCancelled' && gift) {
      await q("UPDATE gifts SET status='CANCELLED' WHERE id=$1", [gift.id]);
      await q('INSERT INTO gift_events(gift_id, event, from_status, to_status, tx_hash, block_number, detail) VALUES($1,$2,$3,$4,$5,$6,$7)', [gift.id, 'GiftCancelled', gift.status, 'CANCELLED', txHash, blockNumber, JSON.stringify(args)]);
    } else if (eventName === 'GiftExpired' && gift) {
      await q("UPDATE gifts SET status='EXPIRED' WHERE id=$1", [gift.id]);
      await q('INSERT INTO gift_events(gift_id, event, from_status, to_status, tx_hash, block_number, detail) VALUES($1,$2,$3,$4,$5,$6,$7)', [gift.id, 'GiftExpired', gift.status, 'EXPIRED', txHash, blockNumber, JSON.stringify(args)]);
    } else if (eventName === 'GiftRefunded' && gift) {
      await q("UPDATE gifts SET status='REFUNDED', refund_tx_hash=$2 WHERE id=$1", [gift.id, txHash]);
      await q('INSERT INTO gift_events(gift_id, event, from_status, to_status, tx_hash, block_number, detail) VALUES($1,$2,$3,$4,$5,$6,$7)', [gift.id, 'GiftRefunded', gift.status, 'REFUNDED', txHash, blockNumber, JSON.stringify(args)]);
      await this.settleTransfer(gift.id, 'refund', txHash, blockNumber);
      await this.notify(gift.sender_user_id, gift.sender_address, 'gift_refunded', 'Gift refunded', `Gift ${gift.public_id} returned to your wallet on-chain.`, { giftId: gift.id, txHash });
    }
  }

  private async applyCampaignDispatch(chainId: number, campaignAddr: string, args: any, txHash: string, blockNumber: number) {
    const campaign = await one<any>('SELECT * FROM campaigns WHERE chain_id=$1 AND onchain_id=$2', [chainId, args.id]);
    // The gift itself is indexed by the GiftCreated event in the same tx (processed just before this log).
    const gift = await one<any>('SELECT g.* FROM gifts g JOIN deployments d ON lower(g.escrow_address)=lower(d.address) WHERE g.chain_id=$1 AND g.onchain_id=$2 ORDER BY g.created_at DESC LIMIT 1', [chainId, args.giftId]);
    if (gift && campaign) {
      await q('UPDATE gifts SET campaign_id=$2 WHERE id=$1', [gift.id, campaign.id]);
      await q("UPDATE campaign_recipients SET gift_id=$2, status='GIFT_CREATED' WHERE campaign_id=$1 AND lower(address)=lower($3) AND gift_id IS NULL", [campaign.id, gift.id, args.recipient]);
    }
  }

  private async settleTransfer(giftId: string, kind: string, txHash: string, blockNumber: number) {
    await q("UPDATE transfers SET status='SETTLED', tx_hash=COALESCE(tx_hash,$3), block_number=$4, confirmations=GREATEST(confirmations,$5), settled_at=now(), updated_at=now() WHERE gift_id=$1 AND kind=$2 AND status != 'SETTLED'", [giftId, kind, txHash, blockNumber.toString(), config.confirmations]);
  }

  async notify(userId: string | null, address: string | null, kind: string, title: string, body: string, data: any) {
    await q('INSERT INTO notifications(user_id, address, channel, kind, title, body, data) VALUES($1,$2,$3,$4,$5,$6,$7)', [userId, address, 'inapp', kind, title, body, JSON.stringify(data)]);
  }
}

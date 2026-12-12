import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { redis } from '../common/redis';
import { q, one } from '../common/db';
import { config } from '../common/config';
import { IndexerService } from './indexer.service';
import { TransfersService } from './transfers.service';
import { ClubsService } from './clubs.service';
import { audit } from '../common/audit';

const connection = () => ({ url: config.redisUrl });

@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private log = new Logger('Jobs');
  private queues = new Map<string, Queue>();
  private workers: Worker[] = [];
  private timers: NodeJS.Timeout[] = [];

  constructor(private indexer: IndexerService, private transfers: TransfersService, private clubs: ClubsService) {}

  async onModuleInit() {
    const defs: [string, number, () => Promise<any>][] = [
      ['blockchain-sync', Math.max(5000, config.indexerPollMs), () => this.indexer.tick()],
      ['transfer-confirmation', 10000, () => this.transfers.verifyPending().then(n => ({ settled: n }))],
      ['gift-expiration', 30000, () => this.expireGifts()],
      ['refund-processing', 30000, () => this.processRefunds()],
      ['membership-revalidation', 60000, () => this.revalidateMemberships()],
      ['eligibility-refresh', 300000, () => this.refreshEligibility()],
      ['campaign-dispatch', 30000, () => this.prepareCampaignDispatches()],
      ['notification-dispatch', 15000, () => this.dispatchNotifications()],
    ];

    let redisOk = false;
    try {
      const ping = await Promise.race([
        redis.ping(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500)),
      ]);
      if (ping === 'PONG') redisOk = true;
    } catch {
      redisOk = false;
    }

    if (redisOk) {
      for (const [name, every, fn] of defs) {
        const queue = new Queue(name, { connection: connection() });
        this.queues.set(name, queue);
        await queue.add(name, {}, { repeat: { every }, jobId: `${name}-repeat` }).catch(() => {});
        const worker = new Worker(name, async () => {
          try { return await fn(); } catch (e: any) { this.log.warn(`${name}: ${String(e?.message ?? e).slice(0, 160)}`); return { error: String(e?.message ?? e) }; }
        }, { connection: connection(), concurrency: 1 });
        this.workers.push(worker);
      }
      this.log.log(`BullMQ: ${defs.length} queues running`);
    } else {
      this.log.warn('Redis offline — falling back to in-process timers for background tasks');
      for (const [name, every, fn] of defs) {
        const t = setInterval(async () => {
          try { await fn(); } catch (e: any) { this.log.warn(`${name}: ${String(e?.message ?? e).slice(0, 160)}`); }
        }, every);
        this.timers.push(t);
      }
      this.indexer.tick().catch(() => {});
      this.log.log(`Timers: ${defs.length} background jobs running`);
    }
  }

  async onModuleDestroy() {
    for (const t of this.timers) clearInterval(t);
    for (const w of this.workers) await w.close().catch(() => {});
    for (const q of this.queues.values()) await q.close().catch(() => {});
  }

  async stats() {
    const out: any[] = [];
    for (const [name, queue] of this.queues) {
      const counts = await queue.getJobCounts('completed', 'failed', 'active', 'delayed', 'waiting');
      out.push({ name, ...counts });
    }
    return out;
  }

  async runNow(name: string) {
    const queue = this.queues.get(name);
    if (!queue) throw new Error('Unknown queue ' + name);
    await queue.add(name + '-manual', { manual: true });
    return { queued: name };
  }

  /** Mark gifts EXPIRED strictly from their on-chain expiry timestamp; start refund flow. */
  private async expireGifts() {
    const expired = await q<any>("SELECT * FROM gifts WHERE status IN ('FUNDED','SENT') AND expires_at <= now()");
    for (const g of expired) {
      await q("UPDATE gifts SET status='EXPIRED' WHERE id=$1 AND status IN ('FUNDED','SENT')", [g.id]);
      await q('INSERT INTO gift_events(gift_id, event, from_status, to_status, detail) VALUES($1,$2,$3,$4,$5)', [g.id, 'GiftExpiredByTime', g.status, 'EXPIRED', JSON.stringify({ expiresAt: g.expires_at, note: 'derived from on-chain expiresAt; refund requires expire()+refund() txs' })]);
      await this.indexer.notify(g.sender_user_id, g.sender_address, 'gift_expired', 'Gift expired — refund available', `Gift ${g.public_id} expired unclaimed. Process the refund to return the asset to your wallet.`, { giftId: g.id });
    }
    return { expired: expired.length };
  }

  /** Non-custodial: the platform cannot sign refunds. Prepare + notify; any wallet can execute. */
  private async processRefunds() {
    const pending = await q<any>("SELECT * FROM gifts WHERE status IN ('CANCELLED','EXPIRED') AND refund_tx_hash IS NULL");
    for (const g of pending) {
      const existing = await one<any>("SELECT id FROM transfers WHERE gift_id=$1 AND kind='refund' AND status='PREPARED'", [g.id]);
      if (!existing) {
        await q(`INSERT INTO transfers(gift_id, kind, adapter, chain_id, asset_address, from_address, to_address, amount_units, status) VALUES($1,'refund','escrow',$2,$3,$4,$5,$6,'PREPARED')`, [g.id, g.chain_id, g.asset_address, g.escrow_address, g.sender_address, g.amount_units]);
        await this.indexer.notify(g.sender_user_id, g.sender_address, 'refund_ready', 'Refund ready to process', `Open gift ${g.public_id} and click "Process refund" — the asset returns to your wallet via an on-chain transaction.`, { giftId: g.id });
      }
    }
    return { pendingRefunds: pending.length };
  }

  /** Revalidate ACTIVE memberships against live chain balances; flag revocations. */
  private async revalidateMemberships() {
    const active = await q<any>("SELECT m.*, c.onchain_id AS club_onchain_id FROM memberships m JOIN clubs c ON c.id=m.club_id WHERE m.status='ACTIVE' LIMIT 200");
    let flagged = 0;
    for (const m of active) {
      try {
        const status = await this.clubs.membershipStatus(m.club_id, m.address);
        await q('UPDATE memberships SET last_balance_units=$2, updated_at=now() WHERE id=$1', [m.id, status.balanceUnits]);
        if (!status.eligible || !status.active) {
          flagged++;
          const club = await one<any>('SELECT name, admin_address FROM clubs WHERE id=$1', [m.club_id]);
          await this.indexer.notify(null, club.admin_address, 'membership_revoke_needed', `Membership below threshold in ${club.name}`, `${m.address} no longer holds enough tokens. Anyone can submit the on-chain revoke.`, { clubId: m.club_id, member: m.address, balance: status.balanceUnits });
        }
      } catch { /* chain read failed; retry next cycle */ }
    }
    return { checked: active.length, flagged };
  }

  private async refreshEligibility() {
    const open = await q<any>("SELECT * FROM gifts WHERE status IN ('FUNDED','SENT') AND recipient_address IS NOT NULL AND expires_at > now() LIMIT 100");
    let refreshed = 0;
    for (const g of open) {
      // Re-check policy/asset status so a paused or delisted asset blocks claims.
      const asset = await one<any>('SELECT status, giftable FROM assets WHERE id=$1', [g.asset_id]);
      if (asset && (asset.status !== 'active' || !asset.giftable)) {
        await this.indexer.notify(g.sender_user_id, g.sender_address, 'gift_asset_issue', 'Gifted asset status changed', `Asset for gift ${g.public_id} is no longer active/giftable. Consider cancelling for a refund.`, { giftId: g.id });
        refreshed++;
      }
    }
    return { refreshed };
  }

  private async prepareCampaignDispatches() {
    const camps = await q<any>("SELECT c.* FROM campaigns c WHERE c.status IN ('READY','LAUNCHED') AND c.onchain_id IS NOT NULL");
    let prepared = 0;
    for (const c of camps) {
      const pending = await q<any>("SELECT * FROM campaign_recipients WHERE campaign_id=$1 AND status='PENDING' AND address IS NOT NULL AND gift_id IS NULL LIMIT 20", [c.id]);
      for (const r of pending) {
        const owner = await one<any>('SELECT o.owner_user_id FROM organizations o WHERE o.id=$1', [c.organization_id]);
        await this.indexer.notify(owner?.owner_user_id ?? null, null, 'campaign_dispatch_ready', `Campaign "${c.name}": recipient ready`, `Dispatch a gift to ${r.address}. Open the campaign and sign the dispatch transaction.`, { campaignId: c.id, recipientId: r.id });
        prepared++;
      }
    }
    return { prepared };
  }

  private async dispatchNotifications() {
    const rows = await q<any>("UPDATE notifications SET sent_at=now() WHERE sent_at IS NULL AND channel='inapp' RETURNING id");
    return { dispatched: rows.length };
  }
}

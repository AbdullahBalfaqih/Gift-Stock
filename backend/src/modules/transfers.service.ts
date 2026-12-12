import { Injectable, Logger } from '@nestjs/common';
import { q, one } from '../common/db';
import { clientFor } from '../common/chain';
import { config } from '../common/config';
import { IndexerService } from './indexer.service';

@Injectable()
export class TransfersService {
  private log = new Logger('Transfers');
  constructor(private indexer: IndexerService) {}

  async record(opts: {
    giftId?: string; kind: 'fund' | 'claim' | 'refund' | 'direct'; adapter: 'escrow' | 'direct';
    chainId: number; assetAddress: string; from: string; to: string; amountUnits: string;
    txHash: string; idempotencyKey?: string;
  }) {
    const existing = await one<any>('SELECT * FROM transfers WHERE tx_hash=$1 AND kind=$2', [opts.txHash, opts.kind]);
    if (existing) return existing;
    const rows = await q<any>(
      `INSERT INTO transfers(gift_id, kind, adapter, chain_id, asset_address, from_address, to_address, amount_units, status, tx_hash, idempotency_key)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,'SUBMITTED',$9,$10) RETURNING *`,
      [opts.giftId ?? null, opts.kind, opts.adapter, opts.chainId, opts.assetAddress, opts.from, opts.to, opts.amountUnits, opts.txHash, opts.idempotencyKey ?? null],
    );
    await q('INSERT INTO transfer_attempts(transfer_id, tx_hash, status, detail) VALUES($1,$2,$3,$4)', [rows[0].id, opts.txHash, 'SUBMITTED', '{}']);
    return rows[0];
  }

  /** Verify submitted transfers against real receipts; settle only with proof. */
  async verifyPending(): Promise<number> {
    const pending = await q<any>("SELECT * FROM transfers WHERE status IN ('SUBMITTED','CONFIRMING') ORDER BY created_at ASC LIMIT 50");
    let settled = 0;
    for (const t of pending) {
      try {
        const client = clientFor(t.chain_id);
        const receipt = await client.getTransactionReceipt({ hash: t.tx_hash as `0x${string}` }).catch(() => null);
        if (!receipt) {
          const ageMin = (Date.now() - new Date(t.created_at).getTime()) / 60000;
          if (ageMin > 60) await this.fail(t, 'TX_NOT_FOUND_AFTER_60MIN');
          continue;
        }
        if (receipt.status === 'reverted') { await this.fail(t, 'TX_REVERTED'); continue; }
        const head = await client.getBlockNumber();
        const conf = Number(head - receipt.blockNumber + 1n);
        if (conf < config.confirmations) {
          await q("UPDATE transfers SET status='CONFIRMING', confirmations=$2, block_number=$3, updated_at=now() WHERE id=$1", [t.id, conf, receipt.blockNumber.toString()]);
          continue;
        }
        // Process all logs in the receipt through the indexer (idempotent).
        await this.indexer.processReceipt(t.chain_id, t.tx_hash);
        await q("UPDATE transfers SET status='SETTLED', confirmations=$2, block_number=$3, settled_at=now(), updated_at=now() WHERE id=$1", [t.id, conf, receipt.blockNumber.toString()]);
        await q('INSERT INTO transfer_attempts(transfer_id, tx_hash, status, detail) VALUES($1,$2,$3,$4)', [t.id, t.tx_hash, 'SETTLED', JSON.stringify({ confirmations: conf, block: receipt.blockNumber.toString() })]);
        settled++;
      } catch (e: any) {
        this.log.warn(`verify ${t.tx_hash}: ${e?.message}`);
      }
    }
    return settled;
  }

  private async fail(t: any, reason: string) {
    await q("UPDATE transfers SET status='FAILED', failure_reason=$2, updated_at=now() WHERE id=$1", [t.id, reason]);
    await q('INSERT INTO transfer_attempts(transfer_id, tx_hash, status, detail) VALUES($1,$2,$3,$4)', [t.id, t.tx_hash, 'FAILED', JSON.stringify({ reason })]);
    if (t.gift_id) {
      await q("UPDATE gifts SET status='FAILED', failure_reason=$2 WHERE id=$1 AND status IN ('DRAFT','FUNDING','CLAIMING')", [t.gift_id, reason]);
      await q('INSERT INTO gift_events(gift_id, event, to_status, tx_hash, detail) VALUES($1,$2,$3,$4,$5)', [t.gift_id, 'TransferFailed', 'FAILED', t.tx_hash, JSON.stringify({ reason })]);
    }
  }
}

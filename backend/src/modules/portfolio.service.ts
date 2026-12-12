import { Injectable, Logger } from '@nestjs/common';
import { formatUnits, type Address } from 'viem';
import { q, one } from '../common/db';
import { clientFor, ERC20_ABI } from '../common/chain';
import { config } from '../common/config';
import { audit } from '../common/audit';
import type { SessionUser } from '../common/auth';

function tickerOf(symbol: string) {
  return symbol.replace(/^(sg|t)/i, '').toUpperCase();
}

@Injectable()
export class PortfolioService {
  private log = new Logger('Portfolio');

  /**
   * Resolve the wallet row bound to this user. A brand-new visitor has no wallet
   * yet (only the SIWE-created user), so we bind one here — that is the moment a
   * first-time visitor gets linked to the database.
   */
  private async resolveWallet(user: SessionUser) {
    let wallet = await one<any>(
      'SELECT * FROM wallets WHERE user_id=$1 ORDER BY created_at ASC LIMIT 1',
      [user.id],
    );
    if (!wallet) {
      wallet = await one<any>(
        `INSERT INTO wallets(user_id, address, chain_id)
         VALUES($1,$2,$3) RETURNING *`,
        [user.id, user.address, config.settlementChainId],
      );
      await audit(user.id, user.address, 'wallet_bound', 'wallets', wallet.id, { address: user.address, firstVisit: true });
    }
    await q('UPDATE wallets SET last_seen_at=now() WHERE id=$1', [wallet.id]);
    return wallet;
  }

  /** Read the real on-chain balance for one asset and cache it in holdings. */
  async syncHoldingForAsset(user: SessionUser, asset: any, source = 'onchain_sync') {
    const wallet = await this.resolveWallet(user);
    const address = wallet.address as Address;
    let units = '0';
    let block: bigint | null = null;
    try {
      const client = clientFor(asset.chain_id);
      const raw = await client.readContract({
        address: asset.address as Address,
        abi: ERC20_ABI,
        functionName: 'balanceOf',
        args: [address],
      }) as bigint;
      units = formatUnits(raw, asset.decimals);
      block = await client.getBlockNumber().catch(() => null);
    } catch (e: any) {
      this.log.warn(`balance ${asset.symbol}: ${e?.message}`);
    }
    await q(
      `INSERT INTO holdings(user_id, wallet_id, address, asset_id, chain_id, asset_address, symbol, units, source, block_number, last_synced_at, updated_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now(),now())
       ON CONFLICT (user_id, chain_id, (lower(asset_address))) DO UPDATE SET
         units=EXCLUDED.units, address=EXCLUDED.address, wallet_id=EXCLUDED.wallet_id,
         source=EXCLUDED.source, block_number=EXCLUDED.block_number,
         last_synced_at=now(), updated_at=now()`,
      [user.id, wallet.id, wallet.address, asset.id, asset.chain_id, asset.address, asset.symbol, units, source, block],
    );
    return wallet;
  }

  /** Full portfolio sync: reads every giftable asset on the settlement chain. */
  async sync(user: SessionUser) {
    const wallet = await this.resolveWallet(user);
    const assets = await q<any>(
      `SELECT * FROM assets WHERE giftable=true AND status='active' AND chain_id=$1 ORDER BY symbol`,
      [config.settlementChainId],
    );
    for (const a of assets) {
      await this.syncHoldingForAsset(user, a, 'onchain_sync');
    }
    return this.read(user.id, wallet.address);
  }

  /** Read the stored (synced) portfolio without touching the chain. */
  async get(user: SessionUser) {
    const wallet = await this.resolveWallet(user);
    return this.read(user.id, wallet.address);
  }

  private async read(userId: string, address: string) {
    const rows = await q<any>(
      `SELECT h.*, a.name, a.icon_url, a.decimals, a.nav_price, a.provider_id, a.chain_id AS asset_chain_id
       FROM holdings h JOIN assets a ON a.id=h.asset_id
       WHERE h.user_id=$1 AND h.chain_id=$2 AND h.units > 0
       ORDER BY (h.units * COALESCE(a.nav_price,0)) DESC, h.symbol ASC`,
      [userId, config.settlementChainId],
    );
    const holdings = rows.map((h) => {
      const units = Number(h.units);
      const priceUsd = h.nav_price != null ? Number(h.nav_price) : null;
      return {
        assetId: h.asset_id,
        symbol: h.symbol,
        ticker: tickerOf(h.symbol),
        name: h.name,
        iconUrl: h.icon_url,
        contractAddress: h.asset_address,
        chainId: h.chain_id,
        decimals: h.decimals,
        units,
        priceUsd,
        valueUsd: priceUsd != null ? +(units * priceUsd).toFixed(2) : null,
        source: h.source,
        lastSyncedAt: h.last_synced_at,
        providerId: h.provider_id,
      };
    });
    const totalValueUsd = +holdings.reduce((s, h) => s + (h.valueUsd ?? 0), 0).toFixed(2);
    const totalUnits = +holdings.reduce((s, h) => s + h.units, 0).toFixed(4);
    return { address, chainId: config.settlementChainId, holdings, totalValueUsd, totalUnits };
  }
}

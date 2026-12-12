import { Injectable, Logger, BadRequestException, NotFoundException, ForbiddenException } from '@nestjs/common';
import { formatUnits, parseEther, parseUnits, type Address, type Hex } from 'viem';
import { appendDataSuffix } from '@stockgifts/builder-attribution';
import { q, one } from '../common/db';
import { catalog, clientFor, encodeCall, settlementWallet, ERC20_ABI } from '../common/chain';
import { config, PROVIDER_DISCLOSURE } from '../common/config';
import { audit } from '../common/audit';
import type { SessionUser } from '../common/auth';
import { PortfolioService } from './portfolio.service';

// Chainlink total-return feeds on Base mainnet (8 decimals), per BaseHub docs.
const FEEDS: Record<string, Address> = {
  AAPLc: '0x787f13dEa48Db0897CbCDD985de77809D837F988',
  AMZNc: '0x06A8E4b3aBB3B7543d8396FB2B763d22820cB295',
  GOOGLc: '0x5bF49E0ffA937CE2FfF033c739aD7C634c4D34F2',
  METAc: '0x6526aE6797A76123638b863AeE4dD27Ba4E4b27D',
  MSFTc: '0xeB10A6c9aa7E537aEd766C08c35Dae35B321b18c',
  MSTRc: '0xB3cE282CD188b35DA0E38D8Bc7d58e33173D202a',
  NVDAc: '0x04689a41629776563E6822F76f2e57D148d28513',
  SNDKc: '0x388b0dC46C0Fb05A74BeE0994fa5b02c6Fcca2eA',
  SPCXc: '0x6A634B235903C4ad6376892180d6fF8612e3Fa68',
  TSLAc: '0xFaf869185383a24F8cb00e27BdA6b63B9905DCb4',
};
const FEED_ABI = [{ type: 'function', name: 'latestRoundData', stateMutability: 'view', inputs: [], outputs: [{ name: 'roundId', type: 'uint80' }, { name: 'answer', type: 'int256' }, { name: 'startedAt', type: 'uint256' }, { name: 'updatedAt', type: 'uint256' }, { name: 'answeredInRound', type: 'uint80' }] }] as const;

@Injectable()
export class AssetsService {
  private log = new Logger('Assets');

  constructor(private portfolio: PortfolioService) {}

  async providers() {
    await this.ensureProviders();
    return q('SELECT * FROM asset_providers ORDER BY id');
  }

  private async ensureProviders() {
    await q(`INSERT INTO asset_providers(id, name, kind, chain_id, api_url, policy_registry, disclosure) VALUES
      ('coinbase-b20','Coinbase Tokenized Stocks (B20)','regulated_b20',8453,$1,'0x8453000000000000000000000000000000000002',$2),
      ('stockgifts-test','StockGifts Test Issuer','test_issuer',$3,NULL,NULL,$4)
      ON CONFLICT (id) DO NOTHING`,
      [config.coinbaseApi, PROVIDER_DISCLOSURE['coinbase-b20'], config.settlementChainId, PROVIDER_DISCLOSURE['stockgifts-test']]);
  }

  /** Sync the REAL Coinbase B20 catalog (paginated). Read-only; never marks them giftable on testnet. */
  async syncCatalog(actorId?: string) {
    await this.ensureProviders();
    let pageToken: string | undefined;
    let count = 0;
    do {
      const url = new URL(config.coinbaseApi);
      url.searchParams.set('page_size', '500');
      if (pageToken) url.searchParams.set('page_token', pageToken);
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new BadRequestException(`Coinbase API ${res.status}`);
      const j: any = await res.json();
      for (const t of j.tokens ?? []) {
        await q(
          `INSERT INTO assets(provider_id, chain_id, address, symbol, name, decimals, isin, icon_url, description, multiplier, nav_price, nav_updated_at, total_supply, transferable, escrowable, kyc_required, policy_restricted, giftable, status, synced_at)
           VALUES('coinbase-b20',8453,$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,true,true,true,true,false,'active',now())
           ON CONFLICT (chain_id, lower(address)) DO UPDATE SET
             symbol=EXCLUDED.symbol, name=EXCLUDED.name, multiplier=EXCLUDED.multiplier, nav_price=EXCLUDED.nav_price,
             nav_updated_at=EXCLUDED.nav_updated_at, total_supply=EXCLUDED.total_supply, icon_url=EXCLUDED.icon_url, synced_at=now()`,
          [t.contract_address, t.symbol, t.name, t.decimals ?? 8, t.isin ?? null, t.icon_url ?? null, (t.description ?? '').slice(0, 2000),
           t.multiplier ?? 1, t.nav_price ?? null, t.nav_price_updated_at ?? null, t.total_supply ?? null],
        );
        count++;
      }
      pageToken = j.next_page_token;
    } while (pageToken);
    await audit(actorId ?? null, null, 'catalog_sync', 'assets', null, { count, source: config.coinbaseApi });
    return { synced: count, chainId: 8453, source: 'Coinbase Tokenized Stocks API (live)' };
  }

  async list(filter?: { provider?: string; giftable?: boolean; chainId?: number; search?: string }) {
    await this.ensureProviders();
    const where: string[] = []; const params: any[] = [];
    if (filter?.provider) { params.push(filter.provider); where.push(`a.provider_id=$${params.length}`); }
    if (filter?.giftable !== undefined) { params.push(filter.giftable); where.push(`a.giftable=$${params.length}`); }
    if (filter?.chainId) { params.push(filter.chainId); where.push(`a.chain_id=$${params.length}`); }
    if (filter?.search) { params.push(`%${filter.search}%`); where.push(`(a.symbol ILIKE $${params.length} OR a.name ILIKE $${params.length})`); }
    const sql = `SELECT a.*, p.name AS provider_name, p.kind AS provider_kind FROM assets a JOIN asset_providers p ON p.id=a.provider_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY a.giftable DESC, a.nav_price DESC NULLS LAST, a.symbol ASC LIMIT 500`;
    return q(sql, params);
  }

  async get(id: string) {
    const a = await one<any>('SELECT a.*, p.name AS provider_name, p.kind AS provider_kind, p.disclosure AS provider_disclosure FROM assets a JOIN asset_providers p ON p.id=a.provider_id WHERE a.id=$1', [id]);
    if (!a) throw new NotFoundException('Asset not found');
    return a;
  }

  /** Live quote: Chainlink total-return feed on mainnet for B20; test assets have no real market price. */
  async quote(id: string) {
    const a = await this.get(id);
    if (a.provider_id === 'coinbase-b20') {
      const feed = FEEDS[a.symbol];
      if (feed) {
        try {
          const r = await catalog().readContract({ address: feed, abi: FEED_ABI, functionName: 'latestRoundData' }) as unknown as any[];
          const price = Number(formatUnits(r[1], 8));
          const updatedAt = Number(r[3]);
          const stale = Date.now() / 1000 - updatedAt > 36 * 3600; // 24/5 feed + weekend carry
          return { assetId: id, symbol: a.symbol, priceUsd: price, source: 'Chainlink total-return feed (Base mainnet)', feed, updatedAt, stale, multiplier: Number(a.multiplier ?? 1), real: true };
        } catch (e: any) { this.log.warn(`feed ${a.symbol}: ${e?.message}`); }
      }
      if (a.nav_price) return { assetId: id, symbol: a.symbol, priceUsd: Number(a.nav_price), source: 'Coinbase API nav_price (cached)', updatedAt: a.nav_updated_at, stale: false, multiplier: Number(a.multiplier ?? 1), real: true };
      return { assetId: id, symbol: a.symbol, priceUsd: null, source: 'no feed available', real: true };
    }
    return { assetId: id, symbol: a.symbol, priceUsd: null, source: 'TEST asset — no real market price', real: false };
  }

  /** Live balance read from the asset's own chain. Never from Postgres. */
  async balance(id: string, address: string) {
    const a = await this.get(id);
    const client = clientFor(a.chain_id);
    const raw = await client.readContract({ address: a.address as Address, abi: ERC20_ABI, functionName: 'balanceOf', args: [address as Address] }) as bigint;
    let multiplier = 1;
    if (a.provider_id === 'stockgifts-test' || a.provider_id === 'coinbase-b20') {
      try {
        const m = await client.readContract({ address: a.address as Address, abi: [{ type: 'function', name: 'uiMultiplier', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] }] as const, functionName: 'uiMultiplier' }) as bigint;
        multiplier = Number(m) / 1e18;
      } catch { /* older tokens: multiplier 1 */ }
    }
    const units = Number(formatUnits(raw, a.decimals));
    return { assetId: id, address, chainId: a.chain_id, balanceUnits: units.toString(), raw: raw.toString(), decimals: a.decimals, multiplier, shareEquivalent: (units * multiplier).toString(), source: 'live on-chain read' };
  }

  /** TESTNET faucet: the relayer (deployer/owner) mints demo share-units to the caller
   *  and tops up a little gas so the caller can complete an on-chain gift themselves. */
  async faucet(id: string, user: SessionUser, dto: { address?: string; amountUnits?: string }) {
    const a = await this.get(id);
    if (a.provider_id !== 'stockgifts-test') throw new BadRequestException('Faucet is only available for TEST issuer assets');
    if (a.chain_id !== config.settlementChainId) throw new BadRequestException('Asset is not on the active settlement chain');
    const to = (dto.address || user.address) as Address;
    if (to.toLowerCase() !== user.address.toLowerCase()) throw new ForbiddenException('You can only mint share-units to your own wallet');
    const amountUnits = String(dto.amountUnits ?? '1');
    const amount = parseUnits(amountUnits, a.decimals);
    if (amount <= 0n) throw new BadRequestException('Amount must be greater than zero');

    const wallet = settlementWallet() as any;
    if (!wallet?.account) throw new BadRequestException('Faucet relayer key is not configured');
    const pub = clientFor(a.chain_id);

    const mintHash = await wallet.sendTransaction({
      account: wallet.account,
      chain: wallet.chain,
      to: a.address as Address,
      // ERC-8021 Builder Code attribution on the relayer's contract call.
      data: appendDataSuffix(encodeCall('TestStockToken', 'mint', [to, amount])),
    }) as Hex;
    const receipt = await pub.waitForTransactionReceipt({ hash: mintHash, timeout: 120_000 });
    if (receipt.status !== 'success') throw new BadRequestException('Mint transaction reverted on-chain');

    // Best-effort gas top-up so the caller can approve + fund the escrow gift themselves.
    let gasTxHash: Hex | null = null;
    try {
      const target = parseEther('0.00001');
      const bal = await pub.getBalance({ address: to });
      if (bal < target) {
        gasTxHash = await wallet.sendTransaction({ account: wallet.account, chain: wallet.chain, to, value: target - bal }) as Hex;
      }
    } catch { /* gas top-up is best-effort */ }

    // Cache the freshly minted holding against the caller's wallet (real chain read).
    await this.portfolio.syncHoldingForAsset(user, a, 'faucet');

    return { txHash: mintHash, gasTxHash, assetId: id, symbol: a.symbol, amountUnits };
  }

  /** Register a deployed TEST token as a giftable asset after verifying it on-chain. */
  async registerTestAsset(actorId: string, address: string, chainId: number) {
    await this.ensureProviders();
    const client = clientFor(chainId);
    const code = await client.getCode({ address: address as Address });
    if (!code || code === '0x') throw new BadRequestException('No contract at address on chain ' + chainId);
    const [symbol, name, decimals] = await Promise.all([
      client.readContract({ address: address as Address, abi: ERC20_ABI, functionName: 'symbol' }) as Promise<string>,
      client.readContract({ address: address as Address, abi: [{ type: 'function', name: 'name', stateMutability: 'view', inputs: [], outputs: [{ type: 'string' }] }] as const, functionName: 'name' }) as Promise<string>,
      client.readContract({ address: address as Address, abi: ERC20_ABI, functionName: 'decimals' }) as Promise<number>,
    ]);
    const rows = await q<any>(
      `INSERT INTO assets(provider_id, chain_id, address, symbol, name, decimals, transferable, escrowable, giftable, kyc_required, policy_restricted, status, description)
       VALUES('stockgifts-test',$1,$2,$3,$4,$5,true,true,true,false,false,'active',$6)
       ON CONFLICT (chain_id, lower(address)) DO UPDATE SET symbol=EXCLUDED.symbol, name=EXCLUDED.name, giftable=true RETURNING *`,
      [chainId, address, symbol, name, decimals, 'TEST token issued by StockGifts test issuer for demo mechanics. Not a security, no economic value.'],
    );
    await audit(actorId, null, 'test_asset_registered', 'assets', rows[0].id, { address, chainId, symbol });
    return rows[0];
  }
}

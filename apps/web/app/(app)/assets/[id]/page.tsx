'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, fmtUsd, fmtNum, shortAddr } from '@/lib/api';
import { Card, Badge, AssetBadge, Notice, Spinner } from '@/components/ui';
import { useWallet } from '@/lib/wallet';

export default function AssetDetail() {
  const { id } = useParams();
  const { address } = useWallet();
  const [asset, setAsset] = useState<any>(null);
  const [quote, setQuote] = useState<any>(null);
  const [bal, setBal] = useState<any>(null);

  useEffect(() => {
    api.get(`/assets/${id}`).then(setAsset).catch(() => {});
    api.get(`/assets/${id}/quote`).then(setQuote).catch(() => {});
  }, [id]);
  useEffect(() => {
    if (address) api.get(`/assets/${id}/balance/${address}`).then(setBal).catch(() => {});
  }, [id, address]);

  if (!asset) return <Card><Spinner /></Card>;
  const real = asset.provider_id === 'coinbase-b20';

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <Link href="/assets" className="muted small">← Back to catalog</Link>
      <Card style={{ marginTop: 12 }}>
        <div className="row between wrap">
          <div className="row"><div className="asset-icon" style={{ width: 56, height: 56, fontSize: 18 }}>{asset.symbol.replace(/c$/, '').slice(0, 3)}</div>
            <div><h1 style={{ fontSize: 26 }}>{asset.symbol}</h1><div className="muted">{asset.name}</div></div></div>
          <AssetBadge asset={asset} />
        </div>
        <div className="grid cols-3" style={{ marginTop: 22 }}>
          <div className="stat"><div className="num" style={{ fontSize: 24 }}>{quote?.priceUsd ? fmtUsd(quote.priceUsd) : (real ? '—' : 'TEST')}</div><div className="lbl">{real ? 'Live NAV / token' : 'No real market price'}</div></div>
          <div className="stat"><div className="num" style={{ fontSize: 24 }}>{fmtNum(asset.multiplier ?? 1, 4)}</div><div className="lbl">Share multiplier</div></div>
          <div className="stat"><div className="num" style={{ fontSize: 24 }}>{bal ? fmtNum(bal.balanceUnits, 4) : '—'}</div><div className="lbl">Your balance{bal ? ` (${fmtNum(bal.shareEquivalent, 4)} share-eq)` : ''}</div></div>
        </div>
        {quote && <div className="tiny muted" style={{ marginTop: 12 }}>Price source: {quote.source}{quote.stale ? ' · ⚠ stale (market closed)' : ''}</div>}
      </Card>

      <Card>
        <h2>Transfer rules</h2>
        <table className="table">
          <tbody>
            <tr><td>Transferable</td><td>{asset.transferable ? '✅ Yes' : '❌ No'}</td></tr>
            <tr><td>Escrowable</td><td>{asset.escrowable ? '✅ Yes' : '❌ No'}</td></tr>
            <tr><td>Giftable on settlement chain</td><td>{asset.giftable ? '✅ Yes' : '❌ Not in this demo'}</td></tr>
            <tr><td>KYC required (mint/redeem)</td><td>{asset.kyc_required ? 'Yes' : 'No'}</td></tr>
            <tr><td>Policy-gated</td><td>{asset.policy_restricted ? 'Yes (allow/blocklists may apply)' : 'No'}</td></tr>
            {asset.isin && <tr><td>ISIN</td><td className="mono">{asset.isin}</td></tr>}
            <tr><td>Contract</td><td className="mono">{shortAddr(asset.address)} · chain {asset.chain_id}</td></tr>
          </tbody>
        </table>
      </Card>

      <Card>
        <h2>Provider disclosure</h2>
        <Notice kind={real ? 'info' : 'warn'}>{asset.provider_disclosure}</Notice>
        {asset.giftable
          ? <Link href={`/gifts/new?asset=${asset.id}`} className="btn blue" style={{ marginTop: 18 }}>🎁 Gift {asset.symbol}</Link>
          : <div className="notice info" style={{ marginTop: 18 }}>This is a real mainnet asset shown read-only. To gift it, StockGifts escrow must be deployed on Base mainnet and you must hold the token. The demo uses TEST assets for transfers.</div>}
      </Card>
    </div>
  );
}

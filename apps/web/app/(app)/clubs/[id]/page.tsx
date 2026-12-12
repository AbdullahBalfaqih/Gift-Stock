'use client';
import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, shortAddr, fmtNum } from '@/lib/api';
import { Card, Status, Notice, Spinner, Badge, Field, Empty } from '@/components/ui';
import { useWallet } from '@/lib/wallet';

export default function ClubDetail() {
  const { id } = useParams();
  const { user, address, sendTx } = useWallet();
  const [data, setData] = useState<any>(null);
  const [status, setStatus] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [tierName, setTierName] = useState(''); const [tierMin, setTierMin] = useState('10');
  const [benefitName, setBenefitName] = useState(''); const [benefitTier, setBenefitTier] = useState('1');

  const load = useCallback(() => {
    api.get(`/clubs/${id}`).then(setData).catch(() => {});
    if (address) api.get(`/clubs/${id}/membership/${address}`).then(setStatus).catch(() => {});
  }, [id, address]);
  useEffect(() => { load(); const t = setInterval(load, 6000); return () => clearInterval(t); }, [load]);

  if (!data) return <Card><Spinner /></Card>;
  const { club, tiers, benefits, members } = data;
  const isAdmin = user && club.admin_address?.toLowerCase() === address?.toLowerCase();

  const act = async (kind: string, getPrep: () => Promise<any>, submitPath: string, body: any = {}) => {
    setErr(null); setBusy(kind);
    try {
      const prep = await getPrep();
      const hash = await sendTx(prep.tx);
      await api.post(submitPath, { ...body, txHash: hash });
      setTimeout(load, 1000);
    } catch (e: any) { setErr(e?.message || 'Failed'); }
    finally { setBusy(''); }
  };

  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <Link href="/clubs" className="muted small">← All clubs</Link>
      <Card style={{ marginTop: 12 }}>
        <div className="row between wrap">
          <div><h1 style={{ fontSize: 26 }}>{club.name}</h1><div className="muted">{club.description || 'A stockholder club.'}</div></div>
          <div className="stack" style={{ alignItems: 'flex-end' }}><Badge kind="blue">{club.symbol}</Badge><Status s={club.status} /></div>
        </div>
        <div className="tiny muted" style={{ marginTop: 12 }}>Admin {shortAddr(club.admin_address)} · gating token {shortAddr(club.asset_address)}</div>
      </Card>

      {user && status && (
        <Card>
          <h2>Your membership</h2>
          <div className="grid cols-3" style={{ marginBottom: 16 }}>
            <div className="stat"><div className="num" style={{ fontSize: 22 }}>{fmtNum(status.balanceUnits, 4)}</div><div className="lbl">Your {club.symbol} (live)</div></div>
            <div className="stat"><div className="num" style={{ fontSize: 22 }}>{status.eligible ? '✅' : '❌'}</div><div className="lbl">Eligible{status.eligible ? ` · tier #${status.qualifyingTierOnchainId}` : ''}</div></div>
            <div className="stat"><div className="num" style={{ fontSize: 22 }}>{status.active ? 'ACTIVE' : '—'}</div><div className="lbl">Membership</div></div>
          </div>
          <div className="tiny muted" style={{ marginBottom: 12 }}>Source: {status.source}</div>
          {status.eligible && !status.active && (
            <button className="btn green" disabled={!!busy} onClick={() => act('activate', () => api.post(`/clubs/${id}/activate/prepare`), `/clubs/${id}/activate`)}>{busy === 'activate' ? <Spinner /> : 'Activate membership'}</button>
          )}
          {status.active && status.eligible && <Notice kind="success">You're an active member in good standing. If your balance drops below your tier, the membership can be revoked on-chain.</Notice>}
          {status.active && !status.eligible && <Notice kind="warn">Your balance fell below your tier. Your membership is still active on-chain but can now be revoked by the club admin.</Notice>}
          {!status.active && !status.eligible && <Notice kind="warn">Your live balance is below every tier threshold. Hold more {club.symbol} to qualify.</Notice>}
        </Card>
      )}

      <div className="grid cols-2">
        <Card>
          <h2>Tiers</h2>
          {tiers.length === 0 ? <Empty>No tiers yet.</Empty> : (
            <table className="table"><thead><tr><th>#</th><th>Tier</th><th>Min holdings</th></tr></thead>
              <tbody>{tiers.map((t: any) => <tr key={t.id}><td>{t.onchain_id}</td><td><strong>{t.name}</strong></td><td>{fmtNum(t.min_balance_units, 4)} {club.symbol}</td></tr>)}</tbody></table>
          )}
        </Card>
        <Card>
          <h2>Benefits</h2>
          {benefits.length === 0 ? <Empty>No benefits yet.</Empty> : (
            <div className="stack">{benefits.map((b: any) => <div key={b.id} className="row"><span>🎟️</span><div><strong>{b.name}</strong><div className="tiny muted">{b.tier_name ? `Tier: ${b.tier_name}` : `Tier #${b.tier_onchain_id ?? '?'}`}</div></div></div>)}</div>
          )}
        </Card>
      </div>

      <Card>
        <h2>Members</h2>
        {members.length === 0 ? <Empty>No members yet.</Empty> : (
          <table className="table"><thead><tr><th>Address</th><th>Status</th><th>Balance (indexed)</th>{isAdmin && <th></th>}</tr></thead>
            <tbody>{members.map((m: any) => (
              <tr key={m.address}><td className="mono">{shortAddr(m.address)}</td><td><Status s={m.status} /></td><td>{m.last_balance_units ? fmtNum(m.last_balance_units, 4) : '—'}</td>
                {isAdmin && <td>{m.status === 'ACTIVE' && <button className="btn sm red" disabled={!!busy} onClick={() => act('revoke', () => api.post(`/clubs/${id}/revoke/prepare`, { member: m.address }), `/clubs/${id}/revoke`)}>Revoke</button>}</td>}</tr>
            ))}</tbody></table>
        )}
      </Card>

      {isAdmin && (
        <Card>
          <h2>Admin: manage club</h2>
          {err && <Notice kind="error">{err}</Notice>}
          <div className="grid cols-2">
            <div>
              <h3 style={{ marginBottom: 10 }}>Add tier</h3>
              <Field label="Tier name"><input value={tierName} onChange={e => setTierName(e.target.value)} placeholder="Whale" /></Field>
              <Field label="Min holdings"><input type="number" value={tierMin} onChange={e => setTierMin(e.target.value)} /></Field>
              <button className="btn blue sm" disabled={!tierName || !!busy} onClick={() => act('tier', () => api.post(`/clubs/${id}/tiers/prepare`, { name: tierName, minBalanceUnits: tierMin }), `/clubs/${id}/tiers`)}>{busy === 'tier' ? <Spinner /> : 'Add tier'}</button>
            </div>
            <div>
              <h3 style={{ marginBottom: 10 }}>Add benefit</h3>
              <Field label="Benefit name"><input value={benefitName} onChange={e => setBenefitName(e.target.value)} placeholder="Voting rights" /></Field>
              <Field label="For tier #"><input type="number" value={benefitTier} onChange={e => setBenefitTier(e.target.value)} /></Field>
              <button className="btn blue sm" disabled={!benefitName || !!busy} onClick={() => act('benefit', () => api.post(`/clubs/${id}/benefits/prepare`, { tierOnchainId: Number(benefitTier), name: benefitName }), `/clubs/${id}/benefits`)}>{busy === 'benefit' ? <Spinner /> : 'Add benefit'}</button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

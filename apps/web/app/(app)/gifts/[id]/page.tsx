'use client';
import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, shortAddr, fmtNum, timeAgo } from '@/lib/api';
import { Card, Status, Notice, Spinner, Badge, Empty } from '@/components/ui';
import { useWallet, explorerTx, explorerAddress, SETTLEMENT_CHAIN_NAME } from '@/lib/wallet';

const DESIGN_BG: any = { classic: 'linear-gradient(135deg,#1857c9,#4aa3ff)', confetti: 'linear-gradient(135deg,#e0529c,#f7a8c4)', blue: 'linear-gradient(135deg,#0a1f44,#2f7fe0)', gold: 'linear-gradient(135deg,#b8860b,#f5d76e)' };

export default function GiftDetail() {
  const { id } = useParams();
  const { user, address, sendTx } = useWallet();
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [sendTo, setSendTo] = useState('');

  const load = useCallback(() => { api.get(`/gifts/${id}`).then(setData).catch(() => {}); }, [id]);
  useEffect(() => { load(); const t = setInterval(load, 4000); return () => clearInterval(t); }, [load]);

  if (!data) return <Card><Spinner /></Card>;
  const g = data.gift;
  const isSender = user && g.sender_address?.toLowerCase() === address?.toLowerCase();
  const isRecipient = user && g.recipient_address && g.recipient_address.toLowerCase() === address?.toLowerCase();
  const canClaim = isRecipient && ['FUNDED', 'SENT'].includes(g.status);

  const runAction = async (action: string) => {
    setErr(null); setBusy(action);
    try {
      const prep = await api.post(`/gifts/${g.id}/${action}/prepare`);
      // Backend may require an expire() tx first when the chain still shows Funded past expiry.
      if (prep.expireTx) {
        const eh = await sendTx(prep.expireTx);
        await api.post(`/gifts/${g.id}/expire`, { txHash: eh });
      }
      const hash = await sendTx(prep.tx);
      await api.post(`/gifts/${g.id}/${action}`, { txHash: hash });
      setTimeout(load, 1000);
    } catch (e: any) { setErr(e?.message || 'Action failed'); }
    finally { setBusy(''); }
  };

  const doSend = async () => {
    setErr(null); setBusy('send');
    try {
      const prep = await api.post(`/gifts/${g.id}/send/prepare`, { recipient: sendTo });
      const hash = await sendTx(prep.tx);
      await api.post(`/gifts/${g.id}/send`, { txHash: hash });
      setSendTo(''); setTimeout(load, 1000);
    } catch (e: any) { setErr(e?.message + (e?.reasons ? ' (' + e.reasons.join(', ') + ')' : '')); }
    finally { setBusy(''); }
  };

  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      <Link href="/gifts" className="muted small">← All gifts</Link>
      <Card style={{ marginTop: 12 }}>
        <div className="row between wrap">
          <div><h1 style={{ fontSize: 24 }}>Gift <span className="mono">{g.public_id}</span></h1><div className="muted small">Created {timeAgo(g.created_at)} · expires {new Date(g.expires_at).toLocaleString()}</div></div>
          <Status s={g.status} />
        </div>
        <div className="card" style={{ background: DESIGN_BG[g.design] || DESIGN_BG.classic, color: '#fff', textAlign: 'center', padding: 30, margin: '18px 0' }}>
          <div style={{ fontSize: 38 }}>🎁</div>
          <div style={{ fontWeight: 800, fontSize: 24 }}>{fmtNum(g.amount_units, 4)} {g.symbol}</div>
          {g.message && <div style={{ opacity: .92, marginTop: 8 }}>{g.message}</div>}
        </div>
        <table className="table">
          <tbody>
            <tr><td className="muted">From</td><td className="mono">{shortAddr(g.sender_address)}</td></tr>
            <tr><td className="muted">To</td><td className="mono">{g.recipient_address ? shortAddr(g.recipient_address) : '🔗 Open claim link'}</td></tr>
            <tr><td className="muted">Network</td><td>{SETTLEMENT_CHAIN_NAME} · public testnet</td></tr>
            <tr><td className="muted">Escrow</td><td className="mono"><a href={explorerAddress(g.escrow_address)} target="_blank" rel="noreferrer">{shortAddr(g.escrow_address)}</a> · on-chain #{g.onchain_id ?? '—'}</td></tr>
            {g.fund_tx_hash && <tr><td className="muted">Funding tx</td><td className="mono"><a href={explorerTx(g.fund_tx_hash)} target="_blank" rel="noreferrer">{shortAddr(g.fund_tx_hash)} (Basescan)</a></td></tr>}
            {g.claim_tx_hash && <tr><td className="muted">Claim tx (proof)</td><td className="mono"><a href={explorerTx(g.claim_tx_hash)} target="_blank" rel="noreferrer">{shortAddr(g.claim_tx_hash)} (Basescan)</a></td></tr>}
            {g.refund_tx_hash && <tr><td className="muted">Refund tx (proof)</td><td className="mono"><a href={explorerTx(g.refund_tx_hash)} target="_blank" rel="noreferrer">{shortAddr(g.refund_tx_hash)} (Basescan)</a></td></tr>}
          </tbody>
        </table>
        {g.failure_reason && <Notice kind="error">Failure: {g.failure_reason}</Notice>}
      </Card>

      {canClaim && (
        <Card>
          <h2>This gift is for you 🎉</h2>
          <p className="muted small" style={{ marginBottom: 14 }}>Claiming transfers the tokens from escrow to your wallet in one on-chain transaction.</p>
          <Link href={`/claim/${g.public_id}`} className="btn green">Claim my gift →</Link>
        </Card>
      )}

      {isSender && (
        <Card>
          <h2>Actions</h2>
          {err && <Notice kind="error">{err}</Notice>}
          <div className="row wrap" style={{ marginTop: 8 }}>
            {['FUNDED', 'SENT'].includes(g.status) && <button className="btn red" disabled={!!busy} onClick={() => runAction('cancel')}>{busy === 'cancel' ? <Spinner /> : 'Cancel gift'}</button>}
            {g.status === 'EXPIRED' && <button className="btn" disabled={!!busy} onClick={() => runAction('refund')}>{busy === 'refund' ? <Spinner /> : 'Process refund'}</button>}
            {g.status === 'CANCELLED' && <button className="btn green" disabled={!!busy} onClick={() => runAction('refund')}>{busy === 'refund' ? <Spinner /> : 'Refund to my wallet'}</button>}
          </div>
          {g.status === 'FUNDED' && !g.recipient_address && (
            <div style={{ marginTop: 18 }}>
              <h3 style={{ marginBottom: 8 }}>Direct this open gift to a wallet</h3>
              <div className="row"><input style={{ flex: 1, padding: 12, border: '1.5px solid var(--line)', borderRadius: 14 }} placeholder="0x recipient" value={sendTo} onChange={e => setSendTo(e.target.value)} />
                <button className="btn blue" disabled={!sendTo || !!busy} onClick={doSend}>{busy === 'send' ? <Spinner /> : 'Send'}</button></div>
            </div>
          )}
          {['REFUNDED', 'CLAIMED'].includes(g.status) && <Notice kind="success">This gift is settled. {g.status === 'CLAIMED' ? 'The recipient claimed it on-chain.' : 'The asset was returned to your wallet on-chain.'}</Notice>}
        </Card>
      )}

      <Card>
        <h2>Settlement timeline</h2>
        {data.events?.length === 0 ? <Empty>No events yet.</Empty> : (
          <ul className="timeline">
            {data.events.map((e: any) => (
              <li key={e.id}><strong>{e.event}</strong> {e.to_status && <Status s={e.to_status} />}<div className="tiny muted">{timeAgo(e.created_at)}{e.tx_hash ? <> · tx <a href={explorerTx(e.tx_hash)} target="_blank" rel="noreferrer">{shortAddr(e.tx_hash)} (Basescan)</a></> : ''}</div></li>
            ))}
          </ul>
        )}
      </Card>

      {data.transfers?.length > 0 && (
        <Card>
          <h2>Transfers</h2>
          <table className="table">
            <thead><tr><th>Kind</th><th>Status</th><th>Confirmations</th><th>Tx</th></tr></thead>
            <tbody>{data.transfers.map((t: any) => <tr key={t.id}><td>{t.kind}</td><td><Status s={t.status} /></td><td>{t.confirmations}</td><td className="mono"><a href={explorerTx(t.tx_hash)} target="_blank" rel="noreferrer">{shortAddr(t.tx_hash)} (Basescan)</a></td></tr>)}</tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

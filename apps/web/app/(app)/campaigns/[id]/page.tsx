'use client';
import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api, shortAddr, fmtNum } from '@/lib/api';
import { Card, Status, Notice, Spinner, Field, Empty, Badge } from '@/components/ui';
import { useWallet } from '@/lib/wallet';

export default function CampaignDetail() {
  const { id } = useParams();
  const { user, sendTx } = useWallet();
  const [data, setData] = useState<any>(null);
  const [addrInput, setAddrInput] = useState('');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => { api.get(`/campaigns/${id}`).then(setData).catch(() => {}); }, [id]);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);

  const addRecipients = async () => {
    setErr(null); setBusy('add');
    try {
      const recipients = addrInput.split(/[\n,]+/).map(s => s.trim()).filter(Boolean).map(address => ({ address }));
      await api.post(`/campaigns/${id}/recipients`, { recipients });
      setAddrInput(''); load();
    } catch (e: any) { setErr(e?.message); } finally { setBusy(''); }
  };

  const dispatch = async (recipientId: string) => {
    setErr(null); setBusy(recipientId);
    try {
      const prep = await api.post(`/campaigns/${id}/dispatch/prepare`, { recipientId });
      const hash = await sendTx(prep.tx);
      await api.post(`/campaigns/${id}/dispatch`, { recipientId, txHash: hash });
      setTimeout(load, 1000);
    } catch (e: any) { setErr(e?.message); } finally { setBusy(''); }
  };

  const closeCampaign = async () => {
    setErr(null); setBusy('close');
    try {
      const prep = await api.post(`/campaigns/${id}/close/prepare`);
      const hash = await sendTx(prep.tx);
      await api.post(`/campaigns/${id}/close`, { txHash: hash });
      setTimeout(load, 1000);
    } catch (e: any) { setErr(e?.message); } finally { setBusy(''); }
  };

  if (!data) return <Card><Spinner /></Card>;
  const { campaign: c, recipients } = data;
  const ended = new Date(c.expires_at).getTime() <= Date.now();

  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <Link href="/campaigns" className="muted small">← Campaigns</Link>
      <Card style={{ marginTop: 12 }}>
        <div className="row between wrap"><div><h1 style={{ fontSize: 24 }}>{c.name}</h1><div className="muted">{c.symbol} · budget {fmtNum(c.budget_units, 2)} · {fmtNum(c.per_gift_units, 2)} per gift</div></div><Status s={c.status} /></div>
        {ended && c.status !== 'COMPLETED' && (
          <div style={{ marginTop: 14 }}>
            <button className="btn sm" disabled={!!busy} onClick={closeCampaign}>{busy === 'close' ? <Spinner /> : 'Close campaign & withdraw remaining budget'}</button>
            <p className="tiny muted" style={{ marginTop: 6 }}>The campaign window has ended. Unclaimed gifts still refund to the campaign; closing withdraws the remaining budget to your wallet.</p>
          </div>
        )}
      </Card>
      {err && <Notice kind="error">{err}</Notice>}
      <Card>
        <h2>Add recipients</h2>
        <Field label="Wallet addresses (one per line or comma-separated)"><textarea value={addrInput} onChange={e => setAddrInput(e.target.value)} placeholder="0x…&#10;0x…" /></Field>
        <button className="btn blue sm" disabled={!addrInput || !!busy} onClick={addRecipients}>{busy === 'add' ? <Spinner /> : 'Add recipients'}</button>
      </Card>
      <Card>
        <h2>Recipients ({recipients.length})</h2>
        {recipients.length === 0 ? <Empty>No recipients yet.</Empty> : (
          <table className="table"><thead><tr><th>Address</th><th>Status</th><th>Gift</th><th></th></tr></thead>
            <tbody>{recipients.map((r: any) => (
              <tr key={r.id}><td className="mono">{shortAddr(r.address)}</td><td><Status s={r.status} /></td><td className="mono">{r.gift_id ? r.gift_id.slice(0, 8) : '—'}</td>
                <td>{!r.gift_id && r.address && ['READY', 'LAUNCHED'].includes(c.status) && <button className="btn sm blue" disabled={!!busy} onClick={() => dispatch(r.id)}>{busy === r.id ? <Spinner /> : 'Dispatch gift'}</button>}</td></tr>
            ))}</tbody></table>
        )}
      </Card>
    </div>
  );
}

'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, fmtNum, timeAgo } from '@/lib/api';
import { Card, Field, Notice, Spinner, Status, Empty, Badge } from '@/components/ui';
import { useWallet } from '@/lib/wallet';

export default function Campaigns() {
  const { user, sendTx } = useWallet();
  const [orgs, setOrgs] = useState<any[]>([]);
  const [camps, setCamps] = useState<any[]>([]);
  const [assets, setAssets] = useState<any[]>([]);
  const [orgName, setOrgName] = useState('');
  const [form, setForm] = useState<any>({ organizationId: '', name: '', assetId: '', budgetUnits: '20', perGiftUnits: '2', days: '7' });
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const load = () => {
    if (!user) return;
    api.get('/organizations').then(setOrgs).catch(() => {});
    api.get('/campaigns').then(setCamps).catch(() => {});
  };
  useEffect(() => { load(); api.get('/assets?giftable=true').then((a: any[]) => { setAssets(a); setForm((f: any) => ({ ...f, assetId: a[0]?.id || '' })); }).catch(() => {}); }, [user]);

  const createOrg = async () => {
    setBusy('org'); setErr(null);
    try { const o = await api.post('/organizations', { name: orgName }); setOrgName(''); load(); setForm((f: any) => ({ ...f, organizationId: o.id })); }
    catch (e: any) { setErr(e?.message); } finally { setBusy(''); }
  };

  const createCampaign = async () => {
    setBusy('camp'); setErr(null);
    try {
      const body = { ...form, expiresAt: new Date(Date.now() + Number(form.days) * 86400e3).toISOString() };
      const prep = await api.post('/campaigns/create/prepare', body);
      await sendTx(prep.txs.approve);
      const hash = await sendTx(prep.txs.create);
      await api.post('/campaigns/create', { ...body, txHash: hash });
      load();
    } catch (e: any) { setErr(e?.message); } finally { setBusy(''); }
  };

  if (!user) return <Card><Notice kind="info"><Link href="/" style={{ fontWeight: 700 }}>Connect a wallet</Link> to run business campaigns.</Notice></Card>;

  return (
    <div>
      <div style={{ marginBottom: 18 }}><h1>Business campaigns</h1><p className="muted">Bulk-gift stocks to customers or employees from an on-chain budget. Unclaimed gifts refund to the campaign.</p></div>
      {err && <Notice kind="error">{err}</Notice>}

      <div className="grid cols-2">
        <Card>
          <h2>Your organizations</h2>
          {orgs.length === 0 ? <p className="muted small">No organization yet.</p> : <div className="stack">{orgs.map(o => <div key={o.id} className="row between"><strong>{o.name}</strong><Badge kind="gray">{o.id.slice(0, 8)}</Badge></div>)}</div>}
          <div className="row" style={{ marginTop: 14 }}>
            <input style={{ flex: 1, padding: 11, border: '1.5px solid var(--line)', borderRadius: 12 }} placeholder="New org name" value={orgName} onChange={e => setOrgName(e.target.value)} />
            <button className="btn sm" disabled={!orgName || !!busy} onClick={createOrg}>{busy === 'org' ? <Spinner /> : 'Create'}</button>
          </div>
        </Card>

        <Card>
          <h2>New campaign</h2>
          <Field label="Organization">
            <select value={form.organizationId} onChange={e => setForm({ ...form, organizationId: e.target.value })}>
              <option value="">Select…</option>{orgs.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </Field>
          <Field label="Campaign name"><input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Welcome gifts" /></Field>
          <Field label="Stock"><select value={form.assetId} onChange={e => setForm({ ...form, assetId: e.target.value })}>{assets.map(a => <option key={a.id} value={a.id}>{a.symbol} (TEST)</option>)}</select></Field>
          <div className="grid cols-2">
            <Field label="Budget (tokens)"><input type="number" value={form.budgetUnits} onChange={e => setForm({ ...form, budgetUnits: e.target.value })} /></Field>
            <Field label="Per gift (tokens)"><input type="number" value={form.perGiftUnits} onChange={e => setForm({ ...form, perGiftUnits: e.target.value })} /></Field>
          </div>
          <Field label="Duration (days)"><input type="number" value={form.days} onChange={e => setForm({ ...form, days: e.target.value })} /></Field>
          <button className="btn blue" style={{ width: '100%' }} disabled={!form.organizationId || !form.name || !!busy} onClick={createCampaign}>{busy === 'camp' ? <><Spinner /> Funding budget…</> : 'Create & fund campaign →'}</button>
        </Card>
      </div>

      <Card>
        <h2>Campaigns</h2>
        {camps.length === 0 ? <Empty>No campaigns yet.</Empty> : (
          <table className="table"><thead><tr><th>Name</th><th>Org</th><th>Asset</th><th>Budget</th><th>Recipients</th><th>Status</th><th></th></tr></thead>
            <tbody>{camps.map(c => (
              <tr key={c.id}><td><strong>{c.name}</strong></td><td>{c.org_name}</td><td>{c.symbol}</td><td>{fmtNum(c.budget_units, 2)}</td><td>{c.dispatched_count}/{c.recipient_count}</td><td><Status s={c.status} /></td><td><Link href={`/campaigns/${c.id}`} className="btn sm secondary">Manage</Link></td></tr>
            ))}</tbody></table>
        )}
      </Card>
    </div>
  );
}

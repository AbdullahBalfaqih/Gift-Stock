'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Card, Field, Notice, Spinner } from '@/components/ui';
import { useWallet } from '@/lib/wallet';

export default function NewClub() {
  const { user, sendTx } = useWallet();
  const router = useRouter();
  const [assets, setAssets] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [assetId, setAssetId] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { api.get('/assets?giftable=true').then((a: any[]) => { setAssets(a); if (a[0]) setAssetId(a[0].id); }).catch(() => {}); }, []);

  const submit = async () => {
    setErr(null); setBusy(true);
    try {
      const prep = await api.post('/clubs/create/prepare', { name, assetId, description });
      const hash = await sendTx(prep.tx);
      const res = await api.post('/clubs/create', { name, assetId, description, txHash: hash });
      router.push(res.club ? `/clubs/${res.club.id}` : '/clubs');
    } catch (e: any) { setErr(e?.message || 'Failed'); setBusy(false); }
  };

  if (!user) return <Card><Notice kind="info"><Link href="/" style={{ fontWeight: 700 }}>Connect a wallet</Link> first.</Notice></Card>;

  return (
    <div style={{ maxWidth: 600, margin: '0 auto' }}>
      <h1 style={{ marginBottom: 18 }}>Create a stockholder club</h1>
      <Card>
        <Field label="Club name"><input value={name} onChange={e => setName(e.target.value)} placeholder="NVDA Holders Club" /></Field>
        <Field label="Gating stock">
          <select value={assetId} onChange={e => setAssetId(e.target.value)}>
            {assets.map(a => <option key={a.id} value={a.id}>{a.symbol} — {a.name}</option>)}
          </select>
        </Field>
        <Field label="Description"><textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="What do members get?" /></Field>
        {err && <Notice kind="error">{err}</Notice>}
        <button className="btn blue" style={{ width: '100%', marginTop: 8 }} disabled={!name || !assetId || busy} onClick={submit}>{busy ? <><Spinner /> Creating…</> : 'Create club on-chain →'}</button>
        <p className="tiny muted" style={{ marginTop: 10 }}>After creating, add tiers (minimum holdings) and benefits. Membership activates from live balances.</p>
      </Card>
    </div>
  );
}

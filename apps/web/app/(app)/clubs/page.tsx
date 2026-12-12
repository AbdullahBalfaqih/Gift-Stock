'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { Card, Empty, Spinner, Badge } from '@/components/ui';
import { useWallet } from '@/lib/wallet';

export default function Clubs() {
  const { user } = useWallet();
  const [clubs, setClubs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { api.get('/clubs').then((c: any[]) => { setClubs(c); setLoading(false); }).catch(() => setLoading(false)); }, []);

  return (
    <div>
      <div className="row between wrap" style={{ marginBottom: 18 }}>
        <div><h1>Stockholder clubs</h1><p className="muted">Membership is proven by live on-chain holdings — and revoked when you sell below a tier.</p></div>
        {user && <Link href="/clubs/new" className="btn blue">+ Create club</Link>}
      </div>
      {loading ? <Empty><Spinner /></Empty> : clubs.length === 0 ? (
        <Card><Empty>No clubs yet. Create one for a stock you hold.</Empty></Card>
      ) : (
        <div className="grid cols-3">
          {clubs.map(c => (
            <Link key={c.id} href={`/clubs/${c.id}`} className="card" style={{ cursor: 'pointer' }}>
              <div className="row between"><h3>{c.name}</h3><Badge kind="blue">{c.symbol}</Badge></div>
              <p className="muted small" style={{ margin: '10px 0', minHeight: 36 }}>{c.description || 'A stockholder club.'}</p>
              <div className="row between">
                <span className="muted small">{c.tier_count} tiers</span>
                <span className="badge real">{c.active_members} active</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

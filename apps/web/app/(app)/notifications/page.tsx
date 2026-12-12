'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, timeAgo } from '@/lib/api';
import { Card, Empty, Spinner, Badge } from '@/components/ui';
import { useWallet } from '@/lib/wallet';

export default function Notifications() {
  const { user } = useWallet();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const load = () => { if (user) api.get('/notifications').then((n: any[]) => { setItems(n); setLoading(false); }).catch(() => setLoading(false)); };
  useEffect(() => { load(); }, [user]);

  if (!user) return <Card><Empty><Link href="/" style={{ color: 'var(--blue)', fontWeight: 700 }}>Connect a wallet</Link> to see notifications.</Empty></Card>;

  return (
    <div style={{ maxWidth: 720, margin: '0 auto' }}>
      <h1 style={{ marginBottom: 18 }}>Notifications</h1>
      {loading ? <Empty><Spinner /></Empty> : items.length === 0 ? <Card><Empty>No notifications.</Empty></Card> : (
        <div className="stack">
          {items.map(n => (
            <Card key={n.id} className="row between" >
              <div>
                <div className="row"><strong>{n.title}</strong>{!n.read_at && <Badge kind="blue">new</Badge>}</div>
                <div className="muted small" style={{ marginTop: 4 }}>{n.body}</div>
                <div className="tiny muted" style={{ marginTop: 4 }}>{timeAgo(n.created_at)} · {n.kind}</div>
              </div>
              {!n.read_at && <button className="btn sm secondary" onClick={async () => { await api.post(`/notifications/${n.id}/read`); load(); }}>Mark read</button>}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

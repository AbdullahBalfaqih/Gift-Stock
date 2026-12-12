'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useWallet } from '@/lib/wallet';
import { Card, Notice, Spinner } from '@/components/ui';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, ready } = useWallet();
  const path = usePathname();

  if (!ready) return <Card><Spinner /></Card>;
  if (!user) return <Card><Notice kind="info">Admin area. <Link href="/" style={{ fontWeight: 700 }}>Connect the admin wallet</Link> to continue.</Notice></Card>;
  if (user.role !== 'platform_admin') return (
    <Card><Notice kind="error"><strong>Access denied.</strong> This is the platform admin console, separate from the user app. Your wallet ({user.role}) is not a platform admin.</Notice>
      <Link href="/gifts" className="btn secondary" style={{ marginTop: 16 }}>← Back to user app</Link></Card>
  );

  return (
    <div>
      <div className="row between wrap" style={{ marginBottom: 6 }}>
        <h1>🛠️ Admin console</h1>
        <span className="badge red">platform_admin · restricted</span>
      </div>
      <p className="muted small" style={{ marginBottom: 18 }}>Separate from the user interface. Deploy contracts, sync the catalog, run jobs, and audit the platform.</p>
      {children}
    </div>
  );
}

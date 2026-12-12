'use client';
import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useWallet } from '@/lib/wallet';

// Paths inside the (app) group that are intentionally reachable without a session.
// `/claim/*` lets a recipient claim with an instant wallet created on the spot.
const PUBLIC_PATHS = ['/claim'];

/**
 * Client-side gate for the dashboard. A wallet address alone is NOT enough —
 * the user must hold a valid server session (SIWE). Otherwise we bounce to the
 * landing page, where the wallet is connected / signed in.
 */
export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const { ready, authed } = useWallet();
  const pathname = usePathname();
  const router = useRouter();

  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));

  useEffect(() => {
    if (ready && !authed && !isPublic) router.replace('/');
  }, [ready, authed, isPublic, router]);

  // Avoid flashing protected content before the session is known / confirmed.
  if (!isPublic && (!ready || !authed)) return null;

  return <>{children}</>;
}

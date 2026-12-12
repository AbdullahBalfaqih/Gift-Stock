'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useWallet } from '@/lib/wallet';
import { openWalletModal, signWithAppKit } from '@/lib/appkit-cdn';

// Paths inside the (app) group that are intentionally reachable without a session.
// `/claim/*` lets a recipient claim with an instant wallet created on the spot.
const PUBLIC_PATHS = ['/claim'];

/**
 * Client-side gate for the dashboard. A wallet address alone is NOT enough —
 * the user must hold a valid server session (SIWE).
 *
 * Unlike a redirect-to-landing gate, this shows an explicit sign-in card. That
 * keeps navigation predictable: clicking "Dashboard" always lands here, and the
 * wallet prompt only appears when the user presses "Sign in". Background
 * signature prompts (which used to queue up in MetaMask) never happen.
 */
export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const { ready, authed, address, disconnect, injectedProviders, connectInjected, connectViaAddress } = useWallet();
  const pathname = usePathname();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + '/'));

  /** Ask the linked wallet to sign the SIWE message (injected first, then AppKit/WalletConnect). */
  const signIn = async () => {
    if (!address) return;
    setBusy(true);
    setError(null);
    try {
      const eth = (window as any).ethereum;
      let accounts: string[] = [];
      try { accounts = (await eth?.request({ method: 'eth_accounts' })) ?? []; } catch { accounts = []; }
      const canSignInjected = !!eth?.request && accounts.some((a) => a.toLowerCase() === address.toLowerCase());
      await connectViaAddress(address, (message: string) =>
        canSignInjected
          ? eth.request({ method: 'personal_sign', params: [message, address] })
          : signWithAppKit(message),
      );
    } catch (err: any) {
      setError(
        err?.code === 4001 || /rejected|denied/i.test(err?.message || '')
          ? 'Signature rejected — press Sign in and confirm it in your wallet.'
          : err?.message || 'Sign-in failed. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  /** Connect a wallet when none is linked yet. */
  const connect = async () => {
    setBusy(true);
    setError(null);
    try {
      const target = injectedProviders?.[0]?.provider;
      if (target) await connectInjected(target);
      else if (typeof window !== 'undefined' && (window as any).ethereum) await connectInjected();
      else await openWalletModal();
    } catch (err: any) {
      if (!(err?.code === 4001 || /rejected|denied/i.test(err?.message || ''))) {
        setError(err?.message || 'Could not connect a wallet.');
      }
    } finally {
      setBusy(false);
    }
  };

  if (isPublic) return <>{children}</>;
  if (ready && authed) return <>{children}</>;

  return (
    <div style={{ flex: 1, display: 'grid', placeItems: 'center', padding: '48px 20px' }}>
      <div className="card" style={{ maxWidth: 480, width: '100%', textAlign: 'center', padding: 40 }}>
        <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '.16em', textTransform: 'uppercase', color: 'var(--muted)' }}>
          StockGifts
        </div>

        {!ready ? (
          <p style={{ marginTop: 18, color: 'var(--muted)' }}>Checking your session…</p>
        ) : !address ? (
          <>
            <h1 style={{ fontSize: 26, fontWeight: 750, letterSpacing: '-.5px', margin: '14px 0 8px' }}>
              Connect a wallet
            </h1>
            <p style={{ color: 'var(--muted)', fontSize: 15, lineHeight: 1.55, margin: '0 auto 24px', maxWidth: 360 }}>
              Link MetaMask, Coinbase Wallet or any WalletConnect wallet to open your dashboard.
            </p>
            <button className="btn blue" onClick={connect} disabled={busy} style={{ width: '100%' }}>
              {busy ? 'Connecting…' : 'Connect wallet'}
            </button>
          </>
        ) : (
          <>
            <h1 style={{ fontSize: 26, fontWeight: 750, letterSpacing: '-.5px', margin: '14px 0 8px' }}>
              Sign in to continue
            </h1>
            <p style={{ color: 'var(--muted)', fontSize: 15, lineHeight: 1.55, margin: '0 auto 12px', maxWidth: 360 }}>
              Your wallet is linked. Sign a one-time message to create the session — no gas, no transaction.
            </p>
            <div style={{ fontFamily: 'monospace', fontSize: 13, fontWeight: 600, background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 999, display: 'inline-block', padding: '7px 14px', marginBottom: 22 }}>
              {address.slice(0, 6)}…{address.slice(-4)}
            </div>
            <button className="btn blue" onClick={signIn} disabled={busy} style={{ width: '100%' }}>
              {busy ? 'Waiting for your wallet…' : 'Sign in'}
            </button>
            <button className="btn secondary" onClick={connect} disabled={busy} style={{ width: '100%', marginTop: 10 }}>
              Use a different wallet
            </button>
            <button
              type="button"
              onClick={() => { void disconnect(); }}
              disabled={busy}
              style={{ marginTop: 14, background: 'none', border: 'none', color: 'var(--muted)', fontSize: 13, cursor: 'pointer', textDecoration: 'underline' }}
            >
              Disconnect
            </button>
          </>
        )}

        {error && (
          <p role="alert" style={{ marginTop: 18, color: 'var(--red, #d33)', fontSize: 13.5, lineHeight: 1.5 }}>
            {error}
          </p>
        )}

        <p style={{ marginTop: 24, fontSize: 13 }}>
          <Link href="/" style={{ color: 'var(--muted)', textDecoration: 'underline' }}>Back to home</Link>
        </p>
      </div>
    </div>
  );
}

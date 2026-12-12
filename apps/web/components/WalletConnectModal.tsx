'use client';
/**
 * Lightweight wallet-connect modal.
 *
 * Opens directly from the landing "Connect" button — no dashboard detour.
 * Offers the two real connect paths the app supports:
 *   1. Browser wallet (MetaMask / Coinbase Wallet) via window.ethereum
 *   2. A testnet burner key held only in this browser (Base Sepolia)
 *
 * Both paths run the existing SIWE sign-in, so the connected session is
 * identical to signing in from the dashboard — only the entry point is this
 * inline modal.
 */
import { useEffect, useState } from 'react';
import { useWallet, SETTLEMENT_CHAIN_NAME } from '@/lib/wallet';
import { openWalletModal } from '@/lib/appkit-cdn';

type Props = { open: boolean; onClose: () => void };

export default function WalletConnectModal({ open, onClose }: Props) {
  const { connectInjected, connect, busy, hasInjected, user, disconnect, address } = useWallet();
  const [keyInput, setKeyInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Close on Escape.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Lock body scroll while open.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  if (!open) return null;

  const close = () => { setError(null); onClose(); };

  const onInjected = async () => {
    setError(null);
    try {
      await connectInjected();
      close();
    } catch (e: any) {
      setError(e?.message ?? 'Could not connect the browser wallet.');
    }
  };

  const onBurner = async () => {
    setError(null);
    const k = keyInput.trim();
    if (!k) { setError('Enter a testnet private key, or generate one below.'); return; }
    try {
      await connect(k);
      close();
    } catch (e: any) {
      setError(e?.message ?? 'Invalid key or sign-in failed.');
    }
  };

  const generateKey = () => {
    // 32 random bytes → hex private key (testnet burner only, never leaves the browser).
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
    setKeyInput(hex);
    setError(null);
  };

  return (
    <div
      onClick={close}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(3,8,24,.72)', backdropFilter: 'blur(6px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%', maxWidth: 440, borderRadius: 18, overflow: 'hidden',
          background: 'linear-gradient(160deg, #0B2A75 0%, #0A1F5C 60%, #071538 100%)',
          boxShadow: '0 24px 70px rgba(0,0,0,.55)',
          border: '1px solid rgba(93,152,238,.35)',
        }}
      >
        {/* header */}
        <div style={{ padding: '22px 24px 6px', display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: 13, letterSpacing: '.08em', color: '#5D98EE', fontWeight: 600 }}>StockGifts</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: '#fff', marginTop: 4 }}>Connect a wallet</div>
            <div style={{ fontSize: 13, color: 'rgba(255,255,255,.6)', marginTop: 4 }}>
              Choose how to sign in — settlement runs on {SETTLEMENT_CHAIN_NAME}.
            </div>
          </div>
          <button
            onClick={close}
            aria-label="Close"
            style={{
              background: 'rgba(255,255,255,.08)', border: 'none', color: '#fff',
              width: 30, height: 30, borderRadius: 8, cursor: 'pointer', fontSize: 18, lineHeight: 1,
            }}
          >×</button>
        </div>

        {/* connected state */}
        {user && address ? (
          <div style={{ padding: '8px 24px 24px' }}>
            <div style={{ fontSize: 14, color: 'rgba(255,255,255,.85)', marginBottom: 16 }}>
              Connected as <span style={{ fontFamily: 'monospace', color: '#7FB2FF' }}>{address.slice(0, 6)}…{address.slice(-4)}</span>
            </div>
            <button
              onClick={async () => { await disconnect(); close(); }}
              style={btnStyle('#5D98EE')}
            >
              Disconnect
            </button>
          </div>
        ) : (
          <div style={{ padding: '8px 24px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* browser wallet */}
            <button onClick={onInjected} disabled={busy} style={{ ...optionStyle, opacity: busy ? .6 : 1 }}>
              <WalletGlyph />
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 600, color: '#fff', fontSize: 15 }}>Browser Wallet (MetaMask / Extension)</div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,.55)' }}>
                  {hasInjected ? 'Installed extension detected — click to connect instantly' : 'MetaMask, Coinbase or Rabby extension'}
                </div>
              </div>
            </button>

            {/* WalletConnect / Mobile QR */}
            <button
              onClick={async () => {
                close();
                await openWalletModal();
              }}
              disabled={busy}
              style={{ ...optionStyle, opacity: busy ? .6 : 1 }}
            >
              <svg width="34" height="34" viewBox="0 0 32 32" fill="none" style={{ flexShrink: 0 }}>
                <rect width="32" height="32" rx="8" fill="#3B99FC" />
                <path d="M10 13c3.3-3.3 8.7-3.3 12 0l.8.8c.3.3.3.8 0 1.1l-1.4 1.4c-.3.3-.8.3-1.1 0l-.3-.3c-2.2-2.2-5.8-2.2-8 0l-.3.3c-.3.3-.8.3-1.1 0L9.2 14.9c-.3-.3-.3-.8 0-1.1l.8-.8zm15.4 3.4l1.3 1.3c.3.3.3.8 0 1.1l-5.8 5.8c-.3.3-.8.3-1.1 0l-4.1-4.1c-.1-.1-.3-.1-.4 0l-4.1 4.1c-.3.3-.8.3-1.1 0L4.3 18.8c-.3-.3-.3-.8 0-1.1l1.3-1.3c.3-.3.8-.3 1.1 0l4.1 4.1c.1.1.3.1.4 0l4.1-4.1c.3-.3.8-.3 1.1 0l4.1 4.1c.1.1.3.1.4 0l4.1-4.1c.3-.3.8-.3 1.1 0z" fill="#fff" />
              </svg>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 600, color: '#fff', fontSize: 15 }}>WalletConnect & Mobile QR</div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,.55)' }}>
                  Scan QR code with your mobile wallet app (260+ wallets)
                </div>
              </div>
            </button>

            {/* testnet burner key */}
            <div style={{ ...optionStyle, flexDirection: 'column', alignItems: 'stretch', padding: 14, gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <KeyGlyph />
                <div style={{ fontWeight: 600, color: '#fff', fontSize: 15 }}>Testnet key</div>
              </div>
              <input
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="0x… private key (Base Sepolia only)"
                autoComplete="off"
                spellCheck={false}
                style={{
                  width: '100%', background: 'rgba(255,255,255,.06)', border: '1px solid rgba(93,152,238,.3)',
                  borderRadius: 10, padding: '10px 12px', color: '#fff', fontSize: 13, fontFamily: 'monospace',
                  outline: 'none', boxSizing: 'border-box',
                }}
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={onBurner} disabled={busy} style={{ ...btnStyle('#0063F2'), flex: 1 }}>
                  {busy ? 'Connecting…' : 'Connect'}
                </button>
                <button onClick={generateKey} style={{ ...btnStyle('transparent'), border: '1px solid rgba(93,152,238,.4)', color: '#7FB2FF' }}>
                  Generate
                </button>
              </div>
            </div>

            {error && (
              <div style={{ fontSize: 12.5, color: '#FF9A9A', background: 'rgba(255,80,80,.12)', border: '1px solid rgba(255,80,80,.25)', padding: '8px 12px', borderRadius: 8 }}>
                {error}
              </div>
            )}
          </div>
        )}

        {/* footer note */}
        <div style={{ padding: '12px 24px', borderTop: '1px solid rgba(255,255,255,.08)', fontSize: 11.5, color: 'rgba(255,255,255,.4)', textAlign: 'center' }}>
          Non-custodial · SIWE sign-in · testnet keys carry no economic value
        </div>
      </div>
    </div>
  );
}

const btnStyle = (bg: string): React.CSSProperties => ({
  background: bg, color: '#fff', border: 'none', borderRadius: 10,
  padding: '11px 16px', fontSize: 14, fontWeight: 600, cursor: 'pointer',
});

const optionStyle: React.CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 12, padding: '14px',
  background: 'rgba(255,255,255,.05)', border: '1px solid rgba(93,152,238,.28)',
  borderRadius: 12, cursor: 'pointer', color: '#fff', textAlign: 'left',
};

function WalletGlyph() {
  return (
    <svg width="34" height="34" viewBox="0 0 32 32" fill="none" style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id="wg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0063F2" />
          <stop offset="1" stopColor="#5D98EE" />
        </linearGradient>
      </defs>
      <rect x="5" y="13" width="22" height="14" rx="4" fill="url(#wg)" />
      <path d="M10 13V8a6 6 0 0 1 12 0v5" stroke="url(#wg)" strokeWidth="2.5" fill="none" />
      <circle cx="16" cy="20" r="2.6" fill="#fff" />
      <path d="M16 17.4v5.2" stroke="#0A1F5C" strokeWidth="2" />
    </svg>
  );
}

function KeyGlyph() {
  return (
    <svg width="34" height="34" viewBox="0 0 32 32" fill="none" style={{ flexShrink: 0 }}>
      <defs>
        <linearGradient id="kg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0063F2" />
          <stop offset="1" stopColor="#5D98EE" />
        </linearGradient>
      </defs>
      <circle cx="12" cy="20" r="6" stroke="url(#kg)" strokeWidth="2.6" fill="none" />
      <path d="M16.5 15.5L26 6" stroke="url(#kg)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M22 4l4 4-3 3" stroke="url(#kg)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

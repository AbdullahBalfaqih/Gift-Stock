'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { generatePrivateKey } from 'viem/accounts';
import { api, fmtNum, shortAddr } from '@/lib/api';
import { Card, Notice, Spinner, Status, Badge } from '@/components/ui';
import { useWallet } from '@/lib/wallet';

export default function Claim() {
  const { publicId } = useParams();
  const { user, address, sendTx, connect, connectInjected, hasInjected } = useWallet();
  const [secret, setSecret] = useState<string | undefined>();
  const [info, setInfo] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [walletBusy, setWalletBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [claimed, setClaimed] = useState(false);

  useEffect(() => {
    const h = window.location.hash;
    const m = h.match(/s=([^&]+)/);
    if (m) setSecret(m[1]);
  }, []);

  useEffect(() => {
    const q = new URLSearchParams();
    if (secret) q.set('secret', secret);
    if (address) q.set('claimer', address);
    api.get(`/gifts/claim/${publicId}?${q.toString()}`).then(setInfo).catch((e) => setErr(e?.message));
  }, [publicId, secret, address, claimed]);

  const handleInstantWallet = async () => {
    setErr(null);
    setWalletBusy(true);
    try {
      const pk = generatePrivateKey();
      await connect(pk);
    } catch (e: any) {
      setErr(e?.message || 'Failed to create instant wallet');
    } finally {
      setWalletBusy(false);
    }
  };

  const doClaim = async () => {
    setErr(null);
    setBusy(true);
    try {
      const hash = await sendTx(info.tx);
      await api.post(`/gifts/${info.gift.id}/claim`, { txHash: hash, claimer: address });
      setClaimed(true);
    } catch (e: any) {
      setErr(e?.message || 'Claim failed');
    } finally {
      setBusy(false);
    }
  };

  if (err && !info) return <Card><Notice kind="error">{err}</Notice></Card>;
  if (!info) return <Card style={{ textAlign: 'center' }}><Spinner /></Card>;
  const g = info.gift;

  return (
    <div style={{ maxWidth: 560, margin: '24px auto', fontFamily: 'Outfit, sans-serif' }}>
      <Card style={{ textAlign: 'center', borderRadius: 24, padding: 28 }}>
        <div style={{ marginBottom: 12 }}>
          <img src="/gift-box-3d.png" alt="Gift" style={{ width: 84, height: 84, objectFit: 'contain' }} />
        </div>
        <h1 className="dash-title" style={{ fontSize: 28, fontWeight: 400, margin: '8px 0' }}>
          You've received a stock gift!
        </h1>
        <div style={{ fontWeight: 500, fontSize: 32, color: '#0063F2', margin: '8px 0' }}>
          {fmtNum(g.amount_units, 4)} {g.symbol}
        </div>
        {g.message && (
          <p className="muted" style={{ margin: '12px 0', fontStyle: 'italic', fontSize: 15 }}>
            "{g.message}"
          </p>
        )}
        <div className="muted small">
          From {shortAddr(g.sender_address)} · <Badge kind="test">Base On-Chain</Badge>
        </div>
        <div style={{ margin: '16px 0' }}>
          <Status s={g.status} />
        </div>
      </Card>

      <Card style={{ borderRadius: 24, padding: 24, marginTop: 16 }}>
        {!user ? (
          <div style={{ textAlign: 'center' }}>
            <h3 style={{ fontSize: 18, fontWeight: 500, marginBottom: 8 }}>No wallet? No problem.</h3>
            <p className="muted small" style={{ marginBottom: 16 }}>
              Create a 1-click instant self-custody wallet on Base to claim your stock gift immediately.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                className="dash-pill-btn blue-accent"
                style={{ width: '100%', padding: '14px 20px', fontSize: 15, justifyContent: 'center', cursor: 'pointer', border: 'none' }}
                disabled={walletBusy}
                onClick={handleInstantWallet}
              >
                {walletBusy ? 'Creating Instant Wallet...' : 'Create Instant Wallet & Continue'}
              </button>
              {hasInjected && (
                <button
                  className="dash-pill-btn"
                  style={{ width: '100%', padding: '12px 20px', fontSize: 14, justifyContent: 'center', cursor: 'pointer' }}
                  onClick={() => connectInjected()}
                >
                  Or Connect Existing Wallet (MetaMask / Coinbase)
                </button>
              )}
              <Link href="/" style={{ fontSize: 12, color: '#64748B', marginTop: 4 }}>
                Advanced sign-in options
              </Link>
            </div>
          </div>
        ) : claimed || g.status === 'CLAIMED' ? (
          <Notice kind="success">
            🎉 Claimed! The tokens are now in your wallet ({shortAddr(address || '')}). Check your balance on the Stocks or Assets page.
          </Notice>
        ) : info.eligibility && !info.eligibility.eligible ? (
          <div>
            <Notice kind="error">You're not eligible to claim this gift.</Notice>
            <div className="stack" style={{ marginTop: 12 }}>
              {info.eligibility.reasons.map((r: string) => (
                <Badge key={r} kind="red">{r}</Badge>
              ))}
            </div>
            {info.eligibility.reasons.includes('RECIPIENT_MISMATCH') && (
              <p className="muted small" style={{ marginTop: 12 }}>
                This gift is addressed to a different wallet. Connect the recipient's wallet to claim it.
              </p>
            )}
          </div>
        ) : info.tx ? (
          <div style={{ textAlign: 'center' }}>
            <Notice kind="success">✅ Ready to claim! Clicking below transfers the tokens from escrow to your wallet.</Notice>
            <button
              className="dash-pill-btn blue-accent"
              style={{ marginTop: 18, padding: '15px 36px', fontSize: 16, width: '100%', justifyContent: 'center', cursor: 'pointer', border: 'none' }}
              disabled={busy}
              onClick={doClaim}
            >
              {busy ? <><Spinner /> Claiming on Base…</> : 'Claim my stock gift 🎉'}
            </button>
          </div>
        ) : (
          <Notice kind="info">This gift can't be claimed right now (status: {g.status}).</Notice>
        )}
        {err && <div style={{ marginTop: 12 }}><Notice kind="error">{err}</Notice></div>}
      </Card>
    </div>
  );
}

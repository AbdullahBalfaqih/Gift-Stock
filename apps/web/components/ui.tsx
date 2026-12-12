'use client';
import React, { useState } from 'react';
import { useWallet } from '@/lib/wallet';

export function Card({ children, className = '' }: any) { return <div className={'card ' + className}>{children}</div>; }
export function Badge({ kind, children }: any) { return <span className={'badge ' + kind}>{children}</span>; }
export function Status({ s }: { s: string }) { return <span className={'status ' + s}>{s}</span>; }
export function Empty({ children }: any) { return <div className="empty">{children}</div>; }
export function Spinner() { return <span className="spinner" />; }

export function Field({ label, children, hint }: any) {
  return <div className="field"><label>{label}</label>{children}{hint && <div className="tiny muted" style={{ marginTop: 5 }}>{hint}</div>}</div>;
}

export function Notice({ kind = 'info', children }: any) { return <div className={'notice ' + kind}>{children}</div>; }

/** Signs + sends a prepared tx via the connected wallet, then calls onDone(hash). */
export function TxButton({ label, getTx, onDone, className = 'btn', disabled, confirm }: {
  label: string; getTx: () => Promise<any>; onDone?: (hash: string) => void; className?: string; disabled?: boolean; confirm?: string;
}) {
  const { sendTx, user } = useWallet();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setErr(null);
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    try {
      const res = await getTx();
      const txs = res?.txs ? Object.values(res.txs) : [res?.tx ?? res];
      let last = '';
      for (const tx of txs as any[]) {
        if (!tx || !tx.data) continue;
        last = await sendTx(tx);
      }
      onDone?.(last);
    } catch (e: any) { setErr(e?.message?.slice(0, 200) || 'Transaction failed'); }
    finally { setBusy(false); }
  };
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 6 }}>
      <button className={className} disabled={disabled || busy || !user} onClick={run}>
        {busy ? <><Spinner /> Signing…</> : label}
      </button>
      {err && <span className="tiny" style={{ color: 'var(--red)' }}>{err}</span>}
    </span>
  );
}

export function CopyBox({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="copybox">
      <input readOnly value={value} className="mono" />
      <button className="btn sm secondary" onClick={() => { navigator.clipboard?.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? 'Copied!' : 'Copy'}</button>
    </div>
  );
}

export function AssetBadge({ asset }: any) {
  if (!asset) return null;
  return asset.provider_id === 'coinbase-b20'
    ? <Badge kind="real">● REAL · Base mainnet</Badge>
    : <Badge kind="test">● TEST · demo chain</Badge>;
}

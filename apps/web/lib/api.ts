const BASE = '/api';

async function req(method: string, path: string, body?: any) {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: any;
  try { json = JSON.parse(text); } catch { json = text; }
  if (!res.ok) {
    const msg = json?.message?.message || json?.message || json?.error || `Request failed (${res.status})`;
    const err: any = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    err.reasons = json?.message?.reasons || json?.reasons;
    err.status = res.status;
    throw err;
  }
  return json;
}

export const api = {
  get: (p: string) => req('GET', p),
  post: (p: string, b?: any) => req('POST', p, b),
};

export function shortAddr(a?: string | null) {
  if (!a) return '—';
  return a.slice(0, 6) + '…' + a.slice(-4);
}
export function fmtNum(n: any, dp = 2) {
  const v = Number(n);
  if (!isFinite(v)) return '—';
  return v.toLocaleString('en-US', { maximumFractionDigits: dp });
}
export function fmtUsd(n: any) {
  const v = Number(n);
  if (!isFinite(v)) return '—';
  return '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function timeAgo(d: string | number) {
  const t = new Date(d).getTime();
  const s = Math.floor((Date.now() - t) / 1000);
  if (s < 60) return s + 's ago';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}

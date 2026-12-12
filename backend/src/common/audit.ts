import { createHash } from 'node:crypto';
import { q, one } from './db';

/** Canonical JSON: recursively sorted keys + BigInt-safe, so hashes survive a JSONB round-trip. */
function canonical(value: any): string {
  return JSON.stringify(sort(value), (_k, v) => typeof v === 'bigint' ? v.toString() : v);
}
function sort(value: any): any {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(sort);
  const out: any = {};
  for (const k of Object.keys(value).sort()) out[k] = sort(value[k]);
  return out;
}

function payloadHash(prevHash: string, r: { actorUserId: any; actorAddress: any; action: any; entity: any; entityId: any; detail: any; created: string }) {
  const payload = canonical({ prevHash, actorUserId: r.actorUserId, actorAddress: r.actorAddress, action: r.action, entity: r.entity, entityId: r.entityId, detail: r.detail, created: r.created });
  return createHash('sha256').update(payload).digest('hex');
}

export async function audit(actorUserId: string | null, actorAddress: string | null, action: string, entity: string | null, entityId: string | null, detail: any = {}) {
  const prev = await one<{ entry_hash: string }>('SELECT entry_hash FROM audit_logs ORDER BY id DESC LIMIT 1');
  const prevHash = prev?.entry_hash ?? 'GENESIS';
  const created = new Date().toISOString();
  const entryHash = payloadHash(prevHash, { actorUserId, actorAddress, action, entity, entityId, detail, created });
  await q(
    'INSERT INTO audit_logs(actor_user_id, actor_address, action, entity, entity_id, detail, prev_hash, entry_hash, created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [actorUserId, actorAddress, action, entity, entityId, JSON.stringify(detail), prevHash, entryHash, created],
  );
  return entryHash;
}

export async function verifyAuditChain() {
  const rows = await q<any>('SELECT * FROM audit_logs ORDER BY id ASC');
  let prevHash = 'GENESIS';
  for (const r of rows) {
    if (r.prev_hash !== prevHash) return { ok: false, brokenAt: r.id, reason: 'prev_hash mismatch' };
    const detail = typeof r.detail === 'string' ? JSON.parse(r.detail) : r.detail;
    const h = payloadHash(r.prev_hash, {
      actorUserId: r.actor_user_id, actorAddress: r.actor_address, action: r.action,
      entity: r.entity, entityId: r.entity_id, detail, created: new Date(r.created_at).toISOString(),
    });
    if (h !== r.entry_hash) return { ok: false, brokenAt: r.id, reason: 'entry_hash mismatch' };
    prevHash = r.entry_hash;
  }
  return { ok: true, entries: rows.length };
}

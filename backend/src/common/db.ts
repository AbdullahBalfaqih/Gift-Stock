import pg from 'pg';
import { config } from './config';

// Neon (free tier) suspends its compute after inactivity: the first query after
// a wake can fail while connections are being (re)established. Bound the wait
// instead of hanging a serverless function, and recycle idle clients.
export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  max: Number(process.env.PG_POOL_MAX ?? 5),
  idleTimeoutMillis: 20_000,
  connectionTimeoutMillis: 8_000,
  keepAlive: true,
});
pool.on('error', (err) => console.error('[pg pool error]', err?.message));

/** Errors that usually mean "connection not ready yet" rather than a bad query. */
function isTransient(err: any): boolean {
  const code = err?.code ?? '';
  const msg = String(err?.message ?? '').toLowerCase();
  return (
    ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', '57P01', '57P02', '57P03', '08006', '08001', '08004'].includes(code) ||
    /connection.*(terminated|closed|reset|refused|timeout)|server.*(closed|starting)|terminating connection|the database system is starting up|compute.*suspend|endpoint.*not found/i.test(msg)
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function q<T = any>(text: string, params: any[] = []): Promise<T[]> {
  try {
    const r = await pool.query(text, params);
    return r.rows as T[];
  } catch (err: any) {
    if (!isTransient(err)) throw err;
    // One retry after a short pause covers Neon cold wakes and pool churn.
    await sleep(750);
    const r = await pool.query(text, params);
    return r.rows as T[];
  }
}
export async function one<T = any>(text: string, params: any[] = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(c);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}

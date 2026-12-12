import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';

const client = new pg.Client({
  connectionString: process.env.DATABASE_URL ?? 'postgres://stockgifts:stockgifts@127.0.0.1:5434/stockgifts',
});
await client.connect();
const sql = fs.readFileSync(path.join(process.cwd(), 'infrastructure', 'scripts', 'schema.sql'), 'utf8');
await client.query(sql);
const res = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY 1");
console.log('Tables:', res.rows.map(r => r.table_name).join(', '));
console.log('MIGRATED');
await client.end();

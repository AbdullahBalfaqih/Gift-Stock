import EmbeddedPostgres from 'embedded-postgres';
import path from 'node:path';
import fs from 'node:fs';

const pg = new EmbeddedPostgres({
  databaseDir: path.join(process.cwd(), 'infrastructure', 'data', 'pg'),
  user: 'stockgifts',
  password: 'stockgifts',
  port: 5434,
  persistent: true,
  createPostgresUser: false,
  onLog: (m) => console.log('[pg]', m),
  onError: (m) => console.error('[pg]', m),
});

const dataDir = path.join(process.cwd(), 'infrastructure', 'data', 'pg');
if (!fs.existsSync(path.join(dataDir, 'PG_VERSION'))) {
  await pg.initialise();
}
await pg.start();
try { await pg.createDatabase('stockgifts'); } catch { /* already exists */ }
console.log('READY postgres://stockgifts:stockgifts@127.0.0.1:5434/stockgifts');
setInterval(() => {}, 1 << 30);

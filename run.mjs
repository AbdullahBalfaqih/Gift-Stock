import { spawn } from 'node:child_process';
import net from 'node:net';

function waitPort(port, host = '127.0.0.1', timeout = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const sock = new net.Socket();
      sock.setTimeout(1000);
      sock.on('connect', () => {
        sock.destroy();
        resolve();
      });
      sock.on('error', () => {
        sock.destroy();
        if (Date.now() - start > timeout) {
          reject(new Error(`Timeout waiting for port ${port}`));
        } else {
          setTimeout(check, 500);
        }
      });
      sock.connect(port, host);
    };
    check();
  });
}

console.log('=== StockGifts Launcher ===');
console.log('[1/3] Starting PostgreSQL on port 5434...');
const db = spawn(process.execPath, ['infrastructure/scripts/db.mjs'], { stdio: 'inherit' });

await waitPort(5434);
console.log('✓ PostgreSQL is ready on port 5434');

console.log('[2/3] Starting Backend API on port 4000...');
const api = spawn(process.execPath, ['backend/dist/main.js'], { stdio: 'inherit' });

await waitPort(4000);
console.log('✓ Backend API is ready on port 4000');

console.log('[3/3] Starting Next.js Web on port 3000...');
const web = spawn('npm', ['run', 'dev', '-w', 'apps/web'], { stdio: 'inherit', shell: true });

console.log('\n=============================================');
console.log('  StockGifts is running!');
console.log('  Frontend: http://localhost:3000');
console.log('  Backend:  http://localhost:4000');
console.log('  Postgres: 127.0.0.1:5434');
console.log('=============================================\n');

function shutdown() {
  console.log('\nGracefully shutting down services...');
  try { web.kill(); } catch {}
  try { api.kill(); } catch {}
  try { db.kill(); } catch {}
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

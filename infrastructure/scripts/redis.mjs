import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';

const dir = path.join(process.cwd(), 'infrastructure', 'data', 'redis');
fs.mkdirSync(dir, { recursive: true });
const bin = process.platform === 'win32'
  ? path.join(process.cwd(), 'infrastructure', 'bin', 'redis-server.exe')
  : path.join(process.cwd(), 'infrastructure', 'bin', 'redis-server');
const child = spawn(bin, [
  '--port', '6379',
  '--bind', '0.0.0.0',
  '--protected-mode', 'no',
  '--dir', dir,
  '--appendonly', 'yes',
  '--save', '60', '1000',
  '--maxmemory', '256mb',
  '--maxmemory-policy', 'noeviction',
], { stdio: 'inherit' });
child.on('exit', (code) => process.exit(code ?? 0));

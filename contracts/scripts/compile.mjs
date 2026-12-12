import fs from 'node:fs';
import path from 'node:path';
import solc from 'solc';

const root = process.cwd(); // stockgifts/
const srcDir = path.join(root, 'contracts', 'src');
const outDirs = [path.join(root, 'contracts', 'artifacts'), path.join(root, 'backend', 'artifacts')];
for (const d of outDirs) fs.mkdirSync(d, { recursive: true });

const sources = {};
for (const f of fs.readdirSync(srcDir)) {
  if (f.endsWith('.sol')) sources[f] = { content: fs.readFileSync(path.join(srcDir, f), 'utf8') };
}

function findImports(importPath) {
  try {
    if (importPath.startsWith('@openzeppelin/')) {
      return { contents: fs.readFileSync(path.join(root, 'node_modules', importPath), 'utf8') };
    }
    const p = path.join(srcDir, importPath.replace(/^\.\//, ''));
    if (fs.existsSync(p)) return { contents: fs.readFileSync(p, 'utf8') };
    return { error: 'File not found: ' + importPath };
  } catch (e) { return { error: e.message }; }
}

const input = {
  language: 'Solidity',
  sources,
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: 'cancun',
    outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } },
  },
};

const output = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }));
let failed = false;
for (const e of output.errors || []) {
  if (e.severity === 'error') { console.log(e.formattedMessage || e.message); failed = true; }
}
if (failed) process.exit(1);

const own = new Set(Object.keys(sources));
for (const [file, contracts] of Object.entries(output.contracts || {})) {
  if (!own.has(file)) continue;
  for (const [name, artifact] of Object.entries(contracts)) {
    const out = { contractName: name, abi: artifact.abi, bytecode: '0x' + artifact.evm.bytecode.object };
    for (const d of outDirs) fs.writeFileSync(path.join(d, name + '.json'), JSON.stringify(out));
    console.log('compiled', name, out.bytecode.length, 'chars');
  }
}
console.log('DONE');

import fs from 'node:fs';

const html = fs.readFileSync('qa/figma-design-Fin.Ai.html', 'utf8');

// Proper parse: stack-based tree reconstruction
const tokenRe = /<div layer-name="([^"]*)" style="([^"]*)">|<img ([^>]*)>|<\/div>|<span[^>]*>|<\/span>/g;
const stack = [];
const root = { name: 'ROOT', style: '', children: [], text: [] };
let m;
let currentText = [];

function fmtStyle(s) {
  const parts = [];
  const bg = s.match(/background(?:-image|-color)?:\s*([^;"]+)/); if (bg) parts.push('bg=' + bg[1].trim().slice(0, 90));
  const fs2 = s.match(/font-size:\s*([^;"]+)/); if (fs2) parts.push('fs=' + fs2[1]);
  const col = s.match(/color:\s*([^;"]+)/); if (col) parts.push('c=' + col[1].trim());
  const fw = s.match(/font-weight:\s*([^;"]+)/); if (fw) parts.push('fw=' + fw[1]);
  const fam = s.match(/font-family:\s*([^;"]+)/); if (fam) parts.push('ff=' + fam[1].trim().slice(0, 20));
  const pos = s.match(/position:\s*([^;"]+)/); if (pos) parts.push('pos=' + pos[1]);
  const br = s.match(/border-radius:\s*([^;"]+)/); if (br) parts.push('br=' + br[1]);
  const bw = s.match(/width:\s*([^;"]+)/); if (bw) parts.push('w=' + bw[1]);
  const bh = s.match(/height:\s*([^;"]+)/); if (bh) parts.push('h=' + bh[1]);
  const pad = s.match(/padding:\s*([^;"]+)/); if (pad) parts.push('pad=' + pad[1]);
  const bd = s.match(/border(?:-\w+)?:\s*([^;"]+)/); if (bd) parts.push('bd=' + bd[1].trim().slice(0, 50));
  const op = s.match(/opacity:\s*([^;"]+)/); if (op) parts.push('op=' + op[1]);
  const ls = s.match(/letter-spacing:\s*([^;"]+)/); if (ls) parts.push('ls=' + ls[1]);
  const tr = s.match(/text-transform:\s*([^;"]+)/); if (tr) parts.push('tr=' + tr[1]);
  const ff = s.match(/filter:\s*([^;"]+)/); if (ff) parts.push('filter=' + ff[1]);
  return parts.join(' ');
}

const allText = [];
for (const m3 of html.matchAll(/<div layer-name="([^"]*)" style="([^"]*)">([\s\S]*?)<\/div>/g)) {
  if (/^[a-z]$/.test(m3[1])) continue;
  const txt = m3[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (txt && txt.length > 1) allText.push(txt);
}
// dedupe consecutive
const deduped = [];
for (const t of allText) { if (deduped[deduped.length - 1] !== t) deduped.push(t); }

// Token-walk the full document
let textBuf = '';
const walk = () => {
  while ((m = tokenRe.exec(html)) !== null) {
    if (m[0] === '</div>') {
      if (stack.length > 0) {
        const node = stack.pop();
        node.text = (node.text.join(' ') + ' ' + textBuf).replace(/\s+/g, ' ').trim();
        textBuf = '';
        if (stack.length === 0) { /* done with root child */ }
        else stack[stack.length - 1].children.push(node);
      }
      continue;
    }
    if (m[1] !== undefined) {
      const node = { name: m[1], style: m[2], children: [], text: [], img: null };
      if (stack.length === 0) root.children.push(node);
      stack.push(node);
      textBuf = '';
    } else if (m[3] !== undefined) {
      const src = m[3].match(/src="([^"]+)"/);
      const w = m[3].match(/width:([^;"]+)/);
      const node = { name: 'IMG', style: m[3], children: [], text: [], img: src ? src[1] : '' };
      if (stack.length > 0) stack[stack.length - 1].children.push(node);
      else root.children.push(node);
    } else if (m[0] === '<span' || m[0] === '</span>') {
      continue;
    }
  }
};
walk();

// print tree with limited depth, skipping glyph layers
function print(node, depth, maxDepth = 4) {
  if (depth > maxDepth) return;
  const indent = '  '.repeat(depth);
  const t = node.text ? ' :: "' + node.text.slice(0, 90) + '"' : '';
  const im = node.img ? `  [IMG ${node.img.slice(0, 80)}]` : '';
  const st = node.style ? '  ' + fmtStyle(node.style) : '';
  console.log(`${indent}${node.name}${st}${im}${t}`);
  for (const c of node.children) print(c, depth + 1, maxDepth);
}
print(root, 0, 3);

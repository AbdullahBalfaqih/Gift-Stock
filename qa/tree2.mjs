import fs from 'node:fs';

const html = fs.readFileSync('qa/figma-design-Fin.Ai.html', 'utf8');
const tokenRe = /<div layer-name="([^"]*)" style="([^"]*)">|<img ([^>]*)>|<\/div>/g;
const root = { name: 'ROOT', style: '', children: [], text: '' };
const stack = [];
let m;

function addText(node, t) { node.text = (node.text + ' ' + t).replace(/\s+/g, ' ').trim(); }

for (const tok of html.matchAll(tokenRe)) {
  if (tok[0] === '</div>') {
    if (stack.length) {
      const node = stack.pop();
      if (stack.length) stack[stack.length - 1].children.push(node);
      else root.children.push(node);
    }
  } else if (tok[1] !== undefined) {
    const node = { name: tok[1], style: tok[2], children: [], text: '', img: null };
    stack.push(node);
  } else if (tok[3] !== undefined) {
    const src = (tok[3].match(/src="([^"]+)"/) || [])[1] || '';
    const node = { name: 'IMG', style: tok[3], children: [], text: '', img: src };
    if (stack.length) stack[stack.length - 1].children.push(node);
    else root.children.push(node);
  }
}
// collect inner text: walk spans separately — simpler: for each div, gather text from its serialized inner HTML
function innerText(node) {
  return node.children.map(c => c.text || c.name).filter(Boolean).join(' ');
}

function fmtStyle(s) {
  const parts = [];
  const bg = s.match(/background(?:-image|-color)?:\s*([^;"]+)/); if (bg) parts.push('bg=' + bg[1].trim().slice(0, 80));
  const fs2 = s.match(/font-size:\s*([^;"]+)/); if (fs2) parts.push('fs=' + fs2[1]);
  const col = s.match(/color:\s*([^;"]+)/); if (col) parts.push('c=' + col[1].trim());
  const fw = s.match(/font-weight:\s*([^;"]+)/); if (fw) parts.push('fw=' + fw[1]);
  const br = s.match(/border-radius:\s*([^;"]+)/); if (br) parts.push('br=' + br[1]);
  const pos = s.match(/position:\s*([^;"]+)/); if (pos) parts.push('pos=' + pos[1]);
  const w = s.match(/width:\s*([^;"]+)/); if (w) parts.push('w=' + w[1]);
  const pad = s.match(/padding:\s*([^;"]+)/); if (pad) parts.push('pad=' + pad[1]);
  const bd = s.match(/border:\s*([^;"]+)/); if (bd) parts.push('bd=' + bd[1].trim().slice(0, 40));
  return parts.join(' ');
}

function print(node, depth, maxDepth = 5) {
  if (depth > maxDepth) return;
  // skip glyph-only nodes (single char names)
  const isGlyph = /^[a-z0-9]$/.test(node.name);
  if (isGlyph && depth > 2) return;
  const indent = '  '.repeat(depth);
  const st = node.style ? '  ' + fmtStyle(node.style) : '';
  const txt = node.text ? '  "' + node.text.slice(0, 100) + '"' : '';
  const im = node.img ? '  [IMG ' + node.img.slice(0, 70) + ']' : '';
  console.log(`${indent}${node.name}${st}${im}${txt}`);
  for (const c of node.children) print(c, depth + 1, maxDepth);
}
print(root, 0, 4);

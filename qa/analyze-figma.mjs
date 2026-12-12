import fs from 'node:fs';

const html = fs.readFileSync('qa/figma-design-Fin.Ai.html', 'utf8');
const layers = [...html.matchAll(/<div layer-name="([^"]*)" style="([^"]*)">([\s\S]*?)<\/div>/g)];

function fmt(s) {
  const out = {};
  const bg = s.match(/background:\s*([^;"]+)/); if (bg) out.bg = bg[1].trim();
  const fs2 = s.match(/font-size:\s*([^;"]+)/); if (fs2) out.fs = fs2[1].trim();
  const col = s.match(/color:\s*([^;"]+)/); if (col) out.color = col[1].trim();
  const bd = s.match(/border(?:-radius)?:\s*([^;"]+)/); if (bd) out.border = bd[1].trim();
  const fw = s.match(/font-weight:\s*([^;"]+)/); if (fw) out.fw = fw[1].trim();
  return out;
}

console.log('--- ALL LAYERS (depth-ordered structure) ---');
for (const l of layers) {
  const m = fmt(l[2]);
  const parts = [];
  if (m.bg) parts.push('bg:' + m.bg.slice(0, 60));
  if (m.fs) parts.push('fs:' + m.fs);
  if (m.color) parts.push('c:' + m.color);
  if (m.fw) parts.push('fw:' + m.fw);
  if (m.border) parts.push('br:' + m.border);
  const txt = l[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  console.log(`${l[1]}  [${parts.join(' | ')}]  ${txt}`);
}

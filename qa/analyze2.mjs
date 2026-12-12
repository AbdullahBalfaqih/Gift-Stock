import fs from 'node:fs';

const html = fs.readFileSync('qa/figma-design-Fin.Ai.html', 'utf8');

// Reconstruct a rough tree: strip inner tags, keep layer-name + style + aggregated text
const stack = [];
const re = /<div layer-name="([^"]*)" style="([^"]*)">|<\/div>/g;
let m;
const tree = [];
let depth = 0;
let curText = '';
let collecting = null;

// Simpler: split top-level by known headers using index scanning
const headers = [...html.matchAll(/<div layer-name="Header" style="([^"]*)">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/g)];
console.log('HEADER SECTIONS FOUND:', headers.length);

// Extract unique font-family values
const fonts = new Set();
for (const m2 of html.matchAll(/font-family:\s*([^;"]+)/g)) fonts.add(m2[1].trim());
console.log('FONTS:', [...fonts]);

// Extract unique font-sizes
const sizes = new Set();
for (const m2 of html.matchAll(/font-size:\s*([^;"]+)/g)) sizes.add(m2[1].trim());
console.log('FONT SIZES:', [...sizes].sort());

// Extract unique colors
const colors = new Set();
for (const m2 of html.matchAll(/color:\s*([^;"]+)/g)) colors.add(m2[1].trim());
console.log('TEXT COLORS:', [...colors]);

// Gather all plain text in document order, with the nearest layer-name
const texts = [];
for (const m3 of html.matchAll(/<div layer-name="([^"]*)" style="([^"]*)">([\s\S]*?)<\/div>/g)) {
  const name = m3[1];
  if (/^[a-z]$/.test(name)) continue; // skip single glyphs
  const txt = m3[3].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (txt && txt.length > 2) texts.push(name + ' :: ' + txt.slice(0, 160));
}
console.log('--- ALL MEANINGFUL TEXT (unique) ---');
const seen = new Set();
for (const t of texts) { if (!seen.has(t)) { seen.add(t); console.log(t); } }

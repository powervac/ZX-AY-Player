// node build.js  -> pt2player.html (single self-contained file)
const fs = require('fs'), p = require('path');
const src = f => fs.readFileSync(p.join(__dirname, f), 'utf8');
const order = ['src/ay.js', 'src/z80.js', 'src/pt2.js', ...fs.readdirSync(p.join(__dirname, 'src')).filter(f => /^fmt_.*\.js$/.test(f)).map(f => 'src/' + f), 'src/ui.js'];
let app = order.map(src).join('\n');
// register formats declared via FORMAT_DEFS
const html = src('src/template.html')
  .replace('/*LAME*/', () => src('lame.min.js').replace(/<\/script/gi, '<\\/script'))
  .replace('/*APP*/', () => app.replace(/<\/script/gi, '<\\/script'));
fs.writeFileSync(p.join(__dirname, 'pt2player.html'), html);
console.log('pt2player.html', (html.length / 1024) | 0, 'KB');

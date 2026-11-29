// node src/test.js <module> <out.raw>  -> renders module to raw s16le stereo 44100
const fs = require('fs'), vm = require('vm');
let code = '';
for (const f of ['ay.js', 'z80.js', 'pt2.js', ...fs.readdirSync(__dirname).filter(f => /^fmt_.*\.js$/.test(f))]) code += fs.readFileSync(__dirname + '/' + f, 'utf8') + '\n';
code += 'this.exports = {FORMATS, renderModule};';
const ctx = {}; vm.runInNewContext(code, ctx);
const { FORMATS, renderModule } = ctx.exports;
const ext = process.argv[2].split('.').pop().toLowerCase();
const bytes = new Uint8Array(fs.readFileSync(process.argv[2]));
const f = FORMATS.find(f => f.exts.includes(ext));
const p = f.create(bytes, ext);
console.log(f.name, '| title:', p.title, '| tempo', p.tempo);
const r = renderModule(p, { maxSeconds: 1800, loops: +(process.argv[4] || 1) });
console.log('frames', r.frames, 'sec', (r.frames / r.frameRate).toFixed(1));
let peak = 0; for (const v of r.L) peak = Math.max(peak, Math.abs(v)); console.log('peak', peak.toFixed(3));
const out = Buffer.alloc(r.L.length * 4);
for (let i = 0; i < r.L.length; i++) {
  out.writeInt16LE((Math.max(-1, Math.min(1, r.L[i])) * 32767) | 0, i * 4);
  out.writeInt16LE((Math.max(-1, Math.min(1, r.R[i])) * 32767) | 0, i * 4 + 2);
}
fs.writeFileSync(process.argv[3], out);

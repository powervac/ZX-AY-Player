function openModule(bytes, fileName) {
  const ext = (fileName.split('.').pop() || '').toLowerCase();
  const byExt = FORMATS.filter(f => f.exts.includes(ext));
  const errs = [];
  for (const f of [...byExt, ...FORMATS.filter(f => !byExt.includes(f))]) {
    try { return { fmt: f.name, player: f.create(bytes, ext) }; } catch (e) { errs.push(f.name + ': ' + e.message); }
  }
  throw new Error('Не удалось разобрать файл.\n' + errs.join('\n'));
}

async function encodeMP3(res, kbps, onProgress) {
  const enc = new lamejs.Mp3Encoder(2, res.rate, kbps), out = [], blk = 1152 * 8;
  const toI16 = a => { const o = new Int16Array(a.length); for (let i = 0; i < a.length; i++) { const v = Math.max(-1, Math.min(1, a[i])); o[i] = v < 0 ? v * 32768 : v * 32767; } return o; };
  const l = toI16(res.L), r = toI16(res.R);
  for (let i = 0; i < l.length; i += blk) {
    const b = enc.encodeBuffer(l.subarray(i, i + blk), r.subarray(i, i + blk));
    if (b.length) out.push(new Uint8Array(b));
    if (onProgress) onProgress(i / l.length);
    if (((i / blk) & 31) === 0) await new Promise(r => setTimeout(r, 0)); // let the UI repaint
  }
  const e = enc.flush(); if (e.length) out.push(new Uint8Array(e));
  return new Blob(out, { type: 'audio/mpeg' });
}
// AY register stream as .psg (for snapshots whose music is not a known module)
function makePSG(player, maxFrames) {
  const out = [0x50, 0x53, 0x47, 0x1a, 0, 50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], regs = [new Uint8Array(16), new Uint8Array(16)], last = new Array(16).fill(-1);
  for (let f = 0; f < maxFrames; f++) {
    regs[0][13] = 255;
    if (!player.frame(regs[0], regs[1])) break;
    for (let r = 0; r < 14; r++) { const v = regs[0][r]; if (r === 13 ? v !== 255 : v !== last[r]) { out.push(r, v); last[r] = v; } }
    out.push(0xff);
  }
  return new Blob([new Uint8Array(out)], { type: 'application/octet-stream' });
}

function encodeWAV(res) {
  const n = res.L.length, buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, 2, true); v.setUint32(24, res.rate, true); v.setUint32(28, res.rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    const a = Math.max(-1, Math.min(1, res.L[i])), b = Math.max(-1, Math.min(1, res.R[i]));
    v.setInt16(44 + i * 4, a < 0 ? a * 32768 : a * 32767, true); v.setInt16(46 + i * 4, b < 0 ? b * 32768 : b * 32767, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

(function () {
  const $ = id => document.getElementById(id);
  let res = null, baseName = 'track', actx = null, src = null, startedAt = 0, offset = 0, playing = false, raf = 0;
  const status = t => { $('status').textContent = t; };
  const fmtT = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

  let curPlayer = null, curBytes = null, curName = '', lastDur = 0, nodes = null;
  async function load(file) {
    stop(); res = null; $('save').disabled = $('savewav').disabled = $('play').disabled = true;
    baseName = file.name.replace(/\.[^.]+$/, '');
    try { curBytes = new Uint8Array(await file.arrayBuffer()); curName = file.name; } catch (e) { status('Ошибка: ' + e.message); return; }
    offset = 0; lastDur = 0; await build(true);
  }
  async function build(autoplay) {
    if (!curBytes) return;
    const wasPlaying = playing; stop();
    try {
      status('Разбор и рендер…'); await new Promise(r => setTimeout(r, 20));
      const m = openModule(curBytes, curName);
      res = renderModule(m.player, { maxSeconds: 1800, loops: +$('loops').value, speed: +$('speed').value / 100, pitch: +$('pitch').value / 100 });
      const dur = res.L.length / res.rate;
      if (lastDur) offset = offset / lastDur * dur; lastDur = dur; // keep the relative position when speed/loops change
      curPlayer = m.player; $('savemod').hidden = !(m.player.extracted || m.fmt.startsWith('ZX snapshot'));
      $('savemod').textContent = m.player.extracted ? 'Сохранить .' + m.player.extracted.ext.toUpperCase() : 'Сохранить PSG';
      $('title').textContent = m.player.title || baseName;
      $('meta').textContent = m.fmt + ' · ' + fmtT(dur) + ' · ' + curName;
      $('seek').max = dur; offset = Math.min(offset, dur); $('seek').value = offset; $('time').textContent = fmtT(offset) + ' / ' + fmtT(dur);
      $('save').disabled = $('savewav').disabled = $('play').disabled = false;
      status('Готово'); if (autoplay || wasPlaying) play();
    } catch (e) { res = null; status('Ошибка: ' + e.message); }
  }
  function ensureCtx() { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); return actx; }
  function play() {
    if (!res || playing) return;
    const c = ensureCtx(); c.resume();
    const buf = c.createBuffer(2, res.L.length, res.rate); buf.copyToChannel(res.L, 0); buf.copyToChannel(res.R, 1);
    src = c.createBufferSource(); src.buffer = buf; src.connect(c.destination);
    src.onended = () => { if (playing && c.currentTime - startedAt >= buf.duration - 0.05) { stop(); offset = 0; tick(); } };
    // live white-noise overlay (baked into the file on export)
    const nb = c.createBuffer(2, c.sampleRate * 2, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = nb.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const ns = c.createBufferSource(); ns.buffer = nb; ns.loop = true;
    const gain = c.createGain(); gain.gain.value = noiseGain(); ns.connect(gain); gain.connect(c.destination); ns.start();
    nodes = { ns, gain };
    startedAt = c.currentTime - offset; src.start(0, offset); playing = true; $('play').textContent = '⏸ Пауза'; loop();
  }
  function stop() {
    if (src) { src.onended = null; try { src.stop(); } catch (e) {} src = null; }
    if (nodes) { try { nodes.ns.stop(); } catch (e) {} nodes = null; }
    if (playing && actx) offset = actx.currentTime - startedAt;
    playing = false; cancelAnimationFrame(raf); $('play').textContent = '▶ Играть';
  }
  function tick() {
    const dur = res ? res.L.length / res.rate : 0;
    const t = playing ? actx.currentTime - startedAt : offset;
    $('seek').value = t; $('time').textContent = fmtT(Math.min(t, dur)) + ' / ' + fmtT(dur);
  }
  const noiseGain = () => +$('noise').value / 100 * 0.25;
  // returns a copy of the render with white noise mixed in (deterministic), for saving
  function withNoise(r) {
    const g = noiseGain(); if (!g) return r;
    const L = new Float32Array(r.L.length), R = new Float32Array(r.R.length); let s = 12345;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2147483648 - 1; };
    for (let i = 0; i < L.length; i++) { L[i] = r.L[i] + rnd() * g; R[i] = r.R[i] + rnd() * g; }
    return { ...r, L, R };
  }
  function loop() { tick(); if (playing) raf = requestAnimationFrame(loop); }

  $('loops').addEventListener('change', () => build(false));
  const lbl = () => { $('speedv').textContent = $('speed').value + '%'; $('pitchv').textContent = $('pitch').value + '%'; $('noisev').textContent = $('noise').value + '%'; };
  for (const id of ['speed', 'pitch']) { $(id).addEventListener('input', lbl); $(id).addEventListener('change', () => build(false)); }
  $('noise').addEventListener('input', () => { lbl(); if (nodes) nodes.gain.gain.value = noiseGain(); });
  $('fxreset').addEventListener('click', () => { $('speed').value = 100; $('pitch').value = 100; $('noise').value = 0; lbl(); build(false); });
  window.ptLoad = load; // used by the Windows host to open a file passed on the command line
  $('file').addEventListener('change', e => e.target.files[0] && load(e.target.files[0]));
  $('play').addEventListener('click', () => { playing ? stop() : play(); });
  $('seek').addEventListener('input', e => { const was = playing; stop(); offset = +e.target.value; tick(); if (was) play(); });
  const dl = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); };
  $('save').addEventListener('click', async () => {
    if (!res) return; const btn = $('save'); btn.disabled = true; status('Кодирование MP3… 0%'); await new Promise(r => setTimeout(r, 20));
    try {
      const blob = await encodeMP3(withNoise(res), +$('kbps').value, p => { status('Кодирование MP3… ' + Math.round(p * 100) + '%'); });
      dl(blob, baseName + '.mp3'); status('Готово: ' + baseName + '.mp3 (' + (blob.size / 1024 | 0) + ' КБ)');
    } catch (e) { status('Ошибка кодирования: ' + e.message); }
    btn.disabled = false;
  });
  $('savemod').addEventListener('click', () => {
    if (!curPlayer) return;
    if (curPlayer.extracted) { const x = curPlayer.extracted; dl(new Blob([x.data], { type: 'application/octet-stream' }), baseName + '.' + x.ext); status('Сохранён модуль .' + x.ext + ' (' + x.data.length + ' байт)'); return; }
    status('Экспорт PSG…');
    const blob = makePSG(openModule(curBytes, curName).player, 9000);
    dl(blob, baseName + '.psg'); status('Сохранён ' + baseName + '.psg (' + (blob.size / 1024 | 0) + ' КБ)');
  });
  $('savewav').addEventListener('click', () => { if (res) { dl(encodeWAV(withNoise(res)), baseName + '.wav'); status('Сохранено WAV'); } });
  const dz = document.body;
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('drag'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('drag'); e.dataTransfer.files[0] && load(e.dataTransfer.files[0]); });
})();

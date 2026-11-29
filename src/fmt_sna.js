// ZX Spectrum snapshot (.sna, 48K/128K): look for known AY modules in memory, otherwise run the snapshot's Z80 code and capture AY writes
const SNA_SIZES = { 49179: 48, 131103: 128, 147487: 128 };

class SNAPlayer {
  constructor(b, mode) { // mode: 'int' = call only the interrupt handler every frame, 1 = run everything with interrupts forced on, 0 = run everything
    const kind = SNA_SIZES[b.length]; if (!kind) throw new Error('SNA: неверный размер файла');
    const mem = new Uint8Array(65536); mem.set(b.subarray(27, 27 + 49152), 0x4000);
    this.banks = null; this.cur = 0;
    let pc, p7 = 0;
    const c0 = { sp: u16(b, 23) };
    if (kind === 48) { pc = mem[c0.sp] | (mem[(c0.sp + 1) & 0xffff] << 8); c0.sp = (c0.sp + 2) & 0xffff; }
    else {
      pc = u16(b, 49179); p7 = b[49181]; this.cur = p7 & 7;
      const banks = []; banks[5] = mem.slice(0x4000, 0x8000); banks[2] = mem.slice(0x8000, 0xc000); banks[this.cur] = mem.slice(0xc000);
      let o = 49183; for (let i = 0; i < 8; i++) if (!banks[i]) { banks[i] = b.slice(o, o + 16384); o += 16384; if (banks[i].length < 16384) throw new Error('SNA: обрезанный файл'); }
      this.banks = banks;
    }
    this.roms = kind === 48 ? [snaRom('r48')] : [snaRom('r128a'), snaRom('r128b')]; this.romSel = kind === 48 ? 0 : (p7 >> 4) & 1;
    mem.set(this.roms[this.romSel], 0);
    this.mem = mem; this.snapBanks = this.banks;
    this.ay = new Uint8Array(16); this.sel = 0; this.w13 = false; this.writes = 0;
    this.beeper = { start: 0, ev: [] }; this.beepLevel = 0; this.locked = (p7 & 32) !== 0;
    const self = this;
    const c = this.cpu = new Z80(mem, {
      out(port, v) {
        if (!(port & 1)) { const l = (v >> 4) & 1; if (l !== self.beepLevel) { self.beepLevel = l; self.beeper.ev.push([Math.max(0, self.cpu.t), l]); } }
        if ((port & 0xc002) === 0xc000) self.sel = v & 15;
        else if ((port & 0xc002) === 0x8000) { if (self.sel < 14) self.ay[self.sel] = v; if (self.sel === 13) self.w13 = true; self.writes++; }
        else if (self.banks && (port & 0x8002) === 0 && !self.locked) {
          const rs = (v >> 4) & 1; if (rs !== self.romSel) { self.romSel = rs; mem.set(self.roms[rs], 0); }
          const nb = v & 7; if (nb !== self.cur) { self.banks[self.cur].set(mem.subarray(0xc000)); mem.set(self.banks[nb], 0xc000); self.cur = nb; }
          if (v & 32) self.locked = true;
        }
      },
      in(port) { return (port & 0xc002) === 0xc000 ? self.ay[self.sel] : 0xff; }
    });
    c.rom = 0x4000; c.i = b[0]; c.l2 = b[1]; c.h2 = b[2]; c.e2 = b[3]; c.d2 = b[4]; c.c2 = b[5]; c.b2 = b[6]; c.f2 = b[7]; c.a2 = b[8];
    c.l = b[9]; c.h = b[10]; c.e = b[11]; c.d = b[12]; c.c = b[13]; c.b = b[14]; c.iy = u16(b, 15); c.ix = u16(b, 17);
    c.iff1 = c.iff2 = mode === 1 ? 1 : (b[19] >> 2) & 1; c.r = b[20]; c.f = b[21]; c.a = b[22]; c.sp = c0.sp; c.im = b[25] & 3; c.pc = pc;
    this.hnd = 0;
    if (mode === 'int') { // IM2: the player lives behind the vector at I*256+255, so call it directly 50 times a second
      if (c.im !== 2) throw new Error('SNA: не IM2');
      this.hnd = mem[(c.i << 8) | 255] | (mem[((c.i << 8) | 255) + 1 & 0xffff] << 8); this.sp0 = c.sp;
      if (this.hnd < 0x4000) throw new Error('SNA: обработчик прерывания в ПЗУ');
    }
    this.title = 'SNA ' + kind + 'K'; this.clock = 1773400; this.frameRate = 50; this.maxFrames = 180 * 50; this.n = 0; this.started = false; this.quiet = 0; this.still = 0; this.prev = new Uint8Array(16);
  }
  frame(regs) {
    if (this.n++ >= this.maxFrames) return false;
    if (!this.started) { for (let i = 0; i < 1500 && !this.writes; i++) this.run(); this.started = true; } // skip the silent intro before the music starts
    this.run();
    for (let i = 0; i < 13; i++) regs[i] = this.ay[i];
    if (this.w13) regs[13] = this.ay[13];
    this.quiet = (this.ay[8] | this.ay[9] | this.ay[10]) & 31 ? 0 : this.quiet + 1;
    let same = true; for (let i = 0; i < 13; i++) if (regs[i] !== this.prev[i]) { same = false; this.prev[i] = regs[i]; }
    this.still = same ? this.still + 1 : 0;
    return this.quiet < 250 && this.still < 250; // 5 s of silence or of frozen registers = the tune is over
  }
  run() {
    const c = this.cpu; c.t -= AY_FRAME_T; if (c.t < 0) c.t = 0;
    this.w13 = false; this.beeper = { start: this.beepLevel, ev: [] };
    if (this.hnd) {
      c.sp = (this.sp0 - 2) & 0xffff; this.mem[c.sp] = this.mem[(c.sp + 1) & 0xffff] = 0;; // return address 0 ends the call
      c.iff1 = c.iff2 = 0; c.pc = this.hnd; c.halted = false; c.t = 0;
      while (c.pc !== 0 && c.t < AY_FRAME_T * 2) c.step();
    } else {
    let pending = true;
    while (c.t < AY_FRAME_T) {
      if (pending) { if (c.interrupt()) pending = false; else if (c.t > 48) pending = false; }
      c.step();
    }
    }
  }
}

// memory images to search for modules: every RAM bank (128K) or the flat 48K image
function snaImages(b) {
  const kind = SNA_SIZES[b.length], imgs = [b.subarray(27, 27 + 49152)];
  if (kind === 128) {
    const cur = b[49181] & 7, ram = b.subarray(27, 27 + 49152); const banks = {}; banks[5] = ram.subarray(0, 16384); banks[2] = ram.subarray(16384, 32768); banks[cur] = ram.subarray(32768);
    let o = 49183; for (let i = 0; i < 8; i++) if (!banks[i]) { banks[i] = b.subarray(o, o + 16384); o += 16384; }
    for (let i = 0; i < 8; i++) imgs.push(banks[i]);
  }
  return imgs;
}
// SQ-Tracker modules keep absolute pointers: the sample table pointer is always module address + 10
function snaFindSQT(b) {
  const found = [], kind = SNA_SIZES[b.length], imgs = [{ d: b.subarray(27, 27 + 49152), base: 0x4000 }];
  if (kind === 128) { const all = snaImages(b); for (let i = 1; i < all.length; i++) imgs.push({ d: all[i], base: 0xc000 }); }
  const fmt = FORMATS.find(f => f.exts.includes('sqt'));
  for (const { d, base } of imgs) {
    for (let o = 0; o + 12 <= d.length; o++) {
      const addr = base + o, w = i => d[o + i] | (d[o + i + 1] << 8);
      const smp = w(2), orn = w(4), pat = w(6), pos = w(8);
      if (smp !== addr + 10 || !(smp < orn && orn < pat && pat < pos) || w(10) < pos || w(0) < 100 || w(0) > 0x8000) continue;
      try {
        const data = d.slice(o, o + Math.min(Math.max(w(0), pos - addr + 14 + 7 * 255), d.length - o)), p = fmt.create(data, 'sqt'), regs = new Uint8Array(16);
        for (let k = 0; k < 100; k++) if (!p.frame(regs)) break;
        found.push({ fmt: fmt.name, data, ext: 'sqt', size: data.length });
      } catch (e) { /* not a real module */ }
    }
  }
  return found;
}
function snaFindModules(b) {
  const sigs = [['ProTracker 3.', 'pt3', 0], ['Vortex Tracker II', 'pt3', 0], ['Module: ', 'ftc', 0], ['ZXAYEMUL', 'ay', 0], ['psm1', 'psm', 8],
    ['SOUND TRACKER v', 'stc', 7], ['SONG BY ST COMPIL', 'stc', 7], ['SONG BY MB COMPIL', 'stc', 7]]; // [signature, extension, offset of the signature inside the module]
  const found = [];
  for (const img of snaImages(b)) {
    const text = String.fromCharCode.apply(null, img.length > 60000 ? Array.from(img) : img);
    for (const [s, ext, back] of sigs) {
      for (let i = text.indexOf(s); i >= 0; i = text.indexOf(s, i + 1)) {
        try {
          const fmt = FORMATS.find(f => f.exts.includes(ext)), data = img.slice(i - back);
          const p = fmt.create(data, ext), regs = new Uint8Array(16);
          for (let k = 0; k < 100; k++) if (!p.frame(regs)) break;
          found.push({ fmt: fmt.name, data, ext, size: data.length });
        } catch (e) { /* not a real module */ }
      }
    }
  }
  const seen = new Set(); // the same module is visible in the flat image and in its bank
  return found.concat(snaFindSQT(b)).filter(m => { const k = m.size + ':' + m.data.slice(0, 64).join(); return !seen.has(k) && seen.add(k); });
}

// Runs the snapshot for up to 6 minutes of music and looks for the point where the AY register stream starts repeating:
// the repeating part is one full pass of the tune (loop start .. loop end). Without a loop the whole run is kept.
function snaRecord(sp) {
  const W = 100, MAXF = 45000, B = 1000003, BW = (() => { let r = 1; for (let i = 0; i < W; i++) r = Math.imul(r, B); return r; })();
  const frames = [], H = [], loud = [], seen = new Map(), cands = [], regs = new Uint8Array(16);
  sp.maxFrames = MAXF; let wh = 0, found = null, nonsilent = 0;
  const eq = (i, j) => H[i] === H[j];
  while (frames.length < MAXF) {
    regs[13] = 255; if (!sp.frame(regs)) break;
    const f = new Uint8Array(16); let h = 2166136261; for (let i = 0; i < 14; i++) { f[i] = regs[i]; h = Math.imul(h ^ f[i], 16777619); }
    const t = frames.length; frames.push(f); H.push(h >>> 0);
    const l = ((f[8] | f[9] | f[10]) & 31) ? 1 : 0; loud.push(l); nonsilent += l - (t >= W ? loud[t - W] : 0);
    wh = (Math.imul(wh, B) + H[t] - (t >= W ? Math.imul(H[t - W], BW) : 0)) | 0;
    if (t >= W - 1 && nonsilent >= W / 4) {
      const prev = seen.get(wh);
      if (prev !== undefined && t - prev >= 25 && cands.length < 200) cands.push({ s: prev - W + 1, P: t - prev, upto: prev - W + 1 });
      seen.set(wh, t);
    }
    if (t % 200 === 199) {
      const N = frames.length;
      for (let k = cands.length - 1; k >= 0; k--) {
        const c = cands[k]; let i = c.upto;
        while (i < N - c.P && eq(i, i + c.P)) i++;
        c.upto = i;
        if (i < N - c.P) cands.splice(k, 1); // the repetition broke: just a repeated bar, not the loop
        else if (N - c.s >= Math.max(2 * c.P, Math.min(5 * c.P, 2000)) && (!found || c.s < found.s)) found = c; // repeated at least twice (a short phrase: five times)
      }
      if (found) break;
    }
  }
  let out, loop = null;
  if (found) {
    let a = found.s; while (a > 0 && eq(a - 1, a - 1 + found.P)) a--;
    out = frames.slice(a, a + found.P); loop = 0;
  } else {
    let a = 0, e = frames.length; while (a < e && !loud[a]) a++; while (e > a && !loud[e - 1]) e--;
    out = frames.slice(a, Math.min(frames.length, e + 25));
  }
  if (!out.length) throw new Error('SNA: пустая запись');
  const sec = Math.round(out.length / 50);
  return new DumpPlayer(out.length, (f, t) => t.set(out[f]), { title: sp.title + (found ? ', цикл ' + sec + ' с' : ', ' + sec + ' с без цикла'), clock: 1773400, rate: 50, loop });
}

function createSNA(b) {
  if (!SNA_SIZES[b.length]) throw new Error('SNA: неверный размер файла');
  const mods = snaFindModules(b);
  if (mods.length) {
    const m = mods[0], f = FORMATS.find(x => x.name === m.fmt), p = f.create(m.data, m.ext);
    p.extracted = { ext: m.ext, data: m.data };
    p.title = (p.title ? p.title + ' ' : '') + '[из SNA' + (mods.length > 1 ? ', 1 из ' + mods.length : '') + ']';
    return p;
  }
  for (const force of ['int', 0, 1]) { // no known module: the AY register stream gets exported as PSG instead
    // run 4 s of the snapshot; music must write AY registers
    let probe; try { probe = new SNAPlayer(b, force); } catch (e) { continue; }
    const regs = new Uint8Array(16);
    for (let i = 0; i < 200; i++) probe.frame(regs);
    if (probe.writes > 20) return snaRecord(new SNAPlayer(b, force));
  }
  throw new Error('SNA: AY-музыка не найдена (снимок не пишет в AY)');
}
FORMATS.push({ name: 'ZX snapshot (SNA)', exts: ['sna'], create: b => createSNA(b) });

// Synthesized Web Audio sound effects. Each sound has a synth fallback; if
// SOUND_OVERRIDES in manifest.js points at a file, the file plays instead.
import { SOUND_OVERRIDES } from './manifest.js';

let ctx = null;
let master = null;
let sfxBus = null;
let noiseBuf = null;
const buffers = {};
let listenerPos = { x: 0, z: 0 };

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.7;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  loadOverrides();
}

async function loadOverrides() {
  for (const [key, src] of Object.entries(SOUND_OVERRIDES)) {
    if (!src) continue;
    const urls = Array.isArray(src) ? src : [src];
    try {
      buffers[key] = await Promise.all(urls.map(async (u) => ctx.decodeAudioData(await (await fetch(u)).arrayBuffer())));
    } catch (e) {
      console.warn(`[audio] Could not load override "${key}"; using synth.`, e);
    }
  }
}

export function setListener(x, z) { listenerPos = { x, z }; }
export function setMuted(m) { if (master) master.gain.value = m ? 0 : 0.7; }

function distGain(pos) {
  if (!pos) return 1;
  const dx = pos.x - listenerPos.x, dz = pos.z - listenerPos.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  return 1 / (1 + Math.max(0, d - 8) / 18);
}

function out(vol, pos) {
  const g = ctx.createGain();
  g.gain.value = vol * distGain(pos);
  g.connect(sfxBus);
  return g;
}

function playBuffer(key, vol, pos, { loop = false, rate = 1 } = {}) {
  const list = buffers[key];
  const src = ctx.createBufferSource();
  src.buffer = list[Math.floor(Math.random() * list.length)];
  src.loop = loop; src.playbackRate.value = rate;
  const g = out(vol, pos);
  src.connect(g); src.start();
  return { src, gain: g, stop: () => { try { src.stop(); } catch (_) {} } };
}

function noise(dur, t0 = ctx.currentTime) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.start(t0, Math.random() * 1.5, dur + 0.05);
  return src;
}

function env(g, t0, a, peak, dur) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
}

// ── synth recipes ───────────────────────────────────────────────────────────
const synth = {
  whoosh(vol, pos, power = 0.5) {
    const t = ctx.currentTime, dur = 0.22 + power * 0.18;
    const n = noise(dur);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(2400 + power * 1800, t + dur * 0.6);
    f.frequency.exponentialRampToValueAtTime(700, t + dur);
    const g = ctx.createGain(); env(g, t, dur * 0.4, 0.6 * vol, dur);
    n.connect(f); f.connect(g); g.connect(out(1, pos));
  },
  thud(vol, pos, heavy = false) {
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(heavy ? 120 : 190, t); o.frequency.exponentialRampToValueAtTime(heavy ? 45 : 70, t + 0.15);
    const g = ctx.createGain(); env(g, t, 0.005, 0.9 * vol, heavy ? 0.3 : 0.18);
    o.connect(g); g.connect(out(1, pos)); o.start(t); o.stop(t + 0.35);
    const n = noise(0.12); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = heavy ? 700 : 1300;
    const g2 = ctx.createGain(); env(g2, t, 0.003, 0.5 * vol, 0.1);
    n.connect(f); f.connect(g2); g2.connect(out(1, pos));
  },
  thudHeavy(vol, pos) { synth.thud(vol * 1.2, pos, true); },
  crunch(vol, pos) {
    const t = ctx.currentTime;
    for (let i = 0; i < 5; i++) {
      const tt = t + i * 0.025 + Math.random() * 0.02;
      const n = noise(0.05, tt); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 600 + Math.random() * 1200; f.Q.value = 2;
      const g = ctx.createGain(); env(g, tt, 0.002, 0.5 * vol, 0.06);
      n.connect(f); f.connect(g); g.connect(out(1, pos));
    }
  },
  glass(vol, pos) {
    const t = ctx.currentTime;
    const n = noise(0.5); const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 3000;
    const g = ctx.createGain(); env(g, t, 0.003, 0.7 * vol, 0.45);
    n.connect(f); f.connect(g); g.connect(out(1, pos));
    for (let i = 0; i < 9; i++) {
      const tt = t + Math.random() * 0.35;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 2500 + Math.random() * 4500;
      const gg = ctx.createGain(); env(gg, tt, 0.002, 0.18 * vol, 0.12 + Math.random() * 0.2);
      o.connect(gg); gg.connect(out(1, pos)); o.start(tt); o.stop(tt + 0.4);
    }
  },
  honk(vol, pos) {
    const t = ctx.currentTime;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
    const g = ctx.createGain(); env(g, t, 0.01, 0.35 * vol, 0.55);
    for (const fr of [392, 494]) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = fr * (0.97 + Math.random() * 0.06);
      o.connect(f); o.start(t); o.stop(t + 0.6);
    }
    f.connect(g); g.connect(out(1, pos));
  },
  oof(vol, pos) {
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const base = 150 + Math.random() * 120;
    o.frequency.setValueAtTime(base * 1.4, t); o.frequency.exponentialRampToValueAtTime(base * 0.7, t + 0.28);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 600; f1.Q.value = 5;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1000; f2.Q.value = 6;
    const g = ctx.createGain(); env(g, t, 0.02, 0.9 * vol, 0.32);
    o.connect(f1); o.connect(f2); f1.connect(g); f2.connect(g); g.connect(out(1, pos));
    o.start(t); o.stop(t + 0.35);
  },
  scannerBeep(vol) {
    const t = ctx.currentTime;
    for (const [dt, fr] of [[0, 1750], [0.11, 2350]]) {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = fr;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.exponentialRampToValueAtTime(0.18 * vol, t + dt + 0.005);
      g.gain.setValueAtTime(0.18 * vol, t + dt + 0.07);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.09);
      o.connect(g); g.connect(out(1)); o.start(t + dt); o.stop(t + dt + 0.1);
    }
  },
  buzzer(vol) {
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 110;
    const g = ctx.createGain(); env(g, t, 0.01, 0.25 * vol, 0.35);
    o.connect(g); g.connect(out(1)); o.start(t); o.stop(t + 0.4);
  },
  screech(vol, pos, dur = 1.1) {
    const t = ctx.currentTime;
    const n = noise(dur); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 8;
    f.frequency.setValueAtTime(2600, t); f.frequency.linearRampToValueAtTime(1500, t + dur);
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(1900, t); o.frequency.linearRampToValueAtTime(1300, t + dur);
    const og = ctx.createGain(); og.gain.value = 0.15;
    const g = ctx.createGain(); env(g, t, 0.03, 0.5 * vol, dur);
    n.connect(f); f.connect(g); o.connect(og); og.connect(g); g.connect(out(1, pos));
    o.start(t); o.stop(t + dur);
  },
  bump(vol, pos) { synth.thud(vol * 0.8, pos, true); synth.crunch(vol * 0.4, pos); },
  combo(vol, _pos, level = 1) {
    const t = ctx.currentTime;
    const notes = [523, 659, 784, 1047].slice(0, 1 + Math.min(3, level));
    notes.forEach((fr, i) => {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = fr;
      const g = ctx.createGain(); env(g, t + i * 0.06, 0.005, 0.12 * vol, 0.2);
      o.connect(g); g.connect(out(1)); o.start(t + i * 0.06); o.stop(t + i * 0.06 + 0.25);
    });
  },
};

export function play(name, { vol = 1, pos = null, arg } = {}) {
  if (!ctx) return;
  if (buffers[name]) { playBuffer(name, vol, pos); return; }
  synth[name]?.(vol, pos, arg);
}

// ── loops: car alarm, engine ────────────────────────────────────────────────
export function startCarAlarm(pos) {
  if (!ctx) return null;
  if (buffers.carAlarm) {
    const h = playBuffer('carAlarm', 0.5, pos, { loop: true });
    return { setPos: (p) => { h.gain.gain.value = 0.5 * distGain(p); }, stop: h.stop };
  }
  const o = ctx.createOscillator(); o.type = 'square';
  const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 2.2;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 320;
  o.frequency.value = 1000;
  lfo.connect(lfoGain); lfoGain.connect(o.frequency);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2500;
  const g = ctx.createGain(); g.gain.value = 0.0001;
  o.connect(f); f.connect(g); g.connect(sfxBus);
  o.start(); lfo.start();
  const set = (p) => { g.gain.setTargetAtTime(0.09 * distGain(p), ctx.currentTime, 0.05); };
  set(pos);
  return {
    setPos: set,
    stop: () => {
      g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.1);
      setTimeout(() => { try { o.stop(); lfo.stop(); } catch (_) {} }, 400);
    },
  };
}

let engine = null;
export function startEngine() {
  if (!ctx || engine) return;
  if (buffers.engine) {
    const h = playBuffer('engine', 0.25, null, { loop: true });
    engine = { set: (s) => { h.src.playbackRate.value = 0.7 + s * 0.05; }, stop: h.stop };
    return;
  }
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 45;
  const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 22.5;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
  const g = ctx.createGain(); g.gain.value = 0.07;
  o.connect(f); o2.connect(f); f.connect(g); g.connect(master);
  o.start(); o2.start();
  engine = {
    set: (speed) => {
      const fr = 38 + speed * 3.2;
      o.frequency.setTargetAtTime(fr, ctx.currentTime, 0.1);
      o2.frequency.setTargetAtTime(fr / 2, ctx.currentTime, 0.1);
      f.frequency.setTargetAtTime(200 + speed * 18, ctx.currentTime, 0.1);
    },
    stop: () => { g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.2); setTimeout(() => { try { o.stop(); o2.stop(); } catch (_) {} }, 600); },
  };
}
export function setEngine(speed) { engine?.set(speed); }
export function stopEngine() { engine?.stop(); engine = null; }

// ── police siren loop (one shared loop; volume follows the nearest cop) ─────
export function startSiren() {
  if (!ctx) return null;
  if (buffers.siren) {
    const h = playBuffer('siren', 0, null, { loop: true });
    return { set: (v) => { h.gain.gain.setTargetAtTime(0.35 * v, ctx.currentTime, 0.1); }, stop: h.stop };
  }
  // classic wail: a triangle swept up and down by a slow LFO
  const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 950;
  const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.32;
  const lfoGain = ctx.createGain(); lfoGain.gain.value = 380;
  lfo.connect(lfoGain); lfoGain.connect(o.frequency);
  const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 475;
  lfoGain.connect(o2.frequency);
  const o2g = ctx.createGain(); o2g.gain.value = 0.25;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
  const g = ctx.createGain(); g.gain.value = 0.0001;
  o.connect(f); o2.connect(o2g); o2g.connect(f); f.connect(g); g.connect(sfxBus);
  o.start(); o2.start(); lfo.start();
  return {
    set: (v) => { g.gain.setTargetAtTime(Math.max(0.0001, 0.07 * v), ctx.currentTime, 0.1); },
    stop: () => {
      g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.15);
      setTimeout(() => { try { o.stop(); o2.stop(); lfo.stop(); } catch (_) {} }, 600);
    },
  };
}

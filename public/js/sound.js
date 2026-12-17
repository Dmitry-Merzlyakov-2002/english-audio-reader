// Block 9B: procedural sound engine (Web Audio API, zero audio files).
// Only sine/triangle/sawtooth voices are used; every note has an exponential envelope,
// passes a compressor and (optionally) a synthesized stereo convolution reverb.
export const SOUND_THEMES = Object.freeze(["rammstein", "rusty-parchment", "rusty-lake", "midnight-glow", "editorial-light", "stalker-pda"]);
export const UI_TYPES = Object.freeze(["tap", "flip", "good", "easy", "again", "bookmark", "complete", "relic", "tv", "stash", "expedition"]);
export const WEATHERS = Object.freeze(["theme", "rain", "fireplace", "train", "station", "zone"]);
export const HAPTICS = Object.freeze({ relic: [15, 45, 20], dossier: [18, 40, 28], pocket: [10] });
export const DEFAULT_SOUND = Object.freeze({ uiEnabled: true, uiVolume: 0.35, ambientEnabled: false, ambientVolume: 0.28, duckDuringBook: true, hapticsEnabled: true, weather: "theme" });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const AMBIENT_SCALE = 0.55, WHISPER = 0.12, FADE_IN = 1.5, FADE_OUT = 0.8, WEATHER_FADE = 1.2, EPS = 0.0001;
export const hz = midi => 440 * 2 ** ((midi - 69) / 12);
const N = { A1: 33, E1: 28, B1: 35, D2: 38, A2: 45, F2: 41, C3: 48, D3: 50, E3: 52, F3: 53, G3: 55, A3: 57, B3: 59, C4: 60, D4: 62, E4: 64, F4: 65, G4: 67, A4: 69, B4: 71, C5: 72, D5: 74, E5: 76 };
const knownTheme = theme => SOUND_THEMES.includes(theme) ? theme : "rammstein";

export function normalizeSound(value = {}) {
  const v = value && typeof value === "object" ? value : {};
  const bool = (x, d) => typeof x === "boolean" ? x : d;
  const vol = (x, d) => Number.isFinite(Number(x)) && x !== null && x !== "" ? clamp(Number(x), 0, 1) : d;
  return { uiEnabled: bool(v.uiEnabled, DEFAULT_SOUND.uiEnabled), uiVolume: vol(v.uiVolume, DEFAULT_SOUND.uiVolume), ambientEnabled: bool(v.ambientEnabled, DEFAULT_SOUND.ambientEnabled), ambientVolume: vol(v.ambientVolume, DEFAULT_SOUND.ambientVolume), duckDuringBook: bool(v.duckDuringBook, DEFAULT_SOUND.duckDuringBook), hapticsEnabled: bool(v.hapticsEnabled, DEFAULT_SOUND.hapticsEnabled), weather: WEATHERS.includes(v.weather) ? v.weather : DEFAULT_SOUND.weather };
}

/* ---------- UI sound plans (pure data, unit-testable) ---------- */
const tone = (freq, start, dur, gain, extra = {}) => ({ kind: "tone", wave: "sine", freq, start, dur, gain, attack: 0.006, reverb: 0.15, ...extra });
const noise = (start, dur, gain, freq, q, extra = {}) => ({ kind: "noise", start, dur, gain, filter: { type: "bandpass", freq, q }, attack: 0.004, reverb: 0.05, ...extra });
const bell = (freq, start, dur, gain, reverb = 0.7) => [tone(freq, start, dur, gain, { attack: 0.008, reverb }), tone(freq * 2.76, start, dur * 0.4, gain * 0.16, { attack: 0.004, reverb }), tone(freq * 4.1, start, dur * 0.2, gain * 0.07, { attack: 0.003, reverb })];
const ROOT = { rammstein: N.E3, "rusty-parchment": N.D4, "rusty-lake": N.D4 - 5, "midnight-glow": N.A3, "editorial-light": N.C4, "stalker-pda": N.D3 };
const ARPEGGIO = { rammstein: [N.E3, N.B3, N.E4, N.G4], "rusty-parchment": [N.D4, N.F4, N.A4, N.D5], "rusty-lake": [N.D3, N.F3, N.A3, N.D4], "midnight-glow": [N.A3, N.C4, N.E4, N.G4, N.B4], "editorial-light": [N.C4, N.E4, N.G4, N.B4, N.D5], "stalker-pda": [N.D3, N.F3, N.A3, N.C4, N.D4] };
export function uiPlan(type, themeId) {
  const theme = knownTheme(themeId), root = ROOT[theme];
  switch (type) {
    case "tap":
      if (theme === "rammstein") return [tone(140, 0, 0.045, 0.34, { wave: "triangle", glideTo: 96, reverb: 0.02 }), noise(0, 0.014, 0.1, 3600, 1.2, { filter: { type: "highpass", freq: 3200, q: 0.7 } })];
      if (theme === "midnight-glow") return [tone(1480, 0, 0.09, 0.12, { attack: 0.012, reverb: 0.45 }), tone(2220, 0.012, 0.07, 0.05, { attack: 0.01, reverb: 0.5 })];
      if (theme === "editorial-light") return [tone(660, 0, 0.05, 0.2, { glideTo: 430, reverb: 0.04 })];
      return [tone(theme === "rusty-lake" ? 420 : 540, 0, 0.038, 0.28, { wave: "triangle", glideTo: theme === "rusty-lake" ? 240 : 310, reverb: 0.1 }), noise(0, 0.02, 0.08, 1800, 2.2)];
    case "flip": return [noise(0, 0.06, 0.2, 2600, 0.9, { attack: 0.01 }), noise(0.03, 0.04, 0.1, 3600, 1.1)];
    case "good": return [tone(hz(root), 0, 0.28, 0.2, { reverb: 0.4 }), tone(hz(root + 7), 0.06, 0.34, 0.17, { reverb: 0.45 })];
    case "easy": return [tone(hz(root), 0, 0.26, 0.16, { reverb: 0.4 }), tone(hz(root + 4), 0.06, 0.3, 0.15, { reverb: 0.45 }), tone(hz(root + 12), 0.12, 0.42, 0.14, { reverb: 0.5 })];
    case "again": return [tone(112, 0, 0.26, 0.26, { wave: "triangle", glideTo: 88, attack: 0.014, filter: { type: "lowpass", freq: 420, q: 0.5 }, reverb: 0.08 })];
    case "bookmark": return [noise(0, 0.014, 0.3, 4200, 3, { attack: 0.002 }), tone(1800, 0, 0.022, 0.1, { wave: "triangle", attack: 0.002, reverb: 0.05 }), noise(0.08, 0.016, 0.18, 2600, 3, { attack: 0.002 }), tone(1100, 0.08, 0.03, 0.07, { wave: "triangle", attack: 0.002, reverb: 0.05 })];
    case "complete": return ARPEGGIO[theme].flatMap((m, i) => bell(hz(m), i * 0.1, 1.1, 0.13, 0.75));
    case "relic": {
      const base = theme === "rammstein" ? N.D4 - 12 : N.D4;
      return [base, base + 7, base + 11].flatMap((m, i) => bell(hz(m), i * 0.3, 1.9, 0.17, 0.9));
    }
    case "tv": return [noise(0, 0.012, 0.4, 1200, 1.5, { attack: 0.002 }), tone(90, 0, 0.035, 0.3, { wave: "triangle", attack: 0.002, reverb: 0 }), noise(0.02, 0.12, 0.12, 1800, 0.5, { attack: 0.012, reverb: 0 })];
    case "stash": return [noise(0, 0.035, 0.14, 900, 1.2, { attack: 0.004, reverb: 0.04 }), tone(220, 0, 0.09, 0.12, { wave: "triangle", glideTo: 165, reverb: 0.08 }), noise(0.12, 0.025, 0.09, 2600, 2.4), tone(1320, 0.12, 0.04, 0.05, { reverb: 0.15 })];
    case "expedition": return [tone(98, 0, 0.32, 0.2, { wave: "triangle", glideTo: 82, reverb: 0.12 }), noise(0.02, 0.22, 0.09, 620, 0.8), tone(hz(root + 12), 0.18, 0.5, 0.1, { reverb: 0.5 }), tone(hz(root + 19), 0.26, 0.42, 0.07, { reverb: 0.55 })];
    default: return [];
  }
}

/* ---------- ambient scene descriptors ---------- */
export function weatherPlan(weather, themeId) {
  const theme = knownTheme(themeId);
  if (weather === "rain") return { theme, weather, layers: [
    { kind: "noise", color: "pink", filter: { type: "lowpass", freq: 550, q: 0.5 }, gain: 0.26, lfo: { rate: 0.05, depth: 0.2 } },
    { kind: "noise", color: "pink", filter: { type: "bandpass", freq: 2200, q: 1.1 }, gain: 0.05, lfo: { rate: 0.09, depth: 0.5 } }
  ], notes: null, events: [{ kind: "drip", minGap: 0.2, maxGap: 0.8, gain: 0.035, minFreq: 1800, maxFreq: 3200, dur: 0.018 }] };
  if (weather === "fireplace") return { theme, weather, layers: [
    { kind: "noise", color: "pink", filter: { type: "lowpass", freq: 220, q: 0.6 }, gain: 0.3, lfo: { rate: 0.11, depth: 0.25 } },
    { kind: "drone", voices: [{ midi: 33, wave: "triangle", detune: 0 }, { midi: 40, wave: "sine", detune: 4, gain: 0.4 }], filter: { type: "lowpass", freq: 130, q: 0.4 }, gain: 0.08, lfo: { rate: 0.07, depth: 0.2 } }
  ], notes: null, events: [{ kind: "crackle", minGap: 0.25, maxGap: 1.6, gain: 0.14, minFreq: 1800, maxFreq: 4000, minDur: 0.004, maxDur: 0.012 }] };
  if (weather === "train") return { theme, weather, layers: [
    { kind: "noise", color: "pink", filter: { type: "lowpass", freq: 320, q: 0.5 }, gain: 0.22, lfo: { rate: 0.04, depth: 0.15 } },
    { kind: "drone", voices: [{ midi: 28, wave: "sine", detune: 0 }, { midi: 35, wave: "triangle", detune: 3, gain: 0.3 }], filter: { type: "lowpass", freq: 150, q: 0.5 }, gain: 0.1, lfo: { rate: 0.03, depth: 0.1 } }
  ], notes: null, events: [{ kind: "thump", period: 1.5, pair: 0.22, gain: 0.2, minFreq: 95, maxFreq: 140, dur: 0.11 }] };
  if (weather === "zone") return { theme, weather, layers: [
    { kind: "noise", color: "pink", filter: { type: "bandpass", freq: 520, q: 0.7 }, gain: 0.13, lfo: { rate: 0.035, depth: 0.55 } },
    { kind: "noise", color: "pink", filter: { type: "lowpass", freq: 180, q: 0.5 }, gain: 0.09, lfo: { rate: 0.07, depth: 0.3 } },
    { kind: "drone", voices: [{ midi: N.D2, wave: "triangle", detune: -4 }, { midi: N.A2, wave: "sine", detune: 3, gain: 0.35 }], filter: { type: "lowpass", freq: 210, q: 0.5 }, gain: 0.07, lfo: { rate: 0.025, depth: 0.25 } }
  ], notes: null, events: [
    { kind: "crackle", minGap: 0.3, maxGap: 2.2, gain: 0.09, minFreq: 1500, maxFreq: 3900, minDur: 0.004, maxDur: 0.014 },
    { kind: "dosimeter", minGap: 2.8, maxGap: 7.5, gain: 0.055, minFreq: 2300, maxFreq: 3600 },
    { kind: "radio", minGap: 25, maxGap: 62, gain: 0.034 }
  ] };
  return { theme, weather: "station", layers: [
    { kind: "noise", color: "pink", filter: { type: "lowpass", freq: 420, q: 0.4 }, gain: 0.16, lfo: { rate: 0.035, depth: 0.3 } },
    { kind: "drone", voices: [{ midi: 38, wave: "sine", detune: 0 }, { midi: 45, wave: "sine", detune: -3, gain: 0.6 }], filter: { type: "lowpass", freq: 260, q: 0.3 }, gain: 0.12, lfo: { rate: 0.025, depth: 0.2 } }
  ], notes: { scale: [N.D4, N.A4, N.F4, N.C4], minGap: 18, maxGap: 40, gain: 0.06, decay: 6.5, reverb: 0.95 }, events: [] };
}
export function ambientPlan(themeId, weather = "theme") {
  if (weather && weather !== "theme" && WEATHERS.includes(weather)) return weatherPlan(weather, themeId);
  const theme = knownTheme(themeId);
  const harmonicMinorD = [0, 2, 3, 5, 7, 8, 11].map(s => N.D4 + s);
  if (theme === "rusty-parchment" || theme === "rusty-lake") {
    const lake = theme === "rusty-lake";
    return { theme, layers: [
      { kind: "noise", color: "pink", filter: { type: "lowpass", freq: lake ? 560 : 700, q: 0.4 }, gain: lake ? 0.2 : 0.16, lfo: { rate: 0.06, depth: 0.35 } },
      { kind: "drone", voices: [{ midi: N.D2, wave: "triangle", detune: -6 }, { midi: N.D2, wave: "sawtooth", detune: 5, gain: 0.5 }, { midi: N.A2, wave: "triangle", detune: 4 }, { midi: N.A2, wave: "sawtooth", detune: -5, gain: 0.45 }], filter: { type: "lowpass", freq: lake ? 280 : 340, q: 0.6 }, gain: lake ? 0.2 : 0.17, lfo: { rate: 0.045, depth: 0.25 } }
    ], notes: { scale: harmonicMinorD.map(m => m + (lake ? -12 : 0)), minGap: 4, maxGap: 8, gain: lake ? 0.1 : 0.085, decay: 3.2, reverb: 0.9 } };
  }
  if (theme === "stalker-pda") return { theme, layers: [
    { kind: "drone", voices: [{ midi: N.D2, wave: "triangle", detune: -5 }, { midi: N.A2, wave: "sawtooth", detune: 4, gain: 0.35 }, { midi: N.D3, wave: "sine", detune: -2, gain: 0.28 }], filter: { type: "lowpass", freq: 260, q: 0.55 }, gain: 0.16, lfo: { rate: 0.028, depth: 0.22 } },
    { kind: "noise", color: "pink", filter: { type: "bandpass", freq: 780, q: 0.6 }, gain: 0.035, lfo: { rate: 0.043, depth: 0.5 } }
  ], notes: { scale: [N.D3, N.F3, N.A3, N.C4, N.D4], minGap: 9, maxGap: 22, gain: 0.07, decay: 5.2, reverb: 0.92 } };
  if (theme === "rammstein") return { theme, layers: [
    { kind: "drone", voices: [{ midi: N.E1, wave: "sine", detune: 0 }, { midi: N.E1, wave: "triangle", detune: -4, gain: 0.5 }, { midi: N.B1, wave: "sine", detune: 3, gain: 0.7 }], filter: { type: "lowpass", freq: 160, q: 0.5 }, gain: 0.32, lfo: { rate: 0.03, depth: 0.15 } },
    { kind: "metal", center: 1180, q: 14, sweep: 420, rate: 0.021, gain: 0.035, source: N.E3 }
  ], notes: null };
  if (theme === "midnight-glow") return { theme, layers: [
    { kind: "drone", voices: [{ midi: N.A1, wave: "sine", detune: 0 }, { midi: N.A2, wave: "triangle", detune: 3, gain: 0.35 }], filter: { type: "lowpass", freq: 220, q: 0.4 }, gain: 0.18, lfo: { rate: 0.035, depth: 0.2 } },
    { kind: "pad", chords: [[N.A2, N.C3, N.E3, N.G3, N.B3], [N.F2, N.A2, N.C3, N.E3, N.G3]], hold: 15, filter: { type: "lowpass", freq: 900, q: 0.5 }, gain: 0.1, lfo: { rate: 0.05, depth: 0.45 } }
  ], notes: null };
  return { theme, layers: [
    { kind: "pad", chords: [[N.C4, N.E4, N.G4, N.B4, N.D5]], hold: 18, filter: { type: "lowpass", freq: 2400, q: 0.3 }, gain: 0.16, lfo: { rate: 0.04, depth: 0.3 }, shimmer: true }
  ], notes: { scale: [N.C4, N.D4, N.E4, N.G4, N.A4, N.C5, N.D5, N.E5], minGap: 6, maxGap: 12, gain: 0.16, decay: 3.8, reverb: 0.55, felt: true } };
}

/* ---------- pure DSP data helpers ---------- */
export function impulseData(length, sampleRate, random = Math.random, seconds = 2.2) {
  const channels = [new Float32Array(length), new Float32Array(length)];
  for (const data of channels) {
    let low = 0;
    for (let i = 0; i < length; i++) {
      const t = i / sampleRate, env = Math.exp(-t * 6.2 / seconds) * Math.min(1, t / 0.012 + 0.05);
      const cutoff = Math.max(0.04, 0.55 * Math.exp(-t * 1.7));
      low += cutoff * ((random() * 2 - 1) - low);
      data[i] = low * env;
    }
  }
  return channels;
}
export function noiseData(length, color = "pink", random = Math.random) {
  const data = new Float32Array(length);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = random() * 2 - 1;
    if (color === "white") { data[i] = white * 0.5; continue; }
    b0 = 0.99886 * b0 + white * 0.0555179; b1 = 0.99332 * b1 + white * 0.0750759; b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856; b4 = 0.55 * b4 + white * 0.5329522; b5 = -0.7616 * b5 - white * 0.016898;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11; b6 = white * 0.115926;
  }
  const seam = Math.min(Math.floor(length / 8), 4096);
  for (let i = 0; i < seam; i++) { const a = i / seam, fadeIn = Math.sin(a * Math.PI / 2), fadeOut = Math.cos(a * Math.PI / 2); data[i] = data[i] * fadeIn + data[length - seam + i] * fadeOut; }
  return data.subarray(0, length - seam);
}
export function duckTarget({ enabled, hidden, bookActive, duck, volume }) {
  if (!enabled || hidden) return 0;
  const base = clamp(volume, 0, 1) * AMBIENT_SCALE;
  if (!bookActive) return base;
  return duck ? 0 : base * WHISPER;
}

export class SoundEngine {
  constructor({ win = globalThis, doc = globalThis.document, getTheme, isBookActive = () => false, isSpeaking, random = Math.random, timers } = {}) {
    this.win = win; this.doc = doc; this.random = random;
    this.getTheme = getTheme || (() => doc?.documentElement?.dataset?.theme || "rammstein");
    this.isBookActive = isBookActive;
    this.isSpeaking = isSpeaking || (() => Boolean(win.speechSynthesis?.speaking));
    this.timers = timers || { setTimeout: (...a) => { const id = setTimeout(...a); id?.unref?.(); return id; }, clearTimeout: id => clearTimeout(id) };
    this.options = { ...DEFAULT_SOUND };
    this.ctx = null; this.retireTimers = new Set(); this.retireJobs = new Map(); this.hidden = false; this.scene = null; this.disposed = false; this.gestureDone = false; this.teardownTimer = null; this.unlockHandler = null;
  }
  get available() { return Boolean(this.win.AudioContext || this.win.webkitAudioContext); }
  get running() { return Boolean(this.scene); }
  setOptions(patch = {}) {
    this.options = normalizeSound({ ...this.options, ...patch });
    if (this.ctx) this.applyUiVolume();
    this.syncAmbient();
    return { ...this.options };
  }
  unlock() {
    if (this.disposed) return false;
    this.gestureDone = true;
    if (!this.ctx) {
      const Ctor = this.win.AudioContext || this.win.webkitAudioContext;
      if (!Ctor) return false;
      try { this.ctx = new Ctor({ latencyHint: "interactive" }); } catch { try { this.ctx = new Ctor(); } catch { this.ctx = null; return false; } }
      this.buildGraph();
    }
    try { const p = this.ctx.resume?.(); p?.catch?.(() => {}); } catch { /* resume is best-effort */ }
    this.syncAmbient();
    return true;
  }
  buildGraph() {
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.9;
    this.limiter = c.createDynamicsCompressor();
    for (const [k, v] of [["threshold", -14], ["knee", 18], ["ratio", 12], ["attack", 0.003], ["release", 0.25]]) if (this.limiter[k]) this.limiter[k].value = v;
    this.master.connect(this.limiter); this.limiter.connect(c.destination);
    this.uiBus = c.createGain(); this.ambientBus = c.createGain(); this.ambientBus.gain.value = 0;
    this.reverb = c.createConvolver();
    const length = Math.floor(c.sampleRate * 2.2), buffer = c.createBuffer(2, length, c.sampleRate), channels = impulseData(length, c.sampleRate, this.random);
    for (let i = 0; i < 2; i++) (buffer.copyToChannel ? buffer.copyToChannel(channels[i], i) : buffer.getChannelData(i).set(channels[i]));
    this.reverb.buffer = buffer;
    this.reverbReturn = c.createGain(); this.reverbReturn.gain.value = 0.55;
    this.reverb.connect(this.reverbReturn); this.reverbReturn.connect(this.master);
    this.uiBus.connect(this.master); this.ambientBus.connect(this.master);
    this.uiSend = c.createGain(); this.uiSend.connect(this.reverb); this.ambientSend = c.createGain(); this.ambientSend.connect(this.reverb);
    this.noiseBuffers = new Map();
    this.applyUiVolume();
  }
  applyUiVolume() { if (this.uiBus) this.uiBus.gain.value = clamp(this.options.uiVolume, 0, 1) * 0.9; }
  blocked() { return Boolean(this.isBookActive() || this.isSpeaking()); }
  /* Plays a UI sound plan; returns false when silenced (disabled, book/TTS active, no AudioContext). */
  playUi(type) {
    if (this.disposed || !UI_TYPES.includes(type)) return false;
    if (!this.options.uiEnabled || this.blocked()) return false;
    if (!this.unlock() || !this.ctx) return false;
    const plan = uiPlan(type, this.getTheme()), t0 = this.ctx.currentTime + 0.01;
    for (const event of plan) this.voice({ ...event }, t0, this.uiBus, this.uiSend);
    return plan.length > 0;
  }
  /* Haptics: safe on desktop, iOS and in Node; honours options.hapticsEnabled. */
  vibrate(kind) {
    try {
      if (!this.options.hapticsEnabled) return false;
      const pattern = HAPTICS[kind], nav = this.win?.navigator;
      if (!pattern || !nav || typeof nav.vibrate !== "function") return false;
      return Boolean(nav.vibrate([...pattern]));
    } catch { return false; }
  }
  playRelic() { return this.playUi("relic", { force: true }); }
  playTvStatic() { return this.playUi("tv", { force: true }); }
  voice(event, t0, bus, send) {
    const c = this.ctx, start = t0 + (event.start || 0), end = start + event.dur, peak = Math.max(EPS * 2, event.gain);
    const env = c.createGain(); env.gain.setValueAtTime(EPS, start);
    env.gain.exponentialRampToValueAtTime(peak, start + Math.min(event.attack ?? 0.006, event.dur / 2));
    env.gain.exponentialRampToValueAtTime(EPS, end);
    let source;
    if (event.kind === "tone") {
      source = c.createOscillator(); source.type = event.wave === "sawtooth" ? "sawtooth" : event.wave === "triangle" ? "triangle" : "sine";
      source.frequency.setValueAtTime(event.freq, start);
      if (event.glideTo) source.frequency.exponentialRampToValueAtTime(event.glideTo, end);
      if (event.detune) source.detune.value = event.detune;
    } else {
      source = c.createBufferSource(); source.buffer = this.noiseBuffer("white"); source.loop = true;
    }
    let head = source;
    if (event.filter) { const f = c.createBiquadFilter(); f.type = event.filter.type; f.frequency.value = event.filter.freq; f.Q.value = event.filter.q ?? 0.7; head.connect(f); head = f; }
    head.connect(env); env.connect(bus);
    let sendGain = null;
    if (event.reverb > 0) { sendGain = c.createGain(); sendGain.gain.value = event.reverb; env.connect(sendGain); sendGain.connect(send); }
    source.start(start); source.stop(end + 0.05);
    source.onended = () => { try { source.disconnect(); env.disconnect(); sendGain?.disconnect(); } catch { /* already detached */ } };
  }
  noiseBuffer(color) {
    if (this.noiseBuffers.has(color)) return this.noiseBuffers.get(color);
    const c = this.ctx, data = noiseData(Math.floor(c.sampleRate * (color === "pink" ? 6 : 1)), color, this.random), buffer = c.createBuffer(1, data.length, c.sampleRate);
    (buffer.copyToChannel ? buffer.copyToChannel(data, 0) : buffer.getChannelData(0).set(data));
    this.noiseBuffers.set(color, buffer); return buffer;
  }
  /* ----- ambient ----- */
  ambientTarget() {
    return duckTarget({ enabled: this.options.ambientEnabled, hidden: this.hidden, bookActive: this.blocked(), duck: this.options.duckDuringBook, volume: this.options.ambientVolume });
  }
  startAmbient() { this.options.ambientEnabled = true; return this.syncAmbient(); }
  stopAmbient() { this.options.ambientEnabled = false; this.clearWeatherTimers(); return this.syncAmbient(); }
  setTheme(theme) {
    const next = knownTheme(theme);
    if (this.scene && this.options.weather === "theme" && this.scene.theme !== next) this.startScene(next, true);
    return next;
  }
  ramp(param, value, seconds) {
    const now = this.ctx.currentTime;
    try { param.cancelScheduledValues?.(now); param.setValueAtTime(param.value, now); param.linearRampToValueAtTime(value, now + seconds); } catch { param.value = value; }
  }
  syncAmbient() {
    if (this.disposed || !this.ctx) return false;
    const target = this.ambientTarget();
    if (target <= 0) {
      if (this.scene) {
        const soft = this.options.ambientEnabled && !this.hidden;
        this.ramp(this.ambientBus.gain, 0, soft ? 1.2 : FADE_OUT);
        if (!this.teardownTimer) this.teardownTimer = this.timers.setTimeout(() => { this.teardownTimer = null; if (this.ambientTarget() <= 0) this.endScene(); }, (soft ? 1.4 : 1) * 1000);
      }
      return false;
    }
    if (this.teardownTimer) { this.timers.clearTimeout(this.teardownTimer); this.teardownTimer = null; }
    if (this.scene?.eventsPaused && !this.hidden) this.resumeWeatherTimers();
    if (this.ctx.state === "suspended") { try { this.ctx.resume?.()?.catch?.(() => {}); } catch { /* ignore */ } }
    if (!this.scene) this.startScene(knownTheme(this.getTheme()), false);
    else if ((this.scene.weather || "theme") !== this.options.weather) this.startScene(knownTheme(this.getTheme()), true, WEATHER_FADE);
    this.ramp(this.ambientBus.gain, target, this.ctx.currentTime - this.scene.born < 0.2 ? FADE_IN : 1.2);
    return true;
  }
  startScene(theme, crossfade, fade = FADE_IN) {
    const c = this.ctx, weather = this.options.weather, plan = ambientPlan(theme, weather), gain = c.createGain(), nodes = [];
    gain.gain.setValueAtTime(0, c.currentTime); gain.gain.linearRampToValueAtTime(1, c.currentTime + fade);
    gain.connect(this.ambientBus);
    const scene = { theme, weather, gain, nodes, weatherTimeouts: new Set(), musicTimeouts: new Set(), musicStarters: [], plan, stopped: false, eventsPaused: false, born: c.currentTime };
    const connectSend = (node, amount) => { const s = c.createGain(); s.gain.value = amount; node.connect(s); s.connect(this.ambientSend); nodes.push(s); };
    const osc = (type, freq, detune, dest) => { const o = c.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune || 0; o.connect(dest); o.start(); nodes.push(o); return o; };
    const lfo = (rate, depth, param, base) => { if (!rate) return; const o = c.createOscillator(); o.type = "sine"; o.frequency.value = rate; const g = c.createGain(); g.gain.value = base * depth; o.connect(g); g.connect(param); o.start(); nodes.push(o, g); };
    for (const layer of plan.layers) {
      const layerGain = c.createGain(); layerGain.gain.value = layer.gain; layerGain.connect(gain); nodes.push(layerGain);
      if (layer.kind === "noise") {
        const src = c.createBufferSource(); src.buffer = this.noiseBuffer("pink"); src.loop = true;
        const f = c.createBiquadFilter(); f.type = layer.filter.type; f.frequency.value = layer.filter.freq; f.Q.value = layer.filter.q;
        src.connect(f); f.connect(layerGain); src.start(); nodes.push(src, f); lfo(layer.lfo.rate, layer.lfo.depth, f.frequency, layer.filter.freq); lfo(layer.lfo.rate * 0.7, 0.3, layerGain.gain, layer.gain);
      } else if (layer.kind === "drone") {
        const f = c.createBiquadFilter(); f.type = layer.filter.type; f.frequency.value = layer.filter.freq; f.Q.value = layer.filter.q; f.connect(layerGain); nodes.push(f);
        for (const v of layer.voices) { const vg = c.createGain(); vg.gain.value = v.gain ?? 1; vg.connect(f); nodes.push(vg); osc(v.wave, hz(v.midi), v.detune, vg); }
        lfo(layer.lfo.rate, layer.lfo.depth, f.frequency, layer.filter.freq); connectSend(layerGain, 0.35);
      } else if (layer.kind === "metal") {
        const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = layer.center; f.Q.value = layer.q; f.connect(layerGain); nodes.push(f);
        const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz(layer.source); o.connect(f); o.start(); nodes.push(o);
        const n = c.createBufferSource(); n.buffer = this.noiseBuffer("pink"); n.loop = true; const ng = c.createGain(); ng.gain.value = 0.35; n.connect(ng); ng.connect(f); n.start(); nodes.push(n, ng);
        const sweep = c.createOscillator(); sweep.frequency.value = layer.rate; const sg = c.createGain(); sg.gain.value = layer.sweep; sweep.connect(sg); sg.connect(f.frequency); sweep.start(); nodes.push(sweep, sg);
        connectSend(layerGain, 0.6);
      } else if (layer.kind === "pad") {
        const f = c.createBiquadFilter(); f.type = layer.filter.type; f.frequency.value = layer.filter.freq; f.Q.value = layer.filter.q; f.connect(layerGain); nodes.push(f);
        lfo(layer.lfo.rate, layer.lfo.depth, f.frequency, layer.filter.freq); connectSend(layerGain, 0.7);
        let index = 0;
        const playChord = () => {
          if (scene.stopped) return;
          const chord = layer.chords[index++ % layer.chords.length], now = c.currentTime;
          for (const midi of chord) for (const d of layer.shimmer ? [0, 7] : [-5, 5]) {
            const vg = c.createGain(), level = 1 / chord.length / 2;
            vg.gain.setValueAtTime(0, now); vg.gain.linearRampToValueAtTime(level, now + 4.5); vg.gain.setValueAtTime(level, now + layer.hold - 4.5); vg.gain.linearRampToValueAtTime(0, now + layer.hold + 2);
            vg.connect(f); const o = c.createOscillator(); o.type = layer.shimmer ? "sine" : "triangle"; o.frequency.value = hz(midi) * (layer.shimmer && d ? 2 : 1); o.detune.value = layer.shimmer ? 0 : d; o.connect(vg); o.start(now); o.stop(now + layer.hold + 2.1);
            o.onended = () => { try { o.disconnect(); vg.disconnect(); } catch { /* ok */ } };
          }
          const id = this.timers.setTimeout(() => { scene.musicTimeouts.delete(id); playChord(); }, layer.hold * 1000); scene.musicTimeouts.add(id);
        };
        scene.musicStarters.push(playChord);
        playChord();
      }
    }
    if (plan.notes) {
      const schedule = () => {
        if (scene.stopped) return;
        const n = plan.notes, wait = (n.minGap + this.random() * (n.maxGap - n.minGap)) * 1000;
        const id = this.timers.setTimeout(() => { scene.musicTimeouts.delete(id); if (scene.stopped) return; this.ambientNote(scene, n); schedule(); }, wait); scene.musicTimeouts.add(id);
      };
      scene.musicStarters.push(schedule);
      schedule();
    }
    scene.events = plan.events || [];
    for (const ev of scene.events) this.scheduleWeatherEvent(scene, ev);
    const old = this.scene; this.scene = scene;
    if (old) this.retire(old, crossfade ? fade : 0.4);
    return scene;
  }
  clearWeatherTimers(scene = this.scene) {
    if (!scene) return;
    for (const id of scene.weatherTimeouts) this.timers.clearTimeout(id);
    for (const id of scene.musicTimeouts) this.timers.clearTimeout(id);
    scene.weatherTimeouts.clear(); scene.musicTimeouts.clear(); scene.eventsPaused = true;
  }
  resumeWeatherTimers(scene = this.scene) {
    if (!scene || scene.stopped || !scene.eventsPaused) return;
    scene.eventsPaused = false;
    for (const ev of scene.events || []) this.scheduleWeatherEvent(scene, ev);
    /* Музыкальные циклы (аккорды и ноты) перезапускаются вместе с погодой. */
    for (const start of scene.musicStarters || []) start();
  }
  scheduleWeatherEvent(scene, ev) {
    const next = () => {
      if (scene.stopped) return;
      const wait = ev.kind === "thump" ? ev.period * 1000 : (ev.minGap + this.random() * (ev.maxGap - ev.minGap)) * 1000;
      const id = this.timers.setTimeout(() => { scene.weatherTimeouts.delete(id); if (scene.stopped) return; this.weatherEvent(scene, ev); next(); }, wait); scene.weatherTimeouts.add(id);
    };
    next();
  }
  weatherEvent(scene, ev) {
    const c = this.ctx, start = c.currentTime + 0.01, pick = (a, b) => a + this.random() * (b - a);
    const burst = (offset, dur, gain, freq, q, type = "bandpass") => {
      const src = c.createBufferSource(); src.buffer = this.noiseBuffer("white"); src.loop = true;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const env = c.createGain(); env.gain.setValueAtTime(EPS, start + offset); env.gain.exponentialRampToValueAtTime(Math.max(EPS * 2, gain), start + offset + Math.min(0.002, dur / 3)); env.gain.exponentialRampToValueAtTime(EPS, start + offset + dur);
      src.connect(f); f.connect(env); env.connect(scene.gain); src.start(start + offset); src.stop(start + offset + dur + 0.02);
      src.onended = () => { try { src.disconnect(); f.disconnect(); env.disconnect(); } catch { /* ok */ } };
    };
    if (ev.kind === "crackle") burst(0, pick(ev.minDur, ev.maxDur), ev.gain * pick(0.5, 1), pick(ev.minFreq, ev.maxFreq), 2.2);
    else if (ev.kind === "dosimeter") burst(0, 0.008, ev.gain, pick(ev.minFreq, ev.maxFreq), 5.5, "bandpass");
    else if (ev.kind === "radio") {
      const level = ev.gain * pick(0.55, 1), midi = [N.D4, N.F4, N.A4, N.C5][Math.floor(this.random() * 4)];
      for (const [offset, ratio, gain] of [[0, 1, level], [0.16, 2.01, level * 0.35]]) {
        const o = c.createOscillator(), env = c.createGain(), bp = c.createBiquadFilter();
        o.type = "triangle"; o.frequency.value = hz(midi) * ratio; bp.type = "bandpass"; bp.frequency.value = 1200; bp.Q.value = 2.2;
        env.gain.setValueAtTime(EPS, start + offset); env.gain.exponentialRampToValueAtTime(Math.max(EPS * 2, gain), start + offset + 0.08); env.gain.exponentialRampToValueAtTime(EPS, start + offset + 1.3);
        o.connect(bp); bp.connect(env); env.connect(scene.gain); o.start(start + offset); o.stop(start + offset + 1.4);
        o.onended = () => { try { o.disconnect(); bp.disconnect(); env.disconnect(); } catch { /* ok */ } };
      }
    }
    else if (ev.kind === "drip") burst(0, ev.dur, ev.gain * pick(0.5, 1), pick(ev.minFreq, ev.maxFreq), 3.5);
    else if (ev.kind === "thump") for (const [i, level] of [[0, 1], [ev.pair, 0.8]]) {
      const o = c.createOscillator(); o.type = "sine"; const f = pick(ev.minFreq, ev.maxFreq); o.frequency.setValueAtTime(f, start + i); o.frequency.exponentialRampToValueAtTime(f * 0.7, start + i + ev.dur);
      const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 220; lp.Q.value = 0.5;
      const env = c.createGain(); env.gain.setValueAtTime(EPS, start + i); env.gain.exponentialRampToValueAtTime(ev.gain * level, start + i + 0.012); env.gain.exponentialRampToValueAtTime(EPS, start + i + ev.dur);
      o.connect(lp); lp.connect(env); env.connect(scene.gain); o.start(start + i); o.stop(start + i + ev.dur + 0.03);
      o.onended = () => { try { o.disconnect(); lp.disconnect(); env.disconnect(); } catch { /* ok */ } };
    }
  }
  ambientNote(scene, n) {
    const c = this.ctx, midi = n.scale[Math.floor(this.random() * n.scale.length)] + (this.random() < 0.3 ? 12 : 0), start = c.currentTime + 0.02, f = hz(midi);
    const env = c.createGain(); env.gain.setValueAtTime(EPS, start); env.gain.exponentialRampToValueAtTime(n.gain, start + (n.felt ? 0.03 : 0.012)); env.gain.exponentialRampToValueAtTime(EPS, start + n.decay);
    const partials = n.felt ? [[1, "triangle", 1], [2, "sine", 0.3]] : [[1, "sine", 1], [2.76, "sine", 0.14], [4.1, "sine", 0.06]];
    const pan = c.createStereoPanner ? c.createStereoPanner() : null; if (pan) pan.pan.value = (this.random() * 2 - 1) * 0.5;
    const out = pan || env; if (pan) env.connect(pan);
    const oscs = [];
    for (const [ratio, wave, level] of partials) { const o = c.createOscillator(); o.type = wave; o.frequency.value = f * ratio; const g = c.createGain(); g.gain.value = level; o.connect(g); g.connect(env); o.start(start); o.stop(start + n.decay + 0.1); oscs.push(o, g); }
    out.connect(scene.gain); const s = c.createGain(); s.gain.value = n.reverb; out.connect(s); s.connect(this.ambientSend);
    oscs[0].onended = () => { try { for (const x of oscs) x.disconnect(); env.disconnect(); pan?.disconnect(); s.disconnect(); } catch { /* ok */ } };
  }
  retire(scene, seconds) {
    scene.stopped = true;
    for (const id of scene.weatherTimeouts) this.timers.clearTimeout(id);
    for (const id of scene.musicTimeouts) this.timers.clearTimeout(id);
    scene.weatherTimeouts.clear(); scene.musicTimeouts.clear();
    const now = this.ctx.currentTime; try { scene.gain.gain.cancelScheduledValues?.(now); scene.gain.gain.setValueAtTime(scene.gain.gain.value, now); scene.gain.gain.linearRampToValueAtTime(0, now + seconds); } catch { scene.gain.gain.value = 0; }
    const cleanup = () => { for (const n of scene.nodes) { try { n.stop?.(); } catch { /* not started */ } try { n.disconnect(); } catch { /* ok */ } } try { scene.gain.disconnect(); } catch { /* ok */ } };
    const id = this.timers.setTimeout(() => { this.retireTimers.delete(id); this.retireJobs.delete(id); cleanup(); }, (seconds + 0.2) * 1000);
    this.retireTimers.add(id); this.retireJobs.set(id, cleanup);
  }
  endScene() { if (this.scene) { const s = this.scene; this.scene = null; this.retire(s, 0.3); } if (this.hidden || !this.options.ambientEnabled) { try { this.ctx?.suspend?.()?.catch?.(() => {}); } catch { /* ok */ } } }
  /* ----- integration ----- */
  setHidden(hidden) { this.hidden = Boolean(hidden); if (this.hidden) this.clearWeatherTimers(); else this.resumeWeatherTimers(); this.syncAmbient(); if (!this.hidden && this.ctx && this.options.ambientEnabled) this.ctx.resume?.()?.catch?.(() => {}); }
  attach(app, { onGestureStart } = {}) {
    const doc = this.doc, win = this.win; this.app = app;
    this.isBookActive = () => { const hf = app.srs?.handsFree?.snapshot?.(); return Boolean(app.audio?.playing) || Boolean(hf?.running && !hf.paused); };
    const resync = () => this.syncAmbient();
    app.audio?.addEventListener?.("state", resync);
    doc.addEventListener("ear:srshandsfree", resync);
    doc.addEventListener("ear:settingschange", event => { if (event.detail?.theme) this.setTheme(event.detail.theme); });
    doc.addEventListener("visibilitychange", () => this.setHidden(doc.hidden));
    win.addEventListener("pagehide", () => this.setHidden(true));
    win.addEventListener("pageshow", () => this.setHidden(Boolean(doc.hidden)));
    this.unlockHandler = () => { if (this.gestureDone) return; const ok = this.unlock(); if (ok) { onGestureStart?.(); for (const type of ["pointerdown", "touchend", "keydown"]) doc.removeEventListener(type, this.unlockHandler, true); } };
    for (const type of ["pointerdown", "touchend", "keydown"]) doc.addEventListener(type, this.unlockHandler, true);
    const classify = target => {
      const button = target?.closest?.("button, [role='button'], summary, a[href]"); if (!button) return null;
      if (button.closest?.("#night-peek, .srs-grades")) return null;
      if (/Показать ответ/.test((button.textContent || "").trim())) return "flip";
      return "tap";
    };
    doc.addEventListener("click", event => { const type = classify(event.target); if (type) this.playUi(type); }, false);
    return this;
  }
  dispose() {
    this.disposed = true; if (this.teardownTimer) this.timers.clearTimeout(this.teardownTimer);
    if (this.scene) this.retire(this.scene, 0.1); this.scene = null;
    for (const id of [...this.retireTimers]) this.timers.clearTimeout(id);
    for (const job of this.retireJobs.values()) { try { job(); } catch { /* ok */ } }
    this.retireTimers.clear(); this.retireJobs.clear();
    try { this.ctx?.close?.()?.catch?.(() => {}); } catch { /* ok */ }
  }
}
export function createSound(options) { return new SoundEngine(options); }

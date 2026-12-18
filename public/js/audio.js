const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export class AudioEngine extends EventTarget {
  constructor() {
    super();
    this.el = new Audio();
    this.el.preload = "metadata";
    this.el.preservesPitch = true;
    this.url = null;
    this.book = null;
    this.chapter = null;
    this.chunk = null;
    this.coverUrl = null;
    this.loadGeneration = 0;
    this.pendingCancel = null;
    this.raf = 0;
    this.sleep = { mode: "off", deadlineMs: null, chapterEndMs: null };
    this.originalVolume = null;
    this.stoppingSleep = false;
    this.pausedAtMs = 0;
    this.smartInitial = false;
    this.smartResume = true;
    this.shadowingFactor = 1;
    this.beforeSmartPlay = null;
    this.onSmartNotice = () => {};
    this.lastManualSeekAt = 0;
    this.playGeneration = 0;
    this.seekGeneration = 0;
    this.chunkLoop = { enabled: false, chunk: null, rate: null };
    this.loopSavedRate = null;
    this.shadowMode = "off";
    this.shadowTask = null;
    this.shadowTimer = null;
    this.shadowExpectedPause = 0;
    this.shadowCurrent = null;
    this.shadowLastId = null;
    this.learningChunks = [];
    this.wordCardOpen = false;
    this.lastStartedGeneration = -1;
    this.previous = () => {};
    this.next = () => {};

    this.el.addEventListener("timeupdate", () => {
      this.checkSleep();
      this.emitTick();
      this.positionState();
    });

    this.el.addEventListener("play", () => {
      this.lastStartedGeneration = this.playGeneration;
      this.restoreVolume();
      this.checkSleep();
      this.playbackState();
      this.emit("state", { playing: this.playing });
      this.startFrames();
      this.syncReserveTimer();
    });

    for (const name of ["pause", "ended"]) {
      this.el.addEventListener(name, () => {
        if (name === "ended" && this.chunkLoop.enabled && !this.wordCardOpen && this.lastStartedGeneration === this.playGeneration) {
          this.checkSleep();
          if (this.chunkLoop.enabled) {
            this.seekMs(this.chunkLoop.chunk.start_ms, { manual: false });
            this.play().catch(error => this.emit("error", error));
            return;
          }
        }
        if (name === "ended") this.emit("chapterend", { chapter: this.chapter, last: true });
        if (name === "pause" && this.shadowExpectedPause > 0) this.shadowExpectedPause--;
        else this.cancelShadowing("native-" + name);
        this.pausedAtMs = Date.now();
        this.stopFrames();
        this.playbackState();
        this.emitTick();
        this.emit("state", { playing: false });
        this.syncReserveTimer();
      });
    }

    this.el.addEventListener("seeked", () => {
      this.checkSleep();
      this.emitTick();
      this.positionState({ immediate: true });
    });

    this.el.addEventListener("ratechange", () => this.positionState({ immediate: true }));
    this.el.addEventListener("loadedmetadata", () => this.playbackState());
    this.el.addEventListener("error", () => {
      if (this.el.getAttribute("src")) {
        this.emit("error", new Error(
          "Ошибка аудио: файл недоступен или кодек не поддерживается браузером."
        ));
      }
    });

    document.addEventListener("visibilitychange", () => {
      this.checkSleep();
      if (document.hidden) this.stopFrames();
      else this.startFrames();
      this.emitTick();
    });

    document.addEventListener("resume", () => this.checkSleep());
    window.addEventListener("pageshow", () => this.checkSleep());
    window.addEventListener("pagehide", () => { this.cancelShadowing("pagehide"); this.setChunkLoop({ enabled: false }); });

    this.reserveTimer = null;
    this.syncReserveTimer();

    this.installMediaSession();
  }

  syncReserveTimer() {
    const need = Boolean(this.url) && ((!this.el.paused && !this.el.ended) || (this.sleep && this.sleep.mode !== "off"));
    if (need && !this.reserveTimer) {
      this.reserveTimer = setInterval(() => {
        this.checkSleep();
        if (document.hidden && this.playing) this.emitTick();
      }, 500);
    } else if (!need && this.reserveTimer) {
      clearInterval(this.reserveTimer); this.reserveTimer = null;
    }
  }

  emit(name, detail) {
    this.dispatchEvent(new CustomEvent(name, { detail }));
  }

  get timeMs() {
    return Math.max(0, this.el.currentTime * 1000 || 0);
  }

  get playing() {
    return !this.el.paused && !this.el.ended;
  }

  get loaded() {
    return Boolean(this.url);
  }

  async load(file) {
    this.unload();
    const generation = this.loadGeneration;
    this.url = URL.createObjectURL(file.slice(0, file.size, "audio/mp4"));
    const url = this.url;
    return new Promise((resolve, reject) => {
      let timer;
      const cleanup = () => {
        clearTimeout(timer);
        this.el.removeEventListener("loadedmetadata", loaded);
        this.el.removeEventListener("error", failed);
        if (this.pendingCancel === cancel) this.pendingCancel = null;
      };
      const loaded = () => {
        cleanup();
        if (generation !== this.loadGeneration) {
          reject(new DOMException("Загрузка отменена", "AbortError"));
          return;
        }
        this.positionState({ immediate: true });
        resolve(this.el.duration * 1000);
      };
      const failed = () => {
        cleanup();
        reject(new Error("Не удалось открыть выбранное аудио."));
      };
      const cancel = () => {
        cleanup();
        reject(new DOMException("Загрузка отменена", "AbortError"));
      };
      this.pendingCancel = cancel;
      this.el.addEventListener("loadedmetadata", loaded);
      this.el.addEventListener("error", failed);
      timer = setTimeout(() => {
        cleanup();
        reject(new Error("Превышено время открытия аудио."));
      }, 20000);
      this.el.src = url;
      this.el.load();
    });
  }

  unload() {
    this.cancelShadowing("unload");
    this.setChunkLoop({ enabled: false });
    this.learningChunks = []; this.shadowCurrent = null; this.shadowLastId = null;
    this.loadGeneration++;
    this.playGeneration++;
    this.smartInitial = false; this.pausedAtMs = 0; this.lastManualSeekAt = 0;
    this.pendingCancel?.();
    this.pendingCancel = null;
    this.el.pause();
    this.stopFrames();
    this.el.removeAttribute("src");
    this.el.load();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.restoreVolume();
    this.setSleep("off");
    this.syncReserveTimer();
  }

  armSmartResume(saved = false) { this.smartInitial = Boolean(saved); this.lastManualSeekAt = 0; }

  async play({ smart = false, shadowResume = false } = {}) {
    if (!shadowResume) this.cancelShadowing("play");
    if (!this.loaded) throw new Error("Сначала подключите аудиофайл в библиотеке.");
    const generation = ++this.playGeneration;
    const seekGeneration = this.seekGeneration;
    const now = Date.now();
    const longPause = this.pausedAtMs > 0 && now - this.pausedAtMs >= 60000;
    const firstResume = this.smartInitial && this.timeMs > (this.chapter?.start_ms || 0) + 3000;
    const manual = this.lastManualSeekAt > 0 && now - this.lastManualSeekAt <= 5000;
    if (smart && this.smartResume && !this.chunkLoop.enabled && !manual && (longPause || firstResume) && this.beforeSmartPlay) {
      try {
        const point = await this.beforeSmartPlay(this.timeMs);
        if (generation !== this.playGeneration || seekGeneration !== this.seekGeneration || !this.loaded) return false;
        if (Number.isFinite(point?.timeMs) && point.timeMs < this.timeMs - 100) {
          this.seekMs(point.timeMs, { manual: false });
          this.onSmartNotice(point.label);
        }
      } catch (error) {
        if (generation !== this.playGeneration || seekGeneration !== this.seekGeneration) return false;
        this.onSmartNotice("Умное продолжение недоступно: " + error.message);
      }
    }
    if (generation !== this.playGeneration || !this.loaded) return false;
    this.smartInitial = false;
    const sleepModeBeforePlay = this.sleep.mode;
    this.checkSleep();
    if (sleepModeBeforePlay !== "off" && this.sleep.mode === "off") return false;
    this.restoreVolume();
    await this.el.play();
    return true;
  }

  pause() { this.cancelShadowing("manual-pause"); this.playGeneration++; this.el.pause(); }

  async toggle(options = {}) {
    if (this.playing) this.pause();
    else await this.play(options);
  }

  seekMs(ms, { manual = true } = {}) {
    if (!this.loaded || !Number.isFinite(ms)) return;
    this.cancelShadowing("seek");
    if (manual && this.chunkLoop.enabled && (ms < this.chunkLoop.chunk.start_ms || ms >= this.chunkLoop.chunk.end_ms)) this.setChunkLoop({ enabled: false });
    this.seekGeneration++;
    this.seekedSinceTick = true;
    if (manual) { this.lastManualSeekAt = Date.now(); this.smartInitial = false; }
    const duration = this.el.duration;
    const end = Number.isFinite(duration) ? duration : Math.max(0, ms / 1000);
    this.el.currentTime = clamp(ms / 1000, 0, end);
    this.shadowCurrent = this.learningChunkAt(this.timeMs); this.shadowLastId = null;
    this.checkSleep(); this.emitTick(); this.positionState({ immediate: true });
  }

  setSeekStepSec(value) {
    const n = Number(value);
    this.seekStepSec = [5, 10, 15].includes(n) ? n : 10;
  }

  jumpRelativeSec(seconds) {
    this.seekMs(this.timeMs + seconds * 1000);
  }

  repeatCurrentChunk() {
    if (this.chunk) this.seekMs(this.chunk.start_ms);
  }

  setRate(rate, { internal = false } = {}) {
    const value = Math.round(clamp(Number(rate) || 1, 0.8, 1.2) * 20) / 20;
    if (this.chunkLoop.enabled && !internal) this.loopSavedRate = value;
    this.el.playbackRate = this.chunkLoop.enabled && this.chunkLoop.rate && !internal ? this.chunkLoop.rate : value;
    this.el.preservesPitch = true;
    this.positionState({ immediate: true });
  }

  setBook(book, coverUrl) {
    if (this.book?.book_id !== book?.book_id) { this.cancelShadowing("book"); this.setChunkLoop({ enabled: false }); }
    this.book = book;
    this.coverUrl = coverUrl;
    this.updateMetadata();
  }

  setChapter(chapter) {
    if (this.chapter?.start_ms !== chapter?.start_ms || this.chapter?.chapter_id !== chapter?.chapter_id) {
      const continuousBoundary = this.shadowTask && this.chapter && this.timeMs >= this.chapter.end_ms && this.timeMs <= chapter.start_ms + 500;
      if (!continuousBoundary) this.cancelShadowing("chapter");
      this.setChunkLoop({ enabled: false });
      this.learningChunks = []; this.shadowCurrent = null; this.shadowLastId = null;
    }
    const changed = this.chapterStamp !== (chapter?.chapter_id ?? chapter?.start_ms);
    this.chapterStamp = chapter?.chapter_id ?? chapter?.start_ms;
    this.chapter = chapter;
    this.updateMetadata();
    if (changed && this.el.readyState >= 1) this.playbackState();
  }

  setChunk(chunk) {
    this.chunk = chunk || null;
  }

  setNavigation(previous, next) {
    this.previous = previous;
    this.next = next;
  }

  setSleep(mode) {
    const numeric = Number(mode);
    if (mode === "chapter" && this.chapter) {
      this.sleep = {
        mode: "chapter",
        deadlineMs: null,
        chapterEndMs: this.chapter.end_ms
      };
    } else if ([15, 30, 45].includes(numeric)) {
      this.sleep = {
        mode: numeric,
        deadlineMs: Date.now() + numeric * 60000,
        chapterEndMs: null
      };
    } else {
      this.sleep = { mode: "off", deadlineMs: null, chapterEndMs: null };
    }
    this.restoreVolume();
    this.emit("sleepchange", { ...this.sleep });
    this.checkSleep();
    this.syncReserveTimer();
  }

  restoreVolume() {
    if (this.originalVolume !== null) {
      this.el.volume = this.originalVolume;
      this.originalVolume = null;
    }
  }

  checkSleep() {
    if (this.sleep.mode === "off" || this.stoppingSleep) return;
    const remaining = this.sleep.mode === "chapter"
      ? (this.sleep.chapterEndMs - this.timeMs) / this.el.playbackRate
      : this.sleep.deadlineMs - Date.now();

    if (remaining <= 0) {
      this.stoppingSleep = true;
      this.cancelShadowing("sleep"); this.setChunkLoop({ enabled: false });
      this.el.pause();
      this.sleep = { mode: "off", deadlineMs: null, chapterEndMs: null };
      this.emit("sleepchange", { ...this.sleep });
      this.stoppingSleep = false;
      return;
    }

    if (remaining <= 3000 && this.playing) {
      if (this.originalVolume === null) this.originalVolume = this.el.volume;
      this.el.volume = this.originalVolume * clamp(remaining / 3000, 0, 1);
    } else if (remaining > 3000 && this.originalVolume !== null) {
      this.restoreVolume();
    }
  }

  checkChapterEnd(timeMs) {
    const ch = this.chapter, prev = this.lastTickMs;
    this.lastTickMs = timeMs;
    const seeked = this.seekedSinceTick;
    this.seekedSinceTick = false;
    if (seeked || prev == null || !ch || !Number.isFinite(ch.end_ms) || !this.playing || this.shadowTask) return;
    const edge = ch.end_ms - 40;
    if (prev < edge && timeMs >= edge && timeMs - prev < 2000 && timeMs >= ch.start_ms) {
      this.pause();
      if (this.timeMs > ch.end_ms - 5) this.el.currentTime = Math.max(0, (ch.end_ms - 5) / 1000);
      this.lastTickMs = this.timeMs;
      this.emit("chapterend", { chapter: ch, last: false });
    }
  }

  emitTick() {
    this.checkSleep();
    this.checkChapterEnd(this.timeMs);
    this.checkLearningPlayback();
    this.emit("tick", { timeMs: this.timeMs });
  }

  startFrames() {
    if (this.raf || document.hidden || !this.playing) return;
    const frame = () => {
      this.raf = 0;
      if (document.hidden || !this.playing) return;
      this.emitTick();
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stopFrames() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  playbackState() {
    if (!navigator.mediaSession) return;
    navigator.mediaSession.playbackState = this.playing ? "playing" : "paused";
    this.positionState({ immediate: true });
  }

  /* v2.7: регулярные обновления — throttle ~1 с и пропуск при неизменной сигнатуре; явные события (play/pause/seek/rate/глава) — сразу. */
  positionState({ immediate = false } = {}) {
    if (!navigator.mediaSession?.setPositionState) return;
    const duration = this.el.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
    const position = clamp(this.el.currentTime || 0, 0, duration), rate = this.el.playbackRate, t = Date.now();
    const sig = `${Math.round(duration)}|${rate}|${Math.floor(position)}`;
    if (!immediate) {
      if (sig === this.lastPositionSig) return;
      if (this.lastPositionAt && t - this.lastPositionAt < 1000) return;
    }
    try {
      navigator.mediaSession.setPositionState({ duration, playbackRate: rate, position });
      this.lastPositionSig = sig; this.lastPositionAt = t;
    } catch {
      // Отдельная возможность Media Session может не поддерживаться.
    }
  }

  updateMetadata() {
    if (!navigator.mediaSession || !globalThis.MediaMetadata || !this.book) return;
    const artwork = this.coverUrl ? [{
      src: new URL(this.coverUrl, document.baseURI).href
    }] : [];
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.chapter?.m4b_title || this.book.title,
        artist: `${this.book.author} — ${this.book.title}`,
        album: this.book.title,
        artwork
      });
    } catch {
      // Метаданные не должны останавливать обычное воспроизведение.
    }
  }


  setLearningChunks(chunks = []) {
    this.learningChunks = chunks.filter(chunk => chunk.type !== "chapter_header" && Number.isFinite(chunk.start_ms) && chunk.end_ms > chunk.start_ms);
    this.shadowCurrent = this.learningChunkAt(this.timeMs); this.shadowLastId = null;
  }

  learningChunkAt(timeMs) {
    let left = 0, right = this.learningChunks.length;
    while (left < right) {
      const middle = (left + right) >>> 1;
      if (this.learningChunks[middle].start_ms <= timeMs) left = middle + 1; else right = middle;
    }
    return this.learningChunks[left - 1] || null;
  }

  setWordCardOpen(open) {
    this.wordCardOpen = Boolean(open);
    if (open) this.cancelShadowing("word-card");
    else {
      this.shadowCurrent = this.learningChunkAt(this.timeMs);
      this.shadowLastId = this.shadowCurrent && this.shadowCurrent.end_ms <= this.timeMs ? this.shadowCurrent.id : null;
    }
  }

  setChunkLoop({ enabled = false, rate } = {}) {
    if (enabled) {
      const chunk = this.chunkLoop.enabled ? this.chunkLoop.chunk : this.chunk || this.learningChunkAt(this.timeMs);
      if (!chunk || !(chunk.end_ms > chunk.start_ms)) return false;
      this.cancelShadowing("loop");
      if (!this.chunkLoop.enabled) this.loopSavedRate = this.el.playbackRate;
      const slow = rate !== null && rate !== undefined && Number.isFinite(Number(rate)) ? Math.round(clamp(Number(rate), 0.8, 1.2) * 20) / 20 : null;
      this.chunkLoop = { enabled: true, chunk: { ...chunk }, rate: slow };
      if (slow) this.setRate(slow, { internal: true });
    } else {
      const saved = this.loopSavedRate;
      this.chunkLoop = { enabled: false, chunk: null, rate: null }; this.loopSavedRate = null;
      if (saved !== null) this.setRate(saved, { internal: true });
    }
    this.emit("chunkloopchange", { ...this.chunkLoop });
    return this.chunkLoop.enabled;
  }

  setShadowingFactor(value) { const n=Number(value); this.shadowingFactor=[0.7,1,1.2].includes(n)?n:1; }

  setShadowingPause(mode) {
    const value = Number(mode);
    this.shadowMode = mode === "auto" ? "auto" : [2, 3, 4].includes(value) ? value : "off";
    this.cancelShadowing("mode");
    this.shadowCurrent = this.learningChunkAt(this.timeMs); this.shadowLastId = null;
    this.emit("shadowingchange", { active: false, remainingMs: 0, mode: this.shadowMode });
  }

  cancelShadowing(reason = "cancel") {
    const active = Boolean(this.shadowTask);
    this.shadowTask = null;
    clearInterval(this.shadowTimer); this.shadowTimer = null;
    if (active) this.emit("shadowingchange", { active: false, remainingMs: 0, mode: this.shadowMode, reason });
  }

  async skipShadowingPause() {
    const task = this.shadowTask;
    if (!task) return;
    this.cancelShadowing("skip");
    if (this.wordCardOpen || !this.loaded || task.source !== this.url || !this.shadowSleepAllows(task)) return;
    const generation = this.playGeneration;
    try { await this.play({ shadowResume: true }); }
    catch (error) { if (this.playGeneration === generation + 1) this.emit("error", error); }
  }

  shadowSleepAllows(task) {
    if (task.sleep.deadlineMs && Date.now() >= task.sleep.deadlineMs) return false;
    if (task.sleep.chapterEndMs && this.timeMs >= task.sleep.chapterEndMs) return false;
    return !(task.sleep.mode !== "off" && this.sleep.mode === "off");
  }

  startShadowing(chunk) {
    const milliseconds = this.shadowMode === "auto" ? clamp((chunk.end_ms - chunk.start_ms) * (Number.isFinite(this.shadowingFactor) ? this.shadowingFactor : 1), 1500, 14000) : this.shadowMode * 1000;
    const task = { source: this.url, deadline: Date.now() + milliseconds, sleep: { ...this.sleep } };
    this.shadowTask = task; this.shadowLastId = chunk.id;
    if (this.timeMs > chunk.end_ms) this.el.currentTime = chunk.end_ms / 1000;
    this.shadowCurrent = this.learningChunkAt(chunk.end_ms);
    if (!this.el.paused) this.shadowExpectedPause++;
    this.el.pause();
    const check = () => {
      this.checkSleep();
      if (this.shadowTask !== task) return;
      if (this.wordCardOpen || !this.loaded || this.url !== task.source || !this.shadowSleepAllows(task)) { this.cancelShadowing("guard"); return; }
      const remainingMs = Math.max(0, task.deadline - Date.now());
      this.emit("shadowingchange", { active: true, remainingMs, mode: this.shadowMode });
      if (!remainingMs) this.skipShadowingPause();
    };
    this.shadowTimer = setInterval(check, 75); check();
  }

  checkLearningPlayback() {
    if (!this.playing || this.wordCardOpen) return;
    const time = this.timeMs;
    if (this.chunkLoop.enabled) {
      const chunk = this.chunkLoop.chunk;
      const boundary = Math.min(chunk.end_ms + 80, this.chapter?.end_ms ?? Infinity);
      if (time >= boundary) this.seekMs(chunk.start_ms, { manual: false });
      return;
    }
    if (this.shadowMode === "off" || this.shadowTask) return;
    const previous = this.shadowCurrent;
    if (previous && time >= previous.end_ms && this.shadowLastId !== previous.id) {
      this.shadowCurrent = this.learningChunkAt(time);
      this.startShadowing(previous); return;
    }
    this.shadowCurrent = this.learningChunkAt(time);
  }

  installMediaSession() {
    if (!navigator.mediaSession?.setActionHandler) return;
    const safe = callback => details => {
      try {
        Promise.resolve(callback(details)).catch(error => this.emit("error", error));
      } catch (error) {
        this.emit("error", error);
      }
    };
    const handlers = {
      play: () => this.play({ smart: true }),
      pause: () => this.pause(),
      seekbackward: () => this.jumpRelativeSec(-(this.seekStepSec || 10)),
      seekforward: () => this.jumpRelativeSec(this.seekStepSec || 10),
      previoustrack: () => this.previous(),
      nexttrack: () => this.next(),
      seekto: details => {
        if (Number.isFinite(details.seekTime)) this.seekMs(details.seekTime * 1000);
      }
    };
    for (const [action, callback] of Object.entries(handlers)) {
      try {
        navigator.mediaSession.setActionHandler(action, safe(callback));
      } catch {
        // Неподдерживаемые действия пропускаются независимо.
      }
    }
  }
}

/* ===== v3.3: точный отрезок аудио для связки из Connected Speech ===== */
const sliceNorm = t => String(t ?? "").toLowerCase().normalize("NFKC").replace(/[’‘`]/g, "'").replace(/[^\p{L}\p{N}']+/gu, "");
export function findPhraseAudioSlice(phraseText, words, chunk, padMs = 80) {
  const target = String(phraseText ?? "").split(/\s+/).map(sliceNorm).filter(Boolean);
  const list = (Array.isArray(words) && words.length ? words : chunk?.words || []).map(w => Array.isArray(w)
    ? { text: w[0], start: Number(w[1]), end: Number(w[2]) } : { text: w?.text, start: Number(w?.start), end: Number(w?.end) });
  if (!target.length || !list.length) return null;
  const toks = list.map(w => sliceNorm(w.text)), strip = s => s.replace(/'/g, "");
  for (const same of [(a, b) => a === b, (a, b) => strip(a) === strip(b)]) {
    for (let i = 0; i + target.length <= toks.length; i++) {
      if (!target.every((t, j) => toks[i + j] && same(toks[i + j], t))) continue;
      const first = list[i], last = list[i + target.length - 1];
      if (![first.start, last.end].every(Number.isFinite) || last.end < first.start) continue;
      const lo = Number.isFinite(chunk?.start_ms) ? chunk.start_ms : 0, hi = Number.isFinite(chunk?.end_ms) ? chunk.end_ms : Infinity;
      return { startMs: Math.max(lo, Math.round(first.start - padMs)), endMs: Math.min(hi, Math.round(last.end + padMs)), wordStart: i, wordEnd: i + target.length - 1 };
    }
  }
  return null;
}
export function pcm16ToWav(pcm, sampleRate = 24000) {
  const data = pcm instanceof Uint8Array ? pcm : new Uint8Array(pcm), out = new Uint8Array(44 + data.length), v = new DataView(out.buffer);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  str(0, "RIFF"); v.setUint32(4, 36 + data.length, true); str(8, "WAVE"); str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, data.length, true); out.set(data, 44);
  return out;
}

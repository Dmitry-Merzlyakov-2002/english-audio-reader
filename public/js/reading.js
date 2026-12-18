/* Release v1.1A — reading modes (listen / sync / read), virtual pages, layout measuring.
   Works only through the public window.earApp API; pure helpers are exported for tests. */
import { icon } from "./icons.js";

export const PAGE_WORDS = 250;
export const READING_MODES = Object.freeze([["listen", "Слушать"], ["sync", "Вместе"], ["read", "Читать"]]);
export const PROGRESS_FORMATS = Object.freeze([["chapter", "percent"], ["chapter", "pages"], ["book", "percent"], ["book", "pages"]]);
export const RATE_STEPS = Object.freeze([0.8, 0.9, 1, 1.1, 1.2]);
export const SLEEP_STEPS = Object.freeze(["off", 15, 30, 45, "chapter"]);

export function nextProgressFormat({ scope, unit }) {
  const index = PROGRESS_FORMATS.findIndex(([s, u]) => s === scope && u === unit);
  const [nextScope, nextUnit] = PROGRESS_FORMATS[(index + 1) % PROGRESS_FORMATS.length];
  return { progressScope: nextScope, progressUnit: nextUnit };
}

/* Words per chapter: meta.chapters[].word_count, otherwise the measured override, otherwise a speech estimate. */
export function chapterWordCounts(meta, overrides = {}) {
  return (meta?.chapters || []).map((chapter, index) => {
    const declared = Number(chapter.word_count);
    if (Number.isFinite(declared) && declared > 0) return Math.round(declared);
    const measured = Number(overrides[index]);
    if (Number.isFinite(measured) && measured > 0) return Math.round(measured);
    const durationMs = Number(chapter.duration_ms ?? (chapter.end_ms - chapter.start_ms)) || 0;
    return Math.max(1, Math.round(durationMs / 60000 * 150));
  });
}
export const virtualPages = wordCounts => wordCounts.map(words => Math.max(1, Math.ceil((Number(words) || 0) / PAGE_WORDS)));
const clamp01 = value => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

export function progressInfo({ wordCounts, index, fraction, scope = "chapter", unit = "percent" }) {
  const total = wordCounts.reduce((sum, words) => sum + words, 0) || 1;
  const pages = virtualPages(wordCounts), i = Math.min(Math.max(0, index | 0), Math.max(0, wordCounts.length - 1)), f = clamp01(fraction);
  const chapterPages = pages[i] || 1, chapterPage = Math.min(chapterPages, Math.floor(f * chapterPages) + 1);
  const before = wordCounts.slice(0, i).reduce((sum, words) => sum + words, 0);
  const bookFraction = clamp01((before + f * (wordCounts[i] || 0)) / total);
  const pagesBefore = pages.slice(0, i).reduce((sum, count) => sum + count, 0), bookPages = pages.reduce((sum, count) => sum + count, 0);
  const bookPage = Math.min(bookPages, pagesBefore + chapterPage);
  const shownFraction = scope === "book" ? bookFraction : f;
  let label;
  if (scope === "chapter") label = unit === "pages" ? `Стр. ${chapterPage} из ${chapterPages} · гл. ${i + 1}` : `${Math.round(f * 100)}% главы`;
  else label = unit === "pages" ? `Стр. ${bookPage} из ${bookPages}` : `${Math.round(bookFraction * 100)}% книги`;
  return { label, fraction: shownFraction, chapterFraction: f, bookFraction, chapterPage, chapterPages, bookPage, bookPages };
}

export function formatHMS(ms) {
  const total = Math.max(0, Math.round(ms / 1000)), h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, s = total % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
export function formatMS(ms) {
  const total = Math.max(0, Math.round(ms / 1000)), m = Math.floor(total / 60), s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
/* Whole-book listening progress from audio time. */
export function bookListenInfo(meta, timeMs, rate = 1) {
  const chapters = meta?.chapters || [];
  if (!chapters.length) return { fraction: 0, remainingMs: 0, index: 0 };
  const start = chapters[0].start_ms, end = chapters.at(-1).end_ms, total = Math.max(1, end - start);
  const t = Math.min(end, Math.max(start, timeMs));
  let index = 0; for (let i = 0; i < chapters.length; i++) if (chapters[i].start_ms <= t) index = i;
  const speed = rate > 0 ? rate : 1;
  return { fraction: clamp01((t - start) / total), remainingMs: (end - t) / speed, index };
}
export const nextRate = current => RATE_STEPS.find(step => step > current + 0.001) ?? RATE_STEPS[0];
export const nextSleep = mode => SLEEP_STEPS[(SLEEP_STEPS.findIndex(step => String(step) === String(mode)) + 1) % SLEEP_STEPS.length];
export function topChunkIndex(rects, line) {
  let low = 0, high = rects.length - 1, answer = Math.max(0, rects.length - 1);
  while (low <= high) { const mid = (low + high) >> 1; if (rects[mid] >= line) { answer = mid; high = mid - 1; } else low = mid + 1; }
  return answer;
}
/* Fraction of the chapter above the reading line, from per-chunk word counts. */
export function fractionFromChunks(wordsPerChunk, index, within = 0) {
  const total = wordsPerChunk.reduce((sum, words) => sum + words, 0);
  if (!total) return 0;
  let before = 0; for (let i = 0; i < index && i < wordsPerChunk.length; i++) before += wordsPerChunk[i];
  return clamp01((before + clamp01(within) * (wordsPerChunk[index] || 0)) / total);
}

/* ---------------- DOM layer ---------------- */
const NS = "http://www.w3.org/2000/svg";
function skipIcon(direction, doc) {
  const svg = doc.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", "30"); svg.setAttribute("height", "30"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("focusable", "false");
  const g = doc.createElementNS(NS, "g"); g.setAttribute("fill", "none"); g.setAttribute("stroke", "currentColor"); g.setAttribute("stroke-width", "1.8"); g.setAttribute("stroke-linecap", "round"); g.setAttribute("stroke-linejoin", "round");
  if (direction > 0) g.setAttribute("transform", "translate(24 0) scale(-1 1)");
  const arc = doc.createElementNS(NS, "path"); arc.setAttribute("d", "M5 12a7.5 7.5 0 1 0 2.4-5.5"); const head = doc.createElementNS(NS, "path"); head.setAttribute("d", "M4.5 3.8v4.4h4.4");
  g.append(arc, head);
  const label = doc.createElementNS(NS, "text"); label.setAttribute("x", "12"); label.setAttribute("y", "15"); label.setAttribute("text-anchor", "middle"); label.setAttribute("font-size", "7.4"); label.setAttribute("font-weight", "700"); label.setAttribute("fill", "currentColor"); label.textContent = "15";
  svg.append(g, label); return svg;
}


/* ---------------- v1.4А: журнальная заставка главы ---------------- */
export const WORDS_PER_MINUTE = 180;
export function chapterMinutes(chapter, { rate = 1, words = 0 } = {}) {
  const r = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const ms = Number(chapter?.duration_ms);
  const minutes = Number.isFinite(ms) && ms > 0 ? ms / 60000 / r : (words || Number(chapter?.word_count) || 0) / WORDS_PER_MINUTE;
  return Math.max(1, Math.round(minutes));
}
export function chapterWordTotal(chapter) {
  const counted = (chapter?.chunks || []).reduce((n, c) => n + (c.type === "chapter_header" ? 0 : (c.words?.length || 0)), 0);
  return counted || Number(chapter?.word_count) || 0;
}
export function chapterEyebrow(chapter, total) {
  if (chapter?.pov_type === "PROLOGUE") return "PROLOGUE";
  return `ГЛАВА ${(Number(chapter?.chapter_index) || 0) + 1} ИЗ ${total || "?"}`;
}
const SVG_NS = "http://www.w3.org/2000/svg";
function svgEl(doc, name, attrs = {}) { const e = doc.createElementNS(SVG_NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); return e; }
/* Три статических штриха; CSS показывает нужный по теме. */
export function buildChapterDivider(doc) {
  const wrap = doc.createElement("span"); wrap.className = "chapter-divider"; wrap.setAttribute("aria-hidden", "true");
  const mk = (kind, w, shapes) => {
    const svg = svgEl(doc, "svg", { viewBox: `0 0 ${w} 14`, width: w, height: 14, class: "chapter-divider-" + kind, focusable: "false" });
    for (const [name, attrs] of shapes) svg.append(svgEl(doc, name, attrs)); return svg;
  };
  wrap.append(
    mk("industrial", 120, [["path", { d: "M0 7h86M92 7h28", stroke: "currentColor", "stroke-width": 3 }], ["path", { d: "M86 1l6 6-6 6z", fill: "currentColor" }]]),
    mk("ornament", 140, [["path", { d: "M0 7h56M84 7h56", stroke: "currentColor", "stroke-width": 1 }], ["path", { d: "M70 1l6 6-6 6-6-6z", fill: "currentColor" }], ["path", { d: "M60 7h-3M83 7h-3", stroke: "currentColor", "stroke-width": 1 }]]),
    mk("line", 96, [["path", { d: "M0 7h96", stroke: "currentColor", "stroke-width": 1.5, "stroke-linecap": "round" }]])
  );
  return wrap;
}
/* Идемпотентно: eyebrow и мета-строка добавляются ВНУТРЬ существующего h2, чтобы
   .learning-chapter-top (learning.js вставляет его сразу после h2) не пострадал, а слова заголовка остались кликабельными. */
export function enrichChapterTitle(doc, holder, chapter, { total = 0, rate = 1 } = {}) {
  const h2 = holder?.querySelector?.("h2"); if (!h2 || !chapter) return null;
  for (const old of h2.querySelectorAll(".chapter-eyebrow, .chapter-meta")) old.remove();
  h2.classList.add("chapter-hero");
  const eyebrow = doc.createElement("span"); eyebrow.className = "chapter-eyebrow"; eyebrow.textContent = chapterEyebrow(chapter, total);
  const words = chapterWordTotal(chapter), minutes = chapterMinutes(chapter, { rate, words });
  const meta = doc.createElement("span"); meta.className = "chapter-meta";
  const text = doc.createElement("span"); text.className = "chapter-meta-text";
  text.textContent = `~${minutes} мин · ${words.toLocaleString("ru-RU")} слов`;
  meta.append(text, buildChapterDivider(doc));
  h2.prepend(eyebrow); h2.append(meta);
  return { eyebrow, meta, minutes, words };
}


/* ======================= v1.4Б: продуктивность ======================= */
export const LONG_PRESS_MS = 450;
export const LONG_PRESS_MOVE = 10;
export const GOAL_SECONDS = 600;
export const CATCHUP_MS = 4 * 60 * 60 * 1000;
export const CATCHUP_AUTOHIDE_MS = 9000;
export const LAST_SEEN_KEY = "ear_last_seen_v1";
export const GOAL_DONE_KEY = "ear_goal_done_v1";

export const localDateKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const wordTokens = text => String(text ?? "").normalize("NFKC").toLocaleLowerCase("en").replace(/[’‘]/g, "'").match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) || [];
export const cleanWordText = text => wordTokens(text).join(" ");

export function isBlurredHidden(container, span) {
  const p = span?.closest?.("p");
  return Boolean(container?.classList?.contains("learning-blur") && p && !p.classList.contains("learning-revealed"));
}
export function buildQuickCard({ bookId, chapterId, chunk, word, result = {}, replacement = null, lemma }) {
  return {
    book_id: bookId, lemma, surface: word || lemma,
    ipa: result.ipa || "", zipf: result.zipf ?? null, ipa_us: result.ipaUs || "",
    en_def: result.enDef || "", en_example: result.enExample || "",
    chapter_id: chapterId, chunk_id: chunk.id, context: chunk.text, context_ru: chunk.ru || "",
    audio_start_ms: chunk.start_ms, audio_end_ms: chunk.end_ms,
    translation: result.bestTranslation || "", tags: replacement ? ["C2 Оригинал"] : ["Книга"]
  };
}
/* Никогда не вызывает app.audio.pause(). saveCard сам подтянет перевод и пошлёт ear:srschange. */
export async function quickSaveWord(app, { ci, wi }) {
  const reader = app.reader, chapter = reader?.chapter, book = reader?.book, chunk = chapter?.chunks?.[ci], word = chunk?.words?.[wi]?.[0];
  const clean = cleanWordText(word), dict = app.dictionary;
  if (!chunk || !book || !clean) return { status: "none" };
  if (!dict?.lookupWord || !dict?.saveCard) { app.notify?.("Словарь ещё загружается."); return { status: "none" }; }
  const replacement = reader.matches?.[ci]?.get?.(wi) || null;
  const result = await dict.lookupWord(clean, { bookId: book.book_id, chunk, wordIndex: wi, includeRu: false, includeExt: false });
  const lemma = result?.lemma || result?.cleanWord || clean;
  if (await dict.hasCard(dict.getCardKey(lemma))) { app.notify?.("★ Уже в словаре: " + lemma); return { status: "exists", lemma }; }
  await dict.saveCard(buildQuickCard({ bookId: book.book_id, chapterId: chapter.chapter_id, chunk, word: replacement ? replacement.from : word, result, replacement, lemma }));
  app.notify?.("★ Сохранено: " + lemma);
  return { status: "saved", lemma };
}

export class LongPressGesture {
  constructor({ container, timers = globalThis, delay = LONG_PRESS_MS, move = LONG_PRESS_MOVE, onTrigger, feedback }) {
    this.container = container; this.timers = timers; this.delay = delay; this.move = move; this.onTrigger = onTrigger; this.feedback = feedback;
    this.timer = 0; this.active = null; this.fired = false; this.blocker = null; this.releaseTimer = 0;
  }
  start(span, x, y) {
    this.cancel(false);
    if (!span?.dataset || span.dataset.ci === undefined || span.dataset.wi === undefined) return false;
    if (isBlurredHidden(this.container, span)) return false;
    this.active = { span, x, y }; this.fired = false;
    span.classList?.add("word-holding");
    this.timer = this.timers.setTimeout(() => this.trigger(), this.delay);
    return true;
  }
  moveTo(x, y) {
    if (!this.active || this.fired) return;
    if (Math.hypot(x - this.active.x, y - this.active.y) > this.move) this.cancel(true);
  }
  trigger() {
    const a = this.active; if (!a || this.fired) return;
    this.fired = true; this.timer = 0;
    this.armBlocker();
    this.feedback?.(a.span);
    Promise.resolve(this.onTrigger?.({ ci: Number(a.span.dataset.ci), wi: Number(a.span.dataset.wi), span: a.span })).catch(() => {});
  }
  armBlocker() {
    this.disarmBlocker();
    const stop = event => { event.preventDefault?.(); event.stopImmediatePropagation?.(); event.stopPropagation?.(); this.disarmBlocker(); };
    this.blocker = stop; this.container.addEventListener("click", stop, true);
  }
  disarmBlocker() {
    if (this.blocker) this.container.removeEventListener("click", this.blocker, true);
    this.blocker = null; this.timers.clearTimeout(this.releaseTimer);
  }
  get holding() { return Boolean(this.active) || Boolean(this.blocker); }
  end() {
    this.timers.clearTimeout(this.timer); this.timer = 0;
    const a = this.active; this.active = null; a?.span.classList?.remove("word-holding");
    if (this.fired) { this.timers.clearTimeout(this.releaseTimer); this.releaseTimer = this.timers.setTimeout(() => this.disarmBlocker(), LONG_PRESS_MS); }
    const fired = this.fired; this.fired = false; return fired;
  }
  cancel(clearBlocker = true) {
    this.timers.clearTimeout(this.timer); this.timer = 0;
    const a = this.active; this.active = null; a?.span.classList?.remove("word-holding");
    if (this.fired) { this.timers.clearTimeout(this.releaseTimer); this.releaseTimer = this.timers.setTimeout(() => this.disarmBlocker(), LONG_PRESS_MS); this.fired = false; }
    else if (clearBlocker) this.disarmBlocker();
  }
}

export const goalRatio = (sec, goal = GOAL_SECONDS) => Math.min(1, Math.max(0, (Number(sec) || 0) / goal));
export function threadPlan({ view, mode, sec, doneToday }) {
  const modeOk = mode === "sync" || mode === "listen";
  const complete = !doneToday && sec >= GOAL_SECONDS;
  return { visible: view === "reader" && modeOk && !doneToday && !complete, ratio: goalRatio(sec), complete };
}
export function profileSecondsToday(app, now = new Date()) {
  const v = app.profile?.value ?? app.profile?.getValue?.();
  const n = Number(v?.listenByDay?.[localDateKey(now)]);
  return Number.isFinite(n) && n > 0 ? n : 0;
}
export class DailyThread {
  constructor(app, { doc = globalThis.document, timers = globalThis, ls = globalThis.localStorage, now = () => new Date(), intervalMs = 4000, signal = undefined } = {}) {
    this.signal = signal; this.app = app; this.doc = doc; this.timers = timers; this.ls = ls; this.now = now; this.intervalMs = intervalMs;
    this.own = 0; this.base = null; this.lastTick = 0; this.day = ""; this.el = null; this.flashTimer = 0;
  }
  init() {
    const host = this.doc.getElementById("view-reader"); if (!host) return this;
    const el = this.doc.createElement("div"); el.id = "ear-daily-thread"; el.setAttribute("aria-hidden", "true"); el.hidden = true;
    host.append(el); this.el = el;
    const opts = this.signal ? { signal: this.signal } : undefined;
    this.doc.addEventListener("ear:navigate", () => this.update(), opts);
    this.doc.addEventListener("ear:settingschange", () => this.update(), opts);
    /* v2.7: в фоне (document.hidden) таймер не крутится; возобновляется по visibilitychange. */
    const start = () => { if (this.interval || this.doc.hidden) return; this.interval = this.timers.setInterval(() => this.update(), this.intervalMs); };
    const stop = () => { if (this.interval) { this.timers.clearInterval(this.interval); this.interval = 0; } };
    this.doc.addEventListener("visibilitychange", () => { if (this.doc.hidden) stop(); else { start(); this.update(); } }, opts);
    start();
    this.signal?.addEventListener?.("abort", () => { stop(); this.timers.clearTimeout(this.flashTimer); }, { once: true });
    this.update(); return this;
  }
  doneToday() { try { return this.ls?.getItem(GOAL_DONE_KEY) === this.day; } catch { return false; } }
  markDone() { try { this.ls?.setItem(GOAL_DONE_KEY, this.day); } catch { /* не критично */ } }
  seconds(nowMs = Date.now()) {
    const fromProfile = profileSecondsToday(this.app, this.now());
    if (this.base === null) this.base = fromProfile;
    if (this.lastTick && this.app.audio?.playing && !this.doc.hidden) this.own += Math.min(10, (nowMs - this.lastTick) / 1000);
    this.lastTick = nowMs;
    return Math.max(fromProfile, this.base + this.own);
  }
  update(nowMs = Date.now()) {
    if (!this.el) return null;
    const day = localDateKey(this.now());
    if (day !== this.day) { this.day = day; this.base = null; this.own = 0; this.lastTick = 0; this.el.classList.remove("goal-done", "goal-complete"); }
    const sec = this.seconds(nowMs), wasDone = this.doneToday();
    const plan = threadPlan({ view: this.app.view, mode: this.app.settings?.readingMode, sec, doneToday: wasDone });
    if (wasDone) { this.el.hidden = true; return { ...plan, visible: false }; }
    if (plan.complete) {
      const showing = this.app.view === "reader" && (this.app.settings?.readingMode === "sync" || this.app.settings?.readingMode === "listen");
      this.markDone();
      if (showing) {
        this.el.hidden = false; this.el.style.transform = "scaleX(1)"; this.el.classList.add("goal-complete");
        this.timers.clearTimeout(this.flashTimer);
        this.flashTimer = this.timers.setTimeout(() => { this.el.classList.remove("goal-complete"); this.el.classList.add("goal-done"); }, 1200);
      } else this.el.hidden = true;
      return plan;
    }
    this.el.hidden = !plan.visible; this.el.style.transform = `scaleX(${plan.ratio})`;
    return plan;
  }
}

export function readLastSeen(ls = globalThis.localStorage) {
  try { const v = JSON.parse(ls?.getItem(LAST_SEEN_KEY) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export function writeLastSeen(ls, bookId, entry) {
  if (!bookId) return;
  try { const all = readLastSeen(ls); all[bookId] = { ts: entry.ts, chapterIndex: entry.chapterIndex, chunkId: entry.chunkId || "" }; ls.setItem(LAST_SEEN_KEY, JSON.stringify(all)); } catch { /* квота */ }
}
export function shouldShowCatchup({ prev, now = Date.now(), chapterIndex = 0, timeMs = 0 }) {
  if (!prev || !Number.isFinite(prev.ts)) return false;
  if (now - prev.ts < CATCHUP_MS) return false;
  return chapterIndex > 0 || timeMs > 10000;
}
export function catchupQuote(chunks, ci, n = 2) {
  const list = Array.isArray(chunks) ? chunks : [], out = [];
  for (let i = Math.min(ci, list.length) - 1; i >= 0 && out.length < n; i--) if (list[i] && list[i].type !== "chapter_header" && list[i].text) out.unshift(list[i].text.trim());
  if (!out.length && list[ci]?.text && list[ci].type !== "chapter_header") out.push(list[ci].text.trim());
  return out.join(" ");
}
export const cardSwipeOutcome = (dx, dy) => (dy < -24 || Math.abs(dx) > 40 ? "swipe" : "none");

export class AutoDismiss {
  constructor({ ms = CATCHUP_AUTOHIDE_MS, timers = globalThis, onDismiss }) { this.ms = ms; this.timers = timers; this.onDismiss = onDismiss; this.timer = 0; this.drag = null; this.cancelled = false; this.gone = false; }
  start() { this.cancelled = false; this.timers.clearTimeout(this.timer); this.timer = this.timers.setTimeout(() => this.dismiss(), this.ms); }
  pause() { this.timers.clearTimeout(this.timer); this.timer = 0; }
  resume() { if (!this.cancelled && !this.gone) this.start(); }
  cancel() { this.cancelled = true; this.pause(); }
  dismiss() { if (this.gone) return; this.gone = true; this.pause(); this.onDismiss?.(); }
  down(x, y) { this.drag = { x, y, dx: 0, dy: 0 }; this.pause(); }
  move(x, y) { if (this.drag) { this.drag.dx = x - this.drag.x; this.drag.dy = y - this.drag.y; } return this.drag; }
  up() { const d = this.drag; this.drag = null; if (!d) return "none"; if (cardSwipeOutcome(d.dx, d.dy) === "swipe") { this.dismiss(); return "swipe"; } this.resume(); return "snap"; }
}

export class CatchupLayer {
  constructor(app, { doc = globalThis.document, win = globalThis.window, timers = globalThis, ls = globalThis.localStorage, now = () => Date.now(), signal = undefined } = {}) {
    this.signal = signal; this.cardAc = null; this.app = app; this.doc = doc; this.win = win; this.timers = timers; this.ls = ls; this.now = now; this.card = null; this.ctl = null;
  }
  init() {
    const a = this.app, d = this.doc;
    const o = this.signal ? { signal: this.signal } : undefined;
    a.audio?.el?.addEventListener("pause", () => this.mark(), o);
    d.addEventListener("ear:chapterchange", () => this.evaluate(), o);
    d.addEventListener("ear:navigate", event => { if (event.detail?.view === "reader") this.evaluate(); else this.mark(); }, o);
    d.addEventListener("visibilitychange", () => { if (d.hidden) this.mark(); else this.evaluate(); }, o);
    this.win?.addEventListener?.("pagehide", () => this.mark(), o);
    return this;
  }
  position() {
    const chapter = this.app.reader?.chapter; if (!chapter) return null;
    const timeMs = Number(this.app.activeTime?.()) || 0;
    let ci = this.app.reader.chunkIndex;
    if (!(ci >= 0)) ci = this.app.reader.activeChunkAt?.(timeMs) ?? -1;
    return { chapter, chunkIndex: Math.max(0, ci), timeMs };
  }
  mark() {
    const pos = this.position(), bookId = this.app.reader?.book?.book_id; if (!pos || !bookId) return;
    writeLastSeen(this.ls, bookId, { ts: this.now(), chapterIndex: pos.chapter.chapter_index, chunkId: pos.chapter.chunks[pos.chunkIndex]?.id });
  }
  evaluate() {
    if (this.app.view !== "reader" || this.doc.hidden) return false;
    const pos = this.position(), bookId = this.app.reader?.book?.book_id; if (!pos || !bookId) return false;
    const prev = readLastSeen(this.ls)[bookId];
    const show = shouldShowCatchup({ prev, now: this.now(), chapterIndex: pos.chapter.chapter_index, timeMs: pos.timeMs });
    this.mark();
    if (show) this.show({ force: true });
    return show;
  }
  hide() { this.ctl?.pause(); this.cardAc?.abort(); this.cardAc = null; this.card?.remove(); this.card = null; this.ctl = null; }
  show({ force = false } = {}) {
    const pos = this.position(), bookId = this.app.reader?.book?.book_id, host = this.doc.getElementById("view-reader");
    if (!pos || !bookId || !host) return null;
    if (!force && !shouldShowCatchup({ prev: readLastSeen(this.ls)[bookId], now: this.now(), chapterIndex: pos.chapter.chapter_index, timeMs: pos.timeMs })) return null;
    this.hide();
    const cardAc = new AbortController(), sig = { signal: cardAc.signal }; this.cardAc = cardAc;
    const d = this.doc, el = (tag, cls, text) => { const e = d.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    const card = el("aside", "ear-catchup-card"); card.setAttribute("role", "status");
    const head = el("div", "ear-catchup-head"), title = el("strong", "ear-catchup-title", `На чём остановились · Гл. ${pos.chapter.chapter_index + 1}`);
    const close = el("button", "ear-catchup-close", "×"); close.type = "button"; close.setAttribute("aria-label", "Закрыть");
    head.append(title, close); card.append(head);
    const quote = catchupQuote(pos.chapter.chunks, pos.chunkIndex, 2);
    if (quote) { const q = el("blockquote", "ear-catchup-quote", quote); q.lang = "en"; card.append(q); }
    const ctl = new AutoDismiss({ timers: this.timers, onDismiss: () => { if (this.card === card) { card.classList.add("is-leaving"); this.timers.setTimeout(() => { if (this.card === card) this.hide(); }, 180); } } });
    close.addEventListener("click", () => ctl.dismiss(), sig);
    const ai = this.app.aiTutor, keys = ai?.getKeys?.() || {};
    if (ai?.options?.enabled && (keys.geminiKey || keys.groqKey || keys.openrouterKey) && typeof ai.recapScene === "function") {
      const btn = el("button", "ear-catchup-ai", "✦ Напомнить сцену"); btn.type = "button";
      const out = el("div", "ear-catchup-scene");
      btn.addEventListener("click", async () => {
        ctl.cancel(); btn.disabled = true;
        const sk = el("div", "ear-skeleton"); sk.setAttribute("aria-hidden", "true"); out.replaceChildren(sk);
        try {
          const r = await ai.recapScene({ bookId, chapter: pos.chapter, chunkIndex: pos.chunkIndex });
          out.replaceChildren(el("p", "ear-catchup-summary", r.summary)); btn.hidden = true;
        } catch (error) { if (cardAc.signal.aborted) return; out.replaceChildren(el("p", "muted small", "Не удалось напомнить сцену: " + (error.message || error))); btn.disabled = false; }
      }, sig);
      card.append(btn, out);
    }
    for (const [ev, fn] of [["pointerenter", () => ctl.pause()], ["pointerleave", () => ctl.resume()]]) card.addEventListener(ev, fn, sig);
    card.addEventListener("pointerdown", e => { if (e.target.closest?.("button")) return; ctl.down(e.clientX, e.clientY); }, sig);
    card.addEventListener("pointermove", e => { const m = ctl.move(e.clientX, e.clientY); if (m) { card.style.setProperty("--catch-dx", m.dx + "px"); card.style.setProperty("--catch-dy", Math.min(0, m.dy) + "px"); } }, sig);
    const release = () => { const r = ctl.up(); if (r === "snap") { card.style.setProperty("--catch-dx", "0px"); card.style.setProperty("--catch-dy", "0px"); } };
    card.addEventListener("pointerup", release, sig); card.addEventListener("pointercancel", release, sig);
    host.append(card); this.card = card; this.ctl = ctl; ctl.start();
    return card;
  }
}

export class ProductivityLayer {
  constructor(app, { doc = globalThis.document, win = globalThis.window, timers = globalThis, signal = undefined } = {}) { this.app = app; this.doc = doc; this.win = win; this.timers = timers; this.signal = signal; }
  init() {
    const { app, doc, timers } = this, container = doc.getElementById("reader-content"), scroll = doc.getElementById("reader-scroll");
    this.thread = new DailyThread(app, { doc, timers, signal: this.signal }).init();
    this.catchup = new CatchupLayer(app, { doc, win: this.win, timers, signal: this.signal }).init();
    if (!container) return this;
    this.press = new LongPressGesture({
      container, timers,
      feedback: span => {
        span.classList.add("word-quick-saved"); timers.setTimeout(() => span.classList.remove("word-quick-saved"), 600);
        try { app.sound?.vibrate?.("pocket"); } catch { /* нет вибрации */ }
        try { app.sound?.playUi?.("bookmark"); } catch { /* звук запрещён */ }
      },
      onTrigger: ({ ci, wi }) => quickSaveWord(app, { ci, wi }).catch(error => app.notify?.("Не удалось сохранить слово: " + error.message))
    });
    const down = e => { if (e.pointerType === "mouse" && e.button !== 0) return; const span = e.target?.closest?.("span.w[data-ci][data-wi]"); if (span) this.press.start(span, e.clientX, e.clientY); };
    const sg = this.signal ? { signal: this.signal } : {};
    container.addEventListener("pointerdown", down, { capture: true, ...sg });
    container.addEventListener("pointermove", e => this.press.moveTo(e.clientX, e.clientY), { capture: true, passive: true, ...sg });
    container.addEventListener("pointerup", () => this.press.end(), { capture: true, ...sg });
    container.addEventListener("pointercancel", () => this.press.cancel(true), { capture: true, ...sg });
    container.addEventListener("contextmenu", e => { if (this.press.holding) e.preventDefault(); }, { capture: true, ...sg });
    scroll?.addEventListener("scroll", () => this.press.cancel(true), { passive: true, ...sg });
    return this;
  }
}


/* ===== v2.5: Fluency — 3-минутное беглое повторное чтение ===== */
export const FLUENCY_SECONDS = 180, FLUENCY_MIN_FINISH_SEC = 20;
export const chunkWordCount = chunk => (!chunk || chunk.type === "chapter_header") ? 0 : (Array.isArray(chunk.words) ? chunk.words.length : (String(chunk.text || "").match(/[\p{L}\p{N}’']+/gu) || []).length);
export function countWordsBetween(chunks, startIdx, endIdx) {
  if (!Array.isArray(chunks) || !Number.isInteger(startIdx) || !Number.isInteger(endIdx) || endIdx <= startIdx) return 0;
  let n = 0; for (let i = Math.max(0, startIdx); i < Math.min(chunks.length, endIdx); i++) n += chunkWordCount(chunks[i]);
  return n;
}
export const calcWpm = (words, sec) => (Number.isFinite(words) && Number.isFinite(sec) && sec > 0 && words > 0 ? Math.round(words / (sec / 60)) : 0);
export const fmtClock = sec => { const s = Math.max(0, Math.ceil(sec)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
export function compareWpm(wpm, best) { return best > 0 ? (wpm >= best ? `+${wpm - best} слов/мин к прошлому лучшему` : `${wpm - best} слов/мин к прошлому лучшему`) : "Первый замер"; }

/* Логика без DOM (проверяется в Node): время активного чтения исключает паузы. */
export class FluencyCore {
  constructor({ getChunks, getPosition, now = () => Date.now(), setInterval: si = globalThis.setInterval.bind(globalThis), clearInterval: ci = globalThis.clearInterval.bind(globalThis), onTick = () => {}, onFinish = () => {}, seconds = FLUENCY_SECONDS }) {
    Object.assign(this, { getChunks, getPosition, now, si, ci, onTick, onFinish, seconds });
    this.state = "idle"; this.startIdx = -1; this.activeMs = 0; this.since = 0; this.timer = null;
  }
  get elapsedSec() { return (this.activeMs + (this.state === "running" ? this.now() - this.since : 0)) / 1000; }
  get remainingSec() { return Math.max(0, this.seconds - this.elapsedSec); }
  get liveWords() { return this.state === "idle" ? 0 : countWordsBetween(this.getChunks(), this.startIdx, this.getPosition()); }
  start() {
    if (this.state !== "idle") return false;
    const idx = this.getPosition(); if (!Number.isInteger(idx) || idx < 0) return false;
    this.startIdx = idx; this.activeMs = 0; this.since = this.now(); this.state = "running";
    this.timer = this.si(() => this.tick(), 500); this.onTick(this); return true;
  }
  tick() { if (this.state === "running" && this.remainingSec <= 0) this.finish(true); else this.onTick(this); }
  pause() { if (this.state !== "running") return; this.activeMs += this.now() - this.since; this.state = "paused"; this.onTick(this); }
  resume() { if (this.state !== "paused") return; this.since = this.now(); this.state = "running"; this.onTick(this); }
  finish(auto = false) {
    if (this.state === "idle" || this.state === "done") return null;
    if (!auto && this.elapsedSec < FLUENCY_MIN_FINISH_SEC) return null;
    const sec = Math.min(this.seconds, Math.round(this.elapsedSec)), endIdx = this.getPosition();
    const words = countWordsBetween(this.getChunks(), this.startIdx, endIdx), wpm = calcWpm(words, sec);
    this.cleanup(); this.state = "done";
    const result = { words, sec, wpm, startIdx: this.startIdx, endIdx }; this.onFinish(result); return result;
  }
  cleanup() { if (this.timer !== null) { this.ci(this.timer); this.timer = null; } if (this.state === "running" || this.state === "paused") this.state = "cancelled"; }
  destroy() { this.cleanup(); }
}

export class ReadingController {
  constructor(app, { doc = globalThis.document, win = globalThis.window, timers = globalThis } = {}) {
    this.app = app; this.doc = doc; this.win = win; this.timers = timers;
    this.measured = {}; this.wordsCache = new Map(); this.lastChapterId = null; this.lastBookId = null; this.listenIdx = -1; this.rafPending = false; this.idleTimer = null; this.uiAt = 0; this.lastRect = null;
    this.$ = id => doc.getElementById(id);
  }
  get settings() { return this.app.settings; }
  get mode() { return this.settings.readingMode; }
  el(tag, cls, text) { const e = this.doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = String(text); return e; }
  button(label, cls, onClick, aria, signal) { const b = this.el("button", cls, label); b.type = "button"; if (aria) b.setAttribute("aria-label", aria); if (onClick) b.addEventListener("click", onClick, signal ? { signal } : undefined); return b; }

  init() {
    const view = this.$("view-reader"); if (!view) return this;
    /* v1.9: все долгоживущие слушатели контроллера отменяются одним AbortController (destroy / pagehide). */
    this.ac = new AbortController(); const sg = { signal: this.ac.signal };
    this.view = view; this.scroll = this.$("reader-scroll");
    this.buildStrip(); this.buildListen(); this.buildReadProgress();
    const refresh = () => { this.applyMode(); this.decorateTitle(); };
    this.doc.addEventListener("ear:settingschange", refresh, sg);
    this.doc.addEventListener("ear:navigate", () => { this.measure(); this.updateAll(true); }, sg);
    this.doc.addEventListener("ear:bookchange", () => { this.clearFluencyResults(); this.measured = {}; this.wordsCache.clear(); this.buildSegments(); this.updateAll(true); }, sg);
    this.doc.addEventListener("ear:chapterchange", event => { this.clearFluencyResults(); this.onChapter(event.detail?.chapter); }, sg);
    const a = this.app.audio;
    for (const name of ["tick", "state", "sleepchange", "chunkloopchange"]) a.addEventListener(name, () => this.updateListen(name !== "tick"), sg);
    this.scroll.addEventListener("scroll", () => this.onScroll(), { passive: true, ...sg });
    this.win.addEventListener("resize", () => this.measure(), sg);
    this.win.addEventListener("pagehide", event => { if (!event.persisted) this.destroy(); }, sg);
    this.guardReturnButton();
    if (this.win.ResizeObserver) { this.ro = new this.win.ResizeObserver(() => this.measure()); for (const id of ["player", "topbar", "read-progress"]) { const node = this.$(id); if (node) this.ro.observe(node); } }
    if (this.win.MutationObserver) { this.mo = new this.win.MutationObserver(() => this.measure()); const player = this.$("player"); if (player) this.mo.observe(player, { attributes: true, attributeFilter: ["hidden"] }); }
    /* v2.7: таймер .listen-view останавливается при скрытой вкладке и возобновляется при возврате. */
    const startRefresh = () => { if (this.refreshTimer || this.doc.hidden) return; this.refreshTimer = this.timers.setInterval(() => { if (this.mode === "listen" && this.app.view === "reader" && !this.doc.hidden) this.updateListen(true); }, 500); };
    const stopRefresh = () => { if (this.refreshTimer) { this.timers.clearInterval(this.refreshTimer); this.refreshTimer = 0; } };
    this.doc.addEventListener("visibilitychange", () => { if (this.doc.hidden) stopRefresh(); else { startRefresh(); this.updateListen(true); } }, sg);
    startRefresh();
    this.applyMode(true);
    try { this.buildFluencyEntry(); } catch { /* шторка «Ещё» недоступна */ }
    try { this.productivity = new ProductivityLayer(this.app, { doc: this.doc, win: this.win, timers: this.timers, signal: this.ac.signal }).init(); }
    catch (error) { this.app.notify?.("Продуктивность чтения: " + error.message); }
    return this;
  }
  destroy() {
    this.fluencyStop?.(); this.fluencyStop = null; this.fluency = null; this.clearFluencyResults();
    this.ac?.abort(); this.modeMenu?.remove?.(); this.ro?.disconnect?.(); this.mo?.disconnect?.(); this.rmo?.disconnect?.(); this.navAc?.abort();
    this.timers.clearInterval(this.refreshTimer); this.refreshTimer = 0; this.timers.clearTimeout(this.idleTimer); this.productivity?.catchup?.hide?.();
  }
  /* «Читать»: кнопка «К текущему месту» не появляется ни при каком скролле (JS-страж поверх CSS). */
  guardReturnButton() {
    const btn = this.$("return-current"); if (!btn || !this.win.MutationObserver) return;
    const enforce = () => { if (this.mode === "read" && !btn.hidden) btn.hidden = true; };
    this.rmo = new this.win.MutationObserver(enforce); this.rmo.observe(btn, { attributes: true, attributeFilter: ["hidden"] });
    enforce();
  }
  /* v1.4Б: карточка «На чём остановились»; { force: true } показывает её без проверки 4 часов. */
  showCatchupCard(options = {}) { return this.productivity?.catchup?.show(options) || null; }

  /* ---- mode strip ---- */
  buildStrip() {
    const strip = this.el("div", "mode-strip"); strip.id = "mode-strip"; strip.setAttribute("role", "radiogroup"); strip.setAttribute("aria-label", "Режим чтения");
    const capsule = this.el("div", "mode-capsule");
    for (const [id, label] of READING_MODES) {
      const b = this.button(label, "mode-chip", () => this.setMode(id)); b.dataset.mode = id; b.setAttribute("role", "radio"); capsule.append(b);
    }
    strip.append(capsule);
    this.view.prepend(strip); this.strip = strip;
    this.buildModePill();
  }
  /* v3.3: компактный переключатель режимов в шапке (старая полоса скрыта CSS, но остаётся для a11y/совместимости). */
  buildModePill() {
    const pill = this.$("mode-pill"); if (!pill) return;
    const sg = { signal: this.ac.signal }, menu = this.el("div", "mode-menu"); menu.id = "mode-menu"; menu.hidden = true; menu.setAttribute("role", "menu"); menu.setAttribute("aria-label", "Режим чтения");
    const icons = { listen: "🎧", sync: "📖", read: "👁" };
    for (const [id, label] of READING_MODES) {
      const item = this.el("button", "mode-menu-item"); item.type = "button"; item.dataset.mode = id; item.setAttribute("role", "menuitemradio");
      item.append(this.el("span", "mode-menu-ico", icons[id] || ""), this.el("span", "mode-menu-text", label), this.el("span", "mode-menu-check", "✓"));
      item.addEventListener("click", () => { this.closeModeMenu(); this.setMode(id); }, sg); menu.append(item);
    }
    (this.$("app") || this.doc.body).append(menu);
    const place = () => { const r = pill.getBoundingClientRect(), w = Math.min(220, (this.win.innerWidth || 360) - 16); menu.style.minWidth = w + "px"; menu.style.top = Math.round(r.bottom + 6) + "px"; menu.style.left = Math.max(8, Math.min(Math.round(r.left), (this.win.innerWidth || 360) - w - 8)) + "px"; };
    this.openModeMenu = () => { place(); menu.hidden = false; pill.setAttribute("aria-expanded", "true"); this.win.requestAnimationFrame?.(() => menu.classList.add("is-open")); if (!this.win.requestAnimationFrame) menu.classList.add("is-open"); };
    this.closeModeMenu = () => { if (menu.hidden) return; menu.classList.remove("is-open"); menu.hidden = true; pill.setAttribute("aria-expanded", "false"); };
    pill.addEventListener("click", event => { event.stopPropagation(); if (menu.hidden) this.openModeMenu(); else this.closeModeMenu(); }, sg);
    this.doc.addEventListener("pointerdown", event => { if (!menu.hidden && !menu.contains(event.target) && !pill.contains(event.target)) this.closeModeMenu(); }, { capture: true, ...sg });
    this.doc.addEventListener("keydown", event => { if (event.key === "Escape" && !menu.hidden) { this.closeModeMenu(); pill.focus?.(); } }, sg);
    this.win.addEventListener("resize", () => this.closeModeMenu(), sg);
    this.modeMenu = menu; this.modePill = pill;
  }
  syncModePill(mode) {
    const pill = this.modePill; if (!pill) return; const label = (READING_MODES.find(m => m[0] === mode) || [])[1] || "";
    const l = pill.querySelector(".mode-pill-label"); if (l) l.textContent = label; pill.setAttribute("aria-label", "Режим чтения: " + label + ". Изменить");
    for (const b of this.modeMenu?.querySelectorAll?.(".mode-menu-item") || []) { const on = b.dataset.mode === mode; b.setAttribute("aria-checked", String(on)); b.classList.toggle("is-active", on); }
  }
  setMode(mode) { if (mode === this.mode) return; return this.app.updateSettings({ readingMode: mode }); }
  clearFluencyResults() { try { (this.view || this.$("view-reader"))?.querySelectorAll?.(".fluency-result").forEach(el => el.remove()); } catch { /* DOM недоступен */ } }
  applyMode(initial = false) {
    const mode = this.mode;
    if (mode !== "read") {
      if (this.fluency && (this.fluency.state === "running" || this.fluency.state === "paused")) this.fluencyStop?.();
      this.clearFluencyResults();
    }
    this.view?.classList?.toggle("is-clean-read", mode === "read");
    this.view?.querySelector?.("#reader-content")?.classList.toggle("is-clean-read", mode === "read");
    for (const b of this.strip.querySelectorAll(".mode-chip")) { const on = b.dataset.mode === mode; b.setAttribute("aria-checked", String(on)); b.classList.toggle("is-active", on); }
    this.syncModePill(mode); this.closeModeMenu?.();
    this.listen.hidden = mode !== "listen"; this.readBar.hidden = mode !== "read";
    if (mode === "read" && this.app.audio.playing && !initial) { this.app.audio.pause(); this.app.notify("Аудио приостановлено: режим «Только читать»."); }
    if (mode === "read") { const rb = this.$("return-current"); if (rb) rb.hidden = true; }
    if (mode === "read" && !initial) this.app.reader?.returnToCurrent?.();
    this.measure(); this.updateAll(true);
  }

  /* ---- measuring: real heights instead of guesses ---- */
  measure() {
    const root = this.doc.documentElement, mode = this.mode, player = this.$("player"), bar = this.readBar;
    let playerH = 0;
    if (mode === "sync" && player && !player.hidden && player.getBoundingClientRect) playerH = Math.ceil(player.getBoundingClientRect().height);
    if (mode === "read" && bar && !bar.hidden) playerH = Math.ceil(bar.getBoundingClientRect().height) || 34;
    root.style.setProperty("--player-h", (mode === "listen" ? 0 : playerH || (mode === "sync" ? 0 : 0)) + "px");
    const top = this.$("topbar"); if (top && top.getBoundingClientRect) { const h = Math.ceil(top.getBoundingClientRect().height); if (h > 20) root.style.setProperty("--topbar-h", h + "px"); }
  }

  /* ---- listen view ---- */
  buildListen() {
    const v = this.el("section", "listen-view"); v.id = "listen-view"; v.hidden = true; v.setAttribute("aria-label", "Только слушать");
    const glow = this.el("div", "listen-glow"); glow.setAttribute("aria-hidden", "true");
    const cover = this.el("img", "listen-cover"); cover.alt = ""; cover.decoding = "async";
    const title = this.el("h2", "listen-title", "Книга не открыта"), author = this.el("p", "listen-author", "");
    const bookBox = this.el("div", "listen-book"), segs = this.el("div", "listen-segments"); segs.setAttribute("role", "img"); segs.setAttribute("aria-label", "Прогресс книги по главам");
    segs.addEventListener("click", event => { const r = segs.getBoundingClientRect(); const meta = this.app.meta; if (!meta || !r.width) return; const f = (event.clientX - r.left) / r.width; const total = meta.chapters.at(-1).end_ms - meta.chapters[0].start_ms; const t = meta.chapters[0].start_ms + f * total; this.app.goChapter(this.app.indexAt(t)).catch(e => this.app.notify(e.message)); });
    const bookLabels = this.el("div", "listen-book-labels"), pct = this.el("span", "listen-book-pct", "0% книги"), left = this.el("span", "listen-book-left", "осталось 0:00:00"); bookLabels.append(pct, left); bookBox.append(segs, bookLabels);
    const nav = this.el("div", "listen-chapters");
    const prev = this.button("‹", "listen-chapter-step", () => this.stepChapter(-1), "Предыдущая глава"), next = this.button("›", "listen-chapter-step", () => this.stepChapter(1), "Следующая глава");
    const mid = this.button("Глава", "listen-chapter-title", () => this.app.openSheet("bottom-sheet-toc"), "Оглавление"); nav.append(prev, mid, next);
    const seekBox = this.el("div", "listen-seek"), seek = this.el("input"); seek.type = "range"; seek.min = "0"; seek.max = "1000"; seek.value = "0"; seek.setAttribute("aria-label", "Позиция в главе");
    const times = this.el("div", "listen-times"), t1 = this.el("span", "", "0:00"), t2 = this.el("span", "", "-0:00"); times.append(t1, t2); seekBox.append(seek, times);
    seek.addEventListener("input", () => { this.seeking = true; });
    seek.addEventListener("change", () => { this.seeking = false; const meta = this.app.meta; if (!meta || !this.app.audio.loaded) return; const c = meta.chapters[this.app.indexAt(this.app.activeTime())]; this.app.audio.seekMs(c.start_ms + Number(seek.value) / 1000 * (c.end_ms - c.start_ms)); this.app.saveProgress(); });
    const controls = this.el("div", "listen-controls");
    const back = this.button("", "listen-skip", () => this.skip(-this.seekStep()), "Назад 10 секунд"), fwd = this.button("", "listen-skip", () => this.skip(this.seekStep()), "Вперёд 10 секунд");
    back.append(skipIcon(-1, this.doc), this.lBackLbl = this.el("span", "listen-skip-label", "−10 с")); fwd.append(skipIcon(1, this.doc), this.lFwdLbl = this.el("span", "listen-skip-label", "+10 с")); this.lBack = back; this.lFwd = fwd;
    const play = this.button("", "listen-play", () => this.togglePlay(), "Воспроизвести"); play.append(icon("play", { size: 38 }));
    controls.append(back, play, fwd);
    const cap = this.el("div", "listen-capsule");
    const sleep = this.button("", "listen-pill", () => this.cycleSleep(), "Таймер сна"), speed = this.button("1.00×", "listen-pill", () => this.cycleRate(), "Скорость");
    const mark = this.button("", "listen-pill", () => this.bookmark(), "Закладка"), loop = this.button("", "listen-pill", () => this.toggleLoop(), "Петля фразы"), weather = this.button("", "listen-pill", () => this.openWeather(), "Звуковая погода и фон");
    sleep.append(icon("moon", { size: 18 }), this.el("span", "listen-pill-text", "Сон")); mark.append(icon("bookmark", { size: 18 })); loop.append(icon("loop", { size: 18 })); weather.append(icon("speaker", { size: 18 }));
    cap.append(sleep, speed, mark, loop, weather);
    const hint = this.el("p", "listen-hint", ""); hint.hidden = true;
    const defer = this.button("🔖 Отложить фразу", "listen-defer", () => this.deferPhrase(), "Отложить текущую фразу в закладки");
    const qChip = this.button("Очередь: 0", "walk-queue-chip", () => this.app.learning?.openWalkQueue?.(), "Открыть очередь разбора с прогулки"); qChip.hidden = true; this.lQueue = qChip;
    document.addEventListener("ear:walkqueuechange", () => this.refreshQueueChip(), { signal: this.ac.signal });
    v.append(glow, cover, title, author, bookBox, nav, seekBox, controls, cap, defer, qChip, hint);
    this.view.append(v);
    setTimeout(() => this.refreshQueueChip(), 1500);
    Object.assign(this, { listen: v, lCover: cover, lTitle: title, lAuthor: author, lSegs: segs, lPct: pct, lLeft: left, lChapterBtn: mid, lPrev: prev, lNext: next, lSeek: seek, lT1: t1, lT2: t2, lPlay: play, lSleep: sleep, lSleepText: sleep.querySelector(".listen-pill-text"), lSpeed: speed, lLoop: loop, lHint: hint });
  }
  buildSegments() {
    const meta = this.app.meta; this.lSegs.replaceChildren(); this.segEls = []; this.listenIdx = -1; if (!meta) return;
    for (const chapter of meta.chapters) { const seg = this.el("i", "listen-seg"); seg.style.flexGrow = String(Math.max(1, chapter.end_ms - chapter.start_ms)); const fill = this.el("b"); seg.append(fill); this.lSegs.append(seg); this.segEls.push(fill); }
  }
  async stepChapter(delta) { const meta = this.app.meta; if (!meta) return; const i = this.app.indexAt(this.app.activeTime()) + delta; if (i < 0 || i >= meta.chapters.length) return; try { await this.app.goChapter(i); } catch (e) { this.app.notify(e.message); } }
  seekStep() { const n = Number(this.settings?.seekStepSec); return [5, 10, 15].includes(n) ? n : 10; }
  async refreshQueueChip() {
    const chip = this.lQueue; if (!chip) return;
    try { const n = Number(await this.app.learning?.walkQueueCount?.()) || 0; chip.hidden = n <= 0; chip.textContent = "Очередь: " + n; } catch { chip.hidden = true; }
  }
  async deferPhrase() {
    if (typeof this.app.learning?.bookmark !== "function") return this.app.notify("Закладки ещё загружаются.");
    try { await this.app.learning.bookmark({ silent: true, inbox: true }); this.refreshQueueChip(); this.app.notify("Фраза отложена — разберёте позже"); try { navigator.vibrate?.(20); } catch {} }
    catch (e) { this.app.notify(e.message || "Сначала откройте книгу."); }
  }
  skip(sec) { if (!this.app.audio.loaded) return this.app.notify("Подключите аудио в библиотеке."); this.app.audio.jumpRelativeSec(sec); this.app.saveProgress(); }
  async togglePlay() { if (!this.app.audio.loaded) return this.app.notify("Подключите аудио в библиотеке."); try { await this.app.audio.toggle({ smart: true }); } catch (e) { this.app.notify(e.message); } this.updateListen(true); }
  cycleSleep() { const a = this.app.audio; if (!a.loaded) return this.app.notify("Сначала подключите аудио."); const next = nextSleep(a.sleep.mode); a.setSleep(next); this.updateListen(true); }
  cycleRate() { this.app.updateSettings({ rate: nextRate(this.settings.rate) }); }
  async bookmark() { if (typeof this.app.learning?.bookmark !== "function") return this.app.notify("Закладки ещё загружаются."); try { await this.app.learning.bookmark(); } catch (e) { this.app.notify(e.message || "Сначала откройте книгу."); } }
  toggleLoop() { const a = this.app.audio; if (typeof a.setChunkLoop !== "function") return; if (!a.loaded) return this.app.notify("Сначала подключите аудио."); a.setChunkLoop({ enabled: !a.chunkLoop?.enabled, rate: this.app.learning?.options?.loopRate }); this.updateListen(true); }
  openWeather() { const c = this.app.profile?.controller; if (c?.openSoundPopup) c.openSoundPopup(); else this.app.notify("Звуковые погоды ещё загружаются."); }

  updateListen(force = false) {
    if (this.mode !== "listen" || this.listen.hidden) return;
    const now = Date.now(); if (!force && now - this.uiAt < 250) return; this.uiAt = now;
    const app = this.app, meta = app.meta, book = app.currentBook, a = app.audio;
    { const n = this.seekStep(); if (this.lBackLbl && this.lBackLbl.textContent !== "−" + n + " с") { this.lBackLbl.textContent = "−" + n + " с"; this.lFwdLbl.textContent = "+" + n + " с"; this.lBack.setAttribute("aria-label", "Назад " + n + " секунд"); this.lFwd.setAttribute("aria-label", "Вперёд " + n + " секунд"); } }
    this.lTitle.textContent = book?.title || "Книга не открыта"; this.lAuthor.textContent = book?.author || "";
    const cover = app.cover || "./icons/icon.svg"; if (this.lCover.getAttribute("src") !== cover) this.lCover.setAttribute("src", cover);
    this.listen.dataset.playing = String(a.playing);
    if (!meta) { this.lChapterBtn.textContent = "Откройте книгу на Полке"; return; }
    const t = app.activeTime(), info = bookListenInfo(meta, t, this.settings.rate), c = meta.chapters[info.index], dur = Math.max(1, c.end_ms - c.start_ms), rel = Math.min(dur, Math.max(0, t - c.start_ms));
    if (this.segEls?.length !== meta.chapters.length) this.buildSegments();
    if (this.listenIdx !== info.index) { this.segEls.forEach((fill, i) => { fill.style.width = i < info.index ? "100%" : "0%"; }); this.listenIdx = info.index; }
    this.segEls[info.index].style.width = Math.round(rel / dur * 100) + "%";
    this.lPct.textContent = `${Math.round(info.fraction * 100)}% книги`; this.lLeft.textContent = `осталось ${formatHMS(info.remainingMs)}`;
    this.lChapterBtn.textContent = `Глава ${info.index + 1} из ${meta.chapters.length} · ${c.m4b_title || ""}`.trim();
    this.lPrev.disabled = info.index <= 0; this.lNext.disabled = info.index >= meta.chapters.length - 1;
    if (!this.seeking) this.lSeek.value = String(Math.round(rel / dur * 1000));
    this.lT1.textContent = formatMS(rel); this.lT2.textContent = "-" + formatMS(dur - rel); this.lSeek.disabled = !a.loaded;
    this.lPlay.replaceChildren(icon(a.playing ? "pause" : "play", { size: 38 })); this.lPlay.setAttribute("aria-label", a.playing ? "Пауза" : "Воспроизвести"); this.lPlay.disabled = !a.loaded;
    this.lSpeed.textContent = this.settings.rate.toFixed(2) + "×";
    const s = a.sleep; this.lSleepText.textContent = s.mode === "off" ? "Сон" : s.mode === "chapter" ? "Глава" : formatMS(Math.max(0, s.deadlineMs - Date.now())); this.lSleep.setAttribute("aria-pressed", String(s.mode !== "off"));
    this.lLoop.setAttribute("aria-pressed", String(Boolean(a.chunkLoop?.enabled)));
    this.lHint.hidden = a.loaded; this.lHint.textContent = a.loaded ? "" : "Аудио не подключено — подключите файл в библиотеке или вернитесь в режим чтения.";
  }

  /* ---- read mode ---- */
  buildReadProgress() {
    const bar = this.el("button", "read-progress"); bar.id = "read-progress"; bar.type = "button"; bar.hidden = true; bar.setAttribute("aria-label", "Прогресс чтения. Нажмите, чтобы сменить формат.");
    const track = this.el("span", "read-progress-track"), fill = this.el("i"); track.append(fill); const label = this.el("span", "read-progress-label", "");
    bar.append(track, label); bar.addEventListener("click", () => this.cycleFormat()); this.view.append(bar);
    this.readBar = bar; this.rFill = fill; this.rLabel = label;
  }
  cycleFormat() { const s = this.settings; this.app.updateSettings(nextProgressFormat({ scope: s.progressScope, unit: s.progressUnit })); }
  onChapter(chapter) {
    if (!chapter) return; this.lastChapterId = chapter.chapter_id;
    const words = chapter.chunks.map(chunk => chunk.type === "chapter_header" ? 0 : (chunk.words?.length || 0)); this.wordsCache.set(chapter.chapter_index, words);
    this.measured[chapter.chapter_index] = words.reduce((x, y) => x + y, 0);
    this.addChapterNav(chapter); this.decorateTitle(chapter); this.updateAll(true);
  }
  decorateTitle(chapter = this.app.reader?.chapter) {
    try { enrichChapterTitle(this.doc, this.$("reader-content"), chapter, { total: this.app.meta?.chapters?.length || 0, rate: this.settings.rate }); }
    catch (error) { this.app.notify?.("Заставка главы: " + error.message); }
  }
  /* Повторный тап по «Книга»: по кругу подсвечиваем Слушать · Вместе · Читать. */
  pulseModes() {
    if (this.modePill) { this.modePill.classList.add("is-pulse"); this.timers.setTimeout(() => this.modePill?.classList.remove("is-pulse"), 700); }
    const chips = [...(this.strip?.querySelectorAll?.(".mode-chip") || [])]; if (!chips.length) return;
    chips.forEach((chip, i) => {
      this.timers.setTimeout(() => chip.classList.add("is-pulse"), i * 260);
      this.timers.setTimeout(() => chip.classList.remove("is-pulse"), i * 260 + 520);
    });
  }
  addChapterNav(chapter) {
    const holder = this.$("reader-content"); if (!holder) return; holder.querySelector(".chapter-end-nav")?.remove();
    this.navAc?.abort(); this.navAc = new AbortController(); const navSignal = this.navAc.signal;
    const total = this.app.meta?.chapters.length || 0, i = chapter.chapter_index, nav = this.el("nav", "chapter-end-nav"); nav.setAttribute("aria-label", "Переход между главами");
    const prev = this.button("‹ Предыдущая глава", "chapter-end-button", () => (this.app.openChapter || this.app.goChapter)(i - 1).catch(e => this.app.notify(e.message)), undefined, navSignal), next = this.button("Следующая глава →", "chapter-end-button", () => (this.app.openChapter || this.app.goChapter)(i + 1).catch(e => this.app.notify(e.message)), undefined, navSignal);
    prev.disabled = i <= 0; next.disabled = i >= total - 1; nav.append(prev, next); holder.append(nav);
  }
  /* ----- v2.5: Fluency UI ----- */
  buildFluencyEntry() {
    const sheet = this.$("bottom-sheet-more"); if (!sheet || sheet.querySelector(".fluency-entry")) return;
    const b = this.button("⚡ Беглое чтение · 3 мин", "fluency-entry", () => { this.app.closeSheets?.(); this.startFluency(); });
    const anchor = sheet.querySelector(".phrase-training") || sheet.querySelector(".scenario-row");
    if (anchor) anchor.after(b); else sheet.append(b);
  }
  async startFluency() {
    if (this.fluency && (this.fluency.state === "running" || this.fluency.state === "paused")) { this.app.notify?.("Беглое чтение уже идёт."); return; }
    if (this.mode !== "read") {
      try { this.app.audio?.pause?.(); } catch { /* аудио недоступно */ }
      try { await this.app.updateSettings({ readingMode: "read" }); } catch { /* применим режим ниже */ }
      if (this.mode !== "read") return;
      this.applyMode();
      this.app.notify?.("Переключили в «Читать» для беглого чтения");
      if (this.fluency && (this.fluency.state === "running" || this.fluency.state === "paused")) return;
    }
    this.clearFluencyResults();
    const reader = this.app.reader; if (!reader?.chapter?.chunks?.length) { this.app.notify?.("Сначала откройте главу."); return; }
    const chapter = reader.chapter, bookId = reader.book?.book_id || "", chapterIndex = chapter.chapter_index ?? 0;
    const bar = this.el("div", "fluency-bar"); bar.setAttribute("role", "timer");
    const clock = this.el("span", "fluency-clock", "03:00"), words = this.el("span", "fluency-words", "0 слов");
    const pauseBtn = this.button("Пауза", "fluency-btn", () => { if (core.state === "running") { core.pause(); pauseBtn.textContent = "Дальше"; } else { core.resume(); pauseBtn.textContent = "Пауза"; } });
    const endBtn = this.button("Завершить", "fluency-btn fluency-end", () => { if (!core.finish(false)) this.app.notify?.("Прочитайте хотя бы 20 секунд."); });
    bar.append(clock, words, pauseBtn, endBtn); (this.view || this.$("view-reader")).append(bar);
    const app = this.app, ac = new AbortController(); let lastToast = 0;
    const core = new FluencyCore({
      getChunks: () => reader.chapter?.chunks || chapter.chunks, getPosition: () => Math.max(0, this.readingFraction().chunk),
      setInterval: (f, ms) => this.timers.setInterval(f, ms), clearInterval: id => this.timers.clearInterval(id),
      onTick: c => { clock.textContent = fmtClock(c.remainingSec); words.textContent = `${c.liveWords} слов`; },
      onFinish: r => {
        const prevBest = Math.max(0, ...((app.profile?.value?.fluencyRuns) || []).map(x => Number(x.wpm) || 0));
        teardown(false); bar.className = "fluency-bar fluency-result";
        if (!r.words) { bar.replaceChildren(this.el("span", "fluency-summary", "Не удалось засечь прочитанное: прокручивайте текст по ходу чтения."), this.button("Закрыть", "fluency-btn", () => bar.remove())); return; }
        bar.replaceChildren(this.el("span", "fluency-summary", `${r.words} слов за ${fmtClock(r.sec).replace(/^0/, "")} · ~${r.wpm} слов/мин (оценка по прокрутке)`), this.el("small", "fluency-compare", compareWpm(r.wpm, prevBest)), this.button("Закрыть", "fluency-btn", () => bar.remove()));
        try { Promise.resolve(app.profile?.recordFluencyRun?.({ bookId, chapterIndex, words: r.words, sec: r.sec, wpm: r.wpm })).catch(() => {}); } catch { /* профиль недоступен */ }
      }
    });
    const teardown = removeBar => { ac.abort(); this.app_root?.classList.remove("fluency-on"); (this.$("app") || this.doc.body)?.classList.remove("fluency-on"); if (removeBar) bar.remove(); if (this.fluency === core) { this.fluency = null; this.fluencyStop = null; } };
    this.fluencyStop = () => { core.destroy(); teardown(true); this.clearFluencyResults(); };
    (this.$("app") || this.doc.body).classList.add("fluency-on");
    const sg = { signal: ac.signal };
    this.scroll.addEventListener("click", e => { if (core.state === "idle" || core.state === "done") return; e.stopPropagation(); e.preventDefault(); const t = Date.now(); if (t - lastToast > 4000) { lastToast = t; app.notify?.("Режим беглости: не тормози на словах"); } }, { capture: true, ...sg });
    this.doc.addEventListener("ear:chapterchange", () => { if (core.state === "running" || core.state === "paused") this.fluencyStop?.(); }, sg);
    this.doc.addEventListener("ear:bookchange", () => this.fluencyStop?.(), sg);
    this.doc.addEventListener("visibilitychange", () => { if (this.doc.hidden && core.state === "running") { core.pause(); pauseBtn.textContent = "Дальше"; } }, sg);
    this.win.addEventListener("pagehide", () => this.fluencyStop?.(), sg);
    this.fluency = core;
    if (!core.start()) { this.fluencyStop(); this.app.notify?.("Не удалось определить позицию чтения."); }
  }
  readingFraction() {
    const reader = this.app.reader, chapter = reader?.chapter, els = reader?.chunkElements;
    if (!chapter || !els?.length || !this.scroll.clientHeight) return { index: 0, fraction: 0, chunk: -1 };
    const base = this.scroll.getBoundingClientRect().top, line = this.scroll.clientHeight * 0.25 + base;
    const tops = []; for (let i = 0; i < els.length; i++) { const e = els[i]; tops.push(e ? e.getBoundingClientRect().bottom : Infinity); }
    const ci = topChunkIndex(tops, line), el = els[ci], rect = el?.getBoundingClientRect(), within = rect && rect.height ? (line - rect.top) / rect.height : 0;
    const words = this.wordsCache.get(chapter.chapter_index) || chapter.chunks.map(c => c.type === "chapter_header" ? 0 : (c.words?.length || 0));
    const pastEnd = rect && line > rect.bottom && ci === els.length - 1;
    return { index: chapter.chapter_index, fraction: pastEnd ? 1 : fractionFromChunks(words, ci, within), chunk: ci };
  }
  updateRead() {
    if (this.mode !== "read" || this.readBar.hidden || !this.app.meta) return;
    const pos = this.readingFraction(), s = this.settings, info = progressInfo({ wordCounts: chapterWordCounts(this.app.meta, this.measured), index: pos.index, fraction: pos.fraction, scope: s.progressScope, unit: s.progressUnit });
    this.rLabel.textContent = info.label; this.rFill.style.width = Math.round(info.fraction * 100) + "%"; this.lastRead = { ...pos, info };
  }
  onScroll() {
    if (this.mode !== "read") return;
    if (!this.rafPending) { this.rafPending = true; (this.win.requestAnimationFrame || (f => setTimeout(f, 16)))(() => { this.rafPending = false; this.updateRead(); }); }
    this.timers.clearTimeout(this.idleTimer);
    this.idleTimer = this.timers.setTimeout(() => {
      const pos = this.lastRead, chunk = this.app.reader?.chapter?.chunks?.[pos?.chunk];
      if (chunk && Number.isFinite(chunk.start_ms) && this.mode === "read") this.app.setReadPosition(chunk.start_ms);
    }, 700);
  }
  updateAll(force) { this.updateListen(force); this.updateRead(); }
}

export function installReading(app) {
  const controller = new ReadingController(app).init(); app.reading = controller; return controller;
}
function boot(app) { try { installReading(app); } catch (error) { app.notify?.("Режимы чтения: " + error.message); } }
if (globalThis.window?.earApp) boot(window.earApp);
else if (globalThis.document) document.addEventListener("ear:ready", event => boot(event.detail || window.earApp), { once: true });

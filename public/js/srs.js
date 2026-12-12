import { normalizeSettings } from "./storage.js";

export const DEFAULT_INTERVALS = Object.freeze([1, 24, 168, 336, 720, 2160]);
const STORE_NAMES = ["settings", "progress", "bookmarks", "srs_cards"];
const TAGS = ["Книга", "C2 Оригинал", "IELTS Listening", "IELTS Reading", "IELTS Writing", "IELTS Speaking"];
const MAX_HOURS = 87600;
const clone = value => structuredClone(value);
const keyText = value => String(value ?? "").normalize("NFKC").toLocaleLowerCase("en").replace(/[’‘ʼ]/g, "'").trim();
const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const node = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
};
const button = (text, callback, className) => {
  const el = node("button", text, className);
  el.type = "button";
  el.addEventListener("click", () => {
    try { Promise.resolve(callback()).catch(error => document.dispatchEvent(new CustomEvent("ear:srserror", { detail: error }))); }
    catch (error) { document.dispatchEvent(new CustomEvent("ear:srserror", { detail: error })); }
  });
  return el;
};

export function validateIntervals(values) {
  if (!Array.isArray(values) || !values.length || values.length > 30 ||
      values.some((value, index) => !Number.isFinite(value) || value <= 0 || value > MAX_HOURS ||
        (index > 0 && value <= values[index - 1]))) {
    throw new Error("Укажите от 1 до 30 возрастающих интервалов: больше нуля, не более 10 лет каждый.");
  }
  return [...values];
}

export function normalizeSRSSettings(value = {}) {
  const intervalsHours = validateIntervals(value.intervalsHours ?? [...DEFAULT_INTERVALS]);
  const dailyLimit = value.dailyLimit ?? 20;
  if (!Number.isInteger(dailyLimit) || dailyLimit < 0 || dailyLimit > 10000) throw new Error("Дневной ориентир: целое число от 0 до 10000.");
  const history = {};
  if (value.history && typeof value.history === "object" && !Array.isArray(value.history)) {
    for (const [date, count] of Object.entries(value.history).sort().slice(-35)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isInteger(count) && count >= 0) history[date] = count;
    }
  }
  return { intervalsHours, dailyLimit, history };
}

export function intervalAt(stage, intervals) {
  const index = Math.max(0, Math.trunc(Number(stage) || 0));
  if (index < intervals.length) return intervals[index];
  return Math.min(MAX_HOURS, intervals.at(-1) * 1.5 ** Math.min(100, index - intervals.length + 1));
}

export function scheduleCard(card, rating, intervals, now = Date.now()) {
  validateIntervals(intervals);
  const next = { ...card, status: card.status || "active", updated_at: now };
  const stage = Math.max(0, Math.trunc(Number(card.stage_index) || 0));
  let hours;
  if (rating === "forgot") {
    next.stage_index = 0;
    next.lapses = (Number(card.lapses) || 0) + 1;
    hours = intervals[0];
  } else if (rating === "hard") {
    next.stage_index = stage;
    hours = Math.max(1, intervalAt(stage, intervals) / 2);
  } else if (rating === "remember") {
    next.stage_index = stage + 1;
    next.repetitions = (Number(card.repetitions) || 0) + 1;
    hours = intervalAt(next.stage_index, intervals);
  } else if (rating === "known") {
    next.status = "known";
    return next;
  } else throw new Error("Неизвестная оценка карточки.");
  next.status = "active";
  next.due_at = Math.round(now + hours * 3600000);
  next.interval_days = hours / 24;
  return next;
}

function escaped(value) { return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }


export function collocationSelection(chunk, wordIndex, left = wordIndex, right = wordIndex) {
  const words = chunk?.words || [];
  if (!words.length || !Number.isInteger(wordIndex) || wordIndex < 0 || wordIndex >= words.length) return null;
  left = Math.max(0, Math.min(wordIndex, Math.trunc(left)));
  right = Math.min(words.length - 1, Math.max(wordIndex, Math.trunc(right)));
  const text = words.slice(left, right + 1).map(word => word[0]).join(" ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  return { wordIndex, left, right, text };
}
export function expandCollocation(chunk, selection, direction) {
  if (!selection) return null;
  return collocationSelection(chunk, selection.wordIndex,
    direction === "left" ? selection.left - 1 : direction === "reset" ? selection.wordIndex : selection.left,
    direction === "right" ? selection.right + 1 : direction === "reset" ? selection.wordIndex : selection.right);
}
export function collocationAudioFields(payload, editedContext) {
  if (!payload?.chunk || String(editedContext).trim() !== String(payload.chunk.text).trim()) {
    return { book_id: "", chapter_id: "", chunk_id: "", audio_start_ms: 0, audio_end_ms: 0 };
  }
  return { book_id: payload.bookId || "", chapter_id: payload.chapterId || "", chunk_id: payload.chunk.id || "",
    audio_start_ms: payload.chunk.start_ms, audio_end_ms: payload.chunk.end_ms };
}
export async function playAudioFirst(card, { excerpt, dictionary, storage, rate = null, onlyWord = false, mainAudio = null, isCurrent = () => true }) {
  if (!isCurrent()) return "cancelled";
  if (mainAudio?.playing) mainAudio.pause();
  excerpt.stop(); dictionary.cancelSpeech?.();
  if (!onlyWord && card.book_id && card.audio_end_ms > card.audio_start_ms) {
    try {
      const audio = await storage.getAudio(card.book_id);
      if (!isCurrent()) return "cancelled";
      if (audio?.file && await excerpt.play(card, { rate, quiet: true })) return "book";
    } catch { /* Missing book audio falls back to local/system TTS. */ }
  }
  if (!isCurrent()) return "cancelled";
  const spoken = await dictionary.speak(card.lemma, rate ? { rate } : {});
  return spoken ? "tts" : "unavailable";
}
export async function recordFullBackup(app, count, timestamp = Date.now()) {
  if (app.learning?.recordBackup) return app.learning.recordBackup(count, timestamp);
  const record = await app.storage.get("settings", "learning");
  const value = { ...(record?.value || {}), lastBackupAt: timestamp, cardsAtLastBackup: count };
  await app.storage.put("settings", { key: "learning", value });
  document.dispatchEvent(new CustomEvent("ear:backupdone", { detail: { lastBackupAt: timestamp, cardsAtLastBackup: count } }));
  return value;
}

export function makeCloze(card) {
  const context = String(card.context || "");
  if (!context.trim()) return { text: "", matched: false, noContext: true, answer: card.surface || card.lemma || "" };
  const targets = [...new Set([card.surface, card.lemma].filter(Boolean).map(String))].sort((a, b) => b.length - a.length);
  for (const rawTarget of targets) {
    const target = rawTarget.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (!target) continue;
    const parts = target.split(/\s+/).map(part => escaped(part).replace(/[’']/g, "['’]"));
    if (!parts.length) continue;
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])(${parts.join("\\s+")})(?=$|[^\\p{L}\\p{N}])`, "giu");
    let matched = false;
    const text = context.replace(pattern, (_, prefix) => { matched = true; return prefix + "______"; });
    if (matched) return { text, matched: true, noContext: false, answer: target };
  }
  return { text: context, matched: false, noContext: false, answer: card.surface || card.lemma || "" };
}

export function ankiCSV(cards) {
  const quote = value => '"' + String(value ?? "").replaceAll('"', '""') + '"';
  const rows = [["Word", "IPA", "Translation", "Context", "Context_RU", "Note", "Tags"]];
  for (const card of cards) rows.push([card.lemma, card.ipa, card.translation, card.context, card.context_ru, card.note,
    (card.tags || []).map(tag => String(tag).trim().replace(/\s+/g, "_")).join(" ")]);
  return "\uFEFF" + rows.map(row => row.map(quote).join(";")).join("\r\n") + "\r\n";
}

function plain(value) { return value && typeof value === "object" && !Array.isArray(value); }
function validRecord(record) { return plain(record) && typeof record.key === "string" && record.key.length > 0 && record.key.length <= 1000; }
function finiteNonnegative(value) { return Number.isFinite(value) && value >= 0; }

export function validateBackup(input) {
  if (!plain(input) || input.type !== "ear_full_backup" || input.schema_version !== "1.0" || !finiteNonnegative(input.exported_at)) throw new Error("Это не полный бэкап ear_full_backup версии 1.0.");
  const result = { type: "ear_full_backup", schema_version: "1.0", exported_at: input.exported_at };
  for (const store of STORE_NAMES) {
    if (!Array.isArray(input[store]) || input[store].length > 100000) throw new Error("Некорректный раздел бэкапа: " + store);
    const seen = new Set();
    result[store] = input[store].map(original => {
      if (!validRecord(original) || seen.has(original.key)) throw new Error("Некорректный или повторяющийся key в " + store);
      seen.add(original.key);
      const record = clone(original);
      if (store === "settings") {
        if (!plain(record.value)) throw new Error("Некорректные настройки.");
        if (record.key === "app") record.value = normalizeSettings(record.value);
        if (record.key === "dictionary" && typeof record.value.autoPauseOnWordTap !== "boolean") throw new Error("Некорректная настройка автопаузы.");
        if (record.key === "srs") record.value = normalizeSRSSettings(record.value);
      }
      if (store === "progress") {
        if (record.book_id !== record.key || !Number.isInteger(record.chapter_index) || record.chapter_index < 0 ||
            !finiteNonnegative(record.current_time_ms) || !finiteNonnegative(record.updated_at)) throw new Error("Некорректный прогресс.");
      }
      if (store === "bookmarks") {
        if (typeof record.book_id !== "string") throw new Error("Некорректная закладка.");
      }
      if (store === "srs_cards") {
        if (!record.key.startsWith("card:") || typeof record.lemma !== "string" || !record.lemma.trim() ||
            !finiteNonnegative(record.due_at) || !finiteNonnegative(record.updated_at)) throw new Error("Некорректная SRS-карточка.");
        if (record.status !== undefined && !["active", "known"].includes(record.status)) throw new Error("Неизвестный статус SRS.");
        record.status = record.status || "active";
        for (const field of ["stage_index", "repetitions", "lapses"]) {
          if (record[field] !== undefined && (!Number.isInteger(record[field]) || record[field] < 0)) throw new Error("Некорректное поле SRS: " + field);
        }
        for (const field of ["interval_days", "ease", "audio_start_ms", "audio_end_ms", "created_at"]) {
          if (record[field] !== undefined && !finiteNonnegative(record[field])) throw new Error("Некорректное поле SRS: " + field);
        }
        if (record.tags !== undefined && (!Array.isArray(record.tags) || record.tags.some(tag => typeof tag !== "string"))) throw new Error("Некорректные теги.");
        for (const field of ["translation", "surface", "ipa", "pos", "context", "context_ru", "note", "book_id", "chapter_id", "chunk_id"]) {
          if (record[field] !== undefined && typeof record[field] !== "string") throw new Error("Некорректный текст карточки: " + field);
        }
      }
      return record;
    });
  }
  return result;
}

export function initialGridPatch(card, intervals, knownKeys = new Set(), now = Date.now()) {
  if (!card || knownKeys.has(card.key) || intervals[0] === 1 || card.status === "known" ||
      (card.stage_index || 0) !== 0 || (card.repetitions || 0) !== 0 || (card.lapses || 0) !== 0 ||
      !finiteNonnegative(card.created_at) || !finiteNonnegative(card.due_at) || now - card.created_at < 0 || now - card.created_at > 10000 ||
      Math.abs(card.due_at - card.created_at - 3600000) > 250) return null;
  return { lemma: card.lemma, due_at: Math.round(card.created_at + intervals[0] * 3600000), interval_days: intervals[0] / 24 };
}

export function planMerge(incoming, existing) {
  const writes = Object.fromEntries(STORE_NAMES.map(store => [store, []]));
  let skipped = 0;
  for (const store of STORE_NAMES) {
    const current = new Map((existing[store] || []).map(record => [record.key, record]));
    for (const record of incoming[store]) {
      const old = current.get(record.key);
      if (store !== "settings" && old && (old.updated_at || old.created_at || 0) > (record.updated_at || record.created_at || 0)) { skipped++; continue; }
      writes[store].push({ ...old, ...record });
    }
  }
  return { writes, summary: { cards: writes.srs_cards.length, books: new Set(writes.progress.map(record => record.book_id)).size,
    bookmarks: writes.bookmarks.length, settings: writes.settings.length, skipped } };
}

async function openExistingDB(storage) {
  if (storage.backend !== "indexeddb" || !globalThis.indexedDB) return null;
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("ear_pwa_db", 1);
    request.onupgradeneeded = () => { request.transaction.abort(); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Не удалось открыть базу для бэкапа."));
    request.onblocked = () => reject(new Error("Закройте другие вкладки приложения и повторите импорт."));
  });
}

async function databaseSnapshot(storage) {
  const db = await openExistingDB(storage);
  if (!db) return Object.fromEntries(await Promise.all(STORE_NAMES.map(async store => [store, await storage.all(store)])));
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAMES, "readonly");
      const result = {};
      for (const store of STORE_NAMES) {
        const request = tx.objectStore(store).getAll();
        request.onsuccess = () => { result[store] = request.result; };
      }
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("Не удалось прочитать бэкап."));
    });
  } finally { db.close(); }
}

async function mergeDatabase(storage, input) {
  const db = await openExistingDB(storage);
  if (db) {
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAMES, "readwrite");
        const existing = {};
        let pending = STORE_NAMES.length;
        let plan;
        for (const store of STORE_NAMES) {
          const request = tx.objectStore(store).getAll();
          request.onsuccess = () => {
            existing[store] = request.result;
            if (--pending) return;
            try {
              plan = planMerge(input, existing);
              for (const target of STORE_NAMES) for (const record of plan.writes[target]) tx.objectStore(target).put(record);
            } catch { tx.abort(); }
          };
        }
        tx.oncomplete = () => resolve(plan.summary);
        tx.onerror = tx.onabort = () => reject(tx.error || new Error("Импорт отменён целиком: ошибка записи."));
      });
    } finally { db.close(); }
  }
  const existing = await databaseSnapshot(storage);
  const plan = planMerge(input, existing);
  const rollback = [];
  try {
    for (const store of STORE_NAMES) {
      const old = new Map(existing[store].map(record => [record.key, record]));
      for (const record of plan.writes[store]) {
        rollback.push({ store, key: record.key, old: old.get(record.key) });
        await storage.put(store, record);
      }
    }
  } catch (error) {
    let rollbackFailed = false;
    for (const item of rollback.reverse()) {
      try { if (item.old) await storage.put(item.store, item.old); else await storage.remove(item.store, item.key); }
      catch { rollbackFailed = true; }
    }
    throw new Error("Ошибка импорта: " + error.message + (rollbackFailed ? ". Откат не завершён: проверьте хранилище." : ". Изменения отменены."));
  }
  return plan.summary;
}

export function downloadText(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = node("a");
  anchor.href = url; anchor.download = filename;
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export class ExcerptPlayer {
  constructor(app) {
    this.app = app;
    this.el = new Audio();
    this.el.preload = "metadata";
    this.el.preservesPitch = true;
    this.urls = new Map();
    this.bookId = null;
    this.token = 0;
    this.timer = null;
    this.pendingCancel = null;
    this.onMainPlay = () => { if (app.audio.playing) this.stop(); };
    app.audio.el.addEventListener("play", this.onMainPlay);
  }
  stop() {
    this.token++;
    clearInterval(this.timer); this.timer = null;
    this.pendingCancel?.(); this.pendingCancel = null;
    this.el.pause();
    this.el.ontimeupdate = null; this.el.onended = null; this.el.onerror = null;
  }
  release() {
    this.stop();
    this.el.removeAttribute("src"); this.el.load();
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear(); this.bookId = null;
  }
  destroy() { this.release(); this.app.audio.el.removeEventListener("play", this.onMainPlay); }
  async play(card, { rate = null, quiet = false } = {}) {
    const start = card.audio_start_ms;
    if (!card.book_id || !finiteNonnegative(start) || !(card.audio_end_ms > start)) { this.app.notify("У карточки нет книжного аудиоотрывка."); return; }
    if (this.bookId !== card.book_id) this.release();
    else this.stop();
    const token = this.token;
    this.bookId = card.book_id;
    try {
      let url = this.urls.get(card.book_id);
      if (!url) {
        const source = await this.app.storage.getAudio(card.book_id);
        if (token !== this.token) return;
        if (!source?.file) { if (!quiet) this.app.notify("Подключите .m4b в Библиотеке, чтобы слушать голос из книги"); return false; }
        url = URL.createObjectURL(source.file.slice(0, source.file.size, "audio/mp4"));
        this.urls.set(card.book_id, url);
      }
      if (this.app.audio.playing) this.app.audio.pause();
      globalThis.speechSynthesis?.cancel();
      if (this.el.getAttribute("src") !== url || this.el.readyState < 1) {
        await new Promise((resolve, reject) => {
          let timer;
          const cleanup = () => {
            clearTimeout(timer);
            this.el.removeEventListener("loadedmetadata", loaded);
            this.el.removeEventListener("error", failed);
            if (this.pendingCancel === cancel) this.pendingCancel = null;
          };
          const loaded = () => { cleanup(); resolve(); };
          const failed = () => { cleanup(); reject(new Error("Не удалось прочитать книжный аудиоотрывок.")); };
          const cancel = () => { cleanup(); reject(new DOMException("Отменено", "AbortError")); };
          this.pendingCancel = cancel;
          this.el.addEventListener("loadedmetadata", loaded);
          this.el.addEventListener("error", failed);
          timer = setTimeout(failed, 15000);
          this.el.src = url;
          this.el.load();
        });
      }
      if (token !== this.token) return;
      const duration = this.el.duration * 1000;
      const end = Math.min(card.audio_end_ms + 80, Number.isFinite(duration) ? duration : Infinity);
      if (start >= end) throw new Error("Отрывок выходит за длительность аудио.");
      this.el.currentTime = start / 1000;
      this.el.playbackRate = Number.isFinite(rate) && rate > 0 ? Math.max(0.5, Math.min(1.2, rate)) : this.app.audio.el.playbackRate || 1;
      const check = () => { if (this.el.currentTime * 1000 >= end) this.stop(); };
      this.el.ontimeupdate = check;
      this.el.onended = () => this.stop();
      this.el.onerror = () => { this.stop(); this.app.notify("Ошибка воспроизведения отрывка."); };
      this.timer = setInterval(check, 25);
      await this.el.play();
      return token === this.token;
    } catch (error) {
      if (token === this.token && error.name !== "AbortError") { this.stop(); if (!quiet) this.app.notify(error.message); }
      return false;
    }
  }
}

export function createSRSService(app) {
  let cards = [];
  let options = normalizeSRSSettings();
  let writes = Promise.resolve();
  const listeners = new Set();
  let refreshRevision = 0;
  const notifyListeners = () => { for (const callback of listeners) callback(); };
  const ready = app.storage.get("settings", "srs").then(record => {
    if (record?.value) options = normalizeSRSSettings(record.value);
  }).catch(error => app.notify("Настройки SRS сброшены к стандартным: " + error.message));
  const api = {
    ready,
    get cards() { return cards; },
    get options() { return clone(options); },
    subscribe(callback) { listeners.add(callback); return () => listeners.delete(callback); },
    async refresh() {
      await ready;
      const revision = ++refreshRevision;
      const records = await app.storage.all("srs_cards");
      if (revision === refreshRevision) { cards = records.map(card => ({ ...card, status: card.status || "active" })); notifyListeners(); }
      return cards;
    },
    getDueCount(tag = "Все", now = Date.now()) {
      return cards.filter(card => card.status !== "known" && card.due_at <= now && (tag === "Все" || card.tags?.includes(tag))).length;
    },
    async setOptions(patch) {
      await ready;
      const requested = clone(patch);
      writes = writes.catch(() => {}).then(async () => {
        const next = normalizeSRSSettings({ ...options, ...requested });
        await app.storage.put("settings", { key: "srs", value: next });
        options = next; notifyListeners();
      });
      await writes;
      return api.options;
    },
    async rate(key, rating) {
      await ready;
      writes = writes.catch(() => {}).then(async () => {
        const card = await app.storage.get("srs_cards", key);
        if (!card || card.status === "known") throw new Error("Карточка уже удалена или находится в архиве.");
        const next = scheduleCard(card, rating, options.intervalsHours);
        await app.dictionary.saveCard(next);
        const date = dayKey();
        const history = { ...options.history, [date]: (options.history[date] || 0) + 1 };
        options = normalizeSRSSettings({ ...options, history });
        await app.storage.put("settings", { key: "srs", value: options });
      });
      await writes;
      await api.refresh();
    },
    async exportFullBackup() {
      await ready; await writes;
      const book = app.reader.book;
      if (book) {
        const time = app.audio.loaded ? app.audio.timeMs : app.reader.lastTime;
        await app.storage.saveProgress(book.book_id, { chapter_index: Math.max(0, app.reader.chapterAt(time)), current_time_ms: time });
      }
      const snapshot = await databaseSnapshot(app.storage);
      const marked = await recordFullBackup(app, snapshot.srs_cards.length);
      snapshot.settings = snapshot.settings.filter(record => record.key !== "learning");
      snapshot.settings.push({ key: "learning", value: marked });
      return { type: "ear_full_backup", schema_version: "1.0", exported_at: Date.now(), ...snapshot };
    },
    async importFullBackup(input) {
      const validated = validateBackup(input);
      await ready;
      let summary;
      writes = writes.catch(() => {}).then(async () => {
        api.stopAudio?.();
        app.audio.pause();
        globalThis.speechSynthesis?.cancel();
        await new Promise(resolve => setTimeout(resolve, 0));
        const book = app.reader.book;
        if (book) {
          const time = app.audio.loaded ? app.audio.timeMs : app.reader.lastTime;
          await app.storage.saveProgress(book.book_id, { chapter_index: Math.max(0, app.reader.chapterAt(time)), current_time_ms: time });
        }
        summary = await mergeDatabase(app.storage, validated);
        const stored = await app.storage.get("settings", "srs");
        options = normalizeSRSSettings(stored?.value || {});
      });
      await writes;
      await api.refresh();
      document.dispatchEvent(new CustomEvent("ear:srschange", { detail: { action: "import", summary } }));
      return summary;
    },
    async exportAnkiCSV() { await api.refresh(); return ankiCSV(cards); }
  };
  return api;
}

const durationLabel = hours => {
  if (hours < 1) return Math.max(1, Math.round(hours * 60)) + " мин.";
  if (hours < 24) return Number(hours.toFixed(1)) + " ч";
  if (hours < 168) return Number((hours / 24).toFixed(1)) + " дн.";
  if (hours < 720) return Number((hours / 168).toFixed(1)) + " нед.";
  return Number((hours / 720).toFixed(1)) + " мес.";
};
const dueLabel = card => card.status === "known" ? "Архив" : card.due_at <= Date.now() ? "Повтор сейчас" : "Через " + durationLabel((card.due_at - Date.now()) / 3600000);

function labelled(label, input) {
  const wrapper = node("label", undefined, "srs-field");
  wrapper.append(node("span", label), input);
  return wrapper;
}

function textInput(tag = "input", placeholder = "") {
  const input = node(tag);
  if (tag === "input") input.type = "text";
  input.placeholder = placeholder;
  return input;
}

function tagChooser(multiple, callback) {
  const container = node("div", undefined, "srs-chips");
  const selected = new Set(multiple ? [] : ["Все"]);
  const buttons = new Map();
  for (const tag of multiple ? TAGS : ["Все", ...TAGS]) {
    const chip = button(tag, () => {
      if (multiple) { if (selected.has(tag)) selected.delete(tag); else selected.add(tag); }
      else { selected.clear(); selected.add(tag); }
      render(); callback([...selected]);
    });
    buttons.set(tag, chip); container.append(chip);
  }
  const render = () => { for (const [tag, chip] of buttons) chip.setAttribute("aria-pressed", String(selected.has(tag))); };
  render();
  return { container, get: () => [...selected], set(values) { selected.clear(); for (const value of values) selected.add(value); render(); } };
}

export function mountSRS(container, app, service) {
  container.classList.add("srs-root");
  const excerpt = new ExcerptPlayer(app);
  const state = { tab: "review", reviewTag: "Все", listTag: "Все", mode: "recognition", current: null,
    revealed: false, search: "", status: "active", limit: 50, editing: null, lookupRevision: 0, alive: true };
  state.collocation = null; state.selection = null; state.audioRequest = 0;
  const cancelAudioRequest = () => { state.audioRequest++; app.dictionary.cancelSpeech?.(); };
  app.audio.el.addEventListener("play", cancelAudioRequest);
  let lookupTimer;
  let ratingBusy = false;
  let jumping = false;
  let importBusy = false;
  const root = node("div");
  const tabs = node("nav", undefined, "srs-tabs");
  tabs.setAttribute("aria-label", "Разделы словаря");
  const sections = new Map();
  const tabButtons = new Map();
  for (const [key, title] of [["review", "Повторение"], ["add", "+ Добавить (IELTS)"], ["list", "Список и бэкап"]]) {
    const section = node("section"); sections.set(key, section);
    const tab = button(title, () => showTab(key)); tabButtons.set(key, tab); tabs.append(tab);
  }
  root.append(tabs, ...sections.values()); container.replaceChildren(root);
  const stats = node("div", undefined, "srs-stats");
  const review = sections.get("review");
  const reviewTags = tagChooser(false, values => { state.reviewTag = values[0]; state.current = null; renderReview(); });
  const mode = node("select");
  for (const [value, text] of [["recognition", "Узнавание"], ["cloze", "Пропуск Cloze"], ["audio", "На слух"]]) { const option = node("option", text); option.value = value; mode.append(option); }
  mode.addEventListener("change", () => { state.mode = mode.value; renderReview(true); });
  const reviewCard = node("div", undefined, "srs-review-slot");
  review.append(stats, reviewTags.container, labelled("Режим тренировки", mode), reviewCard);

  function showTab(tab) {
    if (state.tab !== tab) { state.audioRequest++; excerpt.release(); app.dictionary.cancelSpeech?.(); globalThis.speechSynthesis?.cancel(); }
    state.tab = tab;
    for (const [key, section] of sections) section.hidden = key !== tab;
    for (const [key, btn] of tabButtons) btn.setAttribute("aria-pressed", String(key === tab));
    if (tab === "review") renderReview();
    if (tab === "list") renderList();
  }
  async function pronounce(text) {
    excerpt.stop();
    if (app.audio.playing) app.audio.pause();
    await app.dictionary.speak(text);
  }
  function renderStats() {
    const cards = service.cards;
    const count = service.options.history[dayKey()] || 0;
    const limit = service.options.dailyLimit;
    stats.replaceChildren(...[
      `На повтор сейчас: ${service.getDueCount(state.reviewTag)}`,
      `Сегодня повторено: ${count} / ${limit || "без лимита"}`,
      `Всего активных: ${cards.filter(card => card.status !== "known").length}`,
      `Уже знаю (архив): ${cards.filter(card => card.status === "known").length}`
    ].map(text => node("span", text)));
  }
  function renderReview(force = false) {
    renderStats();
    const due = service.cards.filter(card => card.status !== "known" && card.due_at <= Date.now() &&
      (state.reviewTag === "Все" || card.tags?.includes(state.reviewTag))).sort((a, b) => a.due_at - b.due_at);
    const current = due.find(card => card.key === state.current) || due[0];
    if (!force && current?.key === reviewCard.dataset.key) return;
    excerpt.stop(); app.dictionary.cancelSpeech?.();
    state.current = current?.key || null;
    state.revealed = false;
    reviewCard.dataset.key = current?.key || "";
    if (!current) {
      reviewCard.replaceChildren(node("p", "На сейчас всё. Новые слова можно добавить из книги или вручную.", "srs-empty")); return;
    }
    const card = node("article", undefined, "srs-study-card");
    const cloze = makeCloze(current);
    const audioFirst = state.mode === "audio";
    const useCloze = state.mode === "cloze" && cloze.matched;
    const playListening = (rate = null, onlyWord = false) => {
      const request = ++state.audioRequest;
      return playAudioFirst(current, {
        excerpt, dictionary: app.dictionary, storage: app.storage, mainAudio: app.audio, rate, onlyWord,
        isCurrent: () => state.alive && state.audioRequest === request && state.mode === "audio" && state.current === current.key && state.tab === "review" && !document.getElementById("view-srs")?.hidden
      });
    };
    if (state.mode === "cloze" && !useCloze) card.append(node("p", cloze.noContext ? "Узнавание · без примера" : "Узнавание · слово не найдено в примере", "srs-muted"));
    if (audioFirst) {
      card.append(node("h3", "Узнайте на слух", "srs-audio-prompt"),
        button("🎧 Послушать снова", () => playListening(), "srs-audio-big"),
        button("0.75× Медленнее", () => playListening(0.75)),
        button("🔊 Только слово", () => playListening(null, true)),
        button("Стоп", () => { state.audioRequest++; excerpt.stop(); app.dictionary.cancelSpeech?.(); }));
      const spelling = node("p", current.lemma, "srs-audio-spelling"); spelling.hidden = true;
      card.append(button("Подсказка (показать написание)", () => { spelling.hidden = !spelling.hidden; }), spelling);
    } else if (useCloze) {
      card.append(node("p", cloze.text, "srs-cloze"), node("p", current.translation || "Перевод не задан"));
      const hint = node("p", "", "srs-muted");
      const answerInput = textInput("input", "Ваш вариант — необязательно"); answerInput.lang = "en"; answerInput.autocomplete = "off";
      card.append(button("Подсказка", () => { const chars = [...cloze.answer]; hint.textContent = `Первая буква: ${chars[0] || "—"}; длина: ${chars.length} символов.`; }), hint, answerInput);
      card._answerInput = answerInput;
    } else {
      const title = node("h3", current.lemma); title.lang = "en";
      card.append(title, node("p", current.ipa || "", "srs-ipa"));
      if (current.context) { const quote = node("blockquote", current.context, "srs-context"); quote.lang = "en"; card.append(quote); }
    }
    card.append(node("p", (current.tags || []).join(" · "), "srs-tags"));
    const audioTools = node("div", undefined, "srs-actions");
    audioTools.append(button("🔊 Произнести", () => pronounce(current.lemma)));
    if (current.book_id && current.audio_end_ms > current.audio_start_ms) audioTools.append(
      button("🎧 Голос из книги", () => excerpt.play(current)), button("Стоп отрывок", () => excerpt.stop()));
    if (!audioFirst) card.append(audioTools);
    const answer = node("div", undefined, "srs-answer"); answer.hidden = true;
    if (useCloze || audioFirst) answer.append(node("h3", current.lemma), node("p", current.ipa || "", "srs-ipa"));
    answer.append(node("p", current.translation || "Перевод не задан", "srs-translation"));
    if (audioFirst && current.context) answer.append(node("blockquote", current.context, "srs-context"));
    if (current.context_ru) answer.append(node("p", current.context_ru, "srs-context-ru"));
    if (current.note) answer.append(node("p", current.note, "srs-muted"));
    const selfCheck = node("p", "", "srs-muted"); answer.append(selfCheck);
    const grades = node("div", undefined, "srs-grades"); grades.hidden = true;
    for (const [rating, title] of [["forgot", "Забыл"], ["hard", "Трудно"], ["remember", "Помню"], ["known", "Уже знаю"]]) {
      const btn = button(title, async () => {
        if (ratingBusy) return;
        ratingBusy = true; excerpt.stop();
        grades.querySelectorAll("button").forEach(button => { button.disabled = true; });
        try { await service.rate(current.key, rating); state.current = null; reviewCard.dataset.key = ""; renderReview(true); }
        finally { ratingBusy = false; if (grades.isConnected) grades.querySelectorAll("button").forEach(button => { button.disabled = false; }); }
      }, "srs-grade srs-grade-" + rating);
      const preview = scheduleCard(current, rating, service.options.intervalsHours);
      btn.replaceChildren(node("span", title), node("small", rating === "known" ? "В архив" : "Через " + durationLabel((preview.due_at - preview.updated_at) / 3600000)));
      if (rating !== "known") {
        btn.title = new Date(preview.due_at).toLocaleString("ru-RU");
        btn.append(node("small", new Date(preview.due_at).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })));
      }
      grades.append(btn);
    }
    const reveal = button("Показать ответ", () => {
      state.revealed = true; answer.hidden = false; grades.hidden = false; reveal.hidden = true;
      if (card._answerInput?.value.trim()) {
        const provided = keyText(card._answerInput.value);
        const correct = [current.lemma, current.surface, cloze.answer].filter(Boolean).some(value => keyText(value) === provided);
        selfCheck.textContent = correct ? "Ваш вариант совпадает." : "Сравните свой вариант с ответом и оцените себя.";
      }
    }, "srs-primary");
    card.append(reveal, answer, grades);
    reviewCard.replaceChildren(card);
    if (audioFirst) queueMicrotask(() => playListening().catch(error => app.notify("Нажмите «Послушать снова»: " + error.message)));
  }

  const add = sections.get("add");
  const form = node("form", undefined, "srs-form");
  form.addEventListener("submit", event => { event.preventDefault(); saveManual().catch(error => app.notify(error.message)); });
  const fields = {
    word: textInput("input", "Например: draw a conclusion"),
    lemma: textInput(), translation: textInput("textarea"), ipa: textInput(), pos: textInput(),
    context: textInput("textarea"), context_ru: textInput("textarea"), note: textInput("textarea")
  };
  fields.word.required = true; fields.translation.required = true;
  fields.word.maxLength = 180;
  for (const key of ["word", "lemma", "ipa", "context"]) fields[key].lang = "en";
  const expansion = node("div", undefined, "srs-collocation-tools"); expansion.hidden = true;
  expansion.append(node("p", "Расширить связку", "srs-muted"));
  const selectionLabel = node("p", "", "srs-selection");
  const expand = direction => {
    state.selection = expandCollocation(state.collocation.chunk, state.selection, direction);
    if (!state.selection) return;
    fields.word.value = state.selection.text; fields.lemma.value = state.selection.text;
    dirty.delete("lemma"); dirty.delete("translation"); dirty.delete("ipa"); dirty.delete("pos");
    selectionLabel.textContent = state.selection.text;
    state.lookupRevision++; clearTimeout(lookupTimer); lookupTimer = setTimeout(() => lookup(false), 80);
  };
  expansion.append(selectionLabel, button("← +слово", () => expand("left")), button("+слово →", () => expand("right")), button("Сбросить", () => expand("reset")));
  const lookupStatus = node("p", "", "srs-muted");
  const dirty = new Map(); const revisions = new Map();
  for (const [name, field] of Object.entries(fields)) {
    revisions.set(name, 0);
    field.addEventListener("input", () => { dirty.set(name, true); revisions.set(name, revisions.get(name) + 1); });
  }
  fields.word.addEventListener("input", () => {
    if (state.collocation && !dirty.get("lemma")) fields.lemma.value = fields.word.value;
    clearTimeout(lookupTimer); state.lookupRevision++;
    lookupTimer = setTimeout(() => lookup(false), 400);
  });
  const lookupButton = button("Найти в словаре", () => lookup(true));
  const pronunciation = button("🔊 Проверить произношение", () => pronounce(fields.lemma.value || fields.word.value));
  const manualTags = tagChooser(true, () => {}); manualTags.set(["IELTS Reading"]);
  form.append(labelled("Английское слово или фраза", fields.word), expansion, lookupButton, lookupStatus,
    labelled("Базовая форма — можно изменить", fields.lemma), labelled("Перевод — можно изменить", fields.translation),
    labelled("IPA — можно изменить", fields.ipa), labelled("Часть речи", fields.pos), pronunciation,
    labelled("Пример из IELTS (Listening / Reading)", fields.context), labelled("Перевод примера — необязательно", fields.context_ru),
    labelled("Пометка", fields.note), node("p", "Теги", "srs-muted"), manualTags.container);
  const saveButton = node("button", "Сохранить в словарь", "srs-primary"); saveButton.type = "submit";
  form.append(saveButton, button("Очистить / закончить редактирование", resetForm)); add.append(form);

  function resetForm() {
    clearTimeout(lookupTimer); state.lookupRevision++; state.editing = null;
    state.collocation = null; state.selection = null; expansion.hidden = true;
    for (const field of Object.values(fields)) field.value = "";
    dirty.clear(); lookupStatus.textContent = ""; manualTags.set(["IELTS Reading"]);
  }
  async function lookup(force) {
    const query = fields.word.value.trim();
    if (!query || !state.alive) return;
    const revision = ++state.lookupRevision;
    const fieldRevisions = new Map(revisions);
    lookupStatus.textContent = "Поиск в офлайн-словаре…";
    try {
      const result = await app.dictionary.lookupWord(query, state.collocation ? { bookId: state.collocation.bookId } : undefined);
      if (!state.alive || revision !== state.lookupRevision || fields.word.value.trim() !== query) return;
      const entry = result.contextMatch?.entry || result.generalDirect || result.generalLemma;
      const values = { lemma: result.lemma || result.cleanWord, translation: result.bestTranslation, ipa: result.ipa, pos: entry?.s?.[0]?.[0] || "" };
      for (const [name, value] of Object.entries(values)) {
        if (revisions.get(name) === fieldRevisions.get(name) && (force || !dirty.get(name))) fields[name].value = value;
      }
      lookupStatus.textContent = result.bestTranslation ? "Найдено. Все поля можно уточнить вручную." : "Не найдено — введите собственный перевод и пример.";
      if (result.errors?.length) lookupStatus.textContent += " Часть файлов словаря недоступна: скачайте офлайн-пакет или повторите поиск.";
    } catch (error) { if (revision === state.lookupRevision && state.alive) lookupStatus.textContent = error.message; }
  }
  async function saveManual() {
    if (importBusy || saveButton.disabled) return;
    const word = fields.word.value.trim();
    const lemma = fields.lemma.value.trim() || word;
    if (!word || !fields.translation.value.trim()) throw new Error("Заполните английское слово и русский перевод.");
    const key = app.dictionary.getCardKey(lemma);
    const existing = await app.storage.get("srs_cards", key);
    if (existing && !window.confirm("Слово уже есть. Обновить перевод и дополнить пример/теги, сохранив расписание?")) return;
    if (state.editing && state.editing !== key && !window.confirm("Базовая форма изменена: создать отдельную карточку? Исходная останется в словаре.")) return;
    saveButton.disabled = true;
    try {
      const data = {
        lemma, surface: word, translation: fields.translation.value.trim(), ipa: fields.ipa.value.trim(), pos: fields.pos.value.trim(),
        context: state.collocation || state.editing === key ? fields.context.value.trim() : fields.context.value.trim() || existing?.context || "",
        context_ru: state.collocation || state.editing === key ? fields.context_ru.value.trim() : fields.context_ru.value.trim() || existing?.context_ru || "", note: fields.note.value.trim(),
        tags: state.editing === key ? manualTags.get() : [...new Set([...(existing?.tags || []), ...manualTags.get()])], status: existing?.status || "active",
        ...(!existing ? { stage_index: 0, due_at: Date.now() + service.options.intervalsHours[0] * 3600000, interval_days: service.options.intervalsHours[0] / 24 } : {})
      };
      if (existing?.book_id && data.context !== existing.context) {
        data.book_id = ""; data.chapter_id = ""; data.chunk_id = ""; data.audio_start_ms = 0; data.audio_end_ms = 0;
        app.notify("Пример изменён: книжная аудиопривязка снята, чтобы не воспроизводить другую фразу.");
      }
      if (state.collocation) Object.assign(data, collocationAudioFields(state.collocation, data.context));
      await app.dictionary.saveCard(data);
      app.notify(existing ? "Карточка обновлена; расписание сохранено." : "Добавлено в словарь (повтор через 1 ч)");
      resetForm(); await service.refresh();
    } finally { saveButton.disabled = false; }
  }
  service.openAddWithContext = async payload => {
    service.stopAudio?.(); app.audio.pause(); app.dictionary.cancelSpeech?.();
    if (!payload?.chunk || typeof payload.chunk.text !== "string") throw new Error("Не передана фраза для связки.");
    resetForm(); state.collocation = payload;
    state.selection = collocationSelection(payload.chunk, payload.wordIndex);
    fields.word.value = state.selection?.text || payload.cleanWord || payload.wordText || "";
    fields.lemma.value = fields.word.value;
    fields.context.value = payload.chunk.text; fields.context_ru.value = payload.chunk.ru || "";
    manualTags.set(["Книга"]); expansion.hidden = !state.selection;
    selectionLabel.textContent = fields.word.value;
    showTab("add"); app.navigate("srs");
    fields.word.focus(); lookup(false).catch(error => app.notify(error.message));
  };

  function editCard(card) {
    resetForm(); state.editing = card.key;
    for (const name of Object.keys(fields)) fields[name].value = name === "word" ? card.surface || card.lemma : card[name] || "";
    for (const name of Object.keys(fields)) dirty.set(name, true);
    manualTags.set(card.tags || []); showTab("add"); fields.word.focus();
    lookupStatus.textContent = "Редактирование. Расписание останется прежним.";
  }

  const listSection = sections.get("list");
  const search = textInput("input", "Поиск: английское слово или русский перевод");
  search.type = "search";
  search.addEventListener("input", () => { state.search = keyText(search.value); state.limit = 50; renderList(); });
  const statusFilter = node("select");
  for (const [value, text] of [["active", "Активные"], ["known", "Архив — уже знаю"], ["all", "Все статусы"]]) { const option = node("option", text); option.value = value; statusFilter.append(option); }
  statusFilter.addEventListener("change", () => { state.status = statusFilter.value; state.limit = 50; renderList(); });
  const listTags = tagChooser(false, values => { state.listTag = values[0]; state.limit = 50; renderList(); });
  const wordList = node("div");
  listSection.append(labelled("Поиск по словарю", search), labelled("Показывать", statusFilter), listTags.container, wordList);

  async function jumpToBook(card) {
    if (jumping) return;
    const book = app.library.find(card.book_id);
    if (!book) { app.notify("Книга этой карточки отсутствует в библиотеке."); return; }
    jumping = true; excerpt.release();
    const original = app.storage.getProgress;
    let used = false;
    const time = finiteNonnegative(card.audio_start_ms) ? card.audio_start_ms : 0;
    const meta = await app.library.meta(book).catch(error => { jumping = false; throw error; });
    const chapter = meta.chapters.find(ch => ch.chapter_id === card.chapter_id) ||
      meta.chapters.find(ch => time >= ch.start_ms && time < ch.end_ms) || meta.chapters[0];
    const target = Math.max(chapter.start_ms, Math.min(time || chapter.start_ms, chapter.end_ms - 1));
    const position = { key: card.book_id, book_id: card.book_id, chapter_index: chapter.chapter_index, current_time_ms: target, updated_at: Date.now() };
    // Scoped progress-read adapter also supports text-only mode of the accepted core.
    const wrapper = function (bookId) {
      if (!used && bookId === card.book_id) { used = true; return Promise.resolve(position); }
      return original.call(this, bookId);
    };
    app.storage.getProgress = wrapper;
    try {
      await app.openBook(card.book_id);
      if (app.audio.loaded) app.audio.seekMs(target);
      app.navigate("reader");
      app.reader.sync(target); app.reader.returnToCurrent();
      await app.storage.saveProgress(card.book_id, position);
    } finally {
      if (app.storage.getProgress === wrapper) app.storage.getProgress = original;
      jumping = false;
    }
  }
  function renderList() {
    if (!state.alive) return;
    const filtered = service.cards.filter(card => (state.status === "all" || card.status === state.status) &&
      (state.listTag === "Все" || card.tags?.includes(state.listTag)) &&
      (!state.search || keyText(card.lemma + " " + (card.translation || "") + " " + (card.surface || "")).includes(state.search)))
      .sort((a, b) => String(a.lemma).localeCompare(String(b.lemma), "en"));
    const fragment = document.createDocumentFragment();
    fragment.append(node("p", `Найдено: ${filtered.length}`, "srs-muted"));
    for (const card of filtered.slice(0, state.limit)) {
      const item = node("article", undefined, "srs-list-card");
      item.append(node("h3", card.lemma), node("p", card.ipa || "", "srs-ipa"), node("p", card.translation || "Без перевода"),
        node("p", (card.tags || []).join(" · "), "srs-tags"), node("p", dueLabel(card), "srs-muted"));
      const actions = node("div", undefined, "srs-actions");
      actions.append(button("🔊", () => pronounce(card.lemma)), button("Редактировать", () => editCard(card)),
        button(card.status === "known" ? "Вернуть в изучение" : "В архив", async () => {
          await app.dictionary.saveCard({ lemma: card.lemma, status: card.status === "known" ? "active" : "known", ...(card.status === "known" ? { due_at: Date.now() } : {}) });
          await service.refresh();
        }), button("Удалить", async () => {
          if (window.confirm(`Удалить «${card.lemma}»?`)) { await app.dictionary.removeCard(card.key); await service.refresh(); }
        }));
      if (card.book_id) actions.append(button("К месту в книге", () => jumpToBook(card)));
      item.append(actions); fragment.append(item);
    }
    if (filtered.length > state.limit) fragment.append(button("Показать ещё 50", () => { state.limit += 50; renderList(); }));
    wordList.replaceChildren(fragment);
  }

  const settingsBox = node("details", undefined, "srs-panel");
  settingsBox.append(node("summary", "Интервалы и дневной ориентир"));
  const intervalRows = node("div", undefined, "srs-intervals");
  const limitInput = textInput(); limitInput.type = "number"; limitInput.min = "0"; limitInput.max = "10000"; limitInput.step = "1";
  function addIntervalRow(hours = 24) {
    const row = node("div", undefined, "srs-interval-row");
    const value = textInput(); value.type = "number"; value.min = "0.01"; value.step = "any";
    const unit = node("select");
    const units = [[1, "часов"], [24, "дней"], [168, "недель"], [720, "месяцев (30 дней)"]];
    const chosen = [...units].reverse().find(([factor]) => hours >= factor && hours % factor === 0) || units[0];
    for (const [factor, text] of units) { const option = node("option", text); option.value = String(factor); unit.append(option); }
    unit.value = String(chosen[0]); value.value = String(hours / chosen[0]);
    value.setAttribute("aria-label", "Число единиц интервала"); unit.setAttribute("aria-label", "Единица интервала");
    row.append(value, unit, button("Убрать", () => row.remove())); intervalRows.append(row);
  }
  function resetIntervalEditor(values) { intervalRows.replaceChildren(); values.forEach(addIntervalRow); }
  resetIntervalEditor(service.options.intervalsHours); limitInput.value = String(service.options.dailyLimit);
  settingsBox.append(intervalRows, button("+ Добавить шаг", () => addIntervalRow(24)),
    button("Сбросить по умолчанию", () => { resetIntervalEditor(DEFAULT_INTERVALS); limitInput.value = "20"; }),
    labelled("Дневной ориентир (0 — без лимита)", limitInput), node("p", "Ориентир не блокирует занятия. Сегодня считаются все оценки, включая повторные. Изменение сетки не сдвигает уже назначенные даты; новая сетка применяется при следующей оценке.", "srs-muted"),
    button("Сохранить интервалы", async () => {
      const values = [...intervalRows.children].map(row => Number(row.children[0].value) * Number(row.children[1].value));
      await service.setOptions({ intervalsHours: validateIntervals(values), dailyLimit: Number(limitInput.value) });
      renderReview(true); app.notify("Интервалы сохранены.");
    }));
  listSection.append(settingsBox);

  const backupBox = node("section", undefined, "srs-panel"); backupBox.append(node("h3", "Бэкап и экспорт"));
  const importFile = node("input"); importFile.type = "file"; importFile.accept = ".json,application/json"; importFile.hidden = true;
  const backupStatus = node("p", "Бэкап включает настройки, прогресс, закладки и карточки. Аудио в него не входит.", "srs-muted");
  const backupActions = node("div", undefined, "srs-actions");
  backupActions.append(button("Экспорт полного бэкапа (.json)", async () => {
    const data = await service.exportFullBackup();
    downloadText(JSON.stringify(data, null, 2), `ear_full_backup_${dayKey()}.json`, "application/json;charset=utf-8");
  }), button("Импорт бэкапа (.json)", () => importFile.click()), button("Экспорт в CSV (для Anki)", async () => {
    downloadText(await service.exportAnkiCSV(), `ear_srs_anki_${dayKey()}.csv`, "text/csv;charset=utf-8");
  }));
  importFile.addEventListener("change", async () => {
    const file = importFile.files?.[0]; importFile.value = "";
    if (!file || importBusy) return;
    if (file.size > 25 * 1024 * 1024) { app.notify("Бэкап слишком большой: максимум 25 МиБ."); return; }
    try {
      const data = validateBackup(JSON.parse(await file.text()));
      if (!window.confirm(`Восстановить ${data.srs_cards.length} карточек и прогресс ${data.progress.length} книг? Более новые местные записи сохранятся. Настройки из бэкапа заменят совпадающие.`)) return;
      importBusy = true; excerpt.release(); app.audio.pause(); globalThis.speechSynthesis?.cancel();
      const summary = await service.importFullBackup(data);
      backupStatus.textContent = `Импортировано карточек: ${summary.cards}; книг: ${summary.books}; закладок: ${summary.bookmarks}; более новых местных записей сохранено: ${summary.skipped}. Аудио не затронуто.`;
      backupBox.append(button("Перезапустить для применения всех настроек", () => location.reload()));
      resetIntervalEditor(service.options.intervalsHours); limitInput.value = String(service.options.dailyLimit);
      app.notify("Бэкап восстановлен. Перезапустите приложение, чтобы применить тему и автопаузу.");
    } catch (error) { app.notify("Не удалось импортировать: " + error.message); }
    finally { importBusy = false; }
  });
  backupBox.append(backupActions, importFile, backupStatus); listSection.append(backupBox);

  const refreshUI = () => {
    if (!state.alive) return;
    renderStats(); renderList(); renderReview();
  };
  const unsubscribe = service.subscribe(refreshUI);
  let refreshTimer;
  const adopting = new Set();
  const onSRSChange = event => {
    const incoming = event.detail?.action === "save" ? event.detail.card : null;
    const patch = initialGridPatch(incoming, service.options.intervalsHours, new Set(service.cards.map(card => card.key)));
    if (patch && !adopting.has(incoming.key)) {
      adopting.add(incoming.key);
      (async () => {
        const stored = await app.storage.get("srs_cards", incoming.key);
        if (state.alive && stored?.updated_at === incoming.updated_at && stored.due_at === incoming.due_at) {
          await app.dictionary.saveCard(patch);
          app.notify("По вашей сетке первый повтор через " + durationLabel(service.options.intervalsHours[0]) + ".");
        }
      })().catch(error => app.notify(error.message)).finally(() => adopting.delete(incoming.key));
    }
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => service.refresh().catch(error => app.notify(error.message)), 40);
  };
  const onNavigate = event => {
    if (event.detail.view !== "srs") { state.audioRequest++; excerpt.release(); app.dictionary.cancelSpeech?.(); globalThis.speechSynthesis?.cancel(); }
    else service.refresh().catch(error => app.notify(error.message));
  };
  const onError = event => app.notify(event.detail.message || String(event.detail));
  const onHide = () => excerpt.release();
  document.addEventListener("ear:srschange", onSRSChange);
  document.addEventListener("ear:navigate", onNavigate);
  document.addEventListener("ear:srserror", onError);
  window.addEventListener("pagehide", onHide);
  const clock = setInterval(() => { if (!document.hidden && state.tab === "review") { renderStats(); if (!state.current) renderReview(); } }, 30000);
  service.stopAudio = () => { state.audioRequest++; excerpt.release(); app.dictionary.cancelSpeech?.(); };
  showTab("review"); refreshUI();
  service.refresh().catch(error => app.notify(error.message));
  return () => {
    state.alive = false; state.lookupRevision++;
    clearTimeout(lookupTimer); clearTimeout(refreshTimer); clearInterval(clock);
    app.audio.el.removeEventListener("play", cancelAudioRequest);
    excerpt.destroy(); unsubscribe(); app.dictionary.cancelSpeech?.(); globalThis.speechSynthesis?.cancel();
    document.removeEventListener("ear:srschange", onSRSChange);
    document.removeEventListener("ear:navigate", onNavigate);
    document.removeEventListener("ear:srserror", onError);
    window.removeEventListener("pagehide", onHide);
    delete service.stopAudio; delete service.openAddWithContext;
    container.classList.remove("srs-root");
  };
}

export async function installSRS(app) {
  if (app.srs) return app.srs;
  if (!app.dictionary) await new Promise(resolve => document.addEventListener("ear:dictionaryready", resolve, { once: true }));
  await app.dictionary.ready;
  const service = createSRSService(app);
  await service.ready;
  await service.refresh();
  app.srs = service;
  app.registerSRS(container => mountSRS(container, app, service));
  document.dispatchEvent(new CustomEvent("ear:srsready", { detail: service }));
  return service;
}

function boot(app) { installSRS(app).catch(error => app.notify("Не удалось подключить SRS: " + error.message)); }
if (globalThis.window?.earApp) boot(window.earApp);
else if (globalThis.document) document.addEventListener("ear:ready", event => boot(event.detail || window.earApp), { once: true });

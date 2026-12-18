import { ZipArchive, safeZipPath } from "./zip.js";

const STORES = ["settings", "progress", "bookmarks", "srs_cards"];
export const THEME_IDS = Object.freeze(["rammstein", "rusty-parchment", "rusty-lake", "midnight-glow", "editorial-light", "stalker-pda"]);
export const FONT_STYLE_IDS = Object.freeze(["serif", "sans"]);
export const FONT_FAMILY_IDS = Object.freeze(["literata", "lora", "merriweather", "inter", "jetbrains", "eb-garamond", "pt-serif", "source-serif", "fira-code"]);
export const TEXT_ALIGN_IDS = Object.freeze(["justify", "left", "center", "right"]);
export const TEXT_MARGIN_IDS = Object.freeze(["narrow", "medium", "wide"]);
export const PARAGRAPH_STYLE_IDS = Object.freeze(["spacing", "indent"]);
export const FONT_WEIGHTS = Object.freeze([400, 500, 600]);
export const READING_MODE_IDS = Object.freeze(["sync", "listen", "read"]);
export const PROGRESS_SCOPE_IDS = Object.freeze(["chapter", "book"]);
export const PROGRESS_UNIT_IDS = Object.freeze(["percent", "pages"]);
export const APP_ICON_IDS = Object.freeze(["default", "raven", "cube", "monolith", "wave", "editorial", "zone"]);
const SANS_FAMILIES = Object.freeze(["inter", "jetbrains"]);
const LEGACY_THEMES = Object.freeze({ oled: "rammstein", sepia: "rusty-parchment", light: "editorial-light" });
const DEFAULTS = Object.freeze({
  theme: "rammstein",
  fontStyle: "serif",
  fontFamily: "literata",
  textAlign: "justify",
  textMargins: "medium",
  paragraphStyle: "spacing",
  fontWeight: 400,
  hyphenation: true,
  readingMode: "sync",
  progressScope: "chapter",
  progressUnit: "percent",
  appBadgeEnabled: true,
  appIcon: "default",
  fontSize: 20,
  lineHeight: 1.8,
  karaoke: false,
  speakers: true,
  simplified: true,
  immersiveScroll: true,
  rate: 1,
  keepScreenAwake: true,
  bluetoothOffsetMs: 0,
  readingSurface: "theme",
  highlightUnit: "word",
  smartResume: true,
  smartResumeDepth: "scene",
  oledDimmer: 100,
  lastBookId: null,
  seekStepSec: 10,
  ambientGlowIntensity: 85,
  ambientGlowSize: 115,
  rareZipfThreshold: 2.5
});

export function migrateTheme(value) {
  if (THEME_IDS.includes(value)) return value;
  return LEGACY_THEMES[value] || DEFAULTS.theme;
}

export function migrateFontFamily(value) {
  if (FONT_FAMILY_IDS.includes(value?.fontFamily)) return value.fontFamily;
  if (value?.fontStyle === "sans") return "inter";
  return DEFAULTS.fontFamily;
}

export function normalizeSettings(value = {}) {
  value = value && typeof value === "object" ? value : {};
  const fontFamily = migrateFontFamily(value);
  const number = (v, fallback, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  return {
    theme: migrateTheme(value.theme),
    fontFamily,
    fontStyle: SANS_FAMILIES.includes(fontFamily) ? "sans" : "serif",
    textAlign: TEXT_ALIGN_IDS.includes(value.textAlign) ? value.textAlign : DEFAULTS.textAlign,
    textMargins: TEXT_MARGIN_IDS.includes(value.textMargins) ? value.textMargins : DEFAULTS.textMargins,
    paragraphStyle: PARAGRAPH_STYLE_IDS.includes(value.paragraphStyle) ? value.paragraphStyle : DEFAULTS.paragraphStyle,
    fontWeight: FONT_WEIGHTS.includes(Number(value.fontWeight)) ? Number(value.fontWeight) : DEFAULTS.fontWeight,
    hyphenation: typeof value.hyphenation === "boolean" ? value.hyphenation : DEFAULTS.hyphenation,
    readingMode: READING_MODE_IDS.includes(value.readingMode) ? value.readingMode : DEFAULTS.readingMode,
    progressScope: PROGRESS_SCOPE_IDS.includes(value.progressScope) ? value.progressScope : DEFAULTS.progressScope,
    progressUnit: PROGRESS_UNIT_IDS.includes(value.progressUnit) ? value.progressUnit : DEFAULTS.progressUnit,
    appBadgeEnabled: typeof value.appBadgeEnabled === "boolean" ? value.appBadgeEnabled : DEFAULTS.appBadgeEnabled,
    appIcon: APP_ICON_IDS.includes(value.appIcon) ? value.appIcon : DEFAULTS.appIcon,
    fontSize: number(value.fontSize, 20, 16, 26),
    lineHeight: number(value.lineHeight, 1.8, 1.4, 2.2),
    karaoke: typeof value.karaoke === "boolean" ? value.karaoke : false,
    speakers: typeof value.speakers === "boolean" ? value.speakers : true,
    simplified: typeof value.simplified === "boolean" ? value.simplified : true,
    immersiveScroll: typeof value.immersiveScroll === "boolean" ? value.immersiveScroll : true,
    rate: Math.round(number(value.rate, 1, 0.8, 1.2) * 20) / 20,
    keepScreenAwake: typeof value.keepScreenAwake === "boolean" ? value.keepScreenAwake : true,
    bluetoothOffsetMs: Math.round(number(value.bluetoothOffsetMs, 0, -600, 600) / 25) * 25,
    readingSurface: ["theme","paper","night"].includes(value.readingSurface) ? value.readingSurface : "theme",
    highlightUnit: ["word","phrase"].includes(value.highlightUnit) ? value.highlightUnit : "word",
    smartResume: typeof value.smartResume === "boolean" ? value.smartResume : true,
    smartResumeDepth: ["short","scene"].includes(value.smartResumeDepth) ? value.smartResumeDepth : "scene",
    oledDimmer: Math.round(number(value.oledDimmer, 100, 40, 100) / 5) * 5,
    lastBookId: typeof value.lastBookId === "string" ? value.lastBookId : null,
    seekStepSec: [5, 10, 15].includes(Number(value.seekStepSec)) ? Number(value.seekStepSec) : 10,
    ambientGlowIntensity: Math.round(number(value.ambientGlowIntensity, 85, 0, 100) / 5) * 5,
    ambientGlowSize: Math.round(number(value.ambientGlowSize, 115, 50, 150) / 5) * 5,
    rareZipfThreshold: [0, 2.5, 2.8, 3].includes(Number(value.rareZipfThreshold)) && value.rareZipfThreshold !== null && value.rareZipfThreshold !== "" ? Number(value.rareZipfThreshold) : 2.5
  };
}

export function parseLocalBookURL(value) {
  const match = /^local-book:\/\/([^/?#]+)\/([^?#]*)$/.exec(value);
  if (!match) throw new Error("Некорректный local-book URL.");
  let bookId, path;
  try { bookId = decodeURIComponent(match[1]); path = match[2].split("/").map(decodeURIComponent).join("/"); }
  catch { throw new Error("Некорректное кодирование local-book URL."); }
  if (!bookId || [".", ".."].includes(bookId) || /[\u0000-\u001f/\\]/.test(bookId) || bookId.length > 120 || !path || path.endsWith("/")) throw new Error("Некорректный путь локальной книги.");
  safeZipPath(path);
  return { bookId, path };
}

export function localBookURL(bookId, path) {
  safeZipPath(path);
  const url = "local-book://" + encodeURIComponent(bookId) + "/" + path.split("/").map(encodeURIComponent).join("/");
  parseLocalBookURL(url);
  return url;
}

export function resolvePath(path, base = "./") {
  if (typeof path !== "string") throw new Error("Путь должен быть строкой.");
  if (path.startsWith("local-book://")) { parseLocalBookURL(path); return path; }
  if (base.startsWith("local-book://")) {
    const parsed = parseLocalBookURL(base);
    if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(path) || /[?#]/.test(path)) throw new Error("Путь выходит за локальную книгу.");
    const parts = parsed.path.split("/"); parts.pop();
    for (const raw of path.split("/")) {
      const part = decodeURIComponent(raw);
      if (!part || part === ".") continue;
      if (part === "..") { if (!parts.length) throw new Error("Путь выходит за локальную книгу."); parts.pop(); }
      else { if (part.includes("/") || part.includes("\\")) throw new Error("Некорректный сегмент пути."); parts.push(part); }
    }
    return localBookURL(parsed.bookId, parts.join("/"));
  }
  if (/^(?:[a-z][a-z\d+.-]*:|\/)/i.test(path)) throw new Error("Разрешены только относительные пути приложения.");
  const root = new URL("./", document.baseURI);
  const target = new URL(path, new URL(base, root));
  if (target.origin !== root.origin || !target.pathname.startsWith(root.pathname)) throw new Error("Путь к данным выходит за папку приложения.");
  return "./" + target.pathname.slice(root.pathname.length) + target.search + target.hash;
}

export async function fetchJSON(path) {
  if (String(path).startsWith("local-book://")) {
    const parsed = parseLocalBookURL(path);
    try { return JSON.parse(await (await storage.readBookFile(parsed.bookId, parsed.path)).text()); }
    catch (error) { throw new Error("Не удалось прочитать локальный JSON " + path + ": " + error.message); }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(path, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Не удалось загрузить ${path}: HTTP ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(`Превышено время ожидания: ${path}`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

class Storage {
  constructor() {
    this.db = null;
    this.backend = "initializing";
    this.memory = new Map(STORES.map(name => [name, new Map()]));
    this.sessions = new Map();
    this.sessionBooks = new Map();
    this.bookCoverURLs = new Map();
    this.bookCoverPending = new Map();
    this.coverEpoch = 0;
    this.coverBookEpoch = new Map();
    this.bookLocks = new Map();
    this.localBookErrors = [];
    if (globalThis.window) window.addEventListener("pagehide", () => this.releaseBookCovers());
    this.initializing = null;
  }

  ready() {
    if (!this.initializing) this.initializing = this.open();
    return this.initializing;
  }

  async open() {
    try {
      this.db = await new Promise((resolve, reject) => {
        if (!globalThis.indexedDB) {
          reject(new Error("IndexedDB недоступна"));
          return;
        }
        const request = indexedDB.open("ear_pwa_db", 1);
        let expired = false;
        const timer = setTimeout(() => {
          expired = true;
          reject(new Error("IndexedDB заблокирована"));
        }, 5000);

        request.onupgradeneeded = () => {
          for (const name of STORES) {
            if (!request.result.objectStoreNames.contains(name)) {
              request.result.createObjectStore(name, { keyPath: "key" });
            }
          }
        };
        request.onsuccess = () => {
          clearTimeout(timer);
          if (expired) {
            request.result.close();
            return;
          }
          resolve(request.result);
        };
        request.onerror = () => {
          clearTimeout(timer);
          reject(request.error);
        };
      });
      this.db.onversionchange = () => {
        this.db.close();
        this.db = null;
        this.backend = "memory";
      };
      this.backend = "indexeddb";
    } catch {
      try {
        localStorage.setItem("ear-probe", "1");
        localStorage.removeItem("ear-probe");
        this.backend = "localStorage";
      } catch {
        this.backend = "memory";
      }
    }
    return this;
  }

  assertStore(name) {
    if (!STORES.includes(name)) throw new Error("Неизвестный store: " + name);
  }

  fallbackMap(name) {
    if (this.backend === "localStorage") {
      try { const raw = localStorage.getItem("ear:" + name); return new Map(raw ? JSON.parse(raw) : []); }
      catch { return new Map(); }
    }
    return this.memory.get(name);
  }

  async transaction(name, mode, operation) {
    await this.ready();
    this.assertStore(name);
    if (!this.db) {
      const map = this.fallbackMap(name);
      const result = operation(null, map);
      if (mode === "readwrite" && this.backend === "localStorage") {
        localStorage.setItem("ear:" + name, JSON.stringify([...map]));
      }
      return result;
    }
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(name, mode);
      let result;
      let request;
      try {
        request = operation(tx.objectStore(name), null);
      } catch (error) {
        tx.abort();
        reject(error);
        return;
      }
      if (request) request.onsuccess = () => { result = request.result; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error("Ошибка IndexedDB"));
      tx.onabort = () => reject(tx.error || new Error("Запись отменена"));
    });
  }

  get(name, key) {
    return this.transaction(name, "readonly",
      (store, map) => store ? store.get(key) : map.get(key));
  }

  put(name, record) {
    if (!record || typeof record.key !== "string") {
      return Promise.reject(new Error("Запись должна иметь строковый key."));
    }
    return this.transaction(name, "readwrite",
      (store, map) => store ? store.put(record) : map.set(record.key, record));
  }

  all(name) {
    return this.transaction(name, "readonly",
      (store, map) => store ? store.getAll() : [...map.values()]);
  }

  remove(name, key) {
    return this.transaction(name, "readwrite",
      (store, map) => store ? store.delete(key) : map.delete(key));
  }

  async loadSettings() {
    return normalizeSettings((await this.get("settings", "app"))?.value);
  }

  async saveSettings(value) {
    const settings = normalizeSettings(value);
    await this.put("settings", { key: "app", value: settings });
    return settings;
  }

  getProgress(bookId) {
    return this.get("progress", bookId);
  }

  async saveProgress(bookId, position) {
    const record = {
      key: bookId,
      book_id: bookId,
      chapter_index: Math.max(0, Math.trunc(position.chapter_index || 0)),
      current_time_ms: Math.max(0, Math.round(position.current_time_ms || 0)),
      updated_at: Date.now()
    };
    await this.put("progress", record);
    return record;
  }

  async exportData() {
    return {
      schema_version: "1.0",
      exported_at: Date.now(),
      settings: await this.loadSettings(),
      progress: await this.all("progress")
    };
  }

  async importData(data) {
    if (data?.schema_version !== "1.0" ||
        !data.settings || typeof data.settings !== "object" ||
        !Array.isArray(data.progress)) {
      throw new Error("Неверный формат экспорта.");
    }
    if (data.progress.length > 10000) {
      throw new Error("Слишком много записей прогресса.");
    }
    const records = data.progress.map(p => {
      if (typeof p.book_id !== "string" || !p.book_id ||
          !Number.isInteger(p.chapter_index) || p.chapter_index < 0 ||
          !Number.isFinite(p.current_time_ms) || p.current_time_ms < 0) {
        throw new Error("Некорректная запись прогресса.");
      }
      return {
        key: p.book_id,
        book_id: p.book_id,
        chapter_index: p.chapter_index,
        current_time_ms: p.current_time_ms,
        updated_at: Number.isFinite(p.updated_at) ? p.updated_at : Date.now()
      };
    });
    await this.saveSettings(data.settings);
    for (const record of records) await this.put("progress", record);
  }

  async audioDirectory(create = false) {
    if (!navigator.storage?.getDirectory) return null;
    const root = await navigator.storage.getDirectory();
    try {
      return await root.getDirectoryHandle("ear-audio", { create });
    } catch (error) {
      if (!create && error.name === "NotFoundError") return null;
      throw error;
    }
  }

  audioName(bookId) {
    return encodeURIComponent(bookId) + ".m4b";
  }

  async getAudio(bookId) {
    if (this.sessions.has(bookId)) {
      return { mode: "session-only", file: this.sessions.get(bookId) };
    }
    try {
      const directory = await this.audioDirectory();
      if (!directory) return null;
      const handle = await directory.getFileHandle(this.audioName(bookId));
      const file = await handle.getFile();
      return file.size ? { mode: "opfs", file } : null;
    } catch (error) {
      if (["NotFoundError", "SecurityError", "NotAllowedError"]
          .includes(error.name)) return null;
      throw error;
    }
  }

  async audioStatus(bookId) {
    return (await this.getAudio(bookId))?.mode || "none";
  }

  async attachAudio(bookId, file, onProgress = () => {}) {
    if (!(file instanceof Blob) || !file.size) {
      throw new Error("Выбран пустой файл.");
    }
    try {
      await navigator.storage?.persist?.();
    } catch {
      // Отказ persist не запрещает обычную запись OPFS.
    }

    let directory = null;
    if (navigator.storage?.getDirectory) {
      try {
        directory = await this.audioDirectory(true);
      } catch (error) {
        if (!["SecurityError", "NotAllowedError", "NotSupportedError"]
            .includes(error.name)) throw error;
      }
    }

    if (!directory) {
      this.sessions.set(bookId, file);
      onProgress(100);
      return {
        mode: "session-only",
        file,
        message: !globalThis.isSecureContext
          ? "Локальный HTTP: аудио подключено до закрытия вкладки. " +
            "Постоянное сохранение заработает на HTTPS GitHub Pages"
          : "OPFS недоступна: аудио подключено до закрытия вкладки."
      };
    }

    const handle = await directory.getFileHandle(this.audioName(bookId),
      { create: true });
    const writable = await handle.createWritable();
    const step = 4 * 1024 * 1024;
    try {
      onProgress(0);
      for (let offset = 0; offset < file.size; offset += step) {
        const end = Math.min(file.size, offset + step);
        await writable.write(file.slice(offset, end));
        onProgress(Math.round(end / file.size * 100));
      }
      await writable.close();
    } catch (error) {
      try { await writable.abort(); } catch {}
      throw new Error(
        "Не удалось сохранить аудио. Проверьте свободное место. " +
        (error.message || error.name)
      );
    }
    this.sessions.delete(bookId);
    return {
      mode: "opfs",
      file: await handle.getFile(),
      message: "Аудио сохранено в памяти устройства (OPFS)."
    };
  }

  async deleteAudio(bookId) {
    this.sessions.delete(bookId);
    const directory = await this.audioDirectory();
    if (!directory) return;
    try {
      await directory.removeEntry(this.audioName(bookId));
    } catch (error) {
      if (error.name !== "NotFoundError") throw error;
    }
  }

  async checkDuration(file, expectedMs) {
    const probe = new Audio();
    probe.preload = "metadata";
    const url = URL.createObjectURL(file.slice(0, file.size, "audio/mp4"));
    try {
      const durationMs = await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Не удалось определить длительность аудио.")),
          20000
        );
        probe.onloadedmetadata = () => {
          clearTimeout(timer);
          const value = probe.duration * 1000;
          if (!Number.isFinite(value) || value <= 0) {
            reject(new Error("Браузер не сообщил длительность аудио."));
          } else {
            resolve(value);
          }
        };
        probe.onerror = () => {
          clearTimeout(timer);
          reject(new Error("Не удалось прочитать аудио или его кодек."));
        };
        probe.src = url;
      });
      const differenceMs = durationMs - expectedMs;
      return {
        durationMs,
        expectedMs,
        differenceMs,
        warning: Math.abs(differenceMs) > 5000
      };
    } finally {
      probe.onloadedmetadata = null;
      probe.onerror = null;
      probe.removeAttribute("src");
      probe.load();
      URL.revokeObjectURL(url);
    }
  }


  async booksDirectory(create = false) {
    if (!navigator.storage?.getDirectory) return null;
    try {
      const root = await navigator.storage.getDirectory();
      return await root.getDirectoryHandle("ear-books", { create });
    } catch (error) {
      if (["NotFoundError", "SecurityError", "NotAllowedError", "NotSupportedError"].includes(error.name)) return null;
      throw error;
    }
  }

  async lockBook(bookId, callback) {
    if (navigator.locks?.request) return navigator.locks.request("ear-book:" + bookId, callback);
    const previous = this.bookLocks.get(bookId) || Promise.resolve();
    const promise = previous.catch(() => {}).then(callback);
    this.bookLocks.set(bookId, promise);
    try { return await promise; }
    finally { if (this.bookLocks.get(bookId) === promise) this.bookLocks.delete(bookId); }
  }

  async bookFileIn(directory, path) {
    safeZipPath(path);
    const parts = path.split("/"); const filename = parts.pop();
    for (const part of parts) directory = await directory.getDirectoryHandle(part);
    return (await directory.getFileHandle(filename)).getFile();
  }

  async readBookFile(bookId, path) {
    safeZipPath(path);
    const session = this.sessionBooks.get(bookId);
    if (session) {
      const file = session.files.get(path);
      if (!file) throw new Error("Файл отсутствует в сессионной книге: " + path);
      return file;
    }
    const root = await this.booksDirectory();
    if (!root) throw new Error("Локальная книга не найдена. Импортируйте её ZIP заново.");
    const directory = await root.getDirectoryHandle(encodeURIComponent(bookId));
    const committed = await this.bookFileIn(directory, "meta.json");
    if (path === "meta.json") return committed;
    const meta = JSON.parse(await committed.text());
    if (meta._ear_revision) {
      if (!/^[a-zA-Z0-9_-]+$/.test(meta._ear_revision)) throw new Error("Повреждён указатель версии книги.");
      const versions = await directory.getDirectoryHandle(".versions");
      return this.bookFileIn(await versions.getDirectoryHandle(meta._ear_revision), path);
    }
    return this.bookFileIn(directory, path);
  }

  normalizeBookMeta(meta) {
    if (!meta || meta.schema_version !== "1.0" || typeof meta.book_id !== "string" ||
        !meta.book_id.trim() || [".", ".."].includes(meta.book_id) || meta.book_id.length > 120 || /[\u0000-\u001f/\\]/.test(meta.book_id) ||
        typeof meta.title !== "string" || !meta.title.trim() || typeof meta.author !== "string" ||
        !Array.isArray(meta.chapters) || !meta.chapters.length) throw new Error("Некорректный meta.json книги.");
    if (meta.total_chapters !== undefined && meta.total_chapters !== meta.chapters.length) throw new Error("total_chapters не совпадает с chapters.");
    const seen = new Set(); const filePaths = new Set(); let previousEnd = -1;
    meta.chapters.forEach((chapter, index) => {
      if (chapter.chapter_index !== index || typeof chapter.chapter_id !== "string" || seen.has(chapter.chapter_id) ||
          !Number.isFinite(chapter.start_ms) || chapter.start_ms < previousEnd || !Number.isFinite(chapter.end_ms) ||
          chapter.end_ms <= chapter.start_ms || typeof chapter.file !== "string" || !chapter.file.startsWith("chapters/") || !chapter.file.endsWith(".json") || filePaths.has(chapter.file)) throw new Error("Некорректное оглавление книги.");
      safeZipPath(chapter.file); filePaths.add(chapter.file); seen.add(chapter.chapter_id); previousEnd = chapter.end_ms;
    });
    return { ...meta, total_chapters: meta.chapters.length,
      expected_duration_ms: Number.isFinite(meta.expected_duration_ms) ? meta.expected_duration_ms : meta.chapters.at(-1).end_ms };
  }

  bookCard(meta, source, paths) {
    return {
      book_id: meta.book_id, title: meta.title, author: meta.author,
      lang: meta.lang || "en", level: meta.level || "",
      total_chapters: meta.chapters.length, expected_duration_ms: meta.expected_duration_ms,
      expected_audio_filename: meta.expected_audio_filename || "",
      meta_url: localBookURL(meta.book_id, "meta.json"),
      cover_url: paths.has(meta.cover) ? localBookURL(meta.book_id, meta.cover) : "",
      context_dict_url: paths.has("context_dict.json") ? localBookURL(meta.book_id, "context_dict.json") : "",
      source
    };
  }

  async writeBookFile(directory, path, blob) {
    const parts = path.split("/"); const name = parts.pop();
    for (const part of parts) directory = await directory.getDirectoryHandle(part, { create: true });
    const handle = await directory.getFileHandle(name, { create: true });
    const writer = await handle.createWritable();
    try {
      for (let offset = 0; offset < blob.size; offset += 4 * 1024 * 1024) await writer.write(blob.slice(offset, offset + 4 * 1024 * 1024));
      await writer.close();
    } catch (error) { try { await writer.abort(); } catch {} throw error; }
  }

  async importBookZip(file, onProgress = () => {}) {
    const progress = value => { try { onProgress(value); } catch {} };
    progress(0);
    try { await navigator.storage?.persist?.(); } catch {}
    const archive = await ZipArchive.open(file);
    const prefix = archive.bookRoot();
    let meta = this.normalizeBookMeta(await archive.json(prefix + "meta.json"));
    delete meta._ear_revision;
    const allowed = new Set(["meta.json"]);
    for (const chapter of meta.chapters) {
      if (!archive.entries.has(prefix + chapter.file) || archive.entries.get(prefix + chapter.file).directory) throw new Error("В ZIP отсутствует глава: " + chapter.file);
      allowed.add(chapter.file);
    }
    const cover = meta.cover || ["cover.jpg", "cover.png", "cover.webp", "cover.jpeg"].find(path => archive.entries.has(prefix + path));
    if (cover) {
      safeZipPath(cover);
      if (!/\.(?:jpe?g|png|webp)$/i.test(cover)) throw new Error("Обложка должна быть JPG, PNG или WebP.");
      if (archive.entries.has(prefix + cover)) { allowed.add(cover); meta.cover = cover; }
      else meta.cover = "";
    }
    if (archive.entries.has(prefix + "context_dict.json")) allowed.add("context_dict.json");
    progress(10);
    return this.lockBook(meta.book_id, async () => {
      const root = await this.booksDirectory(true);
      const source = root ? "opfs" : "session-only";
      const files = new Map();
      let directory, staged, revision, versions, committed = false;
      let previousRevision = null; let existed = false;
      try {
        if (root) {
          directory = await root.getDirectoryHandle(encodeURIComponent(meta.book_id), { create: true });
          try { const old = JSON.parse(await (await this.bookFileIn(directory, "meta.json")).text()); existed = true; previousRevision = old._ear_revision || null; } catch {}
          versions = await directory.getDirectoryHandle(".versions", { create: true });
          revision = "r_" + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));
          staged = await versions.getDirectoryHandle(revision, { create: true });
        }
        let completed = 0;
        for (const path of allowed) {
          let blob = path === "meta.json" ? new Blob([JSON.stringify(meta)], { type: "application/json" }) : await archive.blob(prefix + path);
          if (path.endsWith(".json") && path !== "meta.json") {
            let data;
            try { data = JSON.parse(await blob.text()); } catch { throw new Error("Некорректный JSON: " + path); }
            if (path === "context_dict.json") {
              if (data.book_id !== meta.book_id || data.schema_version !== "1.0" || !data.entries || !data.forms) throw new Error("Контекстный словарь не соответствует книге.");
            } else {
              const chapter = meta.chapters.find(ch => ch.file === path);
              if (data.schema_version !== "1.0" || data.book_id !== meta.book_id || data.chapter_id !== chapter.chapter_id || data.chapter_index !== chapter.chapter_index || !Array.isArray(data.chunks)) throw new Error("JSON главы не соответствует оглавлению: " + path);
            }
          }
          if (root) await this.writeBookFile(staged, path, blob);
          else files.set(path, blob);
          progress(10 + Math.round(++completed / allowed.size * 85));
        }
        if (root) {
          await this.writeBookFile(directory, "meta.json", new Blob([JSON.stringify({ ...meta, _ear_revision: revision })], { type: "application/json" }));
          committed = true;
          this.sessionBooks.delete(meta.book_id);
          // Keep the immediately previous generation for in-flight readers.
          try {
            for await (const [name, handle] of versions.entries()) {
              if (handle.kind === "directory" && name !== revision && name !== previousRevision) await versions.removeEntry(name, { recursive: true });
            }
          } catch { /* Cleanup is not part of commit. */ }
        } else {
          this.sessionBooks.set(meta.book_id, { meta, files });
          committed = true;
        }
        this.releaseBookCovers(meta.book_id);
        progress(100);
        return this.bookCard(meta, source, allowed);
      } catch (error) {
        if (root && !committed) {
          try { if (revision) await versions.removeEntry(revision, { recursive: true }); } catch {}
          if (!existed) { try { await root.removeEntry(encodeURIComponent(meta.book_id), { recursive: true }); } catch {} }
        }
        throw new Error("Импорт книги не завершён; прежняя версия сохранена. " + error.message);
      }
    });
  }

  async listLocalBooks() {
    const books = new Map(); this.localBookErrors = [];
    const root = await this.booksDirectory();
    if (root) for await (const [name, handle] of root.entries()) {
      if (handle.kind !== "directory") continue;
      try {
        const meta = this.normalizeBookMeta(JSON.parse(await (await this.bookFileIn(handle, "meta.json")).text()));
        if (name !== encodeURIComponent(meta.book_id)) throw new Error("Имя папки не совпадает с book_id.");
        const paths = new Set(["meta.json", ...meta.chapters.map(chapter => chapter.file)]);
        for (const path of [meta.cover, "context_dict.json"].filter(Boolean)) {
          try { await this.readBookFile(meta.book_id, path); paths.add(path); } catch {}
        }
        books.set(meta.book_id, this.bookCard(meta, "opfs", paths));
      } catch (error) { this.localBookErrors.push({ folder: name, message: error.message }); }
    }
    for (const [id, session] of this.sessionBooks) books.set(id, this.bookCard(session.meta, "session-only", new Set(session.files.keys())));
    return [...books.values()];
  }

  releaseBookCovers(bookId) {
    if (bookId) this.coverBookEpoch.set(bookId, (this.coverBookEpoch.get(bookId) || 0) + 1);
    else this.coverEpoch++;
    if (bookId) this.bookCoverPending.delete(bookId); else this.bookCoverPending.clear();
    for (const [key, record] of this.bookCoverURLs) {
      if (!bookId || key === bookId) { URL.revokeObjectURL(record.url); this.bookCoverURLs.delete(key); }
    }
  }

  async getBookCoverUrl(book) {
    if (!book?.cover_url) return "";
    if (!book.cover_url.startsWith("local-book://")) return resolvePath(book.cover_url);
    const parsed = parseLocalBookURL(book.cover_url);
    const existing = this.bookCoverURLs.get(parsed.bookId);
    if (existing?.path === parsed.path) return existing.url;
    if (this.bookCoverPending.has(parsed.bookId)) return this.bookCoverPending.get(parsed.bookId);
    const epoch = this.coverEpoch;
    const bookEpoch = this.coverBookEpoch.get(parsed.bookId) || 0;
    const promise = (async () => {
      const file = await this.readBookFile(parsed.bookId, parsed.path);
      if (epoch !== this.coverEpoch || bookEpoch !== (this.coverBookEpoch.get(parsed.bookId) || 0)) throw new DOMException("Обложка обновлена", "AbortError");
      const extension = parsed.path.split(".").pop().toLowerCase();
      const type = extension === "png" ? "image/png" : extension === "webp" ? "image/webp" : "image/jpeg";
      const old = this.bookCoverURLs.get(parsed.bookId);
      if (old) URL.revokeObjectURL(old.url);
      const url = URL.createObjectURL(file.slice(0, file.size, type));
      this.bookCoverURLs.set(parsed.bookId, { path: parsed.path, url });
      return url;
    })();
    this.bookCoverPending.set(parsed.bookId, promise);
    try { return await promise; }
    finally { if (this.bookCoverPending.get(parsed.bookId) === promise) this.bookCoverPending.delete(parsed.bookId); }
  }

  async deleteLocalBook(bookId, { deleteAudio = true } = {}) {
    return this.lockBook(bookId, async () => {
      const root = await this.booksDirectory();
      if (root) { try { await root.removeEntry(encodeURIComponent(bookId), { recursive: true }); } catch (error) { if (error.name !== "NotFoundError") throw error; } }
      this.sessionBooks.delete(bookId); this.releaseBookCovers(bookId);
      if (deleteAudio) await this.deleteAudio(bookId);
    });
  }

  async diagnostics() {
    let persisted = null;
    let estimate = null;
    try { persisted = await navigator.storage?.persisted?.(); } catch {}
    try { estimate = await navigator.storage?.estimate?.(); } catch {}
    return {
      secureContext: globalThis.isSecureContext,
      opfsAvailable: Boolean(navigator.storage?.getDirectory),
      backend: this.backend,
      persisted,
      usageBytes: estimate?.usage ?? null,
      quotaBytes: estimate?.quota ?? null
    };
  }
}

export const storage = new Storage();


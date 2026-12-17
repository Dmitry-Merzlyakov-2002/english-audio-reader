export const SHELL_CACHE = "ear-shell-v322-1";
export const DATA_CACHE = "ear-data-v7b-1";
export const EXT_CACHE = "ear-dict-ext-v7b-1";
export const SHELL_PATHS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./manifest-raven.webmanifest",
  "./manifest-cube.webmanifest",
  "./manifest-monolith.webmanifest",
  "./manifest-wave.webmanifest",
  "./manifest-editorial.webmanifest",
  "./manifest-zone.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-raven.svg",
  "./icons/icon-cube.svg",
  "./icons/icon-monolith.svg",
  "./icons/icon-wave.svg",
  "./icons/icon-editorial.svg",
  "./icons/icon-zone.svg",
  "./css/fonts.css",
  "./css/themes.css",
  "./css/layout.css",
  "./css/reader.css",
  "./css/dictionary.css",
  "./css/srs.css",
  "./css/learning.css",
  "./css/profile.css",
  "./css/reading.css",
  "./css/ai_tutor.css",
  "./css/ielts.css",
  "./fonts/f01.woff2",
  "./fonts/f02.woff2",
  "./fonts/f03.woff2",
  "./fonts/f04.woff2",
  "./fonts/f05.woff2",
  "./fonts/f06.woff2",
  "./fonts/f07.woff2",
  "./fonts/f08.woff2",
  "./fonts/f09.woff2",
  "./fonts/f10.woff2",
  "./fonts/f11.woff2",
  "./fonts/f12.woff2",
  "./fonts/f13.woff2",
  "./fonts/f14.woff2",
  "./fonts/f15.woff2",
  "./fonts/f16.woff2",
  "./fonts/f17.woff2",
  "./fonts/f18.woff2",
  "./js/storage.js",
  "./js/zip.js",
  "./js/audio.js",
  "./js/library.js",
  "./js/reader.js",
  "./js/icons.js",
  "./js/art.js",
  "./js/sound.js",
  "./js/app.js",
  "./js/dictionary.js",
  "./js/srs.js",
  "./js/offline.js",
  "./js/learning.js",
  "./js/profile.js",
  "./js/reading.js",
  "./js/ai_tutor.js",
  "./js/ielts.js",
  "./css/zone.css",
  "./js/zone.js",
  "./js/guide.js",
  "./data/library.json"
];

export function scopedURL(path, scope, base = "./") {
  if (typeof path !== "string" || /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(path)) throw new Error("Допустимы только относительные пути пакета.");
  const root = new URL("./", scope);
  const url = new URL(path, new URL(base, root));
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) throw new Error("Путь выходит за папку приложения.");
  if (url.search || url.hash) throw new Error("Пути офлайн-пакета не должны содержать query/hash.");
  return url.href;
}

export function dictionaryMetaPaths(meta, scope) {
  if (meta?.schema_version === "2.0" && Array.isArray(meta.core_files)) {
    const urls = [], errors = [];
    for (const raw of meta.core_files) {
      try {
        if (typeof raw !== "string" || !/^[a-zA-Z0-9_/-]+\.json$/.test(raw) ||
            raw.startsWith("/") || raw.split("/").some(p => !p || p === "." || p === "..") ||
            /^(?:en_ext|ru_ext)\//.test(raw) || /^(?:forms_ext|phrases_ext|phrases_index_ext)/.test(raw)) throw new Error("Unsafe core_files path");
        urls.push(scopedURL("./data/dict/" + raw, scope));
      } catch (e) { errors.push({path:String(raw), message:e.message}); }
    }
    return {urls:[...new Set(urls)],errors};
  }
  const found = new Set();
  const errors = [];
  const add = raw => {
    let path = raw;
    if (/^[a-z]$/i.test(path)) path = path.toLowerCase() + ".json";
    if (!/\.json$/i.test(path)) return;
    if (path.startsWith("dict/")) path = "./data/" + path;
    const base = /^(?:\.\/)?data\//.test(path) ? "./" : "./data/dict/dict_meta.json";
    try {
      const url = scopedURL(path, scope, base);
      if (!new URL(url).pathname.startsWith(new URL("./data/dict/", scope).pathname)) throw new Error("Ссылка dict_meta.json находится вне data/dict/.");
      found.add(url);
    } catch (error) { errors.push({ path: raw, message: error.message }); }
  };
  const walk = (value, depth = 0, parent = "") => {
    if (depth > 12) { errors.push({ path: "dict_meta.json", message: "Слишком глубокие метаданные словаря." }); return; }
    if (typeof value === "string") {
      if (/\.json$/i.test(value) || (["letters", "alphabet"].includes(parent) && /^[a-z]$/i.test(value))) add(value);
    } else if (Array.isArray(value)) value.forEach(item => walk(item, depth + 1, parent));
    else if (value && typeof value === "object") {
      for (const [key, item] of Object.entries(value)) {
        if (/\.json$/i.test(key)) add(key);
        walk(item, depth + 1, key);
      }
    }
  };
  walk(meta);
  return { urls: [...found], errors };
}

export async function collectPlan(readJSON, scope) {
  const urls = new Set();
  const errors = [];
  const books = [];
  const add = (path, base = "./") => {
    if (typeof path === "string" && path.startsWith("local-book://")) return null;
    const url = scopedURL(path, scope, base);
    urls.add(url);
    return url;
  };
  const read = async url => {
    try { return await readJSON(url); }
    catch (error) { errors.push({ path: url, message: error.message }); return null; }
  };
  const libraryURL = add("./data/library.json");
  const formsURL = add("./data/dict/forms.json");

  const dictMetaURL = add("./data/dict/dict_meta.json");
  const [library, dictMeta] = await Promise.all([read(libraryURL), read(dictMetaURL)]);
  if (dictMeta) {
    if (typeof dictMeta !== "object" || Array.isArray(dictMeta)) errors.push({ path: dictMetaURL, message: "dict_meta.json должен быть объектом." });
    else {
      const extras = dictionaryMetaPaths(dictMeta, scope);
      extras.urls.forEach(url => urls.add(url)); errors.push(...extras.errors);
    }
  }
  if (!(dictMeta?.schema_version === "2.0" && Array.isArray(dictMeta.core_files))) {
    for (const letter of "abcdefghijklmnopqrstuvwxyz") add(`./data/dict/${letter}.json`);
  }
  if (!library || library.schema_version !== "1.0" || !Array.isArray(library.books)) {
    if (library) errors.push({ path: libraryURL, message: "Неверная структура library.json." });
    return { urls: [...urls], errors, books, formsURL };
  }
  for (let offset = 0; offset < library.books.length; offset += 6) {
    await Promise.all(library.books.slice(offset, offset + 6).map(async book => {
      try {
        if (book.meta_url?.startsWith("local-book://")) return;
        if (!book.book_id || !book.meta_url) throw new Error("Неполная карточка книги в library.json.");
        books.push({ book_id: book.book_id, title: book.title, source: "remote" });
        const metaURL = add(book.meta_url);
        if (book.cover_url) add(book.cover_url);
        if (book.context_dict_url) add(book.context_dict_url);
        const meta = await read(metaURL);
        if (!meta) return;
        if (meta.book_id !== book.book_id || !Array.isArray(meta.chapters) || meta.total_chapters !== meta.chapters.length) throw new Error("Неверные метаданные книги.");
        const base = "./" + new URL(metaURL).pathname.slice(new URL(scope).pathname.length);
        if (meta.cover) add(meta.cover, base);
        for (const chapter of meta.chapters) add(chapter.file, base);
      } catch (error) { errors.push({ path: book.meta_url || book.book_id, message: error.message }); }
    }));
  }
  return { urls: [...urls].sort(), errors, books, formsURL };
}

export function createOfflineManager(app) {
  const scope = new URL("./", document.baseURI).href;
  const supported = Boolean(globalThis.isSecureContext && navigator.serviceWorker && globalThis.caches);
  let registration = null;
  let lastPlan = null;
  let downloading = null;
  let controller = null;
  let registrationError = "";
  let updateRequested = false;
  let updateTimer;
  const observers = new Set();
  const publish = () => { for (const callback of observers) callback(); };
  const ensureSupported = () => {
    if (!supported) throw new Error("Офлайн-режим заработает после публикации на HTTPS GitHub Pages");
  };

  async function fetchFile(url, signal) {
    const abort = new AbortController();
    const cancel = () => abort.abort();
    if (signal?.aborted) abort.abort();
    signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, 25000);
    try {
      const relative = "./" + new URL(url).pathname.slice(new URL(scope).pathname.length);
      let response = await fetch(relative, { signal: abort.signal, cache: "no-cache" });
      if (response.status === 404 && url === scopedURL("./data/library.json", scope)) {
        response = new Response(JSON.stringify({schema_version:"1.0",books:[]}), {headers:{"Content-Type":"application/json"}});
      }
      if (!response.ok || response.type === "opaque" || response.status === 206) throw new Error(`HTTP ${response.status}: ${relative}`);
      if (response.url && !response.url.startsWith(scope)) throw new Error("Перенаправление за пределы папки приложения: " + relative);
      if (new URL(url).pathname.endsWith(".json")) {
        const text = await response.clone().text();
        if (text.trim()) JSON.parse(text);
        else if (url !== scopedURL("./data/library.json", scope)) throw new Error("Пустой JSON: " + relative);
      }
      return response;
    } finally { clearTimeout(timer); signal?.removeEventListener("abort", cancel); }
  }
  async function plan(signal) {
    const data = await caches.open(DATA_CACHE);
    const shell = await caches.open(SHELL_CACHE);
    const result = await collectPlan(async url => {
      if (signal?.aborted) throw new DOMException("Отменено", "AbortError");
      const isLibrary = url === scopedURL("./data/library.json", scope);
      let response = isLibrary ? await shell.match(url) || await data.match(url) : await data.match(url);
      if (isLibrary && response) await data.put(url, response.clone());
      if (!response) {
        response = await fetchFile(url, signal);
        await data.put(url, response.clone());
      }
      const text = await response.text();
      return isLibrary && !text.trim() ? { schema_version: "1.0", books: [] } : JSON.parse(text);
    }, scope);
    lastPlan = result;
    return result;
  }

  async function register() {
    if (!supported) { publish(); return null; }
    try {
      registration = await navigator.serviceWorker.register("./sw.js", { scope: "./", updateViaCache: "none" });
      const waiting = () => publish();
      if (registration.waiting) waiting();
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "installed") waiting();
          if (worker.state === "redundant") { registrationError = "Не удалось установить Service Worker. Проверьте загрузку всех файлов App Shell."; publish(); }
        });
      });
      registrationError = "";
      publish();
      return registration;
    } catch (error) { registrationError = error.message; publish(); return null; }
  }
  const ready = register();
  if (supported) {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      publish();
      if (updateRequested) { clearTimeout(updateTimer); location.reload(); }
    });
  }

  const api = {
    ready,
    get supported() { return supported; },
    get waiting() { return Boolean(registration?.waiting); },
    async checkForUpdate() {
      if (!supported) return { status: "unsupported" };
      if (navigator.onLine === false) return { status: "offline" };
      await ready;
      if (!registration) return { status: "unsupported" };
      if (registration.waiting) { publish(); return { status: "update_ready" }; }
      try { await registration.update(); }
      catch { return navigator.onLine === false ? { status: "offline" } : { status: "failed" }; }
      if (registration.waiting) { publish(); return { status: "update_ready" }; }
      const worker = registration.installing;
      if (worker) {
        const outcome = await new Promise(resolve => {
          const finish = value => { clearTimeout(timer); worker.removeEventListener("statechange", onChange); resolve(value); };
          const onChange = () => {
            if (worker.state === "installed" || worker.state === "activated") finish("installed");
            else if (worker.state === "redundant") finish("redundant");
          };
          const timer = setTimeout(() => finish("timeout"), 20000);
          worker.addEventListener("statechange", onChange);
          onChange();
        });
        if (outcome === "redundant" || outcome === "timeout") {
          return { status: navigator.onLine === false ? "offline" : "failed", reason: outcome };
        }
        if (registration.waiting) { publish(); return { status: "update_ready" }; }
      }
      return { status: "latest" };
    },
    async forceRefresh() {
      if (!supported) { location.reload(); return { status: "unsupported" }; }
      const cancelWith = (status, message) => { try { app.notify(message); } catch {} return { status, cancelled: true, message }; };
      if (navigator.onLine === false) return cancelWith("offline", "Нет сети — сброс оболочки отменён, чтобы не потерять офлайн-доступ");
      /* 1) Реальный сетевой пробник: ничего не удаляем, пока сеть не подтверждена. */
      const probe = new AbortController();
      const probeTimer = setTimeout(() => probe.abort(), 8000);
      try {
        const res = await fetch("./sw.js", { cache: "reload", signal: probe.signal });
        if (!res.ok) throw new Error("HTTP " + res.status);
      } catch {
        return cancelWith("failed", "Сеть недоступна или не отвечает — сброс оболочки отменён, офлайн-доступ сохранён");
      } finally { clearTimeout(probeTimer); }
      /* 2) Только регистрация текущего scope. */
      let reg = null;
      try { reg = await navigator.serviceWorker.getRegistration("./"); } catch {}
      try {
        if (reg && reg.scope !== new URL("./", location.href).href) reg = null;
      } catch { reg = null; }
      if (reg) {
        try { await reg.update(); } catch {}
        if (reg.installing && !reg.waiting) {
          const worker = reg.installing;
          await new Promise(resolve => {
            let timer = 0;
            const finish = () => { clearTimeout(timer); worker.removeEventListener("statechange", onChange); resolve(); };
            const onChange = () => { if (worker.state === "installed" || worker.state === "redundant" || worker.state === "activated") finish(); };
            timer = setTimeout(finish, 15000);
            worker.addEventListener("statechange", onChange);
            onChange();
          });
        }
        if (reg.waiting) {
          const activated = await new Promise(resolve => {
            const timer = setTimeout(() => { navigator.serviceWorker.removeEventListener("controllerchange", done); resolve(false); }, 6000);
            const done = () => { clearTimeout(timer); navigator.serviceWorker.removeEventListener("controllerchange", done); resolve(true); };
            navigator.serviceWorker.addEventListener("controllerchange", done);
            try { reg.waiting.postMessage({ type: "SKIP_WAITING" }); } catch { clearTimeout(timer); navigator.serviceWorker.removeEventListener("controllerchange", done); resolve(false); }
          });
          /* Новая версия уже содержит собственную полную оболочку (install) — просто перезагружаем. */
          if (activated) { location.reload(); return { status: "update_ready", reloaded: true }; }
        }
      }
      if (reg?.installing) {
        return cancelWith("failed", "Новая версия ещё устанавливается — повторите сброс через минуту, кэш не тронут");
      }
      /* 3) Сеть подтверждена: пересобираем текущую оболочку поверх существующей и только потом удаляем чужие ear-shell-*. */
      try {
        const cache = await caches.open(SHELL_CACHE);
        const requests = SHELL_PATHS.filter(path => path !== "./data/library.json").map(path => new Request(scopedURL(path, scope), { cache: "reload" }));
        await cache.addAll(requests);
        const libURL = scopedURL("./data/library.json", scope);
        try {
          const lib = await fetch(new Request(libURL, { cache: "reload" }));
          if (lib.ok) await cache.put(libURL, lib);
        } catch { /* прежняя копия каталога остаётся */ }
      } catch {
        return cancelWith("failed", "Не удалось обновить оболочку — сброс отменён, прежний офлайн-кэш сохранён");
      }
      for (const name of await caches.keys()) if (name.startsWith("ear-shell-") && name !== SHELL_CACHE) await caches.delete(name);
      location.reload();
      return { status: "reloaded" };
    },
    get busy() { return Boolean(downloading); },
    subscribe(callback) { observers.add(callback); return () => observers.delete(callback); },
    async getStatus() {
      if (!supported) return { supported: false, cached: 0, expected: null, ready: false,
        message: "Офлайн-режим заработает после публикации на HTTPS GitHub Pages" };
      await ready;
      const expected = lastPlan || await plan();
      const data = await caches.open(DATA_CACHE);
      const shell = await caches.open(SHELL_CACHE);
      const missingData = [];
      const missingShell = [];
      for (const url of expected.urls) if (!(await data.match(url))?.ok) missingData.push(url);
      for (const path of SHELL_PATHS) if (!(await shell.match(scopedURL(path, scope)))?.ok) missingShell.push(path);
      let estimate = null; let persisted = null;
      try { estimate = await navigator.storage?.estimate?.(); } catch {}
      try { persisted = await navigator.storage?.persisted?.(); } catch {}
      const audio = [];
      const availableBooks = new Map(expected.books.map(book => [book.book_id, book]));
      let localBookError = "";
      try { for (const book of await app.storage.listLocalBooks()) availableBooks.set(book.book_id, book); }
      catch (error) { localBookError = error.message; }
      for (const book of availableBooks.values()) {
        let mode = "none";
        try { mode = await app.storage.audioStatus(book.book_id); } catch {}
        audio.push({ book_id: book.book_id, title: book.title, mode, textMode: book.source || "remote" });
      }
      const voices = globalThis.speechSynthesis?.getVoices?.() || [];
      const localEnGB = voices.some(voice => /^en[-_]GB$/i.test(voice.lang) && voice.localService === true);
      const controlling = navigator.serviceWorker.controller;
      const controlled = Boolean(controlling && new URL(controlling.scriptURL).href === scopedURL("./sw.js", scope));
      const filesReady = !missingData.length && !missingShell.length && !expected.errors.length && !localBookError && controlled;
      return {
        supported: true, cached: expected.urls.length - missingData.length, expected: expected.urls.length,
        shellCached: SHELL_PATHS.length - missingShell.length, shellExpected: SHELL_PATHS.length,
        missingData, missingShell, manifestErrors: expected.errors, filesReady,
        audio, localBookError, localEnGB, controlled, persisted, registrationError,
        usageBytes: estimate?.usage ?? null, quotaBytes: estimate?.quota ?? null,
        availableBytes: estimate?.quota != null ? Math.max(0, estimate.quota - (estimate.usage || 0)) : null,
        ready: filesReady && audio.every(book => book.mode === "opfs" && book.textMode !== "session-only") && localEnGB
      };
    },
    downloadAll(onProgress = () => {}) {
      ensureSupported();
      if (downloading) return downloading;
      controller = new AbortController();
      const signal = controller.signal;
      const progress = value => { try { onProgress(value); } catch {} };
      downloading = (async () => {
        try {
          try { await navigator.storage?.persist?.(); } catch {}
          progress({ phase: "discover", completed: 0, total: null, failed: 0 });
          const expected = await plan(signal);
          const data = await caches.open(DATA_CACHE);
          const errors = [];
          let completed = 0; let skipped = 0;
          const pending = [];
          for (const url of expected.urls) {
            if ((await data.match(url))?.ok) { completed++; skipped++; }
            else pending.push(url);
          }
          progress({ phase: "download", completed, total: expected.urls.length, failed: 0 });
          for (let offset = 0; offset < pending.length && !signal.aborted; offset += 6) {
            await Promise.all(pending.slice(offset, offset + 6).map(async url => {
              if (signal.aborted) return;
              try {
                const response = await fetchFile(url, signal);
                if (signal.aborted) return;
                await data.put(url, response);
                completed++;
              } catch (error) { if (!signal.aborted) errors.push({ path: url, message: error.message }); }
              progress({ phase: "download", completed, total: expected.urls.length, failed: errors.length });
            }));
          }
          const result = { completed, total: expected.urls.length, skipped, failed: errors.length,
            errors, manifestErrors: expected.errors, cancelled: signal.aborted };
          // Re-discover on next attempt if metadata was missing in this attempt.
          if (expected.errors.length) lastPlan = null;
          progress({ phase: signal.aborted ? "cancelled" : "done", ...result });
          return result;
        } finally { controller = null; downloading = null; publish(); }
      })();
      publish();
      return downloading;
    },
    cancelDownload() { controller?.abort(); },
    async clearDataCache() {
      ensureSupported();
      if (downloading) { controller.abort(); await downloading.catch(() => {}); }
      await Promise.all([caches.delete(DATA_CACHE), caches.delete(EXT_CACHE)]);
      publish();
    },
    async applyUpdate() {
      await ready;
      if (!registration?.waiting) { app.notify("Ожидающего обновления нет."); return; }
      if (!window.confirm("Обновить приложение? Воспроизведение остановится, страница перезагрузится. Завершите занятия и закройте другие вкладки этого приложения.")) return;
      if (downloading) { controller.abort(); await downloading.catch(() => {}); }
      app.srs?.stopAudio?.();
      globalThis.speechSynthesis?.cancel();
      app.audio.pause();
      const book = app.reader.book;
      if (book) {
        const time = app.audio.loaded ? app.audio.timeMs : app.reader.lastTime;
        await app.storage.saveProgress(book.book_id, { chapter_index: Math.max(0, app.reader.chapterAt(time)), current_time_ms: time });
      }
      const worker = registration.waiting;
      if (!worker) { app.notify("Версия уже обновилась в другой вкладке. Перезапустите приложение."); return; }
      updateRequested = true;
      try { worker.postMessage({ type: "SKIP_WAITING" }); }
      catch (error) { updateRequested = false; throw error; }
      updateTimer = setTimeout(() => {
        updateRequested = false;
        app.notify("Обновление не завершилось. Закройте другие вкладки и повторите.");
      }, 12000);
    }
  };
  return api;
}

const node = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
};

function mountOffline(app, api) {
  const host = document.querySelector("#settings-group-memory .settings-body") || document.querySelector("#bottom-sheet-settings .settings-grid") || document.getElementById("view-library");
  if (!host) return;
  const box = node("section", undefined, "offline-panel");
  box.append(node("h3", "Офлайн-пакет (Авиарежим)"));
  const status = node("p", "Проверяем офлайн-хранилище…", "srs-muted");
  const capacity = node("p", "", "srs-muted");
  const progress = node("progress"); progress.max = 1; progress.value = 0; progress.hidden = true;
  progress.setAttribute("aria-label", "Загрузка офлайн-пакета");
  const results = node("p", "", "offline-verdict"); results.setAttribute("aria-live", "polite");
  const errorList = node("ul", undefined, "offline-errors");
  const actions = node("div", undefined, "srs-actions");
  const action = (text, callback) => {
    const button = node("button", text); button.type = "button";
    button.addEventListener("click", () => Promise.resolve().then(callback).catch(error => { results.textContent = error.message; app.notify(error.message); }));
    return button;
  };
  let checking = false;
  async function refresh(verdict = false) {
    if (checking) return;
    checking = true;
    try {
      const current = await api.getStatus();
      if (!current.supported) { status.textContent = current.message; download.disabled = true; clear.disabled = true; return; }
      status.textContent = `Офлайн-данные: ${current.cached} / ${current.expected} файлов. Каркас: ${current.shellCached} / ${current.shellExpected}.`;
      capacity.textContent = current.quotaBytes == null ? "Квота хранилища не сообщена браузером." :
        `Занято: ${((current.usageBytes || 0) / 1048576).toFixed(1)} МБ; доступно по оценке: ${(current.availableBytes / 1048576).toFixed(1)} МБ. persist: ${current.persisted === true ? "да" : "не подтверждён"}.`;
      if (verdict) {
        if (current.ready) results.textContent = "Готово к авиарежиму: каркас, все главы и словари, OPFS-аудио всех книг и локальный en-GB доступны. Проверьте холодный запуск на этом устройстве.";
        else {
          const issues = [];
          if (!current.filesReady) issues.push("не весь пакет готов или страница ещё не управляется Service Worker");
          if (!current.localEnGB) issues.push("локальный en-GB не обнаружен: установите голос и повторите проверку");
          if (current.audio.some(book => book.mode !== "opfs")) issues.push("подключите аудио всех нужных книг в OPFS через Библиотеку");
          if (current.audio.some(book => book.textMode === "session-only")) issues.push("ZIP книги хранится только до закрытия страницы: импортируйте его на HTTPS для OPFS");
          if (current.localBookError) issues.push("Не удалось проверить локальные книги: " + current.localBookError);
          if (current.registrationError) issues.push(current.registrationError);
          results.textContent = (current.filesReady ? "Тексты и словари готовы. " : "Пока не готово. ") + issues.join("; ") + ".";
        }
        errorList.replaceChildren(...[
          ...current.manifestErrors.map(error => `${error.path}: ${error.message}`),
          ...current.missingShell.map(path => "Нет App Shell: " + path),
          ...current.missingData.slice(0, 8).map(path => "Нет файла: " + path)
        ].slice(0, 12).map(text => node("li", text)));
      }
    } finally { checking = false; }
  }
  const download = action("Скачать всё для офлайна", async () => {
    download.disabled = true; clear.disabled = true; cancel.hidden = false; progress.hidden = false; errorList.replaceChildren();
    try {
      const result = await api.downloadAll(info => {
        if (info.total) { progress.max = info.total; progress.value = info.completed; }
        results.textContent = info.phase === "discover" ? "Собираем список файлов из метаданных…" :
          `Скачано ${info.completed} / ${info.total} файлов. Ошибок: ${info.failed || 0}.`;
      });
      results.textContent = result.cancelled ? `Загрузка отменена. Сохранено ${result.completed} / ${result.total}; можно продолжить.` :
        `Сохранено ${result.completed} / ${result.total}. Не скачалось: ${result.failed}. Ошибок метаданных: ${result.manifestErrors.length}.`;
      errorList.replaceChildren(...[...result.errors, ...result.manifestErrors].slice(0, 12).map(error => node("li", `${error.path}: ${error.message}`)));
      await refresh();
    } finally { download.disabled = false; clear.disabled = false; cancel.hidden = true; }
  });
  const cancel = action("Отмена", () => api.cancelDownload()); cancel.hidden = true;
  const verify = action("Проверить готовность к авиарежиму", async () => {
    // Give Android a chance to publish installed synthesis voices.
    if (globalThis.speechSynthesis && !speechSynthesis.getVoices().length) await new Promise(resolve => setTimeout(resolve, 600));
    await refresh(true);
  });
  const clear = action("Очистить кэш офлайн-данных", async () => {
    if (!window.confirm("Удалить только кэш глав, словарей и обложек? Карточки SRS, настройки, прогресс и .m4b останутся.")) return;
    await api.clearDataCache(); results.textContent = "Кэш офлайн-данных очищен. SRS, прогресс и .m4b не удалены."; await refresh();
  });
  actions.append(download, cancel, verify, clear);
  box.append(status, capacity, progress, results, errorList, actions,
    node("p", "Системный en-GB устанавливается отдельно. Аудио подключается в Библиотеке. Скачивайте пакет с включённым экраном: приостановленную загрузку можно продолжить. Очистка данных сайта браузером удаляет и кэши, и локальные данные — храните JSON-бэкап.", "srs-muted"));
  host.append(box);
  const updateBanner = node("aside", undefined, "offline-update"); updateBanner.hidden = true;
  updateBanner.append(node("p", "Доступно обновление приложения"), action("Обновить", () => api.applyUpdate()));
  (document.getElementById("view-library") || host).append(updateBanner);
  api.subscribe(() => { updateBanner.hidden = !api.waiting; });
  api.ready.then(() => { updateBanner.hidden = !api.waiting; refresh().catch(error => { status.textContent = error.message; }); });
  document.getElementById("settings-open")?.addEventListener("click", () => refresh().catch(error => app.notify(error.message)));
}

export const APP_RELEASE = "3.2.2";
function mountShelfTools(app, api) {
  const lib = document.getElementById("view-library");
  if (!lib || document.getElementById("shelf-update-tools")) return;
  const row = node("div", undefined, "shelf-update-tools"); row.id = "shelf-update-tools";
  const check = node("button", "Проверить обновления", "shelf-tool-btn"); check.type = "button";
  const force = node("button", "Обновить принудительно (сброс оболочки)", "shelf-tool-btn shelf-tool-secondary"); force.type = "button";
  const confirmBox = node("div", undefined, "shelf-force-confirm"); confirmBox.hidden = true;
  confirmBox.append(node("p", "Сначала проверяется сеть; без неё ничего не удаляется. Затем оболочка пересобирается, удаляются только устаревшие кэши ear-shell-* и приложение перезагрузится. Словари (ear-data-*, ear-dict-ext-*), книги и .m4b (OPFS), прогресс, карточки SRS, закладки и ключи ИИ НЕ удаляются."));
  const yes = node("button", "Да, обновить", "shelf-tool-btn"); yes.type = "button";
  const no = node("button", "Отмена", "shelf-tool-btn shelf-tool-secondary"); no.type = "button";
  const bar = node("div", undefined, "shelf-force-actions"); bar.append(yes, no); confirmBox.append(bar);
  check.addEventListener("click", async () => {
    check.disabled = true;
    try {
      const r = await api.checkForUpdate();
      if (r.status === "update_ready") app.notify("Найдена новая версия. Нажмите «Обновить» в плашке, чтобы установить её.");
      else if (r.status === "latest") app.notify(`У вас последняя версия (${APP_RELEASE})`);
      else if (r.status === "offline") app.notify("Нет сети: проверить обновления можно только онлайн.");
      else if (r.status === "unsupported") app.notify("Обновления доступны после установки на HTTPS.");
      else app.notify("Не удалось проверить обновления: сервер не ответил или установка не завершилась. Попробуйте позже.");
    } catch (e) { app.notify(e.message); } finally { check.disabled = false; }
  });
  force.addEventListener("click", () => { confirmBox.hidden = !confirmBox.hidden; });
  no.addEventListener("click", () => { confirmBox.hidden = true; });
  yes.addEventListener("click", () => { yes.disabled = true; api.forceRefresh().then(r => { if (r?.cancelled) yes.disabled = false; }).catch(e => { yes.disabled = false; app.notify(e.message); }); });
  row.append(check, force, confirmBox);
  const h1 = lib.querySelector("h1");
  if (h1) h1.after(row); else lib.prepend(row);
}

export function installOffline(app) {
  if (app.offline) return app.offline;
  const api = createOfflineManager(app);
  app.offline = api;
  mountOffline(app, api);
  mountShelfTools(app, api);
  document.dispatchEvent(new CustomEvent("ear:offlineready", { detail: api }));
  return api;
}
function boot(app) { try { installOffline(app); } catch (error) { app.notify("Офлайн-модуль: " + error.message); } }
if (globalThis.window?.earApp) boot(window.earApp);
else if (globalThis.document) document.addEventListener("ear:ready", event => boot(event.detail || window.earApp), { once: true });




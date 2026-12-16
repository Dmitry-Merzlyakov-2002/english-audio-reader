import { ZipArchive } from "./zip.js";
import { storage, fetchJSON, resolvePath } from "./storage.js";
import { icon, setIcon, shouldShowAttachButton, audioBadgeText, extractDominantColors, applyAmbient, FALLBACK_AMBIENT } from "./icons.js";

const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

let offlineCache = { at: 0, value: null, task: null };
function offlineReadiness() {
  const now = Date.now();
  if (now - offlineCache.at < 60000 && offlineCache.at) return Promise.resolve(offlineCache.value);
  if (offlineCache.task) return offlineCache.task;
  const mgr = globalThis.window?.earApp?.offline;
  if (!mgr?.getStatus) return Promise.resolve(null);
  offlineCache.task = mgr.getStatus().then(s => (s?.supported === false ? null : Boolean(s?.filesReady))).catch(() => null)
    .then(v => { offlineCache = { at: Date.now(), value: v, task: null }; return v; });
  return offlineCache.task;
}

export class Library {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onOpen = callbacks.onOpen || (() => {});
    this.onAudioChanged = callbacks.onAudioChanged || (() => {});
    this.onBeforeAudioChange = callbacks.onBeforeAudioChange || (() => {});
    this.onBookRemoved = callbacks.onBookRemoved || (() => {});
    this.reloadBooks = new Set();
    this.remoteBooks = [];
    this.catalogWarning = "";
    this.importBusy = false;
    this.notify = callbacks.notify || (() => {});
    this.getLastBookId = callbacks.getLastBookId || (() => null);
    this.books = [];
    this.metaCache = new Map();
    this.busy = new Set();
    this.renderGeneration = 0;
    this.durationChecks = new Map();
  }

  async init() {
    this.mountImport();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch("./data/library.json", { signal: controller.signal });
      if (response.status !== 404 && !response.ok) throw new Error("HTTP " + response.status);
      const text = response.status === 404 ? "" : await response.text();
      const data = text.trim() ? JSON.parse(text) : { schema_version: "1.0", books: [] };
      if (data.schema_version !== "1.0" || !Array.isArray(data.books)) throw new Error("Неверный формат library.json");
      const ids = new Set();
      for (const book of data.books) {
        if (typeof book.book_id !== "string" || !book.book_id || ids.has(book.book_id)) throw new Error("Повторяющийся/пустой book_id.");
        resolvePath(book.meta_url); if (book.cover_url) resolvePath(book.cover_url);
        ids.add(book.book_id);
      }
      this.remoteBooks = data.books;
    } catch (error) {
      this.catalogWarning = "Сетевой каталог недоступен: " + error.message + ". Локальные книги можно добавлять и читать.";
    } finally { clearTimeout(timer); }
    await this.render();
  }

  mountImport() {
    if (this.importToolbar) return;
    const toolbar = element("div", undefined, "book-import-tools");
    const external = document.getElementById("library-add");
    const add = external || element("button", "+ Добавить книгу (.zip)");
    if (!external) { add.type = "button"; add.classList.add("cta"); }
    const input = element("input"); input.type = "file"; input.hidden = true;
    const progress = element("progress"); progress.max = 100; progress.value = 0; progress.hidden = true;
    progress.setAttribute("aria-label", "Импорт локальной книги");
    const status = element("p", "", "muted small"); status.hidden = true;
    const reload = element("button", "Перезапустить и открыть обновлённые книги"); reload.type = "button"; reload.hidden = true;
    reload.addEventListener("click", () => location.reload());
    this.openImportPicker = () => { if (!this.importBusy) input.click(); };
    if (external) external.addEventListener("click", () => this.openImportPicker());
    else add.addEventListener("click", () => input.click());
    input.addEventListener("change", async () => {
      const file = input.files?.[0]; input.value = "";
      if (!file || this.importBusy) return;
      this.importBusy = true; add.disabled = true; progress.hidden = false; status.hidden = false;
      const previousIds = new Set(this.books.map(book => book.book_id));
      try {
        // Only a same-id replacement needs to detach the current audio source.
        const previewZip = await ZipArchive.open(file);
        const previewMeta = await previewZip.json(previewZip.bookRoot() + "meta.json");
        if (typeof previewMeta.book_id === "string") await this.onBeforeAudioChange(previewMeta.book_id);
        const book = await storage.importBookZip(file, value => {
          progress.value = value; status.textContent = "Импорт книги: " + value + "%";
        });
        this.metaCache.delete(book.book_id);
        if (previousIds.has(book.book_id)) {
          this.reloadBooks.add(book.book_id); reload.hidden = false;
          await this.onBookRemoved(book.book_id);
        }
        await this.render();
        status.textContent = book.source === "opfs" ? "Книга сохранена приватно в OPFS." :
          "Сессия: книга доступна до закрытия страницы. Постоянное сохранение заработает на HTTPS GitHub Pages.";
        if (this.reloadBooks.has(book.book_id)) status.textContent += " Перезапустите страницу для сброса кэшей текста и контекстного словаря.";
        document.dispatchEvent(new CustomEvent("ear:localbookschange", { detail: { action: "import", book } }));
        this.notify(status.textContent);
      } catch (error) { status.textContent = error.message; this.notify(error.message); }
      finally { this.importBusy = false; add.disabled = false; progress.hidden = true; }
    });
    toolbar.append(...(external ? [] : [add]), input, progress, status, reload);
    this.container.before(toolbar); this.importToolbar = toolbar;
  }

  async mergedBooks() {
    const books = new Map(this.remoteBooks.map(book => [book.book_id, book]));
    for (const book of await storage.listLocalBooks()) books.set(book.book_id, book);
    this.books = [...books.values()];
  }

  find(bookId) {
    return this.books.find(book => book.book_id === bookId);
  }

  async meta(book) {
    if (!this.metaCache.has(book.book_id)) {
      const promise = fetchJSON(resolvePath(book.meta_url)).then(meta => {
        if (meta.schema_version !== "1.0" ||
            meta.book_id !== book.book_id ||
            !Array.isArray(meta.chapters) || !meta.chapters.length ||
            meta.total_chapters !== meta.chapters.length) {
          throw new Error("Некорректный meta.json книги.");
        }
        let previousEnd = -1;
        meta.chapters.forEach((chapter, index) => {
          if (chapter.chapter_index !== index ||
              !Number.isFinite(chapter.start_ms) ||
              !Number.isFinite(chapter.end_ms) ||
              chapter.end_ms <= chapter.start_ms ||
              chapter.start_ms < previousEnd ||
              typeof chapter.file !== "string") {
            throw new Error("Нарушен порядок или формат глав в meta.json.");
          }
          previousEnd = chapter.end_ms;
        });
        return meta;
      }).catch(error => {
        this.metaCache.delete(book.book_id);
        throw error;
      });
      this.metaCache.set(book.book_id, promise);
    }
    return this.metaCache.get(book.book_id);
  }

  async refresh() {
    return this.render();
  }

  async render() {
    const generation = ++this.renderGeneration;
    if (!this.container.childElementCount) {
      const sk = element("div", undefined, "library-skeleton"); sk.setAttribute("aria-hidden", "true");
      sk.append(element("div", undefined, "ear-skeleton ear-skeleton-card"), element("div", undefined, "ear-skeleton ear-skeleton-card"));
      this.container.replaceChildren(sk);
    }
    await this.mergedBooks();
    if (generation !== this.renderGeneration) return;
    const fragment = document.createDocumentFragment();
    if (this.catalogWarning) fragment.append(element("p", this.catalogWarning, "muted small"));
    if (!this.books.length) fragment.append(element("p", "Полка пока пуста. Добавьте первую книгу: .zip с текстом кнопкой «+», затем подключите .m4b с вашего устройства.", "empty-state"));

    const entries = [];
    for (const book of this.books) {
      const [progress, status] = await Promise.all([
        storage.getProgress(book.book_id),
        storage.audioStatus(book.book_id).catch(() => "none")
      ]);
      if (generation !== this.renderGeneration) return;
      entries.push({ book, progress, status });
    }
    const lastId = this.getLastBookId();
    const hero = entries.find(entry => entry.book.book_id === lastId) ||
      [...entries].filter(entry => entry.progress).sort((a, b) => (b.progress.updated_at || 0) - (a.progress.updated_at || 0))[0] || entries[0];
    const ordered = hero ? [hero, ...entries.filter(entry => entry !== hero)] : [];
    for (const entry of ordered) {
      const card = await this.buildCard(entry, entry === hero, generation);
      if (generation !== this.renderGeneration) return;
      fragment.append(card);
    }
    if (generation === this.renderGeneration) {
      this.container.replaceChildren(fragment);
    }
  }

  async buildCard({ book, progress, status }, isHero, generation) {
    const card = element("article", undefined, isHero ? "book-card hero" : "book-card");
    card.dataset.bookId = book.book_id;
    const summary = element("div", undefined, "book-summary");
    const cover = element("img", undefined, "book-cover");
    const coverUrl = await storage.getBookCoverUrl(book).catch(() => "");
    cover.src = coverUrl || "./icons/icon.svg";
    cover.alt = `Обложка: ${book.title}`;
    cover.loading = "lazy";
    cover.onerror = () => { cover.onerror = null; cover.src = "./icons/icon.svg"; };
    if (isHero) {
      applyAmbient(card, FALLBACK_AMBIENT);
      extractDominantColors(coverUrl).then(colors => { if (generation === this.renderGeneration) applyAmbient(card, colors); }).catch(() => {});
    }

    const info = element("div");
    if (isHero) info.append(element("p", "Продолжить", "hero-label"));
    info.append(element("h2", book.title), element("p", book.author), element("p", book.level, "muted"));
    const percent = Math.min(100, Math.max(0, (progress?.current_time_ms || 0) / (book.expected_duration_ms || 1) * 100));
    info.append(element("p", progress ? `${percent.toFixed(1)}% · глава ${progress.chapter_index + 1}` : "Чтение ещё не начато", "muted"));
    const badges = element("p");
    if (book.source) badges.append(element("span", book.source === "opfs" ? "В памяти (OPFS)" : "Сессия", "local-book-badge"));
    const badgeText = audioBadgeText(status);
    const statusText = element("span", badgeText || "Аудио не подключено", badgeText ? "audio-badge audio-status" : "audio-status muted small");
    badges.append(statusText);
    info.append(badges);
    const ready = element("p", undefined, "book-ready muted small");
    const textSrc = book.source === "opfs" ? "OPFS" : book.source ? "Сессия" : "Сеть";
    const audioSt = badgeText ? "Подключено" : "Нет .m4b";
    const offSpan = element("span", "Офлайн: проверяем…");
    ready.append(element("span", `Текст: ${textSrc}`), document.createTextNode(" · "), element("span", `Аудио: ${audioSt}`), document.createTextNode(" · "), offSpan);
    info.append(ready);
    offlineReadiness().then(v => { offSpan.textContent = v === null ? "Офлайн: —" : v ? "Офлайн: Готово" : "Офлайн: Нужен словарь"; });
    summary.append(cover, info);
    card.append(summary);
    if (isHero) {
      const bar = element("progress"); bar.max = 100; bar.value = percent; bar.setAttribute("aria-label", "Прогресс книги");
      card.append(bar);
    }

    const actions = element("div", undefined, "book-actions");
    const open = element("button", undefined, "cta");
    open.type = "button";
    open.append(icon("play", { size: 18 }), document.createTextNode(progress ? `Продолжить гл. ${progress.chapter_index + 1}` : "Читать и слушать"));
    const attach = element("button", "Подключить .m4b"); attach.type = "button";
    attach.hidden = !shouldShowAttachButton(status);
    for (const button of [open, attach]) button.disabled = this.busy.has(book.book_id);

    const fileInput = element("input"); fileInput.type = "file"; fileInput.hidden = true;
    const bar = element("progress"); bar.max = 100; bar.value = 0; bar.hidden = true;
    bar.setAttribute("aria-label", "Копирование аудио");

    const menu = element("details", undefined, "book-menu");
    const summaryButton = element("summary"); summaryButton.setAttribute("aria-label", "Действия с книгой");
    summaryButton.append(icon("more-vertical", { size: 20 }));
    const panel = element("div", undefined, "book-menu-panel");
    const menuButton = (text, iconName, callback, className) => {
      const button = element("button", undefined, className); button.type = "button";
      button.append(icon(iconName, { size: 18 }), document.createTextNode(" " + text));
      button.addEventListener("click", () => { menu.open = false; callback(); });
      button.disabled = this.busy.has(book.book_id);
      panel.append(button); return button;
    };
    const lock = disabled => { for (const control of [open, attach, ...panel.querySelectorAll("button")]) control.disabled = disabled; };

    open.addEventListener("click", () => {
      if (this.reloadBooks.has(book.book_id)) { this.notify("Перезапустите приложение, чтобы открыть обновлённую книгу без устаревших словарных кэшей."); return; }
      Promise.resolve(this.onOpen(book.book_id)).catch(error => this.notify(error.message));
    });
    attach.addEventListener("click", () => fileInput.click());
    if (status !== "none") menuButton("Заменить .m4b", "replace", () => fileInput.click());

    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      fileInput.value = "";
      if (!file || this.busy.has(book.book_id)) return;
      if (!/\.(?:m4b|m4a|mp4)$/i.test(file.name) && !file.type.startsWith("audio/")) {
        this.notify("Выберите аудиокнигу .m4b, .m4a или .mp4. Фильтр файлов намеренно не ограничен для Samsung."); return;
      }
      this.busy.add(book.book_id); lock(true); bar.hidden = false;
      try {
        const meta = await this.meta(book);
        /* v1.9: сначала проверяем новый файл во временном Object URL (checkDuration освобождает его в finally), старое аудио не трогаем. */
        statusText.textContent = "Проверка файла…";
        let check;
        try { check = await storage.checkDuration(file, meta.expected_duration_ms); }
        catch (error) {
          this.notify("Замена отменена: " + error.message + " Текущее аудио не изменено.");
          return;
        }
        if (check.warning) {
          const diff = (Math.abs(check.differenceMs) / 1000).toFixed(1);
          if (!window.confirm(`Длительность нового файла отличается от книги на ${diff} сек. Возможно, это другая запись. Всё равно заменить аудио?`)) {
            this.notify("Замена отменена. Текущее аудио не изменено.");
            return;
          }
        }
        await this.onBeforeAudioChange(book.book_id);
        const result = await storage.attachAudio(book.book_id, file, percentValue => {
          bar.value = percentValue; statusText.textContent = `Копирование: ${percentValue}%`;
        });
        this.durationChecks.set(book.book_id, check);
        this.notify(result.message);
        await this.onAudioChanged(book.book_id, result);
      } catch (error) {
        this.notify(error.message);
      } finally {
        this.busy.delete(book.book_id);
        await this.render().catch(error => this.notify(error.message));
      }
    });

    if (status !== "none") menuButton("Удалить только аудио", "trash", async () => {
      if (!window.confirm(`Удалить сохранённое аудио «${book.title}»? Текст и прогресс останутся.`)) return;
      this.busy.add(book.book_id); lock(true);
      try {
        await this.onBeforeAudioChange(book.book_id);
        await storage.deleteAudio(book.book_id);
        this.durationChecks.delete(book.book_id);
        await this.onAudioChanged(book.book_id, null);
        this.notify("Аудио удалено. Прогресс чтения сохранён.");
      } catch (error) {
        this.notify(error.message);
      } finally {
        this.busy.delete(book.book_id);
        await this.render().catch(error => this.notify(error.message));
      }
    });
    if (book.source) menuButton("Удалить книгу", "close", () => this.confirmDeleteBook(book), "danger");

    actions.append(open, attach, fileInput);
    if (panel.children.length) { menu.append(summaryButton, panel); actions.append(menu); }
    card.append(actions, bar);
    return card;
  }

  confirmDeleteBook(book) {
    const dialog = element("dialog", undefined, "bottom-sheet");
    dialog.id = "bottom-sheet-delete-book";
    const heading = element("div", undefined, "sheet-heading");
    const cancel = element("button", "Отмена"); cancel.type = "button";
    cancel.addEventListener("click", () => dialog.close());
    heading.append(element("h2", "Удаление книги"), cancel);
    const onlyAudio = element("button", "Удалить только .m4b"); onlyAudio.type = "button";
    const entire = element("button", "Удалить книгу целиком и .m4b"); entire.type = "button";
    const operate = async all => {
      onlyAudio.disabled = true; entire.disabled = true;
      try {
        await this.onBeforeAudioChange(book.book_id);
        if (all) {
          await storage.deleteLocalBook(book.book_id);
          this.metaCache.delete(book.book_id); this.reloadBooks.delete(book.book_id);
          await this.onBookRemoved(book.book_id);
        } else {
          await storage.deleteAudio(book.book_id);
          await this.onAudioChanged(book.book_id, null);
        }
        dialog.close(); await this.render();
        document.dispatchEvent(new CustomEvent("ear:localbookschange", { detail: { action: all ? "delete" : "audio-delete", bookId: book.book_id } }));
        this.notify("Удалено. Карточки SRS и прогресс сохранены.");
      } catch (error) { this.notify(error.message); }
      finally { onlyAudio.disabled = false; entire.disabled = false; }
    };
    onlyAudio.addEventListener("click", () => operate(false));
    entire.addEventListener("click", () => operate(true));
    dialog.append(heading, element("p", book.title), element("p", "Словарь SRS и прогресс сохранятся. Удаление книги целиком освободит текст, обложку, контекстный словарь и аудио."), onlyAudio, entire);
    dialog.addEventListener("close", () => { setTimeout(() => dialog.remove(), 0); }, { once: true });
    dialog.addEventListener("click", event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientY < rect.top || event.clientY > rect.bottom || event.clientX < rect.left || event.clientX > rect.right) dialog.close();
    });
    document.body.append(dialog); dialog.showModal();
  }
}




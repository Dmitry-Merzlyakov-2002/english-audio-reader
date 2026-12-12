import {
  storage,
  normalizeSettings,
  resolvePath
} from "./storage.js";
import { AudioEngine } from "./audio.js";
import { Library } from "./library.js";
import { Reader } from "./reader.js";


export class OverlayHistory {
  constructor({ win = window, getLayers, closeLayer }) {
    this.win = win; this.getLayers = getLayers; this.closeLayer = closeLayer;
    this.owner = "ear_" + Math.random().toString(36).slice(2);
    this.pendingBack = false; this.suppress = false;
    const state = { ...(win.history.state || {}) }; delete state.earOverlay; delete state.earOverlayOwner;
    win.history.replaceState(state, "");
    this.pop = event => {
      const manual = this.pendingBack; this.pendingBack = false;
      this.suppress = true;
      const target = event.state?.earOverlayOwner === this.owner ? event.state.earOverlay : null;
      if (!manual) {
        const layers = this.getLayers();
        const targetIndex = target ? layers.indexOf(target) : -1;
        for (let index = layers.length - 1; index > targetIndex; index--) this.closeLayer(layers[index]);
      }
      queueMicrotask(() => { this.suppress = false; this.sync(); });
    };
    win.addEventListener("popstate", this.pop);
  }
  sync() {
    if (this.suppress || this.pendingBack) return;
    const layers = this.getLayers(); const top = layers.at(-1);
    const state = this.win.history.state || {};
    const owned = state.earOverlayOwner === this.owner;
    if (top) {
      if (owned && state.earOverlay === top) return;
      const next = { ...state, earOverlay: top, earOverlayOwner: this.owner };
      if (owned && !layers.includes(state.earOverlay)) this.win.history.replaceState(next, "");
      else this.win.history.pushState(next, "");
    } else if (owned) {
      this.pendingBack = true; this.win.history.back();
    }
  }
  destroy() { this.win.removeEventListener("popstate", this.pop); }
}

export class ScreenAwake {
  constructor({ wanted, request }) { this.wanted = wanted; this.request = request; this.lock = null; this.pending = null; this.generation = 0; }
  async update() {
    if (!this.wanted()) {
      this.generation++;
      const lock = this.lock; this.lock = null;
      try { await lock?.release(); } catch {}
      return;
    }
    if (this.lock && !this.lock.released || this.pending) return;
    const generation = this.generation;
    const task = (async () => {
      try {
        const lock = await this.request();
        if (!lock) return;
        if (generation !== this.generation || !this.wanted()) { await lock.release(); return; }
        this.lock = lock;
        lock.addEventListener("release", () => { if (this.lock === lock) this.lock = null; }, { once: true });
      } catch { /* Wake Lock is optional and may be denied by Android. */ }
    })();
    this.pending = task;
    try { await task; }
    finally { this.pending = null; if (generation !== this.generation && this.wanted()) this.update(); }
  }
}

const $ = id => document.getElementById(id);
const emit = (name, detail) =>
  document.dispatchEvent(new CustomEvent(name, { detail }));

const make = (tag, text, className) => {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  if (className) result.className = className;
  return result;
};

const formatTime = milliseconds => {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
};

let toastTimer;
function notify(message) {
  $("toast").textContent = String(message);
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 6500);
}

function closeSheets() {
  document.querySelectorAll("dialog[open]").forEach(dialog => dialog.close());
}

function openSheet(id) {
  const dialog = $(id);
  if (!(dialog instanceof HTMLDialogElement)) return;
  if (dialog.open) return;
  closeSheets();
  dialog.showModal();
}

let lastSheetFocus = null;
function showWordSheet(content) {
  lastSheetFocus = document.activeElement;
  const dialog = $("bottom-sheet-word");
  const heading = make("div", undefined, "sheet-heading");
  const title = make("h2", "Слово");
  const close = make("button", "Закрыть");
  close.type = "button";
  close.addEventListener("click", () => dialog.close());
  heading.append(title, close);
  dialog.replaceChildren(heading, content);
  openSheet("bottom-sheet-word");
}

document.querySelectorAll("dialog").forEach(dialog => {
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientY < bounds.top || event.clientY > bounds.bottom ||
        event.clientX < bounds.left || event.clientX > bounds.right) {
      dialog.close();
    }
  });
});

$("bottom-sheet-word").addEventListener("close", () => {
  if (lastSheetFocus instanceof HTMLElement && lastSheetFocus.isConnected) {
    lastSheetFocus.focus({ preventScroll: true });
  }
});

document.querySelectorAll("[data-close-sheet]").forEach(button => {
  button.addEventListener("click", () => button.closest("dialog").close());
});

async function start() {
  await storage.ready();

  let settings = await storage.loadSettings();
  let view = "library";
  let currentBook = null;
  let currentMeta = null;
  let currentMode = "none";
  let textTimeMs = 0;
  let opening = false;
  let openGeneration = 0;
  let saveChain = Promise.resolve();
  let settingsChain = Promise.resolve();
  let lastSaveAt = 0;
  let lastUIAt = 0;
  let wordHandler = null;
  let srsCleanup = null;
  let nightTimer = null;
  let seeking = false;
  let pageInactive = false;

  const audio = new AudioEngine();
  const wake = new ScreenAwake({
    wanted: () => settings.keepScreenAwake && audio.playing && view === "reader" && $("night-peek").hidden && !document.hidden && !pageInactive,
    request: () => navigator.wakeLock?.request("screen")
  });
  const overlayHistory = new OverlayHistory({
    getLayers: () => [
      ...(!$("night-peek").hidden ? ["night-peek"] : []),
      ...[...document.querySelectorAll("dialog[open]")].map(dialog => dialog.id).filter(Boolean)
    ],
    closeLayer: id => { if (id === "night-peek") closeNight(); else $(id)?.close(); }
  });
  const overlayObserver = new MutationObserver(() => { overlayHistory.sync(); wake.update(); });
  overlayObserver.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open", "hidden"] });
  const comfortGrid = document.querySelector("#bottom-sheet-settings .settings-grid");
  const comfort = make("section", undefined, "comfort-settings");
  comfort.append(make("h3", "Комфорт Samsung / Android"));
  const comfortControls = [
    ["keepScreenAwake", "checkbox", "Не гасить экран при чтении с аудио"],
    ["smartResume", "checkbox", "Умное продолжение после долгой паузы"],
    ["bluetoothOffsetMs", "range", "Сдвиг подсветки (Bluetooth)"],
    ["oledDimmer", "range", "Ночной диммер OLED"]
  ];
  for (const [key, type, text] of comfortControls) {
    const label = make("label", undefined, type === "checkbox" ? "check" : "comfort-range");
    const input = make("input"); input.id = "setting-" + key; input.type = type;
    const caption = make("span", text); caption.id = "caption-" + key;
    if (type === "range") {
      input.min = key === "oledDimmer" ? "40" : "-300";
      input.max = key === "oledDimmer" ? "100" : "300";
      input.step = key === "oledDimmer" ? "5" : "25";
    }
    label.append(caption, input); comfort.append(label);
    input.addEventListener(type === "range" ? "input" : "change", () => {
      settings[key] = type === "checkbox" ? input.checked : Number(input.value);
      applySettings(); persistSettings();
    });
  }
  comfort.append(make("p", "Если текст бежит чуть раньше звука в наушниках — сдвиньте в минус (−150…−200 мс). Ночное подглядывание всегда отпускает экран, независимо от Wake Lock.", "muted small"));
  comfortGrid.append(comfort);

  const activeTime = () => audio.loaded ? audio.timeMs : textTimeMs;

  function indexAt(timeMs) {
    const chapters = currentMeta?.chapters;
    if (!chapters?.length) return 0;
    let left = 0;
    let right = chapters.length;
    while (left < right) {
      const middle = (left + right) >>> 1;
      if (chapters[middle].start_ms <= timeMs) left = middle + 1;
      else right = middle;
    }
    return Math.max(0, Math.min(chapters.length - 1, left - 1));
  }

  function saveProgress() {
    if (!currentBook || opening) return saveChain;
    const bookId = currentBook.book_id;
    const timeMs = activeTime();
    const position = {
      chapter_index: indexAt(timeMs),
      current_time_ms: timeMs
    };
    saveChain = saveChain
      .catch(() => {})
      .then(async () => {
        const record = await storage.saveProgress(bookId, position);
        emit("ear:progress", {
          bookId,
          chapter_index: record.chapter_index,
          current_time_ms: record.current_time_ms,
          updated_at: record.updated_at
        });
      })
      .catch(error => notify("Не удалось сохранить позицию: " + error.message));
    lastSaveAt = Date.now();
    return saveChain;
  }

  function persistSettings() {
    const snapshot = { ...settings };
    settingsChain = settingsChain.catch(() => {})
      .then(() => storage.saveSettings(snapshot))
      .catch(error => notify("Не удалось сохранить настройки: " + error.message));
    return settingsChain;
  }

  function updatePlayerVisibility() {
    $("player").hidden = view !== "reader" && !audio.playing;
    $("player").classList.toggle("mini", view !== "reader");
  }

  function navigate(nextView) {
    if (!["library", "reader", "srs"].includes(nextView)) return;
    view = nextView;
    for (const name of ["library", "reader", "srs"]) {
      $("view-" + name).hidden = name !== view;
    }
    document.querySelectorAll("[data-view]").forEach(button => {
      if (button.dataset.view === view) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    updatePlayerVisibility();
    wake.update();
    if (view === "reader") {
      requestAnimationFrame(() => reader.sync(activeTime()));
    }
    if (view === "library") {
      library.refresh().catch(error => notify(error.message));
    }
    emit("ear:navigate", { view });
  }

  function defaultWordPreview(payload) {
    const box = make("div");
    box.append(make("h3", payload.wordText, "word-preview-title"));

    if (payload.replacementMatch) {
      box.append(make(
        "p",
        `В оригинале у Османа: ${payload.replacementMatch.from}`,
        "word-original"
      ));
      box.append(make(
        "p",
        `В адаптации: ${payload.replacementMatch.to}`,
        "muted small"
      ));
    }

    const seek = make("button", "Перейти сюда в аудио");
    seek.type = "button";
    seek.addEventListener("click", () => {
      if (!audio.loaded) {
        notify("Подключите аудио в библиотеке.");
        return;
      }
      audio.seekMs(payload.chunk.words[payload.wordIndex][1]);
      closeSheets();
    });

    const translate = make("button", "Показать перевод этой фразы");
    translate.type = "button";
    const translation = make("div", payload.chunk.ru || "Перевод отсутствует.",
      "inline-translation");
    translation.lang = "ru";
    translation.hidden = true;
    translate.addEventListener("click", () => {
      translation.hidden = !translation.hidden;
      translate.textContent = translation.hidden
        ? "Показать перевод этой фразы" : "Скрыть перевод этой фразы";
    });

    const buttons = make("div", undefined, "button-row");
    buttons.append(seek, translate);
    box.append(
      buttons,
      translation,
      make("p", "Полный двойной словарь подключим в Блоке 4.", "muted small")
    );
    showWordSheet(box);
  }

  const reader = new Reader({
    container: $("reader-content"),
    scrollContainer: $("reader-scroll"),
    returnButton: $("return-current"),
    audio,
    settings,
    notify,
    onWordTap: payload => (wordHandler || defaultWordPreview)(payload),
    onChapterChange: chapter => {
      audio.setChapter(currentMeta.chapters[chapter.chapter_index]);
      $("chapter-title").textContent = chapter.m4b_title;
      $("night-chapter").textContent = chapter.m4b_title;
      updateTOCSelection(chapter.chapter_index);
      if (!opening) saveProgress();
      updateUI(true);
    }
  });

  async function beforeAudioChange(bookId) {
    if (currentBook?.book_id !== bookId) return;
    await saveProgress();
    textTimeMs = activeTime();
    audio.unload();
    currentMode = "none";
    updateUI(true);
  }

  async function afterAudioChange(bookId, result) {
    if (currentBook?.book_id !== bookId) return;
    if (!result) {
      currentMode = "none";
      updateUI(true);
      return;
    }
    await audio.load(result.file);
    audio.setRate(settings.rate);
    audio.seekMs(textTimeMs, { manual: false });
    audio.armSmartResume(textTimeMs > 0);
    currentMode = result.mode;
    reader.sync(textTimeMs);
    updateUI(true);
  }

  const library = new Library($("library-list"), {
    onOpen: openBook,
    onBeforeAudioChange: beforeAudioChange,
    onAudioChanged: afterAudioChange,
    onBookRemoved: async bookId => {
      if (currentBook?.book_id !== bookId) return;
      await saveProgress(); audio.unload(); reader.clearBook();
      currentBook = null; currentMeta = null; textTimeMs = 0; currentMode = "none";
      $("chapter-title").textContent = "Ночной аудиоридер";
      $("toc-list").replaceChildren(make("p", "Сначала откройте книгу."));
      if (settings.lastBookId === bookId) { settings.lastBookId = null; persistSettings(); }
      updateUI(true); wake.update();
    },
    notify
  });

  function applySettings() {
    settings = normalizeSettings(settings);
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.dataset.speakers = String(settings.speakers);
    root.dataset.simplified = String(settings.simplified);
    root.style.setProperty("--font-size", settings.fontSize + "px");
    root.style.setProperty("--line-height", String(settings.lineHeight));
    const themeColors = {
      oled: "#000000",
      sepia: "#e8dcc5",
      light: "#f2f0e9"
    };
    document.querySelector('meta[name="theme-color"]')
      .setAttribute("content", themeColors[settings.theme]);

    $("setting-theme").value = settings.theme;
    $("setting-font").value = settings.fontSize;
    $("font-value").textContent = settings.fontSize + " px";
    $("setting-line").value = settings.lineHeight;
    $("line-value").textContent = settings.lineHeight.toFixed(2);
    $("setting-karaoke").checked = settings.karaoke;
    $("setting-speakers").checked = settings.speakers;
    $("setting-simplified").checked = settings.simplified;
    $("setting-rate").value = settings.rate.toFixed(2);
    $("rate-indicator").textContent = settings.rate.toFixed(2) + "×";
    audio.setRate(settings.rate);
    audio.smartResume = settings.smartResume;
    document.documentElement.style.setProperty("--oled-dim-opacity", String(1 - settings.oledDimmer / 100));
    document.documentElement.style.setProperty("--oled-brightness", String(settings.oledDimmer / 100));
    for (const [key, type] of comfortControls) {
      const input = $("setting-" + key);
      if (type === "checkbox") input.checked = settings[key]; else input.value = settings[key];
    }
    $("caption-bluetoothOffsetMs").textContent = "Сдвиг подсветки (Bluetooth): " + settings.bluetoothOffsetMs + " мс";
    $("caption-oledDimmer").textContent = "Ночной диммер OLED: " + settings.oledDimmer + "%";
    wake.update();
    reader.updateSettings(settings);
    emit("ear:settingschange", { ...settings });
  }

  function buildTOC() {
    const fragment = document.createDocumentFragment();
    for (const chapter of currentMeta.chapters) {
      const button = make("button", undefined, "toc-item");
      button.append(make("span", `${chapter.chapter_index + 1}. ${chapter.m4b_title}`, "toc-title"),
        make("span", formatTime(chapter.duration_ms ?? chapter.end_ms - chapter.start_ms), "toc-duration"),
        make("span", "", "toc-done"));
      button.type = "button";
      button.dataset.chapterIndex = String(chapter.chapter_index);
      button.addEventListener("click", () => {
        closeSheets();
        goChapter(chapter.chapter_index).catch(error => notify(error.message));
      });
      fragment.append(button);
    }
    $("toc-list").replaceChildren(fragment);
    updateTOCSelection(indexAt(activeTime()));
  }

  function updateTOCSelection(index) {
    $("toc-list").querySelectorAll("[data-chapter-index]").forEach(button => {
      const current = Number(button.dataset.chapterIndex) === index;
      button.classList.toggle("current", current);
      const done = Number(button.dataset.chapterIndex) < index;
      button.querySelector(".toc-done").textContent = done ? "✓" : "";
      button.querySelector(".toc-done").setAttribute("aria-label", done ? "Пройдено" : "");
      if (current) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    });
  }

  async function goChapter(index) {
    const chapter = currentMeta?.chapters[index];
    if (!chapter || opening) return;
    saveProgress();
    textTimeMs = chapter.start_ms;
    reader.lastTime = textTimeMs;
    if (audio.loaded) audio.seekMs(textTimeMs);
    await reader.showChapter(index);
    reader.returnToCurrent();
    navigate("reader");
    saveProgress();
    updateUI(true);
  }

  async function openBook(bookId) {
    const book = library.find(bookId);
    if (!book) throw new Error("Книга не найдена.");
    const generation = ++openGeneration;
    await saveProgress();
    if (generation !== openGeneration) return;

    opening = true;
    audio.pause();
    try {
      const [meta, progress, source] = await Promise.all([
        library.meta(book),
        storage.getProgress(bookId),
        storage.getAudio(bookId)
      ]);
      if (generation !== openGeneration) return;

      audio.unload();
      currentBook = book;
      currentMeta = meta;
      currentMode = source?.mode || "none";
      const endMs = meta.chapters[meta.chapters.length - 1].end_ms;
      const saved = Number(progress?.current_time_ms);
      textTimeMs = Number.isFinite(saved)
        ? Math.max(meta.chapters[0].start_ms, Math.min(saved, endMs - 1))
        : meta.chapters[0].start_ms;

      const coverUrl = await storage.getBookCoverUrl(book).catch(() => "");
      if (generation !== openGeneration) return;
      audio.setBook(book, coverUrl || "./icons/icon.svg");
      audio.setChapter(meta.chapters[indexAt(textTimeMs)]);
      reader.setBook(book, meta, resolvePath(book.meta_url));
      reader.lastTime = textTimeMs;

      buildTOC();
      await reader.showChapter(indexAt(textTimeMs));
      if (generation !== openGeneration) return;

      if (source) {
        try {
          await audio.load(source.file);
          if (generation !== openGeneration) return;
          audio.setRate(settings.rate);
          audio.seekMs(textTimeMs, { manual: false });
          audio.armSmartResume(Boolean(progress && textTimeMs > 0));
        } catch (error) {
          if (error.name === "AbortError") return;
          audio.unload();
          notify(error.message + " Текст книги остаётся доступен.");
        }
      } else {
        notify("Текст открыт. Для прослушивания подключите аудио в библиотеке.");
      }

      settings.lastBookId = bookId;
      persistSettings();
      $("resume-box").hidden = true;
      navigate("reader");
      reader.sync(textTimeMs);
      emit("ear:bookchange", { book, meta });

      if (source && !library.durationChecks.has(bookId)) {
        storage.checkDuration(source.file, meta.expected_duration_ms)
          .then(check => {
            library.durationChecks.set(bookId, check);
            if (check.warning && currentBook?.book_id === bookId) {
              notify(
                "Возможно, подключён другой файл: расхождение длительности " +
                `${(Math.abs(check.differenceMs) / 1000).toFixed(1)} сек.`
              );
            }
          })
          .catch(error => {
            library.durationChecks.set(bookId, { error: error.message });
          });
      }
    } finally {
      if (generation === openGeneration) {
        opening = false;
        updateUI(true);
      }
    }
  }

  function sleepLabel() {
    if (audio.sleep.mode === "off") return "Сон: выкл.";
    if (audio.sleep.mode === "chapter") return "До конца главы";
    const remaining = Math.max(0, audio.sleep.deadlineMs - Date.now());
    return "Сон: " + formatTime(remaining);
  }

  function updateUI(force = false) {
    const now = performance.now();
    if (!force && now - lastUIAt < 200) return;
    lastUIAt = now;

    const timeMs = activeTime();
    const descriptor = currentMeta?.chapters[indexAt(timeMs)];
    const active = reader.getActive();
    const duration = descriptor ? descriptor.end_ms - descriptor.start_ms : 0;
    const relative = descriptor
      ? Math.min(duration, Math.max(0, timeMs - descriptor.start_ms)) : 0;

    $("player-chapter").textContent = descriptor?.m4b_title ||
      (currentBook ? "Аудио не подключено" : "Выберите книгу");
    $("player-time").textContent =
      `${formatTime(relative)} / ${formatTime(duration)}`;
    if (!seeking) {
      $("chapter-seek").value = duration
        ? String(Math.round(relative / duration * 1000)) : "0";
    }
    $("chapter-seek").disabled = !audio.loaded;

    document.querySelectorAll('[data-action="play"]').forEach(button => {
      button.textContent = audio.playing ? "Ⅱ" : "▶";
      button.setAttribute("aria-label", audio.playing ? "Пауза" : "Воспроизвести");
    });

    $("sleep-indicator").textContent = sleepLabel();
    $("night-clock").textContent = new Date().toLocaleTimeString("ru-RU", {
      hour: "2-digit",
      minute: "2-digit"
    });
    $("night-chapter").textContent = descriptor?.m4b_title || "Книга не открыта";
    const phrase = active.chunk?.text || "Сейчас нет активной фразы.";
    if ($("night-phrase").textContent !== phrase) {
      $("night-phrase").textContent = phrase;
    }
    updatePlayerVisibility();
  }

  async function diagnostics() {
    const state = await storage.diagnostics();
    const active = reader.getActive();
    const check = currentBook
      ? library.durationChecks.get(currentBook.book_id) : null;
    const diagnostic = {
      ...state,
      audioMode: currentMode,
      audioLoaded: audio.loaded,
      bookId: currentBook?.book_id || null,
      chapterIndex: currentMeta ? indexAt(activeTime()) : null,
      chapterId: active.chapter?.chapter_id || null,
      chunkId: active.chunk?.id || null,
      wordIndex: active.wordIndex,
      currentTimeMs: Math.round(activeTime()),
      browserDurationMs: Number.isFinite(audio.el.duration)
        ? Math.round(audio.el.duration * 1000) : null,
      expectedDurationMs: currentMeta?.expected_duration_ms || null,
      durationCheck: check || "Проверка ещё не выполнена",
      sleep: { ...audio.sleep }
    };
    $("diagnostics").textContent = JSON.stringify(diagnostic, null, 2);
  }

  function hideNightText() {
    clearTimeout(nightTimer);
    $("night-peek").classList.remove("revealed");
    $("night-reveal").textContent = "Подглядеть текст";
    $("night-reveal").setAttribute("aria-pressed", "false");
  }

  function closeNight() {
    hideNightText();
    $("night-peek").hidden = true;
    $("app").inert = false;
    $("night-open").focus({ preventScroll: true });
  }

  $("night-open").addEventListener("click", () => {
    if (!currentBook) {
      notify("Сначала откройте книгу.");
      return;
    }
    closeSheets();
    hideNightText();
    $("night-peek").hidden = false;
    $("app").inert = true;
    updateUI(true);
    $("night-reveal").focus({ preventScroll: true });
  });

  $("night-close").addEventListener("click", closeNight);
  $("night-reveal").addEventListener("click", () => {
    if ($("night-peek").classList.contains("revealed")) {
      hideNightText();
      return;
    }
    $("night-peek").classList.add("revealed");
    $("night-reveal").textContent = "Снова затемнить";
    $("night-reveal").setAttribute("aria-pressed", "true");
    nightTimer = setTimeout(hideNightText, 10000);
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !$("night-peek").hidden) closeNight();
  });

  document.querySelectorAll("[data-view]").forEach(button => {
    button.addEventListener("click", () => navigate(button.dataset.view));
  });

  $("toc-open").addEventListener("click", () => {
    openSheet("bottom-sheet-toc");
    requestAnimationFrame(() => {
      $("toc-list").querySelector(".current")
        ?.scrollIntoView({ block: "nearest" });
    });
  });

  const showSettings = () => {
    openSheet("bottom-sheet-settings");
    diagnostics().catch(error => {
      $("diagnostics").textContent = error.message;
    });
  };

  $("settings-open").addEventListener("click", showSettings);
  $("rate-indicator").addEventListener("click", showSettings);
  $("sleep-indicator").addEventListener("click", showSettings);

  const controls = [
    ["setting-theme", "theme", element => element.value],
    ["setting-font", "fontSize", element => Number(element.value)],
    ["setting-line", "lineHeight", element => Number(element.value)],
    ["setting-karaoke", "karaoke", element => element.checked],
    ["setting-speakers", "speakers", element => element.checked],
    ["setting-simplified", "simplified", element => element.checked],
    ["setting-rate", "rate", element => Number(element.value)]
  ];

  controls.forEach(([id, key, read]) => {
    const element = $(id);
    const eventName = element.type === "range" ? "input" : "change";
    element.addEventListener(eventName, () => {
      settings[key] = read(element);
      applySettings();
      persistSettings();
    });
  });

  $("setting-sleep").addEventListener("change", () => {
    if ($("setting-sleep").value === "chapter" && !audio.chapter) {
      notify("Сначала откройте главу.");
      $("setting-sleep").value = "off";
      return;
    }
    audio.setSleep($("setting-sleep").value);
  });

  audio.addEventListener("sleepchange", () => {
    $("setting-sleep").value = String(audio.sleep.mode);
    updateUI(true);
  });

  document.querySelectorAll("[data-action]").forEach(button => {
    button.addEventListener("click", async () => {
      try {
        if (!audio.loaded) {
          notify("Подключите аудиофайл на вкладке «Библиотека».");
          return;
        }
        switch (button.dataset.action) {
          case "play":
            await audio.toggle({ smart: true });
            break;
          case "back":
            audio.jumpRelativeSec(-5);
            break;
          case "forward":
            audio.jumpRelativeSec(5);
            break;
          case "repeat":
            audio.repeatCurrentChunk();
            break;
        }
      } catch (error) {
        notify(error.message);
      }
      updateUI(true);
    });
  });

  $("chapter-seek").addEventListener("input", () => {
    seeking = true;
  });
  $("chapter-seek").addEventListener("change", () => {
    const descriptor = currentMeta?.chapters[indexAt(activeTime())];
    seeking = false;
    if (!descriptor || !audio.loaded) return;
    const duration = descriptor.end_ms - descriptor.start_ms;
    const target = descriptor.start_ms +
      Number($("chapter-seek").value) / 1000 * duration;
    audio.seekMs(target);
    saveProgress();
  });
  $("chapter-seek").addEventListener("pointercancel", () => {
    seeking = false;
  });

  audio.addEventListener("tick", event => {
    if (opening || !currentBook || !audio.loaded) return;
    textTimeMs = event.detail.timeMs;
    reader.sync(textTimeMs);

    if (audio.playing && Date.now() - lastSaveAt >= 3000) saveProgress();
    updateUI();
  });

  audio.beforeSmartPlay = timeMs => reader.getSmartResumePoint(timeMs);
  audio.onSmartNotice = message => { if (message) notify(message); };

  audio.addEventListener("state", () => {
    wake.update();
    if (!audio.playing) saveProgress();
    updateUI(true);
  });

  audio.addEventListener("error", event => notify(event.detail.message));

  audio.setNavigation(
    () => goChapter(Math.max(0, indexAt(activeTime()) - 1)),
    () => goChapter(Math.min(
      (currentMeta?.chapters.length || 1) - 1,
      indexAt(activeTime()) + 1
    ))
  );

  document.addEventListener("visibilitychange", () => {
    saveProgress();
    wake.update();
    if (!document.hidden) updateUI(true);
  });

  window.addEventListener("pagehide", () => {
    saveProgress();
    pageInactive = true; wake.update();
  });

  window.addEventListener("pageshow", async event => {
    pageInactive = false; wake.update();
    if (!event.persisted) return;
    library.refresh().catch(error => notify(error.message));
    const book = currentBook;
    if (book) {
      const cover = await storage.getBookCoverUrl(book).catch(() => "");
      if (currentBook === book) audio.setBook(book, cover || "./icons/icon.svg");
    }
  });

  $("diagnostics-refresh").addEventListener("click", () => {
    diagnostics().catch(error => notify(error.message));
  });

  $("diagnostics-details").addEventListener("toggle", () => {
    if ($("diagnostics-details").open) {
      diagnostics().catch(error => notify(error.message));
    }
  });

  $("export-data").addEventListener("click", async () => {
    try {
      await saveProgress();
      await settingsChain;
      const data = await storage.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)],
        { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = make("a");
      anchor.href = url;
      anchor.download = "ear-reader-backup.json";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (error) {
      notify(error.message);
    }
  });

  $("import-data").addEventListener("click", () => $("import-file").click());

  $("import-file").addEventListener("change", async () => {
    const file = $("import-file").files?.[0];
    $("import-file").value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      notify("Файл экспорта слишком большой: максимум 5 МиБ.");
      return;
    }
    try {
      if (!window.confirm(
        "Импортировать настройки и прогресс? Совпадающие записи будут заменены."
      )) return;
      await saveProgress();
      await settingsChain;
      audio.pause();
      await saveChain;
      const data = JSON.parse(await file.text());
      await storage.importData(data);
      location.reload();
    } catch (error) {
      notify("Не удалось импортировать: " + error.message);
    }
  });

  $("resume-button").addEventListener("click", () => {
    if (settings.lastBookId) {
      openBook(settings.lastBookId).catch(error => notify(error.message));
    }
  });

  const api = {
    version: "3.0",
    storage,
    audio,
    reader,
    library,
    openBook,
    navigate,
    openSheet,
    closeSheets,
    showWordSheet,
    notify,
    registerWordHandler(callback) {
      if (typeof callback !== "function") {
        throw new TypeError("Обработчик слова должен быть функцией.");
      }
      wordHandler = callback;
      return () => {
        if (wordHandler === callback) wordHandler = null;
      };
    },
    registerSRS(mountCallback) {
      if (typeof mountCallback !== "function") {
        throw new TypeError("Модуль SRS должен передать функцию.");
      }
      if (typeof srsCleanup === "function") srsCleanup();
      $("srs-content").replaceChildren();
      const cleanup = mountCallback($("srs-content"), api);
      srsCleanup = typeof cleanup === "function" ? cleanup : null;
    }
  };

  applySettings();
  updateUI(true);

  try {
    await library.init();
  } catch (error) {
    const box = make("div", undefined, "empty-state");
    const retry = make("button", "Повторить загрузку библиотеки");
    retry.type = "button";
    retry.addEventListener("click", () => location.reload());
    box.append(make("p", error.message), retry);
    $("library-list").replaceChildren(box);
    notify("Проверьте расположение public/data/library.json и подключение.");
  }

  if (settings.lastBookId && library.find(settings.lastBookId)) {
    const progress = await storage.getProgress(settings.lastBookId);
    if (progress) {
      const book = library.find(settings.lastBookId);
      $("resume-button").textContent =
        `Продолжить: ${book.title} · глава ${progress.chapter_index + 1}`;
      $("resume-box").hidden = false;
    }
  }

  window.earApp = api;
  emit("ear:ready", api);
}

start().catch(error => {
  console.error(error);
  notify("Ошибка запуска: " + error.message);
});

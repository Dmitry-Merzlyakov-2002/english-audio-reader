import {
  storage,
  normalizeSettings,
  resolvePath
} from "./storage.js";
import { AudioEngine } from "./audio.js";
import { Library } from "./library.js";
import { Reader } from "./reader.js";
import {
  THEMES, FONT_STYLES, FONT_FAMILIES, APP_ICONS, fontPicker, icon, setIcon, mountStaticIcons, mountDecor, installEmojiIcons,
  miniPlayerVisible, extractDominantColors, applyAmbient, streakFromHistory, FALLBACK_AMBIENT
} from "./icons.js";

/* v1.6: 9 шрифтов, сетка 3×3. Новые id дублируются в localStorage, если normalizeSettings (storage.js) их не знает. */
const EXT_FONT_LS = "ear_font_ext_v1";
const EXT_FONT_IDS = new Set(["eb-garamond", "pt-serif", "source-serif", "fira-code"]);
const FONT_GRID_COLUMNS = "repeat(3, minmax(0, 1fr))";
const readExtFont = () => { try { const v = localStorage.getItem(EXT_FONT_LS); return EXT_FONT_IDS.has(v) ? v : null; } catch { return null; } };
/* v1.9: шрифт хранится в settings/app (storage.js знает все 9 id); старый ключ только читается один раз и удаляется. */
const writeExtFont = () => { try { localStorage.removeItem(EXT_FONT_LS); } catch { /* хранилище недоступно */ } };
const fontGrid = (picker) => { picker.style.gridTemplateColumns = FONT_GRID_COLUMNS; return picker; };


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

/* TOAST-BEGIN */
const TOAST_MS = 2100, TOAST_LONG_MS = 3400, TOAST_LONG_LEN = 75;
const TOAST_WARN = /(ошибк|не удал|не получил|нельзя|недоступ|не найден|не поддерж|отсутств|проверьте|не удаётся|не может)/i;
function toastDuration(message, options = {}) {
  if (Number.isFinite(options?.duration) && options.duration > 0) return options.duration;
  const text = String(message ?? "");
  if (options?.type === "error" || options?.type === "warn" || TOAST_WARN.test(text) || text.length > TOAST_LONG_LEN) return TOAST_LONG_MS;
  return TOAST_MS;
}
function createToastController(el, { setTimeoutFn = setTimeout, clearTimeoutFn = clearTimeout } = {}) {
  let timer = 0, token = 0, drag = null, leaving = 0, duration = TOAST_MS;
  const reset = () => { el.style.setProperty("--toast-dx", "0px"); el.style.setProperty("--toast-dy", "0px"); el.style.opacity = ""; el.classList.remove("toast-leaving", "toast-dragging"); };
  const arm = ms => { clearTimeoutFn(timer); timer = setTimeoutFn(() => ctl.dismiss(), ms); };
  const ctl = {
    get timer() { return timer; }, get duration() { return duration; }, get dragging() { return Boolean(drag); },
    show(message, options = {}) {
      clearTimeoutFn(timer); clearTimeoutFn(leaving); token++; drag = null; reset();
      duration = toastDuration(message, options);
      el.textContent = String(message ?? "");
      el.dataset.kind = duration === TOAST_LONG_MS ? "long" : "short";
      el.hidden = false; arm(duration);
    },
    dismiss(dx = 0, dy = -28) {
      clearTimeoutFn(timer); timer = 0; drag = null;
      if (el.hidden) return;
      const mine = ++token;
      el.classList.remove("toast-dragging"); el.classList.add("toast-leaving");
      el.style.setProperty("--toast-dx", dx + "px"); el.style.setProperty("--toast-dy", dy + "px"); el.style.opacity = "0";
      leaving = setTimeoutFn(() => { if (mine === token) { el.hidden = true; reset(); } }, 160);
    },
    down(x, y) { if (el.hidden) return; clearTimeoutFn(timer); drag = { x, y, dx: 0, dy: 0 }; el.classList.add("toast-dragging"); },
    move(x, y) {
      if (!drag) return;
      drag.dx = x - drag.x; drag.dy = Math.min(0, y - drag.y);
      el.style.setProperty("--toast-dx", drag.dx + "px"); el.style.setProperty("--toast-dy", drag.dy + "px");
      el.style.opacity = String(Math.max(0.15, 1 - Math.max(Math.abs(drag.dx) / 160, Math.abs(drag.dy) / 90)));
    },
    up() {
      if (!drag) return "none";
      const { dx, dy } = drag; drag = null;
      if (dy < -24 || Math.abs(dx) > 40) { ctl.dismiss(dx > 40 ? 240 : dx < -40 ? -240 : 0, dy < -24 ? -60 : 0); return "swipe"; }
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) { ctl.dismiss(); return "tap"; }
      reset(); arm(Math.min(duration, 1400)); return "snap";
    },
    cancel() { if (!drag) return; drag = null; reset(); arm(Math.min(duration, 1400)); }
  };
  return ctl;
}
function bindToastGestures(el, ctl) {
  el.addEventListener("pointerdown", event => { if (event.button > 0) return; try { el.setPointerCapture(event.pointerId); } catch { /* не критично */ } ctl.down(event.clientX, event.clientY); });
  el.addEventListener("pointermove", event => ctl.move(event.clientX, event.clientY));
  el.addEventListener("pointerup", () => ctl.up());
  el.addEventListener("pointercancel", () => ctl.cancel());
}
/* TOAST-END */
let toastController = null;
/* v1.9: <dialog> в top-layer перекрывает #toast — при открытой шторке показываем баннер внутри неё. */
function dialogBanner(message, options = {}) {
  const open = [...document.querySelectorAll("dialog[open]")].pop();
  if (!open) return false;
  let banner = open.querySelector(":scope > .sheet-banner");
  if (!banner) {
    banner = document.createElement("div"); banner.className = "sheet-banner"; banner.setAttribute("role", "status");
    banner.addEventListener("click", () => { banner.hidden = true; });
    open.prepend(banner);
  }
  banner.textContent = String(message ?? ""); banner.hidden = false;
  clearTimeout(banner._ear); banner._ear = setTimeout(() => { banner.hidden = true; }, toastDuration(message, options));
  return true;
}
function notify(message, options = {}) {
  if (dialogBanner(message, options)) return;
  const el = $("toast");
  if (!toastController) { toastController = createToastController(el); bindToastGestures(el, toastController); }
  toastController.show(message, options);
}

/* START-BEGIN */
export function decideStartView({ bookCount = 0, lastBookKnown = false, progressCount = 0 } = {}) {
  return lastBookKnown || progressCount > 0 || bookCount > 0 ? "reader" : "library";
}
/* START-END */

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
  let currentCover = "";
  let ambientRequest = 0;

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
  let overlayTimer = 0;
  const overlayFlush = () => { overlayTimer = 0; overlayHistory.sync(); wake.update(); };
  const overlayObserver = new MutationObserver(() => { if (!overlayTimer) overlayTimer = setTimeout(overlayFlush, 40); });
  overlayObserver.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open", "hidden"] });
  const settingsBody = id => document.querySelector(`#settings-group-${id} .settings-body`) ||
    document.querySelector("#bottom-sheet-settings .settings-grid");
  const comfortControls = [
    ["keepScreenAwake", "checkbox", "Не гасить экран при чтении с аудио", "audio"],
    ["smartResume", "checkbox", "Умное продолжение после долгой паузы", "audio"],
    ["bluetoothOffsetMs", "range", "Сдвиг подсветки (Bluetooth)", "audio"],
    ["oledDimmer", "range", "Ночной диммер OLED (тема Rammstein)", "appearance"],
    ["seekStepSec", "range", "Шаг перемотки", "audio"],
    ["ambientGlowIntensity", "range", "Яркость подсветки темы", "appearance"],
    ["ambientGlowSize", "range", "Площадь подсветки темы", "appearance"]
  ];
  const RANGE_SPEC = { oledDimmer: [40, 100, 5], seekStepSec: [5, 15, 5], ambientGlowIntensity: [0, 100, 5], ambientGlowSize: [50, 150, 5], bluetoothOffsetMs: [-600, 600, 25] };
  for (const [key, type, text, group] of comfortControls) {
    const label = make("label", undefined, type === "checkbox" ? "check" : "comfort-range");
    const input = make("input"); input.id = "setting-" + key; input.type = type;
    const caption = make("span", text); caption.id = "caption-" + key;
    if (type === "range") {
      const [lo, hi, st] = RANGE_SPEC[key]; input.min = String(lo); input.max = String(hi); input.step = String(st);
    }
    label.append(caption, input); settingsBody(group).append(label);
    input.addEventListener(type === "range" ? "input" : "change", () => {
      settings[key] = type === "checkbox" ? input.checked : Number(input.value);
      applySettings(); persistSettings();
    });
  }
  {
    const label = make("label", undefined, "comfort-range"), cap = make("span", "Редкие слова: порог Zipf (русский перевод открывается сразу)"), sel = make("select"); sel.id = "setting-rareZipfThreshold";
    for (const [v, t] of [["2.5", "Zipf < 2.5 (по умолчанию)"], ["2.8", "Zipf < 2.8"], ["3", "Zipf < 3.0"], ["0", "Выключено"]]) { const o = make("option", t); o.value = v; sel.append(o); }
    label.append(cap, sel); settingsBody("study").append(label);
    sel.addEventListener("change", () => { settings.rareZipfThreshold = Number(sel.value); applySettings(); persistSettings(); });
  }
  settingsBody("audio").append(make("p", "Если текст бежит чуть раньше звука в наушниках — сдвиньте в минус (−150…−200 мс). Ночное подглядывание всегда отпускает экран, независимо от Wake Lock.", "muted small"));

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

  let miniCover = "";
  function updateMiniPlayer() {
    const visible = miniPlayerVisible({ playing: audio.playing, view });
    $("mini-player").hidden = !visible;
    $("mini-player").dataset.playing = String(Boolean(audio.playing));
    $("app").classList.toggle("has-mini-player", visible);
    if (!visible) return;
    const title = currentMeta?.chapters[indexAt(activeTime())]?.m4b_title || currentBook?.title || "Аудио";
    if ($("mini-title").textContent !== title) $("mini-title").textContent = title;
    const cover = currentCover || "./icons/icon.svg";
    if (miniCover !== cover) { miniCover = cover; $("mini-cover").src = cover; }
    if ($("mini-toggle").dataset.iconName !== "pause") setIcon($("mini-toggle"), "pause", { label: "Пауза", size: 24 });
  }

  function updatePlayerVisibility() {
    $("player").hidden = view !== "reader";
    $("player").dataset.playing = String(audio.playing);
    updateMiniPlayer();
  }

  function setImmersiveHidden(hidden) {
    $("app").classList.toggle("immersive-hidden", Boolean(hidden) && view === "reader" && settings.immersiveScroll);
  }
  document.addEventListener("ear:immersive", event => setImmersiveHidden(event.detail?.hidden));

  /* v1.1A: the Reading tab never shows an empty "pick a book" screen when a book is known. */
  let autoOpening = false;
  async function lastBookCandidates() {
    const ids = [];
    if (settings.lastBookId && library.find(settings.lastBookId)) ids.push(settings.lastBookId);
    try {
      const progress = (await storage.all("progress")).filter(item => library.find(item.book_id))
        .sort((x, y) => (Number(y.updated_at) || 0) - (Number(x.updated_at) || 0));
      for (const item of progress) ids.push(item.book_id);
    } catch { /* fall back to the shelf order */ }
    for (const book of library.books || []) ids.push(book.book_id);
    return [...new Set(ids)];
  }
  async function autoOpenLast() {
    if (currentBook || opening || autoOpening) return false;
    autoOpening = true;
    try {
      const candidates = await lastBookCandidates();
      if (!candidates.length) return false;
      const holder = $("reader-content");
      if (!currentBook && holder.querySelector(".empty-state")) holder.replaceChildren(make("p", "Открываем последнюю книгу…", "reader-loading ear-skeleton"));
      for (const id of candidates) {
        try { await openBook(id); if (currentBook) return true; } catch (error) { notify(error.message); }
      }
      if (!currentBook) holder.replaceChildren(make("p", "Выберите книгу на Полке.", "empty-state"));
      return false;
    } finally { autoOpening = false; }
  }

  /* v1.4А: the shelf lives in the top-left corner; the dock has only Book / Words / Profile. */
  function updateShelfButton() {
    const button = $("library-open"); if (!button) return;
    const onShelf = view === "library";
    const label = onShelf ? "← Назад к книге" : "Полка";
    button.querySelector(".tb-shelf-label").textContent = label;
    button.setAttribute("aria-label", onShelf ? "Назад к книге" : "Полка");
    button.dataset.mode = onShelf ? "back" : "shelf";
    const slot = button.querySelector(".tb-shelf-icon");
    if (slot) { slot.replaceChildren(icon(onShelf ? "arrow-left" : "shelf", { size: 20 })); }
    syncUpdateIndicator();
  }
  let updateHintDismissed = false, offlineApi = null;
  function syncUpdateIndicator() {
    const button = $("library-open"), dot = button?.querySelector(".tb-dot"), hint = $("update-hint");
    const waiting = Boolean(offlineApi?.waiting);
    if (dot) dot.hidden = !waiting;
    button?.classList.toggle("has-update", waiting);
    if (hint) hint.hidden = !waiting || updateHintDismissed || view === "library";
  }
  function bindOfflineIndicator(api) {
    if (!api || offlineApi === api) return;
    offlineApi = api; api.subscribe?.(syncUpdateIndicator); syncUpdateIndicator();
  }
  const updateHint = make("button", "Доступно обновление — на Полку", "update-hint");
  updateHint.id = "update-hint"; updateHint.type = "button"; updateHint.hidden = true;
  updateHint.addEventListener("click", () => { updateHintDismissed = true; navigate("library"); });
  $("app").append(updateHint);
  document.addEventListener("ear:offlineready", event => bindOfflineIndicator(event.detail));

  const VIEWS = ["library", "reader", "srs", "profile"];
  function navigate(nextView) {
    if (!VIEWS.includes(nextView)) return;
    const previousView = view;
    view = nextView;
    for (const name of VIEWS) {
      $("view-" + name).hidden = name !== view;
    }
    $("app").dataset.screen = view;
    document.querySelectorAll("[data-view]").forEach(button => {
      if (button.dataset.view === view) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    if (view !== "reader") $("app").classList.remove("immersive-hidden");
    if (previousView !== view) {
      const shown = $("view-" + view);
      shown.classList.remove("view-enter"); void shown.offsetWidth; shown.classList.add("view-enter");
      setTimeout(() => shown.classList.remove("view-enter"), 220);
    }
    updateShelfButton();
    syncTopbarContext();
    updatePlayerVisibility();
    wake.update();
    if (view === "reader") {
      requestAnimationFrame(() => reader.sync(activeTime()));
      autoOpenLast().catch(error => notify(error.message));
    }
    if (view === "library") {
      library.refresh().catch(error => notify(error.message));
    }
    if (view === "profile") renderProfile().catch(error => notify(error.message));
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
    audio.setSeekStepSec(settings.seekStepSec);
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
    getLastBookId: () => settings.lastBookId,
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

  const LIGHT_THEMES_APP = ["rusty-parchment", "editorial-light"];
  const THEME_COLORS = {
    rammstein: "#000000", "rusty-parchment": "#f3ead8", "rusty-lake": "#0f1715",
    "midnight-glow": "#0b0c10", "editorial-light": "#ffffff", "stalker-pda": "#0b0f0c"
  };
  let decorTheme = "";
  let badgeShown = null;
  function applyAppIcon() {
    const def = APP_ICONS.find(item => item.id === settings.appIcon) || APP_ICONS[0];
    const iconLink = $("app-icon-link"), manifestLink = $("app-manifest-link");
    if (iconLink && iconLink.getAttribute("href") !== def.icon) iconLink.setAttribute("href", def.icon);
    if (manifestLink && manifestLink.getAttribute("href") !== def.manifest) manifestLink.setAttribute("href", def.manifest);
  }
  function renderIconPicker() {
    const host = $("setting-app-icon"); if (!host) return;
    const items = APP_ICONS.map(def => {
      const item = make("button", undefined, "icon-chip"); item.type = "button"; item.dataset.appIcon = def.id;
      item.setAttribute("role", "radio"); item.setAttribute("aria-checked", String(settings.appIcon === def.id)); item.setAttribute("aria-label", def.name);
      const image = make("img"); image.src = def.icon; image.alt = ""; image.width = 48; image.height = 48; image.decoding = "async";
      item.append(image, make("span", def.name));
      item.addEventListener("click", () => setAppearance({ appIcon: def.id }));
      return item;
    });
    host.replaceChildren(...items);
  }
  async function updateBadge() {
    try {
      const nav = globalThis.navigator;
      if (!nav) return;
      if (!settings.appBadgeEnabled) { if (typeof nav.clearAppBadge === "function") await nav.clearAppBadge(); return; }
      if (typeof nav.setAppBadge !== "function") return;
      const count = Number(await window.earApp?.srs?.getDueCount?.("Все")) || 0;
      if (count > 0) await nav.setAppBadge(Math.min(count, 99999));
      else if (typeof nav.clearAppBadge === "function") await nav.clearAppBadge();
    } catch { /* The badge is optional. */ }
  }
  document.addEventListener("ear:srsready", () => updateBadge());
  document.addEventListener("ear:srschange", () => updateBadge());
  function applySettings() {
    const legacyFont = readExtFont();
    const wantedFont = EXT_FONT_IDS.has(settings.fontFamily) ? settings.fontFamily : legacyFont;
    settings = normalizeSettings(settings);
    if (wantedFont) settings.fontFamily = wantedFont;
    if (legacyFont) { writeExtFont(); if (settings.fontFamily === legacyFont) Promise.resolve().then(() => persistSettings()); }
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.dataset.font = settings.fontFamily;
    root.dataset.textAlign = settings.textAlign;
    root.dataset.margins = settings.textMargins;
    root.dataset.paragraph = settings.paragraphStyle;
    root.dataset.weight = String(settings.fontWeight);
    root.dataset.hyphenation = String(settings.hyphenation);
    root.dataset.readingMode = settings.readingMode;
    $("app").dataset.readingMode = settings.readingMode;
    root.style.setProperty("--font-weight", String(settings.fontWeight));
    root.dataset.speakers = String(settings.speakers);
    root.dataset.simplified = String(settings.simplified);
    root.dataset.immersive = String(settings.immersiveScroll);
    root.style.setProperty("--font-size", settings.fontSize + "px");
    root.style.setProperty("--line-height", String(settings.lineHeight));
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[settings.theme] || THEME_COLORS.rammstein);
    root.style.colorScheme = LIGHT_THEMES_APP.includes(settings.theme) ? "light" : "dark";
    if (decorTheme !== settings.theme) {
      decorTheme = settings.theme;
      for (const id of ["view-library", "view-srs", "view-profile"]) mountDecor($(id), settings.theme);
    }

    $("setting-theme").value = settings.theme;
    renderMood();
    $("setting-font-family").replaceChildren(fontGrid(fontPicker(document, settings.fontFamily, id => setAppearance({ fontFamily: id }))));
    $("setting-text-align").value = settings.textAlign;
    $("setting-text-margins").value = settings.textMargins;
    $("setting-paragraph-style").value = settings.paragraphStyle;
    $("setting-font-weight").value = String(settings.fontWeight);
    $("setting-hyphenation").checked = settings.hyphenation;
    $("setting-reading-mode").value = settings.readingMode;
    $("setting-progress-scope").value = settings.progressScope;
    $("setting-progress-unit").value = settings.progressUnit;
    $("setting-app-badge").checked = settings.appBadgeEnabled;
    renderIconPicker();
    applyAppIcon();
    if (badgeShown !== settings.appBadgeEnabled) { badgeShown = settings.appBadgeEnabled; updateBadge(); }
    $("setting-font").value = settings.fontSize;
    $("font-value").textContent = settings.fontSize + " px";
    $("setting-line").value = settings.lineHeight;
    $("line-value").textContent = settings.lineHeight.toFixed(2);
    $("setting-karaoke").checked = settings.karaoke;
    $("setting-speakers").checked = settings.speakers;
    $("setting-simplified").checked = settings.simplified;
    $("setting-immersiveScroll").checked = settings.immersiveScroll;
    $("setting-rate").value = settings.rate.toFixed(2);
    $("rate-indicator").textContent = settings.rate.toFixed(2) + "×";
    audio.setRate(settings.rate);
    audio.setSeekStepSec(settings.seekStepSec);
    audio.smartResume = settings.smartResume;
    document.documentElement.dataset.readingSurface = settings.readingSurface;
    document.documentElement.dataset.highlightUnit = settings.highlightUnit;
    document.documentElement.style.setProperty("--oled-dim-opacity", String(1 - settings.oledDimmer / 100));
    document.documentElement.style.setProperty("--oled-brightness", String(settings.oledDimmer / 100));
    for (const [key, type] of comfortControls) {
      const input = $("setting-" + key);
      if (type === "checkbox") input.checked = settings[key]; else input.value = settings[key];
    }
    $("caption-bluetoothOffsetMs").textContent = "Сдвиг подсветки (Bluetooth): " + settings.bluetoothOffsetMs + " мс";
    $("caption-seekStepSec").textContent = "Шаг перемотки: " + settings.seekStepSec + " с (наушники, кнопки плеера)";
    {
      const n = settings.seekStepSec;
      document.querySelectorAll('[data-action="back"]').forEach(b => { b.setAttribute("aria-label", "Назад " + n + " секунд"); if (b.closest("#night-peek")) b.textContent = "−" + n + "с"; });
      document.querySelectorAll('[data-action="forward"]').forEach(b => { b.setAttribute("aria-label", "Вперёд " + n + " секунд"); if (!b.dataset.icon) b.textContent = "Вперёд " + n + " секунд"; });
    }
    document.documentElement.style.setProperty("--glow-intensity", String(settings.ambientGlowIntensity));
    document.documentElement.style.setProperty("--glow-size", String(settings.ambientGlowSize));
    document.documentElement.dataset.glow = settings.ambientGlowIntensity > 0 ? "on" : "off";
    $("caption-ambientGlowIntensity").textContent = "Яркость подсветки темы: " + settings.ambientGlowIntensity + "%" + (settings.readingSurface === "paper" ? " (на «Бумаге» скрыта)" : "");
    $("caption-ambientGlowSize").textContent = "Площадь подсветки темы: " + settings.ambientGlowSize + "%";
    {
      const rz = $("setting-rareZipfThreshold"); if (rz) rz.value = String(settings.rareZipfThreshold);
    }
    $("caption-oledDimmer").textContent = "Ночной диммер OLED (тема Rammstein): " + settings.oledDimmer + "%";
    if (!settings.immersiveScroll) $("app").classList.remove("immersive-hidden");
    wake.update();
    reader.updateSettings(settings);
    if (view === "profile") renderProfile().catch(() => {});
    try { paintFontPreview(); } catch { /* превью ещё не смонтировано */ }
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

  const nextChapterBtn = $("btn-next-chapter");
  function hideNextChapter() { if (nextChapterBtn) nextChapterBtn.hidden = true; }
  function showNextChapter() {
    if (!nextChapterBtn || !currentMeta) return;
    const index = reader.chapter?.chapter_index ?? indexAt(activeTime());
    if (index >= currentMeta.chapters.length - 1) { nextChapterBtn.hidden = true; notify("Глава закончена. Это последняя глава книги."); return; }
    nextChapterBtn.hidden = false;
    nextChapterBtn.dataset.next = String(index + 1);
  }

  /* Единая точка открытия главы (оглавление, конец главы, плеер): состояние, шапка, ear:chapterchange. */
  async function goChapter(index, { play = false } = {}) {
    const chapter = currentMeta?.chapters[index];
    if (!chapter || opening) return false;
    saveProgress();
    hideNextChapter();
    textTimeMs = chapter.start_ms;
    reader.lastTime = textTimeMs;
    reader.follow = true;
    let fired = false;
    const mark = event => { if (event.detail?.chapter?.chapter_index === index) fired = true; };
    document.addEventListener("ear:chapterchange", mark);
    try {
      if (audio.loaded) audio.seekMs(textTimeMs);
      await reader.showChapter(index);
      if (reader.chapter?.chapter_index !== index) await reader.showChapter(index);
    } finally {
      document.removeEventListener("ear:chapterchange", mark);
    }
    const loaded = reader.chapter;
    if (loaded?.chapter_index === index) {
      $("chapter-title").textContent = loaded.m4b_title;
      $("night-chapter").textContent = loaded.m4b_title;
      updateTOCSelection(index);
      if (!fired) {
        document.dispatchEvent(new CustomEvent("ear:chapterchange", { detail: { bookId: currentBook?.book_id, chapter: loaded } }));
      }
      reader.scroll.scrollTop = 0;
    }
    reader.returnToCurrent();
    navigate("reader");
    saveProgress();
    updateUI(true);
    if (play && audio.loaded && loaded?.chapter_index === index) {
      try { await audio.play({ smart: false }); } catch (error) { notify(error.message); }
    }
    return loaded?.chapter_index === index;
  }
  const openChapter = goChapter, selectChapter = goChapter;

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
      currentCover = coverUrl || "";
      audio.setBook(book, coverUrl || "./icons/icon.svg");
      updateAmbient(coverUrl);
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
    audio.setSeekStepSec(settings.seekStepSec);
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

  function updateAmbient(coverUrl) {
    const request = ++ambientRequest;
    applyAmbient(document.documentElement, FALLBACK_AMBIENT);
    if (!coverUrl) return;
    extractDominantColors(coverUrl).then(colors => {
      if (request === ambientRequest) applyAmbient(document.documentElement, colors);
    }).catch(() => {});
  }

  function sleepLabel() {
    if (audio.sleep.mode === "off") return "";
    if (audio.sleep.mode === "chapter") return "Глава";
    const remaining = Math.max(0, audio.sleep.deadlineMs - Date.now());
    return formatTime(remaining);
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
      if (button.dataset.icon) {
        const name = audio.playing ? "pause" : "play";
        if (button.dataset.iconName !== name) setIcon(button, name, { size: Number(button.dataset.iconSize) || 22 });
      } else button.textContent = audio.playing ? "Ⅱ" : "▶";
      button.setAttribute("aria-label", audio.playing ? "Пауза" : "Воспроизвести");
    });

    const sleepText = sleepLabel();
    if ($("sleep-label").textContent !== sleepText) $("sleep-label").textContent = sleepText;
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

  const nightLock = (() => {
    const peek = $("night-peek");
    const lockBtn = make("button", "🔒 Заблокировать экран", "night-lock-btn"); lockBtn.type = "button";
    const overlay = make("div", undefined, "night-lock"); overlay.hidden = true;
    const hold = make("button", undefined, "night-lock-hold"); hold.type = "button";
    const fill = make("i", undefined, "night-lock-fill"); const text = make("span", "Удерживайте 1 сек, чтобы разблокировать");
    hold.append(fill, text); overlay.append(hold);
    peek.querySelector(".night-top")?.append(lockBtn); peek.append(overlay);
    let timer = 0;
    const vibe = p => { try { navigator.vibrate?.(p); } catch {} };
    const stop = () => { clearTimeout(timer); timer = 0; fill.classList.remove("filling"); };
    const unlock = () => { stop(); overlay.hidden = true; peek.classList.remove("locked"); vibe(25); };
    const lock = () => { overlay.hidden = false; peek.classList.add("locked"); vibe(15); };
    lockBtn.addEventListener("click", lock);
    hold.addEventListener("pointerdown", event => { event.preventDefault(); clearTimeout(timer); fill.classList.add("filling"); timer = setTimeout(unlock, 1000); });
    for (const name of ["pointerup", "pointercancel", "pointerleave"]) hold.addEventListener(name, stop);
    overlay.addEventListener("click", event => event.stopPropagation());
    window.addEventListener("pagehide", unlock);
    return { reset: unlock };
  })();

  function closeNight() {
    nightLock.reset();
    hideNightText();
    $("night-peek").hidden = true;
    $("app").inert = false;
    $("night-open").focus({ preventScroll: true });
  }

  window.addEventListener("pagehide", () => { clearTimeout(nightTimer); if (!$("night-peek").hidden) closeNight(); else { nightLock.reset(); hideNightText(); } });

  $("night-open").addEventListener("click", () => {
    if (!currentBook) {
      notify("Сначала откройте книгу.");
      return;
    }
    closeSheets();
    hideNightText();
    nightLock.reset();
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
    button.addEventListener("click", () => {
      const target = button.dataset.view;
      if (target === "reader" && view === "reader") {
        /* Repeated tap on «Книга»: scroll back to the current place, otherwise highlight the reading modes. */
        const back = $("return-current");
        if (back && !back.hidden && settings.readingMode !== "read") back.click(); else api.reading?.pulseModes?.();
        return;
      }
      navigate(target);
    });
  });
  $("library-open").addEventListener("click", () => navigate(view === "library" ? "reader" : "library"));

  $("toc-open").addEventListener("click", () => {
    openSheet("bottom-sheet-toc");
    requestAnimationFrame(() => {
      $("toc-list").querySelector(".current")
        ?.scrollIntoView({ block: "nearest" });
    });
  });

  /* v2.0: две вкладки настроек. Все #settings-group-* остаются в DOM, скрываются только атрибутом hidden. */
  const SETTINGS_TAB_GROUPS = { reading: ["settings-group-appearance", "settings-group-audio"], system: ["settings-group-ai", "settings-group-study", "settings-group-memory"] };
  let settingsTab = "reading";
  const settingsGridEl = document.getElementById("settings-grid");
  const settingsTabBar = make("div", undefined, "settings-tabs"); settingsTabBar.setAttribute("role", "tablist");
  const settingsTabButtons = {};
  for (const [id, label] of [["reading", "Чтение"], ["system", "Система и ИИ"]]) {
    const b = make("button", label, "settings-tab"); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.tab = id;
    b.addEventListener("click", () => applySettingsTab(id));
    settingsTabButtons[id] = b; settingsTabBar.append(b);
  }
  settingsGridEl?.before(settingsTabBar);
  function applySettingsTab(tab) {
    settingsTab = tab === "system" ? "system" : "reading";
    for (const [id, b] of Object.entries(settingsTabButtons)) { b.setAttribute("aria-selected", String(id === settingsTab)); b.classList.toggle("active", id === settingsTab); }
    if (!settingsGridEl) return;
    for (const g of settingsGridEl.children) {
      if (!g.classList?.contains("settings-group") && !g.id?.startsWith("settings-group-")) continue;
      const inReading = SETTINGS_TAB_GROUPS.reading.includes(g.id);
      g.hidden = settingsTab === "reading" ? !inReading : inReading;
    }
  }
  if (settingsGridEl && globalThis.MutationObserver) new MutationObserver(() => applySettingsTab(settingsTab)).observe(settingsGridEl, { childList: true });
  applySettingsTab("reading");
  const showSettings = (tab, scrollTo) => {
    applySettingsTab(typeof tab === "string" ? tab : view === "reader" ? "reading" : "system");
    openSheet("bottom-sheet-settings");
    if (typeof scrollTo === "string") requestAnimationFrame(() => { const g = document.getElementById(scrollTo); if (g) { g.open = true; g.scrollIntoView({ block: "start" }); } });
    diagnostics().catch(error => {
      $("diagnostics").textContent = error.message;
    });
  };

  $("settings-open").addEventListener("click", () => showSettings());
  const guideButton = $("btn-open-guide");
  guideButton?.addEventListener("click", () => {
    guideButton.setAttribute("aria-busy", "true");
    import("./guide.js")
      .then(guide => guide.openGuide({ trigger: guideButton }))
      .catch(error => notify("Не удалось открыть руководство: " + error.message))
      .finally(() => guideButton.removeAttribute("aria-busy"));
  });
  document.addEventListener("ear:opensettings", event => showSettings(event.detail?.tab, event.detail?.scroll));
  $("rate-indicator").addEventListener("click", () => showSettings("reading"));
  $("sleep-indicator").addEventListener("click", () => showSettings("reading"));

  const controls = [
    ["setting-theme", "theme", element => element.value],
    ["setting-text-align", "textAlign", element => element.value],
    ["setting-text-margins", "textMargins", element => element.value],
    ["setting-paragraph-style", "paragraphStyle", element => element.value],
    ["setting-font-weight", "fontWeight", element => Number(element.value)],
    ["setting-hyphenation", "hyphenation", element => element.checked],
    ["setting-reading-mode", "readingMode", element => element.value],
    ["setting-progress-scope", "progressScope", element => element.value],
    ["setting-progress-unit", "progressUnit", element => element.value],
    ["setting-app-badge", "appBadgeEnabled", element => element.checked],
    ["setting-immersiveScroll", "immersiveScroll", element => element.checked],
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
            audio.jumpRelativeSec(-settings.seekStepSec);
            break;
          case "forward":
            audio.jumpRelativeSec(settings.seekStepSec);
            break;
          case "repeat":
            audio.repeatCurrentChunk();
            break;
          case "prev-chunk":
            reader.stepChunk(-1);
            break;
          case "next-chunk":
            reader.stepChunk(1);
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
  audio.addEventListener("chapterend", () => { updateUI(true); showNextChapter(); });
  audio.addEventListener("state", event => { if (event.detail?.playing) hideNextChapter(); });
  nextChapterBtn?.addEventListener("click", () => {
    const index = Number(nextChapterBtn.dataset.next);
    if (Number.isInteger(index)) goChapter(index, { play: true }).catch(error => notify(error.message));
  });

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
    if (!document.hidden) { updateUI(true); updateBadge(); }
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

  // ----- Block 9A: icons, mini-player, more sheet, profile and settings groups -----
  mountStaticIcons(document);
  setIcon($("sleep-indicator"), "moon", { label: "Таймер сна и ночной режим", size: 18 });
  setIcon($("mini-toggle"), "pause", { label: "Пауза", size: 24 });
  installEmojiIcons(document.body);
  $("mini-open").addEventListener("click", () => navigate("reader"));
  $("mini-toggle").addEventListener("click", () => { audio.pause(); updateUI(true); });
  $("player-more").addEventListener("click", () => { dedupeMoreSheet(); mountScenarioRows(); openSheet("bottom-sheet-more"); });
  $("more-settings").addEventListener("click", () => showSettings("reading"));
  $("library-add").addEventListener("click", () => library.openImportPicker?.());

  function saveTextFile(text, name, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const anchor = make("a"); anchor.href = url; anchor.download = name;
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  const localDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const field = (parent, label, control, checkbox = false) => {
    const wrapper = make("label", undefined, checkbox ? "check" : undefined);
    if (checkbox) wrapper.append(control, document.createTextNode(label));
    else wrapper.append(make("span", label), control);
    parent.append(wrapper); return control;
  };
  const checkbox = () => { const input = make("input"); input.type = "checkbox"; return input; };
  const selectOf = options => {
    const select = make("select");
    for (const [value, text] of options) { const option = make("option", text); option.value = String(value); select.append(option); }
    return select;
  };

  const autopause = field(settingsBody("audio"), "Автопауза при открытии слова", checkbox(), true); autopause.id = "setting-autopause";
  autopause.addEventListener("change", () => {
    const dictionary = window.earApp?.dictionary;
    if (!dictionary) { notify("Словарь ещё загружается."); autopause.checked = true; return; }
    dictionary.setOptions({ autoPauseOnWordTap: autopause.checked }).catch(error => notify(error.message));
  });
  const study = settingsBody("study");
  const autoDifficulty = field(study, "Авто-усложнение карточек", checkbox(), true); autoDifficulty.id = "setting-srs-autoDifficulty";
  const tabBadge = field(study, "Число повторов на вкладке «Слова»", checkbox(), true); tabBadge.id = "setting-srs-showTabBadge";
  const newPerDay = field(study, "Новых слов в день", selectOf([5, 10, 15, 20, 25, 30].map(n => [n, String(n)]))); newPerDay.id = "setting-srs-newCardsPerDay";
  const retention = field(study, "Целевая запоминаемость", selectOf([[0.8, "80%"], [0.85, "85%"], [0.9, "90%"], [0.95, "95%"]])); retention.id = "setting-srs-desiredRetention";
  const srsControls = [[autoDifficulty, "autoDifficulty", "checked"], [tabBadge, "showTabBadge", "checked"], [newPerDay, "newCardsPerDay", "value"], [retention, "desiredRetention", "value"]];
  for (const [control, key, prop] of srsControls) {
    control.addEventListener("change", () => {
      const srs = window.earApp?.srs;
      if (!srs) { notify("Тренажёр ещё загружается."); return; }
      const value = prop === "checked" ? control.checked : Number(control.value);
      srs.setOptions({ [key]: value }).catch(error => { notify(error.message); syncExternalSettings(); });
    });
  }
  async function syncExternalSettings() {
    const dictionary = window.earApp?.dictionary, srs = window.earApp?.srs;
    if (dictionary) { await dictionary.ready; autopause.checked = dictionary.options.autoPauseOnWordTap; }
    if (srs) {
      await srs.ready;
      const options = srs.options;
      for (const [control, key, prop] of srsControls) {
        if (prop === "checked") control.checked = Boolean(options[key]);
        else control.value = String(options[key]);
      }
    }
  }
  document.addEventListener("ear:dictionaryready", () => syncExternalSettings().catch(() => {}));
  document.addEventListener("ear:srsready", () => syncExternalSettings().catch(() => {}));
  $("settings-open").addEventListener("click", () => syncExternalSettings().catch(() => {}));

  const memory = settingsBody("memory");
  const memoryActions = make("div", undefined, "button-row");
  const needSrs = () => { const srs = window.earApp?.srs; if (!srs) throw new Error("Тренажёр ещё загружается."); return srs; };
  const action = (label, handler) => {
    const buttonNode = make("button", label); buttonNode.type = "button";
    buttonNode.addEventListener("click", () => Promise.resolve().then(handler).catch(error => notify(error.message)));
    memoryActions.append(buttonNode); return buttonNode;
  };
  action("JSON-бэкап всех данных", async () => saveTextFile(JSON.stringify(await needSrs().exportFullBackup(), null, 2), `ear_full_backup_${localDate()}.json`, "application/json"));
  action("CSV для Anki", async () => saveTextFile(await needSrs().exportAnkiCSV(), `ear_srs_anki_${localDate()}.csv`, "text/csv;charset=utf-8"));
  action("Обновить старые слова из словаря v2", async () => {
    const result = await needSrs().enrichCardsFromDict(progress => { if (progress.total) notify(`Слова: ${progress.completed} / ${progress.total}`); });
    notify(`Готово: дополнено ${result.updated}, ошибок ${result.failed}.`);
  });
  const backupFile = make("input"); backupFile.type = "file"; backupFile.accept = ".json,application/json"; backupFile.hidden = true;
  backupFile.addEventListener("change", async () => {
    const file = backupFile.files?.[0]; backupFile.value = "";
    if (!file) return;
    try {
      if (file.size > 25 * 1048576) throw new Error("Файл больше 25 МиБ.");
      if (!window.confirm("Объединить полный бэкап с текущими данными без удаления новых записей?")) return;
      const summary = await needSrs().importFullBackup(JSON.parse(await file.text()));
      notify(`Импорт: карточек ${summary.cards}, пропущено более новых ${summary.skipped}. Перезапустите приложение для всех настроек.`);
    } catch (error) { notify(error.message); }
  });
  action("Импорт полного бэкапа", () => backupFile.click());
  memory.prepend(memoryActions, backupFile);

  // Profile
  const profileRoot = $("profile-root");
  const profileCache = { chapters: 0 };
  async function profileStats() {
    const [cards, progress, srsRecord] = await Promise.all([
      storage.all("srs_cards"), storage.all("progress"), storage.get("settings", "srs")
    ]);
    const active = cards.filter(card => card.status !== "known");
    const mastered = cards.filter(card => card.status === "known" || card.fsrs_state === "mastered").length;
    const chapters = progress.reduce((sum, item) => sum + Math.max(0, Number(item.chapter_index) || 0), 0);
    const streak = streakFromHistory(srsRecord?.value?.history || {});
    return { total: cards.length, active: active.length, mastered, chapters, streak };
  }
  /* ===== v2.1: живое превью шрифта и сценарии ===== */
  let fontPreview = null;
  const PREVIEW_SAMPLE = "\u201cIt was a bright, cold morning,\u201d she said, closing the window with care. \u201cThe clocks, as far as I can tell, are still wrong.\u201d";
  function previewText() {
    for (const c of reader.chapter?.chunks || []) {
      if (c.type === "chapter_header") continue;
      const t = String(c.text || "").replace(/\s+/g, " ").trim(), w = t ? t.split(" ").length : 0;
      if (w >= 12 && w <= 42 && /[.!?\u201d"]$/.test(t)) return t;
    }
    return PREVIEW_SAMPLE;
  }
  function fontLabel() {
    const f = Array.isArray(FONT_FAMILIES) ? FONT_FAMILIES.find(x => (x?.id ?? x) === settings.fontFamily) : null;
    return f?.name || f?.label || settings.fontFamily;
  }
  function paintFontPreview() {
    if (!fontPreview) return;
    const { cap, body } = fontPreview;
    cap.textContent = `${fontLabel()} \u00b7 ${settings.fontWeight} \u00b7 ${settings.fontSize} px`;
    const text = previewText();
    if (text !== fontPreview.text) {
      fontPreview.text = text;
      const parts = text.split(/(?<=[.!?\u201d"])\s+/), first = parts.shift(), rest = parts.join(" ");
      body.replaceChildren(...[first, rest].filter(Boolean).map(t => { const p = make("p"); p.textContent = t; return p; }));
    }
  }
  function mountFontPreview() {
    const grid = $("setting-font-family");
    if (!grid || fontPreview) return;
    const box = make("div", undefined, "font-live-preview"); box.setAttribute("aria-label", "Предпросмотр шрифта");
    const cap = make("p", undefined, "font-live-caption"), body = make("div", undefined, "font-live-body"); body.lang = "en";
    box.append(cap, body); grid.before(box);
    fontPreview = { box, cap, body, text: "" }; paintFontPreview();
    document.addEventListener("ear:chapterchange", () => paintFontPreview());
  }
  const PRESET_LS = "ear_preset_prev_v1", LIGHT_THEMES = ["editorial-light", "rusty-parchment"];
  const readPreset = () => { try { const v = JSON.parse(localStorage.getItem(PRESET_LS) || "null"); return v && typeof v === "object" ? v : null; } catch { return null; } };
  const writePreset = v => { try { if (v) localStorage.setItem(PRESET_LS, JSON.stringify(v)); else localStorage.removeItem(PRESET_LS); } catch { /* хранилище недоступно */ } };
  const SCENARIOS = [["walk", "Прогулка", "headphones"], ["sleep", "Перед сном", "moon"], ["study", "Учёба", "reader"]];
  const scenarioRows = new Set();
  function snapshotPrefs() {
    const s = settings, l = api.learning?.options || {}, a = api.aiTutor?.options || {};
    return { settings: { readingMode: s.readingMode, smartResume: s.smartResume, seekStepSec: s.seekStepSec, oledDimmer: s.oledDimmer, rate: s.rate, theme: s.theme },
      learning: { blurTextMode: l.blurTextMode, highlightSrsWords: l.highlightSrsWords }, ai: { nightHide: a.nightHide }, sleep: audio.sleep?.mode ?? "off" };
  }
  const defined = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== undefined));
  let pendingSleep = null, scenarioBusy = false, scenarioModified = false, scenarioApplied = null, scenarioChain = Promise.resolve();
  const setSleepSafe = mode => {
    try { if (audio.loaded) { audio.setSleep(mode); pendingSleep = null; return true; } } catch { /* таймер сна недоступен */ }
    pendingSleep = mode === "off" ? null : mode; return false;
  };
  audio.addEventListener("state", e => { if (pendingSleep !== null && e.detail?.playing && audio.loaded) { const m = pendingSleep; pendingSleep = null; try { audio.setSleep(m); } catch { /* ok */ } } });
  const queueScenario = fn => { const run = scenarioChain.then(fn); scenarioChain = run.catch(() => {}); return run; };
  async function restorePrefs(prev) {
    await api.updateSettings(defined(prev.settings));
    if (Object.keys(defined(prev.learning)).length) await api.learning?.setOptions?.(defined(prev.learning));
    if (Object.keys(defined(prev.ai)).length) await api.aiTutor?.setOptions?.(defined(prev.ai));
    setSleepSafe(prev.sleep ?? "off");
  }
  const scenarioKey = snap => JSON.stringify([snap.settings.theme, snap.settings.readingMode, snap.learning.blurTextMode, snap.sleep, snap.settings.seekStepSec, snap.settings.oledDimmer]);
  function checkScenarioModified() {
    if (scenarioBusy || !scenarioApplied || !readPreset()?.active || scenarioModified) return;
    if (scenarioKey(snapshotPrefs()) !== scenarioApplied) { scenarioModified = true; paintScenarios(); }
  }
  document.addEventListener("ear:settingschange", () => setTimeout(checkScenarioModified, 0));
  document.addEventListener("change", () => setTimeout(checkScenarioModified, 60));
  audio.addEventListener("sleepchange", () => setTimeout(checkScenarioModified, 0));
  const applyScenario = id => queueScenario(() => applyScenarioNow(id));
  const revertScenario = () => queueScenario(() => revertScenarioNow());
  async function applyScenarioNow(id) {
    scenarioBusy = true;
    try {
      const existing = readPreset(), prev = existing?.prev || snapshotPrefs();
      if (existing?.prev) await restorePrefs(prev);
      let patch, learn, ai, sleep, text;
      if (id === "walk") { patch = { readingMode: "listen", smartResume: true, seekStepSec: 10 }; learn = { blurTextMode: false }; sleep = "off"; text = "Сценарий «Прогулка»: слушаем, текст не размыт."; }
      else if (id === "sleep") { patch = { readingMode: "listen", oledDimmer: 60 }; if (LIGHT_THEMES.includes(settings.theme)) patch.theme = "rammstein"; ai = { nightHide: true }; sleep = 30; text = audio.loaded ? "Сценарий «Перед сном»: таймер 30 мин, тёмный экран. Ночной экран — кнопка в строке «Сценарий»." : "Сценарий «Перед сном» (таймер сна включится после загрузки аудио)"; }
      else { patch = { readingMode: "sync", rate: 1 }; learn = { blurTextMode: false, highlightSrsWords: true }; ai = { nightHide: false }; sleep = "off"; text = "Сценарий «Учёба»: текст вместе со звуком, слова SRS подсвечены."; }
      writePreset({ active: id, prev });
      await api.updateSettings(patch);
      if (learn) await api.learning?.setOptions?.(learn);
      if (ai) await api.aiTutor?.setOptions?.(ai);
      setSleepSafe(sleep);
      scenarioModified = false; scenarioApplied = scenarioKey(snapshotPrefs());
      paintScenarios(); notify(text);
    } finally { scenarioBusy = false; }
  }
  async function revertScenarioNow() {
    scenarioBusy = true;
    try {
      const prev = readPreset()?.prev; if (!prev) { writePreset(null); scenarioModified = false; scenarioApplied = null; paintScenarios(); return; }
      await restorePrefs(prev); pendingSleep = null; writePreset(null); scenarioModified = false; scenarioApplied = null; paintScenarios(); notify("Личные настройки возвращены.");
    } finally { scenarioBusy = false; }
  }
  function paintScenarios() {
    const active = readPreset()?.active || "";
    for (const row of scenarioRows) {
      if (!row.isConnected) { scenarioRows.delete(row); continue; }
      for (const b of row.querySelectorAll("[data-scenario]")) b.setAttribute("aria-pressed", String(b.dataset.scenario === active && !scenarioModified));
      const back = row.querySelector(".scenario-revert");
      back.hidden = !active; back.textContent = scenarioModified ? "\u21a9 Вернуть (изменён)" : "\u21a9 Вернуть";
      row.querySelector(".scenario-night").hidden = active !== "sleep";
    }
  }
  /* v2.7: после импорта бэкапа снимок «до сценария» устарел — «Вернуть» не должно затирать свежие настройки. */
  document.addEventListener("ear:srschange", e => {
    if (e.detail?.action !== "import") return;
    writePreset(null); scenarioModified = false; scenarioApplied = null; pendingSleep = null; paintScenarios();
  });
  function buildScenarioRow() {
    const row = make("div", undefined, "scenario-row"); row.setAttribute("role", "group"); row.setAttribute("aria-label", "Сценарий");
    row.append(make("span", "Сценарий", "scenario-label"));
    for (const [id, label, iconName] of SCENARIOS) {
      const b = make("button", undefined, "scenario-chip"); b.type = "button"; b.dataset.scenario = id;
      b.append(icon(iconName, { size: 22 }), make("span", label, "scenario-chip-text"));
      b.addEventListener("click", () => applyScenario(id).catch(e => notify(e.message)));
      row.append(b);
    }
    const back = make("button", "\u21a9 Вернуть", "scenario-chip scenario-revert"); back.type = "button"; back.hidden = true;
    back.addEventListener("click", () => revertScenario().catch(e => notify(e.message)));
    const night = make("button", "\ud83c\udf19 Ночной экран", "scenario-chip scenario-night"); night.type = "button"; night.hidden = true;
    night.addEventListener("click", () => { closeSheets(); $("night-open")?.click(); });
    row.append(back, night); scenarioRows.add(row); paintScenarios(); return row;
  }
  function mountScenarioRows() {
    document.querySelector("#settings-group-appearance .scenario-row")?.remove();
    const sheet = $("bottom-sheet-more");
    if (sheet && !sheet.querySelector(".scenario-row")) {
      const train = sheet.querySelector(".phrase-training");
      if (train) train.before(buildScenarioRow()); else sheet.querySelector(".sheet-heading")?.after(buildScenarioRow());
    }
    paintScenarios();
  }
  function setAppearance(patch) { if (patch && "fontFamily" in patch) writeExtFont(patch.fontFamily); Object.assign(settings, patch); applySettings(); persistSettings(); }
  async function renderProfile() {
    const stats = await profileStats();
    const card = make("section", undefined, "profile-card");
    const streak = make("div", undefined, "profile-streak");
    streak.append(icon("flame", { size: 24 }), make("span", `Серия: ${stats.streak} дн.`));
    const grid = make("div", undefined, "profile-stats");
    for (const [value, label] of [[stats.active, "в изучении"], [stats.mastered, "освоено"], [stats.chapters, "глав прочитано"]]) {
      const item = make("div", undefined, "profile-stat"); item.append(make("strong", String(value)), make("span", label)); grid.append(item);
    }
    const progress = make("progress", undefined, "profile-progress");
    progress.max = Math.max(1, stats.total); progress.value = stats.mastered;
    progress.setAttribute("aria-label", "Доля освоенных слов");
    card.append(streak, grid, progress, make("p", stats.total ? `Освоено ${stats.mastered} из ${stats.total} слов` : "Добавьте первые слова из книги", "muted small"));
    profileRoot.replaceChildren(card);
  }

  /* v1.7: «Настроение» (тема + сетка шрифтов 3×3) живёт в Настройках; быстрые учебные переключатели вынесены из шапки. */
  function renderMood() {
    const strip = $("settings-mood-strip"); if (!strip) return;
    const swatches = [];
    for (const theme of THEMES) {
      const swatch = make("button", undefined, "theme-swatch swatch-" + theme.id); swatch.type = "button";
      swatch.dataset.themePick = theme.id; swatch.setAttribute("aria-pressed", String(settings.theme === theme.id));
      swatch.setAttribute("aria-label", `${theme.name} · ${theme.subtitle}`);
      swatch.append(make("i"), make("span", theme.short));
      swatch.addEventListener("click", () => setAppearance({ theme: theme.id }));
      swatches.push(swatch);
    }
    strip.replaceChildren(...swatches);
  }
  /* v2.0.1: в #bottom-sheet-more каждый из 4 контролов тренировки фразы — ровно один раз (секция .phrase-training). */
  function dedupeMoreSheet() {
    const sheet = $("bottom-sheet-more"); if (!sheet) return;
    const sections = sheet.querySelectorAll(".phrase-training");
    sections.forEach((n, i) => { if (i < sections.length - 1) n.remove(); });
    const keep = sheet.querySelector(".phrase-training");
    const legacy = /петл|shadowing|размыт|повтор после|скорость воспроизведения/i;
    for (const n of sheet.querySelectorAll("button, label")) {
      if (n.id === "more-settings" || (keep && keep.contains(n))) continue;
      if (n.closest(".phrase-training")) continue;
      if (legacy.test([n.textContent, n.getAttribute("aria-label"), n.title].join(" "))) { n.hidden = true; n.dataset.dupHidden = "1"; }
    }
  }
  const QUICK_MATCH = { blur: /blur|размыт|◌/i, loop: /loop|петл|повтор|🔁/i };
  const quickMoved = { blur: null, loop: null };
  /* v1.8: контекстная шапка. Все кнопки остаются в DOM (ID сохранены), видимость задаётся ролью и текущим экраном. */
  const SCREEN_TITLES = { library: "Полка", srs: "Слова", profile: "Профиль" };
  const TB_ALLOWED = {
    library: ["shelf", "add", "settings"],
    reader: ["shelf", "title", "mode", "search", "ai", "settings"],
    srs: ["shelf", "settings"],
    profile: ["shelf", "sound", "settings"]
  };
  const TB_ID_ROLES = { "library-open": "shelf", "chapter-title": "title", "toc-open": "toc", "library-add": "add", "settings-open": "settings", "ai-status-open": "ai", "profile-sound-button": "sound" };
  function topbarRole(b) {
    /* v2.7: явный data-tb-role из HTML главнее эвристик; авто-роль помечается tbRoleAuto и может пересчитываться. */
    if (b.dataset.tbRole && !b.dataset.tbRoleAuto) return b.dataset.tbRole;
    if (TB_ID_ROLES[b.id]) return TB_ID_ROLES[b.id];
    if (b.classList.contains("profile-sound-button")) return "sound";
    const hay = [b.id, b.className, b.getAttribute("aria-label"), b.title, b.dataset.icon, b.textContent].join(" ");
    if (/⌕|🔍|search|поиск/i.test(hay)) return "search";
    if (/добавить книгу|library-add|tb-add/i.test(hay)) return "add";
    if (/звук|музык|sound|speaker|🔊|🔈/i.test(hay)) return "sound";
    if (/blur|размыт|◌|loop|петл|повтор|⇄|🔁/i.test(hay)) return "loop";
    if (/оглавлен|глав[аы]|toc/i.test(hay)) return "toc";
    return "other";
  }
  function syncTopbarContext() {
    const bar = $("topbar"); if (!bar) return;
    const screen = view || $("app")?.dataset.screen || "library", allowed = new Set(TB_ALLOWED[screen] || TB_ALLOWED.library);
    for (const b of bar.querySelectorAll("button")) {
      const explicit = Boolean(b.dataset.tbRole) && !b.dataset.tbRoleAuto, role = topbarRole(b); if (!explicit) { b.dataset.tbRole = role; b.dataset.tbRoleAuto = "1"; }
      b.classList.toggle("tb-ctx-hidden", !allowed.has(role));
    }
    const screenTitle = $("topbar-screen-title"); if (screenTitle && screenTitle.textContent !== (SCREEN_TITLES[screen] || "")) screenTitle.textContent = SCREEN_TITLES[screen] || "";
  }
  function hideHeaderQuick() {
    const bar = $("topbar"); if (!bar) return;
    const keep = new Set(["library-open", "toc-open", "library-add", "settings-open", "profile-sound-button", "ai-status-open", "chapter-title"]);
    for (const b of bar.querySelectorAll("button")) {
      if (keep.has(b.id) || b.classList.contains("tb-moved-to-settings")) continue;
      const hay = [b.id, b.className, b.getAttribute("aria-label"), b.title, b.textContent].join(" ");
      for (const kind of ["blur", "loop"]) {
        if (QUICK_MATCH[kind].test(hay)) { b.classList.add("tb-moved-to-settings"); b.dataset.movedToSettings = kind; quickMoved[kind] = b; break; }
      }
    }
    syncTopbarContext();
  }
  function syncQuickToggles() {
    const blur = $("setting-quick-blur"), loop = $("setting-quick-loop");
    if (blur) { const l = window.earApp?.learning; blur.disabled = !l; blur.checked = Boolean(l?.options?.blurTextMode); }
    if (loop) loop.checked = Boolean(audio.chunkLoop?.enabled);
  }
  function mountQuickToggles() {
    const host = $("settings-quick-learning"); if (!host || host.dataset.ready) return;
    host.dataset.ready = "1";
    const check = (id, label, handler) => {
      const l = make("label", undefined, "check"), i = make("input"); i.type = "checkbox"; i.id = id;
      i.addEventListener("change", () => handler(i));
      l.append(i, document.createTextNode(label)); return l;
    };
    host.append(
      make("span", "Быстрые переключатели чтения", "setting-block-title"),
      check("setting-quick-blur", "Размытие текста (тренировка на слух)", input => {
        const l = window.earApp?.learning;
        if (!l) { input.checked = false; notify("Учебный слой ещё загружается."); return; }
        Promise.resolve(l.setOptions({ blurTextMode: input.checked })).then(syncQuickToggles).catch(error => notify(error.message));
      }),
      check("setting-quick-loop", "Повтор текущей фразы (петля)", input => {
        const ok = audio.setChunkLoop?.({ enabled: input.checked });
        if (input.checked && !ok) { input.checked = false; notify("Откройте книгу и включите звук, чтобы зациклить фразу."); }
        syncQuickToggles();
      }),
      make("p", "Раньше эти кнопки стояли в шапке. Теперь шапка свободнее, а управление здесь.", "muted small")
    );
    syncQuickToggles();
  }
  function initHeaderDeclutter() {
    $("chapter-title")?.addEventListener("click", () => $("toc-open")?.click());
    hideHeaderQuick(); mountQuickToggles(); renderMood();
    const bar = $("topbar");
    if (bar && globalThis.MutationObserver) new MutationObserver(() => hideHeaderQuick()).observe(bar, { childList: true, subtree: true });
    for (const name of ["ear:learningready", "ear:settingschange", "ear:navigate"]) document.addEventListener(name, () => { hideHeaderQuick(); syncQuickToggles(); });
    audio.addEventListener?.("chunkloopchange", syncQuickToggles);
    const sheet = $("bottom-sheet-settings");
    if (sheet && globalThis.MutationObserver) new MutationObserver(() => { if (sheet.open) syncQuickToggles(); }).observe(sheet, { attributes: true, attributeFilter: ["open"] });
  }

  const api = {
    version: "3.0", appVersion: "1.9",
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
    get settings() { return { ...settings }; },
    updateSettings(patch) { Object.assign(settings, patch); applySettings(); return persistSettings(); },
    get currentBook() { return currentBook; },
    get meta() { return currentMeta; },
    get cover() { return currentCover; },
    get view() { return view; },
    activeTime: () => activeTime(),
    indexAt: index => indexAt(index),
    goChapter,
    openChapter,
    selectChapter,
    get currentChapterId() { return reader.chapter?.chapter_id ?? null; },
    get currentChapterIndex() { return reader.chapter?.chapter_index ?? -1; },
    saveProgress: () => saveProgress(),
    autoOpenLast,
    /* Reading mode "read": remember where the user scrolled to, without starting audio. */
    setReadPosition(ms) {
      if (!currentBook || opening || !Number.isFinite(ms)) return;
      textTimeMs = ms; reader.lastTime = ms;
      if (audio.loaded && !audio.playing) audio.seekMs(ms, { manual: false });
      saveProgress();
    },
    updateBadge,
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
    }
  }

  window.earApp = api;
  mountFontPreview(); mountScenarioRows();
  initHeaderDeclutter();
  updateShelfButton();
  if (api.offline) bindOfflineIndicator(api.offline);
  emit("ear:ready", api);

  /* v1.4А: start straight in the current book (no autoplay, section 14); an empty shelf opens the Shelf. */
  try {
    const progressCount = (await storage.all("progress").catch(() => [])).filter(item => library.find(item.book_id)).length;
    const startView = decideStartView({
      bookCount: library.books?.length || 0,
      lastBookKnown: Boolean(settings.lastBookId && library.find(settings.lastBookId)),
      progressCount
    });
    if (view === "library" && !currentBook) {
      if (startView === "reader") navigate("reader");
      else { navigate("library"); }
    }
  } catch (error) { notify("Не удалось открыть последнюю книгу: " + error.message); }
}

start().catch(error => {
  console.error(error);
  notify("Ошибка запуска: " + error.message);
});

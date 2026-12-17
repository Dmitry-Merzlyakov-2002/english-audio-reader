// Block 9A: thin SVG icon registry, theme metadata and small pure UI helpers.
// Every SVG is built with createElementNS from trusted static definitions;
// no user data is ever interpreted as markup.
const NS = "http://www.w3.org/2000/svg";

export const THEMES = Object.freeze([
  { id: "rammstein", name: "Rammstein", subtitle: "Industrial OLED", short: "Огонь" },
  { id: "rusty-parchment", name: "Rusty Lake", subtitle: "Пергамент", short: "Пергамент" },
  { id: "rusty-lake", name: "Rusty Lake", subtitle: "Ночное озеро", short: "Озеро" },
  { id: "midnight-glow", name: "Midnight Glow", subtitle: "Яндекс", short: "Свечение" },
  { id: "editorial-light", name: "Editorial", subtitle: "Золотое Яблоко", short: "Лайм" },
  { id: "stalker-pda", name: "S.T.A.L.K.E.R.", subtitle: "КПК Зоны", short: "Зона" }
]);
export const FONT_STYLES = Object.freeze([
  { id: "serif", name: "Книжный" },
  { id: "sans", name: "Современный" }
]);
export const FONT_GRID_COLUMNS = "repeat(3, minmax(0, 1fr))";
export const FONT_FAMILIES = Object.freeze([
  { id: "literata", name: "Literata", note: "Книжный", css: "'Literata', Georgia, serif" },
  { id: "lora", name: "Lora", note: "Винтажный · Rusty Lake", css: "'Lora', Georgia, serif" },
  { id: "merriweather", name: "Merriweather", note: "Плотный · OLED", css: "'Merriweather', Georgia, serif" },
  { id: "inter", name: "Inter", note: "Современный", css: "'Inter', system-ui, sans-serif" },
  { id: "jetbrains", name: "JetBrains Mono", note: "Печатная машинка · Paradox", css: "'JetBrains Mono', ui-monospace, monospace" },
  { id: "eb-garamond", name: "EB Garamond", note: "Классика · Гарамон", css: "'EB Garamond', Georgia, serif" },
  { id: "pt-serif", name: "PT Serif", note: "Чёткий · Кириллица", css: "'PT Serif', Georgia, serif" },
  { id: "source-serif", name: "Source Serif 4", note: "Редакторский", css: "'Source Serif 4', Georgia, serif" },
  { id: "fira-code", name: "Fira Code", note: "Моно · Лигатуры", css: "'Fira Code', ui-monospace, monospace" }
]);
export const APP_ICONS = Object.freeze([
  { id: "default", name: "Исходная", icon: "./icons/icon.svg", manifest: "./manifest.webmanifest" },
  { id: "raven", name: "Ворон", icon: "./icons/icon-raven.svg", manifest: "./manifest-raven.webmanifest" },
  { id: "cube", name: "Чёрный куб", icon: "./icons/icon-cube.svg", manifest: "./manifest-cube.webmanifest" },
  { id: "monolith", name: "Монолит", icon: "./icons/icon-monolith.svg", manifest: "./manifest-monolith.webmanifest" },
  { id: "wave", name: "Ночная волна", icon: "./icons/icon-wave.svg", manifest: "./manifest-wave.webmanifest" },
  { id: "editorial", name: "Минимализм", icon: "./icons/icon-editorial.svg", manifest: "./manifest-editorial.webmanifest" },
  { id: "zone", name: "КПК Зоны", icon: "./icons/icon-zone.svg", manifest: "./manifest-zone.webmanifest" }
]);
/* Builds a labelled radio-style picker. onPick(id) is called on tap. Text only (textContent). */
export function fontPicker(doc, current, onPick, compact = false) {
  const row = doc.createElement("div"); row.className = "font-picker" + (compact ? " is-compact" : ""); row.setAttribute("role", "radiogroup"); row.setAttribute("aria-label", "Шрифт книги"); row.style.gridTemplateColumns = FONT_GRID_COLUMNS;
  for (const font of FONT_FAMILIES) {
    const b = doc.createElement("button"); b.type = "button"; b.className = "font-chip"; b.dataset.fontPick = font.id; b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(current === font.id)); b.setAttribute("aria-pressed", String(current === font.id));
    const sample = doc.createElement("span"); sample.className = "font-sample"; sample.textContent = "Aa"; sample.style.fontFamily = font.css;
    const name = doc.createElement("span"); name.className = "font-name"; name.textContent = font.name;
    const note = doc.createElement("span"); note.className = "font-note"; note.textContent = font.note;
    b.append(sample, name, note); b.addEventListener("click", () => onPick(font.id)); row.append(b);
  }
  return row;
}

const P = (d, extra = {}) => ["path", { d, ...extra }];
const C = (cx, cy, r, extra = {}) => ["circle", { cx, cy, r, ...extra }];
const R = (x, y, width, height, rx = 0, extra = {}) => ["rect", { x, y, width, height, rx, ...extra }];
const FILL = { fill: "currentColor", stroke: "none" };

export const ICONS = Object.freeze({
  library: [P("M4.5 4v16M9 4v16"), P("M13.2 5.6l4.1-1.2 3.4 14.9-4.1 1.2z")],
  shelf: [R(4, 3.8, 16, 4.6, 1.3), R(5.5, 9.7, 13, 4.6, 1.3), R(3.5, 15.6, 17, 4.6, 1.3), P("M7.5 6.1h4M9 12h4M6.5 17.9h5")],
  "arrow-left": [P("M19 12H5.5"), P("M11 6l-6 6 6 6")],
  reader: [P("M3 5.5c3-1 6-1 9 1 3-2 6-2 9-1V19c-3-1-6-1-9 1-3-2-6-2-9-1z"), P("M12 6.5V20")],
  words: [R(4, 8, 12, 12, 2), P("M8 4.5h11a1 1 0 0 1 1 1V16")],
  profile: [C(12, 8.2, 3.7), P("M5 20c0-3.700 3.100-6 7-6s7 2.300 7 6")],
  settings: [P("M10.3 3.5h3.4l.5 2.3 1.6.9 2.2-.8 1.700 2.900-1.700 1.500v3.400l1.700 1.500-1.700 2.900-2.200-.8-1.600.9-.5 2.300h-3.400l-.5-2.300-1.600-.9-2.200.8-1.700-2.900 1.700-1.500v-3.400l-1.700-1.500 1.700-2.900 2.200.8 1.600-.9z"), C(12, 12, 3)],
  plus: [P("M12 5v14M5 12h14")],
  more: [C(5.500, 12, 1.200, FILL), C(12, 12, 1.200, FILL), C(18.500, 12, 1.200, FILL)],
  "more-vertical": [C(12, 5.500, 1.200, FILL), C(12, 12, 1.200, FILL), C(12, 18.500, 1.200, FILL)],
  play: [P("M8 5.500v13l11-6.500z", { fill: "currentColor" })],
  pause: [R(6.500, 5, 3.600, 14, 1, FILL), R(13.900, 5, 3.600, 14, 1, FILL)],
  back5: [P("M4 12a8 8 0 1 0 2.800-6.100"), P("M4 4.500V9h4.500")],
  forward5: [P("M20 12a8 8 0 1 1-2.800-6.100"), P("M20 4.500V9h-4.500")],
  skipprev: [P("M6 5v14"), P("M19 5.500v13L9 12z", { fill: "currentColor" })],
  skipnext: [P("M18 5v14"), P("M5 5.500v13L15 12z", { fill: "currentColor" })],
  repeat: [P("M17 3.500l3 3-3 3"), P("M4 11V9.500a3 3 0 0 1 3-3h13"), P("M7 20.500l-3-3 3-3"), P("M20 13v1.500a3 3 0 0 1-3 3H4")],
  loop: [P("M17 3.500l3 3-3 3"), P("M4 11V9.500a3 3 0 0 1 3-3h13"), P("M7 20.500l-3-3 3-3"), P("M20 13v1.500a3 3 0 0 1-3 3H4")],
  moon: [P("M20 14.500A8 8 0 1 1 9.500 4a6.500 6.500 0 0 0 10.500 10.500z")],
  bookmark: [P("M7 4h10v16l-5-3.500L7 20z")],
  search: [C(11, 11, 6), P("M20 20l-4.200-4.200")],
  list: [P("M9 6h11M9 12h11M9 18h11"), P("M4.500 6h.01M4.500 12h.01M4.500 18h.01")],
  blur: [P("M12 3.500s6 6.200 6 10.500a6 6 0 0 1-12 0c0-4.300 6-10.500 6-10.500z"), P("M9 14.500a3 3 0 0 0 2.500 2.700")],
  speaker: [P("M4 9.500h3.500L12 6v12l-4.500-3.500H4z"), P("M15.500 9a4 4 0 0 1 0 6"), P("M18 6.500a8 8 0 0 1 0 11")],
  headphones: [P("M4 15v-3a8 8 0 0 1 16 0v3"), R(4, 14, 3.500, 6, 1.200), R(16.500, 14, 3.500, 6, 1.200)],
  star: [P("M12 3.500l2.600 5.500 5.900.7-4.400 4 1.300 5.800L12 16.600l-5.400 2.900 1.300-5.800-4.400-4 5.900-.7z")],
  "star-fill": [P("M12 3.500l2.600 5.500 5.900.7-4.400 4 1.300 5.800L12 16.600l-5.400 2.900 1.300-5.800-4.400-4 5.900-.7z", { fill: "currentColor" })],
  undo: [P("M9 7L4 12l5 5"), P("M4 12h9a6 6 0 0 1 6 6v1")],
  check: [P("M5 12.500l4.500 4.500L19 7.500")],
  bolt: [P("M13 3L5 14h6l-1 7 8-11h-6z")],
  flame: [P("M12 3c1 3.500 5.500 5.500 5.500 10.500a5.500 5.500 0 0 1-11 0c0-2.500 1.200-3.800 2.500-5 .2 1.800 1 2.800 2 3 0-3 .5-5.500 1-8.500z", { fill: "#ff7a1a", stroke: "#ff7a1a" })],
  close: [P("M6 6l12 12M18 6L6 18")],
  trash: [P("M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13")],
  replace: [P("M4 12a8 8 0 0 1 14-5.200l2 2.200"), P("M20 4v5h-5"), P("M20 12a8 8 0 0 1-14 5.200l-2-2.200"), P("M4 20v-5h5")],
  chevron: [P("M7 10l5 5 5-5")],
  sun: [C(12, 12, 4), P("M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300l1.800 1.800M16.900 16.900l1.800 1.800M18.700 5.300l-1.800 1.800M7.100 16.900l-1.800 1.800")],
  cube: [P("M12 3l8 4.500v9L12 21l-8-4.500v-9z"), P("M4 7.500l8 4.500 8-4.500M12 12v9")],
  raven: [P("M4 15c3 .5 6-1.500 7.500-5 .8-1.800 2.500-3 4.500-3l3.500-1.500-1 3c.5 3-1 6.500-5 8.500l-1 3.500-1.500-3.500c-2.500.5-5-.5-6.500-2z"), C(15.500, 8.500, .6, FILL)],
  clock: [C(12, 12, 8.500), P("M12 7v5l3.500 2")],
  pda: [R(6, 3, 12, 18, 2), R(8.500, 7.500, 7, 8, 1), P("M9 5h6M10 19h4")]
});

const DECOR_NAMES = Object.freeze({
  rammstein: "cube", "rusty-parchment": "raven", "rusty-lake": "clock", "midnight-glow": "headphones", "editorial-light": "bookmark", "stalker-pda": "pda"
});

function create(tag, attrs = {}) {
  const el = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value));
  return el;
}

export function icon(name, { size = 22, className = "", strokeWidth = 1.75 } = {}) {
  const parts = ICONS[name];
  if (!parts) throw new Error("Неизвестная иконка: " + name);
  const svg = create("svg", {
    viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor",
    "stroke-width": strokeWidth, "stroke-linecap": "round", "stroke-linejoin": "round",
    "aria-hidden": "true", focusable: "false"
  });
  svg.setAttribute("class", ("ui-icon ui-icon-" + name + " " + className).trim());
  for (const [tag, attrs] of parts) svg.append(create(tag, attrs));
  return svg;
}

export function setIcon(button, name, { label, size = 22 } = {}) {
  if (label) { button.setAttribute("aria-label", label); button.title = label; }
  const old = button.querySelector(":scope > .ui-icon");
  const next = icon(name, { size });
  if (old) old.replaceWith(next); else button.prepend(next);
  button.dataset.iconName = name;
  return next;
}

export function decoration(name = "cube", size = 180) {
  const svg = icon(DECOR_NAMES[name] || name, { size, className: "theme-decor-icon", strokeWidth: 1 });
  svg.setAttribute("aria-hidden", "true");
  return svg;
}
export function mountDecor(host, theme) {
  if (!host) return null;
  host.querySelector(":scope > .theme-decor")?.remove();
  const wrapper = document.createElement("div");
  wrapper.className = "theme-decor"; wrapper.setAttribute("aria-hidden", "true");
  wrapper.append(decoration(theme));
  host.append(wrapper);
  return wrapper;
}

export function mountStaticIcons(root = document) {
  for (const node of root.querySelectorAll?.("[data-icon]") || []) {
    const name = node.dataset.icon;
    if (!ICONS[name] || node.querySelector?.(":scope > .ui-icon")) continue;
    node.prepend(icon(name, { size: Number(node.dataset.iconSize) || 22 }));
  }
}

// Existing dynamic modules still contain a few leading emoji labels. This
// presentation layer swaps only recognised leading symbols for matching SVG.
const EMOJI_ICONS = [
  [/^🔊\s*/u, "speaker"], [/^🎧\s*/u, "headphones"], [/^★\s*/u, "star-fill"], [/^☆\s*/u, "star"],
  [/^↩️\s*/u, "undo"], [/^⚡\s*/u, "bolt"], [/^🔖\s*/u, "bookmark"], [/^🔁\s*/u, "loop"],
  [/^🌙\s*/u, "moon"], [/^▶\s*/u, "play"], [/^⏸\s*/u, "pause"], [/^🌅\s*/u, "sun"], [/^☀️\s*/u, "sun"]
];
export function iconForLeadingSymbol(text) {
  for (const [pattern, name] of EMOJI_ICONS) if (pattern.test(text)) return { name, text: text.replace(pattern, "") };
  return null;
}
export function decorateButton(button) {
  const first = button.firstChild;
  if (!first || first.nodeType !== 3 || button.classList?.contains("chunk-play") || button.hasAttribute?.("data-action") || button.closest?.("#night-peek")) return false;
  const found = iconForLeadingSymbol(first.nodeValue || "");
  if (!found) return false;
  first.nodeValue = found.text;
  const svg = icon(found.name, { size: 18, className: "inline-icon" });
  button.prepend(svg);
  if (!found.text.trim() && !button.getAttribute("aria-label")) button.setAttribute("aria-label", found.name);
  return true;
}
export function installEmojiIcons(root = document.body, win = globalThis) {
  const pending = new Set(); let scheduled = false;
  const flush = () => {
    scheduled = false;
    for (const node of pending) {
      if (node.tagName === "BUTTON") decorateButton(node);
      for (const button of node.querySelectorAll?.("button") || []) decorateButton(button);
    }
    pending.clear();
  };
  const queue = node => {
    if (node.nodeType !== 1) return;
    pending.add(node);
    if (!scheduled) { scheduled = true; (win.requestAnimationFrame || (fn => setTimeout(fn, 16)))(flush); }
  };
  const observer = new win.MutationObserver(records => {
    for (const record of records) {
      if (record.type === "childList") for (const node of record.addedNodes) queue(node);
      if (record.type === "characterData") queue(record.target.parentElement || record.target);
    }
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  queue(root);
  return () => observer.disconnect();
}

/* Pure helpers used by app.js, library.js, reader.js and tests. */
export const miniPlayerVisible = ({ playing, view }) => Boolean(playing) && view !== "reader";
export const shouldShowAttachButton = status => !["opfs", "session-only"].includes(status);
export const audioBadgeText = status => ["opfs", "session-only"].includes(status) ? "Аудио в памяти" : "";
export const isInteractiveTarget = target => Boolean(target?.closest?.(".w, button, a, input, select, textarea, summary, [role='button'], details > *:not(summary)"));
export function immersiveStep(state, scrollTop, { enabled = true, threshold = 24, reveal = 10 } = {}) {
  const next = { last: state?.last ?? 0, travel: state?.travel ?? 0, hidden: Boolean(state?.hidden) };
  if (!enabled) return { last: scrollTop, travel: 0, hidden: false };
  const delta = scrollTop - next.last;
  next.last = scrollTop;
  if (scrollTop <= 8) return { ...next, travel: 0, hidden: false };
  if (!delta) return next;
  if (Math.sign(delta) !== Math.sign(next.travel || delta)) next.travel = 0;
  next.travel += delta;
  if (next.travel > threshold) next.hidden = true;
  else if (next.travel < -reveal) next.hidden = false;
  return next;
}

export const FALLBACK_AMBIENT = Object.freeze(["#2dd4bf", "#8b5cf6"]);
const hex = n => n.toString(16).padStart(2, "0");
export const rgbHex = ([r, g, b]) => "#" + hex(r) + hex(g) + hex(b);
export function dominantFromPixels(data, fallback = FALLBACK_AMBIENT) {
  const bins = new Map();
  for (let i = 0; i + 3 < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha < 160) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const max = Math.max(r, g, b), min = Math.min(r, g, b), saturation = max ? (max - min) / max : 0;
    if (max < 36 || (max > 238 && saturation < .08)) continue;
    const key = [r >> 4, g >> 4, b >> 4].join(",");
    const bin = bins.get(key) || { count: 0, r: 0, g: 0, b: 0, score: 0 };
    bin.count++; bin.r += r; bin.g += g; bin.b += b; bin.score += .35 + saturation;
    bins.set(key, bin);
  }
  const ranked = [...bins.values()].sort((a, b) => b.score - a.score).map(bin => [bin.r / bin.count, bin.g / bin.count, bin.b / bin.count].map(Math.round));
  if (!ranked.length) return [...fallback];
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const first = ranked[0], second = ranked.find(color => distance(color, first) > 70);
  return [rgbHex(first), second ? rgbHex(second) : rgbHex(first.map(v => Math.min(255, Math.round(v * .72 + 40))))];
}
const colorCache = new Map();
export async function extractDominantColors(url, fallback = FALLBACK_AMBIENT) {
  if (!url || !globalThis.document) return [...fallback];
  if (colorCache.has(url)) return colorCache.get(url);
  const promise = new Promise(resolve => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas"); canvas.width = canvas.height = 24;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        context.drawImage(image, 0, 0, 24, 24);
        resolve(dominantFromPixels(context.getImageData(0, 0, 24, 24).data, fallback));
      } catch { resolve([...fallback]); }
    };
    image.onerror = () => resolve([...fallback]);
    image.src = url;
  });
  colorCache.set(url, promise);
  return promise;
}
export function applyAmbient(element, colors = FALLBACK_AMBIENT) {
  element.style.setProperty("--ambient-1", colors[0] || FALLBACK_AMBIENT[0]);
  element.style.setProperty("--ambient-2", colors[1] || FALLBACK_AMBIENT[1]);
}
export function streakFromHistory(history = {}, now = Date.now()) {
  const key = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const date = new Date(now); if (!(history[key(date)] > 0)) date.setDate(date.getDate() - 1);
  let count = 0;
  while (history[key(date)] > 0 && count < 366) { count++; date.setDate(date.getDate() - 1); }
  return count;
}

if (globalThis.document?.readyState) {
  const start = () => mountStaticIcons(document);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
}


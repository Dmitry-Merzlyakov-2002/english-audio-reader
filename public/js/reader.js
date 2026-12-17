import { fetchJSON, resolvePath } from "./storage.js";
import { icon, immersiveStep, isInteractiveTarget } from "./icons.js";

const node = (tag, text, className) => {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  if (className) result.className = className;
  return result;
};

const normalize = text => String(text)
  .normalize("NFKC")
  .toLocaleLowerCase("en")
  .replace(/[’‘]/g, "'");

const tokens = text =>
  normalize(text).match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) || [];

export const cleanWord = text => tokens(text).join(" ");

function upperBound(array, time, getStart) {
  let left = 0;
  let right = array.length;
  while (left < right) {
    const middle = (left + right) >>> 1;
    if (getStart(array[middle]) <= time) left = middle + 1;
    else right = middle;
  }
  return left;
}

function replacementMatches(chunk) {
  const flat = [];
  chunk.words.forEach((word, wordIndex) => {
    for (const token of tokens(word[0])) {
      flat.push({ token, wordIndex });
    }
  });
  const result = new Map();
  for (const replacement of chunk.replacements || []) {
    const sequence = tokens(replacement.to);
    if (!sequence.length) continue;
    for (let start = 0; start <= flat.length - sequence.length; start++) {
      if (sequence.every((token, offset) =>
        flat[start + offset].token === token)) {
        for (let offset = 0; offset < sequence.length; offset++) {
          const index = flat[start + offset].wordIndex;
          if (!result.has(index)) result.set(index, replacement);
        }
      }
    }
  }
  return result;
}

function wordGroups(words) {
  const groups = [];
  words.forEach((word, index) => {
    let group = groups[groups.length - 1];
    if (!group || group.start !== word[1]) {
      group = { start: word[1], index, zeroIndex: -1, end: word[2] };
      groups.push(group);
    }
    group.index = index;
    group.end = word[2];
    if (word[1] === word[2] && group.zeroIndex < 0) group.zeroIndex = index;
  });
  return groups;
}


export function highlightTime(timeMs, offsetMs = 0) {
  const offset = Number.isFinite(offsetMs) ? Math.min(600, Math.max(-600, offsetMs)) : 0;
  return Math.max(0, timeMs + offset);
}

export function endsSentence(text, nextText = "") {
  const word = String(text).replace(/["'’”»\)\]\}]+$/gu, "").replace(/^["'‘“«\(\[\{]+/gu, "");
  if (/[!?…]$/.test(word) || /\.{3}$/.test(word)) return true;
  if (!word.endsWith(".")) return false;
  if (/^(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|no|fig)\.$/i.test(word)) return false;
  if (/^(?:[a-z]\.){2,}$/i.test(word) || /^[A-Z]\.$/.test(word)) return false;
  return true;
}

export function smartResumePoint(chapter, currentTimeMs, depth = "scene") {
  const chunks = chapter?.chunks || [];
  const start = Number(chapter?.start_ms) || 0;
  const now = Math.max(start, currentTimeMs);
  const groups = []; const words = [];
  let currentGroup = -1, firstText = null;
  chunks.forEach((chunk, ci) => {
    if (chunk.type === "chapter_header" || !chunk.text?.trim()) return;
    if (!firstText) firstText = { ci, startMs: chunk.start_ms, wordStart: words.length };
    const id = typeof chunk.para_id === "string" ? chunk.para_id.trim() : "";
    let gi = groups.length;
    if (id) {
      if (!groups.length || groups.at(-1).id !== id) groups.push({ id, ci, startMs: chunk.start_ms, wordStart: words.length });
      gi = groups.length - 1;
    }
    if (chunk.start_ms <= now) currentGroup = gi;
    for (const tuple of chunk.words || []) words.push({ text: tuple[0], start: tuple[1], end: tuple[2], gi });
  });
  if (!firstText) return { timeMs: Math.min(now, currentTimeMs), label: "", sentences: 0 };
  const target = currentGroup <= 0 ? firstText : groups[Math.min(currentGroup - 1, groups.length - 1)] || firstText;
  const boundaries = [];
  for (let wi = target.wordStart; wi < words.length; wi++) {
    const word = words[wi];
    if (word.start > now) break;
    if (word.end <= now && endsSentence(word.text, words[wi + 1]?.text)) boundaries.push(wi);
  }
  let timeMs = target.startMs; let label = "Умное продолжение: −1 абзац";
  if (depth === "short" && boundaries.length > 0) {
    const boundary = boundaries.at(-Math.min(2, boundaries.length));
    const next = words[boundary + 1];
    timeMs = next?.start ?? words[boundary].start;
    label = "Умное продолжение: −" + Math.min(2, boundaries.length) + " предл.";
    return { timeMs: Math.max(start, Math.min(timeMs, currentTimeMs)), label, sentences: Math.min(2, boundaries.length) };
  }
  if (boundaries.length > 5) {
    const boundary = boundaries.at(-5);
    const next = words[boundary + 1];
    timeMs = next?.start ?? words[boundary].start;
    label = "Умное продолжение: −4 предл.";
  }
  return { timeMs: Math.max(start, Math.min(timeMs, currentTimeMs)), label, sentences: boundaries.length };
}

export class Reader {
  constructor({
    container,
    scrollContainer,
    returnButton,
    audio,
    settings,
    onWordTap,
    onChapterChange,
    notify
  }) {
    this.container = container;
    this.scroll = scrollContainer;
    this.returnButton = returnButton;
    this.audio = audio;
    this.settings = settings;
    this.onWordTap = onWordTap || (() => {});
    this.onChapterChange = onChapterChange || (() => {});
    this.notify = notify || (() => {});
    this.book = null;
    this.meta = null;
    this.metaUrl = null;
    this.chapter = null;
    this.cache = new Map();
    this.pending = new Map();
    this.generation = 0;
    this.requestedIndex = -1;
    this.failedIndex = -1;
    this.chunkElements = [];
    this.wordElements = [];
    this.matches = [];
    this.groups = [];
    this.chunkIndex = -1;
    this.wordIndex = -1;
    this.selectedIndex = -1;
    this.follow = true;
    this.lastTime = 0;
    this.lastScrollChunk = -1;
    this.immersive = { last: 0, travel: 0, hidden: false };
    this.programmaticUntil = 0;
    this.playIcon = icon("play", { size: 18 });

    const suspend = () => {
      if (!this.book) return;
      this.follow = false;
      this.updateReturn();
    };
    this.scroll.addEventListener("touchstart", suspend, { passive: true });
    this.scroll.addEventListener("wheel", suspend, { passive: true });
    this.scroll.addEventListener("pointerdown", event => {
      if (event.pointerType === "mouse" && event.target === this.scroll) suspend();
    });
    this.scroll.addEventListener("keydown", event => {
      if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "]
          .includes(event.key)) suspend();
    });
    this.returnButton.addEventListener("click", () => this.returnToCurrent());
    this.scroll.addEventListener("scroll", () => {
      this.handleImmersiveScroll();
      if (this.returnRaf) return;
      this.returnRaf = requestAnimationFrame(() => { this.returnRaf = 0; this.updateReturn(); });
    }, { passive: true });
    this.scroll.addEventListener("click", event => {
      if (this.immersive.hidden && !isInteractiveTarget(event.target)) this.setChromeHidden(false);
    });
    this.container.addEventListener("click", event => this.handleClick(event));
    this.container.addEventListener("dblclick", event => {
      const chunk = event.target.closest("[data-chunk-index]");
      if (chunk) this.seekChunk(Number(chunk.dataset.chunkIndex));
    });
  }

  updateReturn() {
    const btn = this.returnButton;
    if (!btn) return;
    const active = this.chunkIndex >= 0 ? this.chunkElements[this.chunkIndex] : null;
    if (this.follow || !active || !active.isConnected || !this.scroll.clientHeight) { btn.hidden = true; return; }
    const outer = this.scroll.getBoundingClientRect(), rect = active.getBoundingClientRect();
    const topOffset = outer.top - 40, bottomOffset = outer.bottom + 40;
    btn.hidden = !(rect.bottom < topOffset || rect.top > bottomOffset);
  }

  setOnWordTap(callback) {
    this.onWordTap = callback;
  }

  setBook(book, meta, metaUrl) {
    this.generation++;
    this.book = book;
    this.meta = meta;
    this.metaUrl = metaUrl;
    this.chapter = null;
    this.cache.clear();
    this.pending.clear();
    this.requestedIndex = -1;
    this.failedIndex = -1;
    this.chunkIndex = -1;
    this.wordIndex = -1;
    this.selectedIndex = -1;
    this.lastScrollChunk = -1;
    this.follow = true;
    this.returnButton.hidden = true;
    this.setChromeHidden(false);
    this.container.replaceChildren(node("p", "Загрузка главы…", "reader-loading"));
  }

  updateSettings(settings) {
    this.settings = settings;
    if (settings.immersiveScroll === false && this.immersive.hidden) this.setChromeHidden(false);
    this.sync(this.lastTime);
  }

  setChromeHidden(hidden) {
    this.immersive = { last: this.scroll.scrollTop, travel: 0, hidden: Boolean(hidden) };
    document.dispatchEvent(new CustomEvent("ear:immersive", { detail: { hidden: Boolean(hidden) } }));
  }

  handleImmersiveScroll() {
    const top = this.scroll.scrollTop;
    if (performance.now() < this.programmaticUntil) { this.immersive.last = top; return; }
    const enabled = this.settings?.immersiveScroll !== false;
    const next = immersiveStep(this.immersive, top, { enabled });
    const changed = next.hidden !== this.immersive.hidden;
    this.immersive = next;
    if (changed) document.dispatchEvent(new CustomEvent("ear:immersive", { detail: { hidden: next.hidden } }));
  }

  chapterAt(timeMs) {
    if (!this.meta?.chapters.length) return -1;
    const chapters = this.meta.chapters;
    const index = upperBound(chapters, timeMs, chapter => chapter.start_ms) - 1;
    return Math.min(chapters.length - 1, Math.max(0, index));
  }

  async loadChapter(index) {
    if (this.cache.has(index)) {
      const value = this.cache.get(index);
      this.cache.delete(index);
      this.cache.set(index, value);
      return value;
    }
    if (this.pending.has(index)) return this.pending.get(index);
    const descriptor = this.meta.chapters[index];
    if (!descriptor) throw new Error("Глава не найдена.");

    const generation = this.generation;
    const bookId = this.book.book_id;
    const promise = fetchJSON(resolvePath(descriptor.file, this.metaUrl))
      .then(data => {
        if (data.schema_version !== "1.0" ||
            data.book_id !== bookId ||
            data.chapter_index !== index ||
            data.chapter_id !== descriptor.chapter_id ||
            !Array.isArray(data.chunks)) {
          throw new Error("JSON главы не соответствует метаданным.");
        }
        let previousStart = -Infinity;
        for (const chunk of data.chunks) {
          if (typeof chunk.text !== "string" ||
              !Array.isArray(chunk.words) ||
              !Number.isFinite(chunk.start_ms) ||
              !Number.isFinite(chunk.end_ms) ||
              chunk.end_ms < chunk.start_ms ||
              chunk.start_ms < previousStart) {
            throw new Error("Некорректный чанк главы.");
          }
          previousStart = chunk.start_ms;
          let previousWordStart = -Infinity;
          for (const word of chunk.words) {
            if (!Array.isArray(word) || typeof word[0] !== "string" ||
                !Number.isFinite(word[1]) || !Number.isFinite(word[2]) ||
                word[2] < word[1] || word[1] < previousWordStart) {
              throw new Error("Некорректные временные метки слов.");
            }
            previousWordStart = word[1];
          }
        }
        if (generation === this.generation) {
          this.cache.set(index, data);
          while (this.cache.size > 3) {
            this.cache.delete(this.cache.keys().next().value);
          }
        }
        return data;
      })
      .finally(() => {
        if (generation === this.generation &&
            this.pending.get(index) === promise) {
          this.pending.delete(index);
        }
      });
    this.pending.set(index, promise);
    return promise;
  }

  async showChapter(index) {
    if (!this.meta?.chapters[index]) throw new Error("Нет такой главы.");
    const generation = this.generation;
    this.requestedIndex = index;
    this.failedIndex = -1;

    if (!this.chapter) {
      this.container.replaceChildren(node("p", "Загрузка главы…", "reader-loading"));
    }

    try {
      const chapter = await this.loadChapter(index);
      if (generation !== this.generation || this.requestedIndex !== index) return;
      this.chapter = chapter;
      this.render(chapter);
      this.requestedIndex = -1;
      this.failedIndex = -1;
      this.onChapterChange(chapter);
      document.dispatchEvent(new CustomEvent("ear:chapterchange", {
        detail: { bookId: this.book.book_id, chapter }
      }));
      this.sync(this.lastTime);
    } catch (error) {
      if (generation !== this.generation || this.requestedIndex !== index) return;
      this.requestedIndex = -1;
      this.failedIndex = index;
      this.chapter = null;
      this.chunkIndex = -1;
      this.wordIndex = -1;
      this.audio.setChunk(null);
      const box = node("div", undefined, "reader-error");
      const retry = node("button", "Повторить загрузку");
      retry.type = "button";
      retry.addEventListener("click", () => {
        this.showChapter(index).catch(err => this.notify(err.message));
      });
      box.append(node("p", error.message), retry);
      this.container.replaceChildren(box);
      throw error;
    }
  }

  render(chapter) {
    const fragment = document.createDocumentFragment();
    this.chunkElements = [];
    this.wordElements = [];
    this.matches = [];
    this.groups = [];
    this.chunkIndex = -1;
    this.wordIndex = -1;
    this.selectedIndex = -1;
    this.lastScrollChunk = -1;

    let paragraph = null;
    let paragraphId = Symbol("none");

    chapter.chunks.forEach((chunk, ci) => {
      const isHeader = chunk.type === "chapter_header";
      if (isHeader) {
        paragraph = node("h2");
        paragraphId = Symbol("header");
        fragment.append(paragraph);
      } else if (!paragraph || paragraph.tagName !== "P" ||
                 chunk.para_id === null || chunk.para_id !== paragraphId) {
        if (chunk.scene_break) {
          const divider = node("div", "* * *", "scene-break");
          divider.setAttribute("aria-hidden", "true");
          fragment.append(divider);
        }
        paragraph = node("p");
        paragraphId = chunk.para_id;
        fragment.append(paragraph);
      } else if (paragraph.lastChild &&
                 !/\s$/.test(paragraph.textContent || "") &&
                 !/^\s/.test(chunk.text)) {
        paragraph.append(document.createTextNode(" "));
      }

      const span = node("span", undefined, "chunk");
      span.dataset.chunkIndex = String(ci);
      this.chunkElements[ci] = span;
      this.wordElements[ci] = [];
      this.matches[ci] = replacementMatches(chunk);
      this.groups[ci] = wordGroups(chunk.words);

      if (chunk.type === "dialogue" &&
          chunk.speaker && chunk.speaker !== "NARRATOR") {
        const label = chunk.speaker.toLowerCase().split("_")
          .map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
        const badge = node("span", label, "speaker-badge");
        const cssName = chunk.speaker.toLowerCase().replaceAll("_", "-");
        badge.style.color = `var(--speaker-${cssName}, var(--muted))`;
        span.append(badge);
      }

      let offset = 0;
      chunk.words.forEach((word, wi) => {
        if (!word[0]) return;
        const position = chunk.text.indexOf(word[0], offset);
        if (position < 0) return;
        if (position > offset) {
          span.append(document.createTextNode(chunk.text.slice(offset, position)));
        }
        const wordSpan = node("span", word[0], "w");
        wordSpan.dataset.ci = String(ci);
        wordSpan.dataset.wi = String(wi);
        if (this.matches[ci].has(wi)) {
          wordSpan.classList.add("word-simplified");
        }
        span.append(wordSpan);
        this.wordElements[ci][wi] = wordSpan;
        offset = position + word[0].length;
      });
      if (offset < chunk.text.length) {
        span.append(document.createTextNode(chunk.text.slice(offset)));
      }

      const play = node("button", undefined, "chunk-play");
      play.append(this.playIcon.cloneNode(true));
      play.type = "button";
      play.dataset.seekChunk = String(ci);
      play.setAttribute("aria-label", "Перейти к началу этой фразы");
      span.append(play);
      paragraph.append(span);
    });

    this.container.lang = "en";
    this.container.replaceChildren(fragment);
    this.programmaticUntil = performance.now() + 120;
    if (this.follow) this.scroll.scrollTop = 0;
    this.immersive = { last: this.scroll.scrollTop, travel: 0, hidden: this.immersive.hidden };
  }

  activeChunkAt(timeMs) {
    const chunks = this.chapter?.chunks;
    if (!chunks?.length) return -1;
    let index = upperBound(chunks, timeMs, chunk => chunk.start_ms) - 1;
    if (index < 0) return -1;

    let first = index;
    while (first > 0 && chunks[first - 1].start_ms === chunks[index].start_ms) {
      first--;
    }

    for (let candidate = index; candidate >= first; candidate--) {
      const chunk = chunks[candidate];
      if (timeMs < chunk.end_ms && chunk.type !== "chapter_header") return candidate;
    }
    for (let candidate = index; candidate >= first; candidate--) {
      const chunk = chunks[candidate];
      if (timeMs < chunk.end_ms) return candidate;
    }
    return -1;
  }

  activeWordAt(ci, timeMs) {
    const groups = this.groups[ci];
    if (!groups?.length) return -1;
    const index = upperBound(groups, timeMs, group => group.start) - 1;
    if (index < 0) return -1;
    const group = groups[index];
    if (group.zeroIndex >= 0) {
      const nextStart = groups[index + 1]?.start ??
        this.chapter.chunks[ci].end_ms;
      return timeMs < nextStart ? group.zeroIndex : -1;
    }
    return timeMs < group.end ? group.index : -1;
  }

  sync(globalTimeMs) {
    this.lastTime = globalTimeMs;
    let timeMs = highlightTime(globalTimeMs, this.settings.bluetoothOffsetMs);
    if (!this.meta) return;
    const targetIndex = this.chapterAt(globalTimeMs);
    const bounds = this.meta.chapters[targetIndex];
    if (bounds) timeMs = Math.max(bounds.start_ms, Math.min(timeMs, bounds.end_ms - 0.001));
    if (targetIndex < 0) return;

    if (this.chapter?.chapter_index !== targetIndex) {
      if (this.requestedIndex !== targetIndex && this.failedIndex !== targetIndex) {
        this.showChapter(targetIndex).catch(error => this.notify(error.message));
      }
      return;
    }

    const ci = this.activeChunkAt(timeMs);
    const wi = ci >= 0 && this.settings.karaoke && this.settings.highlightUnit !== "phrase"
      ? this.activeWordAt(ci, timeMs) : -1;
    const changed = ci !== this.chunkIndex;

    if (changed || wi !== this.wordIndex) {
      this.wordElements[this.chunkIndex]?.[this.wordIndex]
        ?.classList.remove("word-active");
      if (changed) {
        this.chunkElements[this.chunkIndex]?.classList.remove("chunk-active");
        this.chunkElements[ci]?.classList.add("chunk-active");
      }
      this.chunkIndex = ci;
      this.wordIndex = wi;
      this.wordElements[ci]?.[wi]?.classList.add("word-active");
      this.audio.setChunk(ci >= 0 ? this.chapter.chunks[ci] : null);
      this.updateReturn();
    }

    if (ci >= 0 && this.follow && this.lastScrollChunk !== ci &&
        !document.hidden && this.scroll.clientHeight > 0) {
      this.scrollToChunk(ci);
    }

    const descriptor = this.meta.chapters[targetIndex];
    const fraction = (timeMs - descriptor.start_ms) /
      Math.max(1, descriptor.end_ms - descriptor.start_ms);

    if (fraction >= 0.8 && this.meta.chapters[targetIndex + 1]) {
      this.loadChapter(targetIndex + 1).catch(() => {});
    }
  }

  scrollToChunk(ci, force = false) {
    const target = this.chunkElements[ci];
    if (!target || !this.scroll.clientHeight) return;
    const outer = this.scroll.getBoundingClientRect();
    const inner = target.getBoundingClientRect();
    const relative = inner.top - outer.top;
    const desired = this.scroll.clientHeight * 0.27;
    this.lastScrollChunk = ci;

    if (!force && relative >= desired - 35 &&
        relative <= this.scroll.clientHeight * 0.52) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.programmaticUntil = performance.now() + (reduced ? 200 : 900);
    this.scroll.scrollTo({
      top: Math.max(0, this.scroll.scrollTop + relative - desired),
      behavior: reduced ? "auto" : "smooth"
    });
  }

  returnToCurrent() {
    this.follow = true;
    this.returnButton.hidden = true;
    this.lastScrollChunk = -1;
    if (this.chunkIndex >= 0) this.scrollToChunk(this.chunkIndex, true);
  }

  async getSmartResumePoint(timeMs) {
    const index = this.chapterAt(timeMs);
    if (index < 0) return { timeMs, label: "" };
    const chapter = this.chapter?.chapter_index === index ? this.chapter : await this.loadChapter(index);
    return smartResumePoint(chapter, timeMs, this.settings.smartResumeDepth || "scene");
  }

  clearBook() {
    this.generation++;
    this.book = null; this.meta = null; this.chapter = null;
    this.cache.clear(); this.pending.clear(); this.requestedIndex = -1; this.failedIndex = -1;
    this.chunkIndex = -1; this.wordIndex = -1; this.audio.setChunk(null);
    this.container.replaceChildren(node("p", "Выберите книгу в библиотеке.", "empty-state"));
  }

  getActive() {
    return {
      chapter: this.chapter,
      chunk: this.chapter?.chunks[this.chunkIndex] || null,
      chunkIndex: this.chunkIndex,
      wordIndex: this.wordIndex
    };
  }

  selectChunk(ci) {
    this.chunkElements[this.selectedIndex]?.classList.remove("chunk-selected");
    this.selectedIndex = ci;
    this.chunkElements[ci]?.classList.add("chunk-selected");
  }

  seekChunk(ci, { play = false } = {}) {
    const chunk = this.chapter?.chunks[ci];
    if (!chunk) return;
    this.selectChunk(ci);
    if (!this.audio.loaded) {
      this.notify("Подключите аудио в библиотеке.");
      return;
    }
    this.audio.seekMs(chunk.start_ms);
    if (play) {
      this.follow = true;
      this.returnButton.hidden = true;
      this.audio.play().catch(error => this.notify(error.message));
    }
  }

  stepChunk(delta) {
    const chunks = this.chapter?.chunks;
    if (!chunks?.length) return false;
    let idx = this.chunkIndex >= 0 ? this.chunkIndex : this.activeChunkAt(this.lastTime);
    if (idx < 0) idx = delta > 0 ? -1 : chunks.length;
    const cur = chunks[idx];
    let j = idx + delta;
    if (cur) {
      while (j > 0 && j < chunks.length - 1 && (delta < 0 ? chunks[j].start_ms >= cur.start_ms : chunks[j].start_ms <= cur.start_ms)) j += delta;
    }
    if (j < 0) j = 0;
    if (j >= chunks.length) { this.notify("Это последняя фраза главы."); return false; }
    if (delta > 0 && cur && chunks[j].start_ms <= cur.start_ms) { this.notify("Это последняя фраза главы."); return false; }
    const wasPlaying = this.audio.playing;
    this.follow = true;
    this.returnButton.hidden = true;
    this.selectChunk(j);
    this.audio.seekMs(chunks[j].start_ms);
    if (wasPlaying) this.audio.play().catch(error => this.notify(error.message));
    return true;
  }

  handleClick(event) {
    const seek = event.target.closest("[data-seek-chunk]");
    if (seek) {
      this.seekChunk(Number(seek.dataset.seekChunk), { play: true });
      return;
    }
    const wordEl = event.target.closest(".w");
    if (!wordEl || !this.container.contains(wordEl)) return;
    const ci = Number(wordEl.dataset.ci);
    const wi = Number(wordEl.dataset.wi);
    const chunk = this.chapter?.chunks[ci];
    if (!chunk?.words[wi]) return;
    this.selectChunk(ci);
    const payload = {
      bookId: this.book.book_id,
      chapterId: this.chapter.chapter_id,
      chunk,
      wordIndex: wi,
      wordText: chunk.words[wi][0],
      cleanWord: cleanWord(chunk.words[wi][0]),
      replacementMatch: this.matches[ci].get(wi) || null,
      targetEl: wordEl
    };
    document.dispatchEvent(new CustomEvent("ear:wordtap", { detail: payload }));
    try {
      Promise.resolve(this.onWordTap(payload))
        .catch(error => this.notify(error.message));
    } catch (error) {
      this.notify(error.message);
    }
  }
}



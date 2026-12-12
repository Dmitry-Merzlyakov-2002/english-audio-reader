import { resolvePath, fetchJSON } from "./storage.js";

const WORD_PATTERN = /[\p{L}\p{N}]+(?:['-][\p{L}\p{N}]+)*/gu;
const MAX_INPUT = 180;

export function normalizeKey(value) {
  const text = String(value ?? "").normalize("NFKC")
    .toLocaleLowerCase("en").replace(/[’‘ʼ]/g, "'");
  return (text.match(WORD_PATTERN) || []).join(" ");
}

const wordTokens = value => normalizeKey(value).split(" ").filter(Boolean);
const withoutArticle = value => normalizeKey(value).replace(/^(?:a|an|the)\s+/, "");
const getSenses = entry => Array.isArray(entry?.s)
  ? entry.s.filter(pair => Array.isArray(pair) && typeof pair[1] === "string") : [];
const firstTranslation = entry => getSenses(entry)[0]?.[1] || "";
const recordEntry = record => record?.entry || null;

export function lemmaCandidates(raw) {
  const word = normalizeKey(raw);
  if (!word || word.includes(" ")) return [];
  const result = new Set();
  const add = value => {
    if (value && value !== word && value.length >= 2) result.add(value);
  };
  const unDouble = stem => {
    if (/([^aeiouy])\1$/.test(stem)) add(stem.slice(0, -1));
  };
  if (word.endsWith("ies")) add(word.slice(0, -3) + "y");
  if (word.endsWith("ied")) add(word.slice(0, -3) + "y");
  if (word.endsWith("es")) add(word.slice(0, -2));
  if (word.endsWith("s") && !word.endsWith("ss")) add(word.slice(0, -1));
  for (const ending of ["ed", "ing"]) {
    if (word.endsWith(ending) && word.length > ending.length + 2) {
      const stem = word.slice(0, -ending.length);
      add(stem);
      add(stem + "e");
      unDouble(stem);
    }
  }
  for (const ending of ["er", "est"]) {
    if (word.endsWith(ending) && word.length > ending.length + 2) {
      const stem = word.slice(0, -ending.length);
      add(stem);
      add(stem + "e");
      if (stem.endsWith("i")) add(stem.slice(0, -1) + "y");
      unDouble(stem);
    }
  }
  if (word.endsWith("ly") && word.length > 4) {
    const stem = word.slice(0, -2);
    add(stem);
    if (stem.endsWith("i")) add(stem.slice(0, -1) + "y");
    if (stem.endsWith("al")) add(stem.slice(0, -2));
  }
  const variants = value => {
    for (const [pattern, replacement] of [
      [/ise$/, "ize"], [/ize$/, "ise"],
      [/our$/, "or"], [/or$/, "our"],
      [/re$/, "er"], [/er$/, "re"]
    ]) {
      if (pattern.test(value)) add(value.replace(pattern, replacement));
    }
  };
  variants(word);
  for (const candidate of [...result]) variants(candidate);
  return [...result].slice(0, 40);
}

function normalizedMap(object) {
  const map = new Map();
  if (!object || typeof object !== "object" || Array.isArray(object)) return map;
  for (const [key, value] of Object.entries(object)) {
    const normalized = normalizeKey(key);
    if (normalized && !map.has(normalized)) map.set(normalized, value);
  }
  return map;
}

function checkObject(data, label) {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`Неверный формат: ${label}.`);
  }
  return data;
}

function cachedPromise(cache, key, task) {
  if (!cache.has(key)) {
    const promise = Promise.resolve().then(task).catch(error => {
      if (cache.get(key) === promise) cache.delete(key);
      throw error;
    });
    cache.set(key, promise);
  }
  return cache.get(key);
}

function contextRecord(context, query, extra = {}) {
  if (!context) return null;
  let key = normalizeKey(query);
  let via = "direct";
  if (!context.entries.has(key)) {
    key = normalizeKey(context.forms.get(key) || "");
    via = "form";
  }
  const entry = context.entries.get(key);
  if (!entry || typeof entry !== "object") return null;
  return { key, entry, surface: query, via, ...extra };
}

function tokenOptions(token, forms) {
  const values = new Set([token]);
  const lemma = normalizeKey(forms?.get(token) || "");
  if (lemma && !lemma.includes(" ")) values.add(lemma);
  for (const candidate of lemmaCandidates(token)) values.add(candidate);
  return values;
}

function matchesTemplate(pattern, actual, forms) {
  if (pattern.length !== actual.length) return false;
  const possessives = new Set(["my", "your", "his", "her", "its", "our", "their", "one's"]);
  return pattern.every((part, index) => {
    const token = actual[index];
    if (part === "one's") return possessives.has(token) || token.endsWith("'s");
    if (["someone", "somebody"].includes(part)) return Boolean(token);
    if (part === token) return true;
    const canonical = tokenOptions(part, forms);
    for (const candidate of tokenOptions(token, forms)) {
      if (canonical.has(candidate)) return true;
    }
    return false;
  });
}

export function findIdioms(context, chunk, wordIndex, forms = new Map()) {
  if (!context || !Array.isArray(chunk?.words) || !Number.isInteger(wordIndex) ||
      wordIndex < 0 || wordIndex >= chunk.words.length) return [];
  const tokens = [];
  chunk.words.forEach((tuple, wi) => {
    for (const text of wordTokens(tuple[0])) tokens.push({ text, wi });
  });
  const clicked = tokens.flatMap((token, index) => token.wi === wordIndex ? [index] : []);
  if (!clicked.length) return [];
  const found = new Map();
  const templates = context.templates;
  for (let length = 5; length >= 2; length--) {
    const first = Math.max(0, clicked[0] - length + 1);
    const last = Math.min(tokens.length - length, clicked[clicked.length - 1]);
    for (let start = first; start <= last; start++) {
      const window = tokens.slice(start, start + length);
      if (!window.some(token => token.wi === wordIndex)) continue;
      const surface = window.map(token => token.text).join(" ");
      const extra = {
        startWordIndex: window[0].wi,
        endWordIndex: window[window.length - 1].wi,
        matchedSurface: surface
      };
      const direct = contextRecord(context, surface, extra);
      if (direct && !found.has(direct.key)) found.set(direct.key, direct);
      for (const template of templates.get(length) || []) {
        if (found.has(template.key)) continue;
        if (matchesTemplate(template.tokens, window.map(token => token.text), forms)) {
          found.set(template.key, {
            key: template.key,
            entry: template.entry,
            surface,
            via: "template",
            ...extra
          });
        }
      }
    }
  }
  return [...found.values()].sort((a, b) =>
    wordTokens(b.key).length - wordTokens(a.key).length ||
    Number(a.via === "template") - Number(b.via === "template"));
}

let speechGeneration = 0;
let activeUtterance = null;
function cancelSpeech() {
  speechGeneration++;
  try { globalThis.speechSynthesis?.cancel(); } catch {}
  activeUtterance = null;
}

async function englishVoices(synth) {
  const read = () => synth.getVoices().filter(voice => /^en(?:[-_]|$)/i.test(voice.lang));
  let voices = read();
  if (voices.length) return voices;
  return new Promise(resolve => {
    let timer;
    let poll;
    const finish = () => {
      clearTimeout(timer);
      clearInterval(poll);
      synth.removeEventListener?.("voiceschanged", changed);
      resolve(read());
    };
    const changed = () => { if (read().length) finish(); };
    synth.addEventListener?.("voiceschanged", changed);
    timer = setTimeout(finish, 1800);
    poll = setInterval(changed, 120);
    changed();
  });
}

export function createDictionary(app, { loadJSON = fetchJSON } = {}) {
  const contexts = new Map();
  const letters = new Map();
  const formsCache = new Map();
  let warnedRemote = false;

  async function preloadBookContext(bookId) {
    if (!bookId) return null;
    return cachedPromise(contexts, bookId, async () => {
      const book = app.library.find(bookId);
      if (!book?.context_dict_url) return null;
      const raw = checkObject(await loadJSON(resolvePath(book.context_dict_url)), "context_dict.json");
      if (raw.schema_version !== "1.0" || raw.book_id !== bookId) {
        throw new Error("Контекстный словарь не соответствует книге.");
      }
      const entries = normalizedMap(checkObject(raw.entries, "context entries"));
      const forms = normalizedMap(checkObject(raw.forms, "context forms"));
      const templates = new Map();
      for (const [key, entry] of entries) {
        const parts = wordTokens(key);
        if (parts.length < 2 || parts.length > 5 ||
            !parts.some(part => ["one's", "someone", "somebody"].includes(part))) continue;
        if (!templates.has(parts.length)) templates.set(parts.length, []);
        templates.get(parts.length).push({ key, tokens: parts, entry });
      }
      return { entries, forms, templates, raw };
    });
  }

  async function preloadGeneralForms() {
    return cachedPromise(formsCache, "forms", async () =>
      normalizedMap(checkObject(await loadJSON("./data/dict/forms.json"), "forms.json")));
  }

  async function generalEntry(word) {
    if (!/^[a-z]/.test(word)) return null;
    const letter = word[0];
    const dictionary = await cachedPromise(letters, letter, async () =>
      normalizedMap(checkObject(await loadJSON(`./data/dict/${letter}.json`), `${letter}.json`)));
    const entry = dictionary.get(word);
    return entry && typeof entry === "object" ? entry : null;
  }

  async function lookupWord(rawWord, { bookId, chunk, wordIndex } = {}) {
    const query = String(rawWord ?? "").trim();
    const clean = normalizeKey(query);
    const result = {
      query, cleanWord: clean, lemma: clean, ipa: "", bestTranslation: "",
      contextMatch: null, idiomMatches: [], generalDirect: null,
      generalLemma: null, generalLemmaWord: "", errors: []
    };
    if (!clean) return result;
    if (query.length > MAX_INPUT || wordTokens(clean).length > 12) {
      throw new Error("Введите слово или короткое выражение длиной до 180 символов.");
    }
    const failedLetters = new Set();
    const lookupGeneral = async word => {
      if (failedLetters.has(word[0])) return null;
      try { return await generalEntry(word); }
      catch (error) {
        failedLetters.add(word[0]);
        result.errors.push({ layer: "general", message: error.message || String(error) });
        return null;
      }
    };
    const attempt = async (label, task, fallback) => {
      try { return await task(); }
      catch (error) {
        result.errors.push({ layer: label, message: error.message || String(error) });
        return fallback;
      }
    };
    const [context, forms, direct] = await Promise.all([
      attempt("context", () => preloadBookContext(bookId), null),
      attempt("forms", preloadGeneralForms, null),
      lookupGeneral(clean)
    ]);
    result.contextMatch = contextRecord(context, clean);
    result.idiomMatches = findIdioms(context, chunk, wordIndex, forms || new Map());
    result.generalDirect = direct;
    const mapped = forms?.get(clean);
    if (typeof mapped === "string" && normalizeKey(mapped) !== clean) {
      result.generalLemmaWord = normalizeKey(mapped);
      result.generalLemma = await lookupGeneral(result.generalLemmaWord);
    } else if (!mapped) {
      const candidates = lemmaCandidates(clean);
      for (const candidate of candidates) {
        const entry = await lookupGeneral(candidate);
        if (entry) {
          result.generalLemmaWord = candidate;
          result.generalLemma = entry;
          break;
        }
      }
    }
    const contextual = result.idiomMatches[0] || result.contextMatch;
    const primary = recordEntry(contextual) || result.generalDirect || result.generalLemma;
    result.lemma = contextual?.key || (result.generalDirect ? clean : result.generalLemmaWord || clean);
    const availableEntries = [primary, result.generalDirect, result.generalLemma].filter(Boolean);
    result.ipa = availableEntries.find(entry => typeof entry.i === "string" && entry.i)?.i || "";
    result.bestTranslation = availableEntries.map(firstTranslation).find(Boolean) || "";
    return result;
  }

  function getCardKey(lemma) {
    const normalized = normalizeKey(lemma);
    if (!normalized || normalized.length > MAX_INPUT) throw new Error("Пустой или слишком длинный ключ слова.");
    return "card:" + normalized;
  }

  async function hasCard(key) {
    return Boolean(await app.storage.get("srs_cards", key));
  }

  async function saveCard(cardData) {
    if (!cardData || typeof cardData !== "object") throw new Error("Не переданы данные карточки.");
    const lemma = normalizeKey(cardData.lemma || String(cardData.key || "").replace(/^card:/, ""));
    const key = getCardKey(lemma);
    const existing = await app.storage.get("srs_cards", key);
    const now = Date.now();
    const defaults = {
      key, book_id: "", lemma, surface: lemma, ipa: "", pos: "",
      chapter_id: "", chunk_id: "", context: "", context_ru: "",
      audio_start_ms: 0, audio_end_ms: 0, translation: "", note: "",
      tags: ["Книга"], stage_index: 0, due_at: now + 3600000,
      interval_days: 0, ease: 2.5, repetitions: 0, lapses: 0,
      created_at: now, updated_at: now
    };
    const record = {
      ...defaults, ...existing, ...cardData, key, lemma,
      created_at: existing?.created_at || cardData.created_at || now,
      updated_at: now
    };
    record.tags = [...new Set((Array.isArray(record.tags) ? record.tags : ["Книга"])
      .filter(tag => typeof tag === "string"))];
    for (const field of ["stage_index", "due_at", "interval_days", "ease", "repetitions", "lapses",
      "audio_start_ms", "audio_end_ms", "created_at"]) {
      if (!Number.isFinite(record[field]) || record[field] < 0) {
        throw new Error("Некорректное поле SRS: " + field);
      }
    }
    await app.storage.put("srs_cards", record);
    document.dispatchEvent(new CustomEvent("ear:srschange", { detail: { action: "save", key, card: record } }));
    return record;
  }

  async function removeCard(key) {
    if (typeof key !== "string" || !key.startsWith("card:")) throw new Error("Некорректный ключ карточки.");
    await app.storage.remove("srs_cards", key);
    document.dispatchEvent(new CustomEvent("ear:srschange", { detail: { action: "remove", key } }));
  }

  async function speak(text, { rate = 0.90 } = {}) {
    const value = String(text || "").trim().slice(0, 240);
    cancelSpeech();
    const generation = speechGeneration;
    const synth = globalThis.speechSynthesis;
    const hint = "Установите английский голос: Речевые сервисы Google → Английский (Великобритания).";
    if (!synth || !globalThis.SpeechSynthesisUtterance) {
      app.notify("Произношение недоступно. " + hint);
      return false;
    }
    if (!value) return false;
    try {
      const voices = await englishVoices(synth);
      if (generation !== speechGeneration) return false;
      const isGB = voice => /^en[-_]GB$/i.test(voice.lang);
      const voice = voices.find(voice => isGB(voice) && voice.localService === true) ||
        voices.find(isGB) || voices.find(voice => voice.localService === true) || voices[0];
      if (!voice) {
        app.notify("Английские голоса не найдены. " + hint);
        return false;
      }
      if (!voice.localService && !warnedRemote) {
        warnedRemote = true;
        app.notify("Выбранный английский голос может требовать интернет. " + hint);
      } else if (!isGB(voice)) {
        app.notify("Британский голос не найден: используется " + voice.lang + ". " + hint);
      }
      const utterance = new SpeechSynthesisUtterance(value);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = Number.isFinite(Number(rate)) ? Math.max(0.65, Math.min(1.2, Number(rate))) : 0.90;
      utterance.onend = () => { if (activeUtterance === utterance) activeUtterance = null; };
      utterance.onerror = event => {
        if (generation === speechGeneration && !["canceled", "interrupted"].includes(event.error)) {
          app.notify("Не удалось произнести слово. " + hint);
        }
        if (activeUtterance === utterance) activeUtterance = null;
      };
      activeUtterance = utterance;
      synth.speak(utterance);
      return true;
    } catch (error) {
      if (generation === speechGeneration) app.notify("Ошибка произношения. " + hint);
      return false;
    }
  }

  return { normalizeKey, cancelSpeech, lookupWord, speak, getCardKey, saveCard, removeCard, hasCard,
    preloadBookContext, preloadGeneralForms };
}

const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

const KINDS = {
  idiom: ["Идиома", "idiom"], slang: ["Сленг / Разг.", "slang"],
  c2: ["Оригинал C2", "c2"], book: ["Из книги", "book"]
};

export function installDictionary(app) {
  if (app.dictionary) return app.dictionary;
  const sheet = document.getElementById("bottom-sheet-word");
  if (!sheet || !app.registerWordHandler) throw new Error("Не найден контракт шторки Блока 3.");
  const api = createDictionary(app);
  const options = { autoPauseOnWordTap: true };
  let active = null;
  let sessionId = 0;
  let resumeGeneration = 0;
  let optionWrites = Promise.resolve();
  const rawSpeak = api.speak;
  const audio = app.audio;
  const el = audio.el;

  const optionsReady = (async () => {
    try {
      const stored = await app.storage.get("settings", "dictionary");
      if (typeof stored?.value?.autoPauseOnWordTap === "boolean") {
        options.autoPauseOnWordTap = stored.value.autoPauseOnWordTap;
      } else {
        const legacy = await app.storage.get("settings", "app");
        if (typeof legacy?.value?.autoPauseOnWordTap === "boolean") {
          options.autoPauseOnWordTap = legacy.value.autoPauseOnWordTap;
        }
      }
    } catch (error) { app.notify("Не удалось загрузить настройку автопаузы."); }
  })();

  const isCurrent = s => active === s && !s.closed && sheet.open;
  const sameSource = s => s.source === el.getAttribute("src") &&
    s.bookId === app.reader.book?.book_id;
  const sleepAllowsResume = s => {
    if (s.sleep.deadlineMs && Date.now() >= s.sleep.deadlineMs) return false;
    if (s.sleep.chapterEndMs && audio.timeMs >= s.sleep.chapterEndMs) return false;
    if (s.sleep.mode !== "off" && audio.sleep.mode === "off") return false;
    return true;
  };

  function internally(s, callback) {
    s.internalDepth++;
    try { return callback(); }
    finally { s.internalDepth--; }
  }

  function internalPause(s) {
    if (!el.paused) s.expectedPause++;
    internally(s, () => audio.pause());
  }

  function internalSeek(s, timeMs) {
    s.expectedSeek = { timeMs, expires: Date.now() + 2000 };
    internally(s, () => audio.seekMs(timeMs));
  }

  function watchCommands(s) {
    for (const name of ["play", "pause", "seekMs"]) {
      const original = audio[name];
      const hadOwn = Object.hasOwn(audio, name);
      const wrapper = function (...args) {
        if (active === s && !s.closed && !s.internalDepth) {
          s.allowResume = false;
          stopClip(s, name !== "pause");
          cancelSpeech();
        }
        return original.apply(this, args);
      };
      audio[name] = wrapper;
      s.cleanups.push(() => {
        if (audio[name] !== wrapper) return;
        if (hadOwn) audio[name] = original;
        else delete audio[name];
      });
    }
  }

  function stopClip(s, pause = true) {
    if (!s?.clip) return;
    const clip = s.clip;
    s.clip = null;
    clip.dispose();
    if (pause) internalPause(s);
    if (clip.button.isConnected) clip.button.textContent = "🎧 Послушать фразу из книги";
  }

  function pauseForSpeech(s) {
    if (!s) return;
    stopClip(s, true);
    if (audio.playing) {
      if (s.wasPlaying) s.pausedByModule = true;
      internalPause(s);
    }
  }

  api.speak = async (text, options) => {
    if (active) pauseForSpeech(active);
    return rawSpeak(text, options);
  };

  function finishSession(s, { resume = true } = {}) {
    if (!s || s.closed) return;
    s.closed = true;
    audio.setWordCardOpen?.(false);
    stopClip(s, true);
    cancelSpeech();
    for (const cleanup of s.cleanups) cleanup();
    if (active === s) active = null;
    const generation = ++resumeGeneration;
    if (!resume || !s.wasPlaying || !s.pausedByModule || !s.allowResume ||
        !sameSource(s) || !sleepAllowsResume(s)) return;
    queueMicrotask(() => {
      if (generation !== resumeGeneration || active || sheet.open || audio.playing ||
          !sameSource(s) || !sleepAllowsResume(s)) return;
      audio.play().catch(error => app.notify("Нажмите Play для продолжения: " + error.message));
    });
  }

  function closed() {
    if (active && !sheet.open) finishSession(active);
  }
  sheet.addEventListener("close", closed);
  const observer = new MutationObserver(closed);
  observer.observe(sheet, { attributes: true, attributeFilter: ["open"] });

  window.addEventListener("pagehide", () => {
    resumeGeneration++;
    if (active) finishSession(active, { resume: false });
    cancelSpeech();
  });

  document.addEventListener("ear:bookchange", event => {
    if (active && event.detail.book.book_id !== active.bookId) {
      const s = active;
      s.allowResume = false;
      finishSession(s, { resume: false });
      if (sheet.open) sheet.close();
    }
  });

  document.addEventListener("click", event => {
    const action = event.target.closest?.("[data-action]");
    if (!active || !action || sheet.contains(action)) return;
    active.allowResume = false;
    stopClip(active, true);
    cancelSpeech();
  }, true);

  function listen(s, target, type, callback) {
    target.addEventListener(type, callback);
    s.cleanups.push(() => target.removeEventListener(type, callback));
  }

  function watchAudio(s) {
    listen(s, el, "pause", () => {
      if (s.expectedPause > 0) { s.expectedPause--; return; }
      s.allowResume = false;
      stopClip(s, false);
    });
    listen(s, el, "play", () => {
      if (s.expectedPlay > 0) { s.expectedPlay--; return; }
      s.allowResume = false;
      stopClip(s, false);
      cancelSpeech();
    });
    listen(s, el, "seeking", () => {
      const expected = s.expectedSeek;
      if (expected && Date.now() <= expected.expires &&
          Math.abs(audio.timeMs - expected.timeMs) < 350) {
        s.expectedSeek = null;
        return;
      }
      s.allowResume = false;
      stopClip(s, false);
      cancelSpeech();
    });
    listen(s, el, "emptied", () => { s.allowResume = false; stopClip(s, false); });
    listen(s, audio, "sleepchange", () => {
      if (s.sleep.mode !== "off" && audio.sleep.mode === "off") s.allowResume = false;
    });
  }

  async function playClip(s, button) {
    if (!isCurrent(s)) return;
    if (s.clip) { stopClip(s, true); return; }
    if (!audio.loaded || !sameSource(s)) {
      app.notify("Подключите аудиофайл этой книги в библиотеке.");
      return;
    }
    if (!sleepAllowsResume(s)) {
      s.allowResume = false;
      app.notify("Таймер сна завершён. Закройте карточку и нажмите Play для нового прослушивания.");
      return;
    }
    cancelSpeech();
    internalPause(s);
    const chunk = s.payload.chunk;
    const durationMs = Number.isFinite(el.duration) ? el.duration * 1000 : Infinity;
    const endMs = Math.min(chunk.end_ms + 80, durationMs);
    if (!Number.isFinite(chunk.start_ms) || endMs <= chunk.start_ms) {
      app.notify("Временные метки фразы недоступны.");
      return;
    }
    internalSeek(s, chunk.start_ms);
    const check = () => {
      if (isCurrent(s) && s.clip && audio.timeMs >= endMs) stopClip(s, true);
    };
    const failed = () => stopClip(s, true);
    const timer = setInterval(check, 25);
    audio.addEventListener("tick", check);
    el.addEventListener("timeupdate", check);
    el.addEventListener("ended", failed);
    el.addEventListener("error", failed);
    const clip = {
      button,
      dispose() {
        clearInterval(timer);
        audio.removeEventListener("tick", check);
        el.removeEventListener("timeupdate", check);
        el.removeEventListener("ended", failed);
        el.removeEventListener("error", failed);
      }
    };
    s.clip = clip;
    button.textContent = "Ⅱ Остановить фразу";
    s.expectedPlay++;
    try { await internally(s, () => audio.play()); }
    catch (error) {
      if (s.clip === clip) {
        s.expectedPlay = Math.max(0, s.expectedPlay - 1);
        stopClip(s, true);
        if (isCurrent(s)) app.notify(error.message);
      }
    }
  }

  async function readFromWord(s) {
    if (!isCurrent(s)) return;
    if (!audio.loaded || !sameSource(s)) {
      app.notify("Подключите аудиофайл этой книги в библиотеке.");
      return;
    }
    s.allowResume = false;
    stopClip(s, true);
    cancelSpeech();
    const tuple = s.payload.chunk.words?.[s.payload.wordIndex];
    const target = Number.isFinite(tuple?.[1]) ? tuple[1] : s.payload.chunk.start_ms;
    internalSeek(s, target);
    finishSession(s, { resume: false });
    app.closeSheets();
    try { await audio.play(); }
    catch (error) { app.notify("Нажмите Play для продолжения: " + error.message); }
  }

  function entryDOM(title, entry, { kind, base = false } = {}) {
    const box = element("section", undefined, "dict-entry");
    const head = element("div", undefined, "dict-entry-head");
    head.append(element("h4", title));
    const pair = KINDS[kind || entry?.k];
    if (pair) head.append(element("span", pair[0], "dict-badge dict-badge-" + pair[1]));
    if (base) head.append(element("span", "Базовая форма", "dict-badge"));
    box.append(head);
    if (entry?.i) box.append(element("p", entry.i, "dict-ipa"));
    const senses = getSenses(entry);
    if (senses.length) {
      const list = element("ul", undefined, "dict-senses");
      for (const [pos, ru] of senses) {
        const li = element("li");
        if (pos) li.append(element("span", pos + " ", "dict-pos"));
        li.append(document.createTextNode(ru));
        list.append(li);
      }
      box.append(list);
    }
    if (entry?.n) box.append(element("p", entry.n, "dict-note"));
    return box;
  }

  function errorsDOM(result, rerun) {
    if (!result.errors?.length) return null;
    const box = element("div", undefined, "dict-warning");
    box.append(element("p", "Часть словарей не загрузилась. Сохранённые в памяти результаты показаны ниже."));
    const list = element("ul");
    const errors = [...new Set(result.errors.map(error => error.message))];
    for (const message of errors.slice(0, 3)) list.append(element("li", message));
    const retry = element("button", "Повторить поиск");
    retry.type = "button";
    retry.addEventListener("click", rerun);
    box.append(list, retry);
    return box;
  }

  function resultDOM(result, { noContext = false, original = false } = {}) {
    const fragment = document.createDocumentFragment();
    if (!noContext && (result.contextMatch || result.idiomMatches.length)) {
      const context = element("section", undefined, "dict-layer");
      context.append(element("h3", "В контексте этой книги"));
      const shown = new Set();
      for (const match of [...result.idiomMatches, result.contextMatch].filter(Boolean)) {
        if (shown.has(match.key)) continue;
        shown.add(match.key);
        context.append(entryDOM(match.key, match.entry));
        if (match.matchedSurface && match.matchedSurface !== match.key) {
          context.append(element("p", "В тексте: " + match.matchedSurface, "dict-form-note"));
        }
      }
      fragment.append(context);
    }
    if (result.generalDirect || result.generalLemma) {
      const general = element("section", undefined, "dict-layer");
      general.append(element("h3", "Общий словарь"));
      if (result.generalDirect) general.append(entryDOM(result.cleanWord, result.generalDirect));
      if (result.generalLemma) {
        general.append(entryDOM(result.generalLemmaWord, result.generalLemma, { base: true }));
      }
      fragment.append(general);
    }
    if (!result.contextMatch && !result.idiomMatches.length &&
        !result.generalDirect && !result.generalLemma) {
      fragment.append(element("p", original
        ? "Перевод оригинала пока не найден в доступных словарях. Само слово можно сохранить."
        : "Перевод не найден. Можно сохранить слово с контекстом или проверить другую форму в Блоке 5.",
      "dict-empty"));
    }
    return fragment;
  }

  function cardData(s, result, c2) {
    const payload = s.payload;
    const contextual = result.idiomMatches[0] || result.contextMatch;
    const entry = contextual?.entry || result.generalDirect || result.generalLemma;
    return {
      book_id: payload.bookId,
      lemma: result.lemma || result.cleanWord,
      surface: c2 ? payload.replacementMatch.from : contextual?.matchedSurface || payload.wordText,
      ipa: result.ipa,
      pos: getSenses(entry)[0]?.[0] || "",
      chapter_id: payload.chapterId,
      chunk_id: payload.chunk.id,
      context: payload.chunk.text,
      context_ru: payload.chunk.ru || "",
      audio_start_ms: payload.chunk.start_ms,
      audio_end_ms: payload.chunk.end_ms,
      translation: result.bestTranslation,
      note: typeof entry?.n === "string" ? entry.n : "",
      tags: c2 ? ["C2 Оригинал"] : ["Книга"]
    };
  }

  async function srsButton(s, result, c2, revision) {
    const button = element("button", "Проверяем словарь…", "dict-save");
    button.type = "button";
    button.disabled = true;
    const data = cardData(s, result, c2);
    const key = api.getCardKey(data.lemma);
    let exists = false;
    let busy = false;
    const render = () => {
      button.textContent = exists ? "★ В словаре (убрать)" : c2 ? "★ В словарь (C2)" : "★ В словарь (SRS)";
      button.setAttribute("aria-pressed", String(exists));
    };
    const refresh = async () => {
      exists = await api.hasCard(key);
      if (!busy) render();
    };
    try { await refresh(); }
    catch (error) { app.notify("Не удалось проверить сохранённые слова: " + error.message); render(); }
    button.disabled = false;
    if (!isCurrent(s) || revision !== s.revision) return button;
    const changed = event => {
      if (event.detail.key === key && isCurrent(s)) refresh().catch(error => app.notify(error.message));
    };
    document.addEventListener("ear:srschange", changed);
    const cleanup = () => document.removeEventListener("ear:srschange", changed);
    s.cleanups.push(cleanup);
    s.resultCleanups.push(cleanup);
    button.addEventListener("click", async () => {
      if (!isCurrent(s) || busy) return;
      busy = true;
      button.disabled = true;
      try {
        exists = await api.hasCard(key);
        if (exists) {
          if (!window.confirm(`Убрать «${data.lemma}» из словаря SRS?`)) return;
          await api.removeCard(key);
          exists = false;
          app.notify("Слово убрано из словаря.");
        } else {
          await api.saveCard(data);
          exists = true;
          app.notify("Добавлено в словарь (повтор через 1 ч)");
        }
      } catch (error) { app.notify("Не удалось изменить словарь: " + error.message); }
      finally { busy = false; button.disabled = false; render(); }
    });
    return button;
  }

  async function populate(s) {
    const revision = ++s.revision;
    const previousCleanups = s.resultCleanups || [];
    previousCleanups.forEach(callback => callback());
    s.resultCleanups = [];
    const word = s.payload.cleanWord || s.payload.wordText;
    const replacement = s.payload.replacementMatch;
    s.results.replaceChildren(element("p", "Ищем в офлайн-словарях…", "dict-loading"));
    if (s.c2Results) s.c2Results.replaceChildren(element("p", "Ищем оригинал C2…", "dict-loading"));
    try {
      const originalWord = replacement ? withoutArticle(replacement.from) : null;
      const [result, original] = await Promise.all([
        api.lookupWord(word, {
          bookId: s.bookId, chunk: s.payload.chunk, wordIndex: s.payload.wordIndex
        }),
        originalWord ? api.lookupWord(originalWord, { bookId: s.bookId }) : Promise.resolve(null)
      ]);
      if (!isCurrent(s) || revision !== s.revision) return;
      const rerun = () => {
        if (isCurrent(s)) populate(s).catch(error => app.notify(error.message));
      };
      const normalFragment = document.createDocumentFragment();
      const errorBox = errorsDOM(result, rerun);
      if (errorBox) normalFragment.append(errorBox);
      normalFragment.append(resultDOM(result));
      const save = await srsButton(s, result, false, revision);
      if (!isCurrent(s) || revision !== s.revision) return;
      normalFragment.append(save);
      s.results.replaceChildren(normalFragment);
      if (original && s.c2Results) {
        const originalFragment = document.createDocumentFragment();
        const errors = errorsDOM(original, rerun);
        if (errors) originalFragment.append(errors);
        originalFragment.append(resultDOM(original, { original: true }));
        const actions = element("div", undefined, "dict-actions");
        const speak = element("button", "🔊 UK — оригинал");
        speak.type = "button";
        speak.addEventListener("click", () => api.speak(originalWord));
        actions.append(speak, await srsButton(s, original, true, revision));
        if (!isCurrent(s) || revision !== s.revision) return;
        originalFragment.append(actions);
        s.c2Results.replaceChildren(originalFragment);
      }
    } catch (error) {
      if (!isCurrent(s) || revision !== s.revision) return;
      const retry = element("button", "Повторить поиск");
      retry.type = "button";
      retry.addEventListener("click", () => populate(s));
      s.results.replaceChildren(element("p", error.message, "dict-warning"), retry);
    }
  }

  async function handleWordTap(payload) {
    audio.cancelShadowing?.("word-tap");
    const invocation = ++sessionId;
    await optionsReady;
    if (invocation !== sessionId) return;
    if (!payload?.chunk || !payload.bookId) throw new Error("Не передан контекст слова.");
    const previous = active;
    const inheritedPlaying = previous?.wasPlaying && previous.allowResume && previous.pausedByModule;
    const wasPlaying = audio.playing || Boolean(inheritedPlaying);
    if (previous) finishSession(previous, { resume: false });
    resumeGeneration++;
    const s = {
      id: invocation, payload, bookId: payload.bookId, wasPlaying,
      pausedByModule: Boolean(inheritedPlaying), allowResume: true,
      source: el.getAttribute("src"), sleep: { ...audio.sleep },
      expectedPause: 0, expectedPlay: 0, expectedSeek: null, internalDepth: 0,
      cleanups: [], clip: null, closed: false, revision: 0
    };
    active = s;
    audio.setWordCardOpen?.(true);
    watchAudio(s);
    watchCommands(s);
    if (options.autoPauseOnWordTap && audio.playing) {
      s.pausedByModule = true;
      internalPause(s);
    }
    const card = element("div", undefined, "dictionary-card");
    const replacement = payload.replacementMatch;
    if (replacement) {
      const c2 = element("section", undefined, "dict-c2");
      c2.append(
        element("span", "Оригинал C2", "dict-badge dict-badge-c2"),
        element("h3", "В оригинале у Османа (C2): " + replacement.from),
        element("p", "Вместо «" + replacement.to + "» в адаптированном тексте.", "dict-note")
      );
      s.c2Results = element("div");
      c2.append(s.c2Results);
      card.append(c2);
    }
    const title = element("div", undefined, "dict-title-row");
    const word = element("h2", payload.wordText, "dict-word");
    word.lang = "en";
    const speak = element("button", "🔊 UK");
    speak.type = "button";
    speak.setAttribute("aria-label", "Произнести слово британским голосом");
    speak.addEventListener("click", () => api.speak(payload.cleanWord || payload.wordText));
    title.append(word, speak);
    card.append(title);

    const option = element("label", undefined, "dict-autopause");
    const checkbox = element("input");
    checkbox.type = "checkbox";
    checkbox.checked = options.autoPauseOnWordTap;
    checkbox.addEventListener("change", () => {
      api.setOptions({ autoPauseOnWordTap: checkbox.checked })
        .catch(error => app.notify(error.message));
    });
    option.append(checkbox, document.createTextNode("Автопауза при открытии слова"));
    card.append(option);

    const tools = element("div", undefined, "dict-audio-actions");
    const clip = element("button", "🎧 Послушать фразу из книги");
    const read = element("button", "▶ Читать с этого места");
    for (const button of [clip, read]) button.type = "button";
    clip.addEventListener("click", () => playClip(s, clip));
    read.addEventListener("click", () => readFromWord(s));
    tools.append(clip, read);
    card.append(tools);

    const quote = element("blockquote", payload.chunk.text, "dict-context");
    quote.lang = "en";
    const translation = element("div", payload.chunk.ru || "Перевод фразы отсутствует.", "dict-phrase-ru");
    translation.lang = "ru";
    translation.hidden = true;
    const toggle = element("button", "Показать перевод фразы", "dict-translate");
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", "false");
    toggle.addEventListener("click", () => {
      translation.hidden = !translation.hidden;
      toggle.textContent = translation.hidden ? "Показать перевод фразы" : "Скрыть перевод фразы";
      toggle.setAttribute("aria-expanded", String(!translation.hidden));
    });
    const collocation = element("button", "+ Сохранить связку из фразы", "dict-collocation");
    collocation.type = "button";
    collocation.addEventListener("click", async () => {
      if (!isCurrent(s)) return;
      if (!app.srs?.openAddWithContext) { app.notify("Тренажёр SRS ещё загружается. Повторите через секунду."); return; }
      s.allowResume = false;
      stopClip(s, true); cancelSpeech(); internalPause(s);
      finishSession(s, { resume: false }); app.closeSheets();
      try {
        await app.srs.openAddWithContext({ bookId: payload.bookId, chapterId: payload.chapterId,
          chunk: payload.chunk, wordIndex: payload.wordIndex, wordText: payload.wordText, cleanWord: payload.cleanWord });
      } catch (error) { app.notify(error.message); }
    });
    card.append(quote, toggle, translation, collocation);
    s.results = element("div", undefined, "dict-results");
    s.results.setAttribute("aria-live", "polite");
    card.append(s.results);
    app.showWordSheet(card);
    populate(s).catch(error => app.notify(error.message));
  }

  api.setOptions = async patch => {
    if (typeof patch?.autoPauseOnWordTap !== "boolean") {
      throw new Error("autoPauseOnWordTap должна быть boolean.");
    }
    await optionsReady;
    options.autoPauseOnWordTap = patch.autoPauseOnWordTap;
    const snapshot = { ...options };
    optionWrites = optionWrites.catch(() => {}).then(() =>
      app.storage.put("settings", { key: "dictionary", value: snapshot }));
    await optionWrites;
    return snapshot;
  };
  Object.defineProperty(api, "options", { get: () => ({ ...options }) });
  api.ready = optionsReady;
  app.registerWordHandler(handleWordTap);
  app.dictionary = api;
  document.dispatchEvent(new CustomEvent("ear:dictionaryready", { detail: api }));
  return api;
}

if (globalThis.window?.earApp) {
  installDictionary(window.earApp);
} else if (globalThis.document) {
  document.addEventListener("ear:ready", event => {
    try { installDictionary(event.detail || window.earApp); }
    catch (error) { (event.detail || window.earApp)?.notify(error.message); }
  }, { once: true });
}

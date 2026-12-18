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


// Ranges use Python/Unicode codepoint order, not locale collation.
export function compareKeys(a, b) {
  const aa = Array.from(a, c => c.codePointAt(0)), bb = Array.from(b, c => c.codePointAt(0));
  for (let i = 0; i < Math.min(aa.length, bb.length); i++) if (aa[i] !== bb[i]) return aa[i] < bb[i] ? -1 : 1;
  return Math.sign(aa.length - bb.length);
}
export function findShard(ranges, key) {
  let lo = 0, hi = ranges?.length || 0;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (compareKeys(ranges[mid][2], key) < 0) lo = mid + 1; else hi = mid;
  }
  return ranges?.[lo] && compareKeys(ranges[lo][1], key) <= 0 ? ranges[lo][0] : null;
}
export function safeDictPath(path) {
  if (typeof path !== "string" || !/^[a-zA-Z0-9_./-]+\.json$/.test(path) ||
      path.startsWith("/") || path.split("/").some(p => !p || p === "." || p === "..")) throw new Error("Unsafe dictionary path");
  return "./data/dict/" + path;
}
export function dedupeStress(text) {
  const items = new Map();
  for (const raw of String(text || "").split(";")) {
    const part = raw.trim();
    const key = part.normalize("NFD").replace(/\u0301/g, "").normalize("NFC").toLocaleLowerCase("ru");
    if (key && (!items.has(key) || (!items.get(key).includes("\u0301") && part.includes("\u0301")))) items.set(key, part);
  }
  return [...items.values()].join("; ");
}
const rows = (entry, field) => Array.isArray(entry?.[field]) ? entry[field].filter(x => Array.isArray(x) && typeof x[1] === "string") : [];
const enFields = ["sm", "wn", "wk", "wb"];
function mergeEN(core, ext) {
  const merged = { ...core, ...ext };
  for (const f of enFields) {
    const seen = new Set();
    merged[f] = [...rows(core, f), ...rows(ext, f)].filter(x => {
      const k = x[0] + ":" + x[1]; if (seen.has(k)) return false; seen.add(k); return true;
    });
  }
  return merged;
}
function englishSummary(core, ext) {
  const e = mergeEN(core, ext);
  const senses = enFields.flatMap(f => rows(e, f));
  return { zipf: Number.isFinite(e.z) && e.z > 0 ? e.z : null, ipaUs: e.iu || "",
    enDef: (senses[0]?.[1] || "").slice(0, 240),
    enExample: String(["sm", "wn", "wk"].flatMap(f => rows(e, f)).find(x => Array.isArray(x[2]) && x[2].length)?.[2]?.[0] || "").slice(0, 240) };
}
function translationOf(core, ext) {
  for (const f of ["wd", "w1", "ml"]) {
    for (const x of rows(f === "ml" && ext?.ml ? ext : core, f).concat(f === "ml" ? [] : rows(ext, f))) {
      if (!x[0] && /^\d+\.?$/.test(x[1].trim())) continue;
      if (x[1].trim()) return dedupeStress(x[1]);
    }
  }
  return "";
}
function legacyEN(e, ru) { return e ? { i: e.i || "", s: ru?.s || [] } : ru || null; }
export function findGeneralPhrases(index, chunk, wordIndex, forms = new Map()) {
  if (!Array.isArray(chunk?.words) || !Number.isInteger(wordIndex)) return [];
  const tokens = chunk.words.flatMap((w, wi) => wordTokens(w[0]).map(text => ({text, wi})));
  const found = new Map();
  const particles = new Set(["up", "out", "off", "in", "on", "down", "away", "back", "over", "through", "into", "for", "to", "with", "around", "about"]);
  const add = (phrase, win, separated) => {
    if (!win.some(t => t.wi === wordIndex) || found.has(phrase)) return;
    found.set(phrase, {key: phrase, surface: win.map(t => t.text).join(" "), matchedSurface: win.map(t => t.text).join(" "),
      startWordIndex: win[0].wi, endWordIndex: win.at(-1).wi, via: separated ? "separated" : "general"});
  };
  for (let start = Math.max(0, tokens.findIndex(t => t.wi === wordIndex) - 3); start < tokens.length; start++) {
    if (tokens[start].wi > wordIndex) break;
    for (const first of tokenOptions(tokens[start].text, forms)) {
      for (const phrase of index[first] || []) {
        const parts = wordTokens(phrase), win = tokens.slice(start, start + parts.length);
        if (parts.length >= 2 && parts.length <= 4 && win.length === parts.length &&
            parts.slice(1).every((p, i) => p === win[i + 1].text)) add(phrase, win, false);
        const gap = tokens.slice(start, start + 3);
        if (parts.length === 2 && particles.has(parts[1]) && gap.length === 3 && gap[2].text === parts[1] &&
            !particles.has(gap[1].text) && !["and", "or", "but"].includes(gap[1].text)) add(phrase, gap, true);
      }
    }
  }
  return [...found.values()].sort((a,b) => wordTokens(b.key).length - wordTokens(a.key).length);
}

export function createDictionary(app, { loadJSON = fetchJSON } = {}) {
  const contexts = new Map();
  const letters = new Map();
  const formsCache = new Map();
  let warnedRemote = false;
  const resources = new Map();
  const shards = new Map();
  const online = () => globalThis.navigator?.onLine !== false;
  async function resource(path, extended = false) {
    return cachedPromise(extended ? shards : resources, path, async () => {
      if (!extended) return checkObject(await loadJSON(path), path);
      let timer;
      try {
        return checkObject(await Promise.race([loadJSON(path), new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("Extended dictionary timeout")), 4000);
        })]), path);
      } finally { clearTimeout(timer); }
    });
  }
  async function metadata() {
    const m = await resource("./data/dict/dict_meta.json");
    return m.schema_version === "2.0" && m.shards ? m : null;
  }
  async function layerEntry(layer, key, meta) {
    const name = findShard(meta.shards[layer], key);
    if (!name) return null;
    if (!/^[a-zA-Z0-9_-]+\.json$/.test(name)) throw new Error("Unsafe shard filename");
    const path = safeDictPath(layer + "/" + name);
    const data = await resource(path, layer.endsWith("ext"));
    return Object.hasOwn(data, key) ? data[key] : null;
  }
  async function loadExtended(lemma) {
    const key = normalizeKey(lemma);
    if (!online()) return null;
    const meta = await metadata();
    return meta ? layerEntry("en_ext", key, meta) : null;
  }
  async function loadRussian(lemma, {includeExt = false} = {}) {
    const key = normalizeKey(lemma), meta = await metadata();
    if (!meta) {
      const v1 = await generalEntryV1(key);
      return {lemma: key, ruCore: v1 ? {w1: getSenses(v1)} : null, ruExt: null, bestTranslation: firstTranslation(v1)};
    }
    const core = await layerEntry("ru_core", key, meta);
    let ext = null;
    if (includeExt && online() && (!core || core.x === 1)) ext = await layerEntry("ru_ext", key, meta);
    return {lemma: key, ruCore: core, ruExt: ext, bestTranslation: translationOf(core, ext)};
  }
  async function extendedForms(meta) {
    const maps = await Promise.all((meta.ext_files || []).filter(p => /^forms_ext[^/]*\.json$/.test(p)).map(async p =>
      resource(safeDictPath(p), true)));
    return normalizedMap(Object.assign(Object.create(null), ...maps));
  }
  async function phraseIndex() { return resource("./data/dict/phrases_index.json"); }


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

  async function generalEntryV1(word) {
    if (!/^[a-z]/.test(word)) return null;
    const letter = word[0];
    const dictionary = await cachedPromise(letters, letter, async () =>
      normalizedMap(checkObject(await loadJSON(`./data/dict/${letter}.json`), `${letter}.json`)));
    const entry = dictionary.get(word);
    return entry && typeof entry === "object" ? entry : null;
  }

  async function lookupV1(rawWord, { bookId, chunk, wordIndex } = {}) {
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
      try { return await generalEntryV1(word); }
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


  async function lookupWord(rawWord, {bookId, chunk, wordIndex, includeRu = true, includeExt = false} = {}) {
    const query = String(rawWord ?? "").trim(), clean = normalizeKey(query);
    if (query.length > MAX_INPUT || wordTokens(clean).length > 12) throw new Error("Введите слово или короткое выражение длиной до 180 символов.");
    let meta;
    try { meta = await metadata(); } catch (error) {
      return {query, cleanWord: clean, lemma: clean, ipa: "", bestTranslation: "", contextMatch: null,
        idiomMatches: [], generalDirect: null, generalLemma: null, generalLemmaWord: "", errors: [{layer:"meta",message:error.message}],
        enCore: null, enExt: null, ruCore: null, ruExt: null, hasExt: false, phraseMatches: [], ...englishSummary(null,null)};
    }
    if (!meta) return {...await lookupV1(rawWord, {bookId, chunk, wordIndex}), ...englishSummary(null,null),
      enCore:null, enExt:null, ruCore:null, ruExt:null, hasExt:false, phraseMatches:[], v1:true};
    const result = {query, cleanWord: clean, lemma: clean, ipa:"", bestTranslation:"", contextMatch:null, idiomMatches:[],
      generalDirect:null, generalLemma:null, generalLemmaWord:"", errors:[], enCore:null,enExt:null,ruCore:null,ruExt:null,
      baseCore:null,baseExt:null,hasExt:false,phraseMatches:[]};
    const attempt = async (label, fn, fallback = null) => {
      try { return await fn(); } catch (e) { result.errors.push({layer:label,message:e.message}); return fallback; }
    };
    const [context, forms, direct, index] = await Promise.all([
      attempt("context", () => preloadBookContext(bookId)), attempt("forms", preloadGeneralForms, new Map()),
      attempt("en_core", () => layerEntry("en_core", clean, meta)),
      chunk ? attempt("phrases", phraseIndex, {}) : Promise.resolve({})]);
    result.contextMatch = contextRecord(context, clean);
    result.idiomMatches = findIdioms(context, chunk, wordIndex, forms);
    result.phraseMatches = findGeneralPhrases(index, chunk, wordIndex, forms);
    result.enCore = direct;
    const mapped = normalizeKey(forms.get(clean) || context?.forms.get(clean) || "");
    let baseKey = mapped && mapped !== clean ? mapped : "";
    if (baseKey) result.baseCore = await attempt("base", () => layerEntry("en_core", baseKey, meta));
    if (!baseKey && !direct) {
      for (const k of lemmaCandidates(clean)) {
        const e = await attempt("base", () => layerEntry("en_core", k, meta));
        if (e) { baseKey = k; result.baseCore = e; break; }
      }
    }
    result.generalLemmaWord = baseKey;
    result.lemma = direct ? clean : baseKey || clean;
    if (!direct && result.baseCore) result.enCore = result.baseCore;
    if (includeExt && online()) {
      if (!result.enCore || result.enCore.x === 1) result.enExt = await attempt("en_ext", () => loadExtended(result.lemma));
      if (!result.enCore && !result.enExt) {
        const ef = await attempt("forms_ext", () => extendedForms(meta), new Map());
        const candidates = [...new Set([ef.get(clean), baseKey, ...lemmaCandidates(clean)].filter(Boolean))];
        for (const k of candidates) {
          const e = await attempt("en_ext", () => loadExtended(k));
          if (e) { result.lemma = k; result.enExt = e; result.generalLemmaWord = k; break; }
        }
      }
      if (direct && baseKey && result.baseCore?.x) result.baseExt = await attempt("base_ext", () => loadExtended(baseKey));
    }
    if (includeRu) {
      const ru = await attempt("ru", () => loadRussian(result.lemma, {includeExt}));
      if (ru) Object.assign(result, ru);
      result.bestTranslation = firstTranslation(recordEntry(result.idiomMatches[0] || result.contextMatch)) || result.bestTranslation;
    }
    const primary = mergeEN(result.enCore, result.enExt);
    Object.assign(result, englishSummary(result.enCore, result.enExt));
    result.ipa = primary.i || result.contextMatch?.entry?.i || "";
    result.hasExt = Boolean(result.enCore?.x || result.ruCore?.x || result.enExt || !result.enCore);
    const s = ["wd","w1","ml"].flatMap(f => rows(result.ruCore, f)).map(x => [x[0],x[1]]);
    result.generalDirect = result.lemma === clean && (direct || result.enExt) ? legacyEN(primary,{s}) : null;
    result.generalLemma = baseKey ? legacyEN(result.baseCore || result.enExt,{s}) : null;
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
    const lemma = normalizeKey(cardData.lemma || String(cardData.key || "").replace(/^card:/, "").split("::")[0]);
    /* v2.1: омонимы хранятся под ключом card:<lemma>::<sense>; обычный getCardKey(lemma) не меняется. */
    const senseKey = typeof cardData.key === "string" && /^card:[^:]+(?: [^:]+)*::[\p{L}\p{N}-]{1,48}$/u.test(cardData.key) && cardData.key.startsWith("card:" + lemma + "::") ? cardData.key : "";
    const key = senseKey || getCardKey(lemma);
    const existing = await app.storage.get("srs_cards", key);
    let enriched = {};
    try {
      enriched = await lookupWord(lemma, {bookId: cardData.book_id, includeRu: true, includeExt: false});
      if (!enriched.bestTranslation && globalThis.navigator?.onLine !== false) {
        const ru = await loadRussian(lemma, {includeExt:true}); enriched.bestTranslation = ru.bestTranslation;
      }
    } catch { /* Saving context remains possible without network. */ }
    cardData = {...cardData,
      translation: cardData.translation || enriched.bestTranslation || existing?.translation || "",
      zipf: cardData.zipf ?? enriched.zipf ?? existing?.zipf ?? null,
      ipa_us: cardData.ipa_us || enriched.ipaUs || existing?.ipa_us || "",
      ipa: cardData.ipa || enriched.ipa || existing?.ipa || "",
      en_def: (cardData.en_def || enriched.enDef || existing?.en_def || "").slice(0,240),
      en_example: (cardData.en_example || enriched.enExample || existing?.en_example || "").slice(0,240)};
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
    preloadBookContext, preloadGeneralForms, loadRussian, loadExtended };
}

const COLOR_DATA = `
red:e53935 green:2e7d32 blue:1e63d6 yellow:f9d71c orange:fb8c00 purple:7b1fa2 pink:ff8fb1 brown:6d4c41
black:111111 white:ffffff gray:808080 grey:808080 silver:c0c0c0 gold:d4af37 mauve:e0b0ff lavender:b497d6
ochre:cc7722 ocher:cc7722 crimson:dc143c teal:008080 turquoise:30d5c8 burgundy:800020 chartreuse:7fff00
vermilion:e34234 taupe:8b7d6b cerulean:2a52be amber:ffbf00 ivory:fffff0 indigo:4b0082 maroon:800000
khaki:c3b091 beige:f5f5dc coral:ff7f50 salmon:fa8072 magenta:ff00ff cyan:00ffff plum:8e4585 olive:808000
lilac:c8a2c8 periwinkle:ccccff sage:9caf88 slate:708090 cobalt:0047ab scarlet:ff2400 emerald:50c878
jade:00a86b ruby:e0115f sapphire:0f52ba topaz:ffc87c garnet:733635 copper:b87333 bronze:cd7f32 pewter:8e9294
mahogany:c04000 chestnut:954535 auburn:a52a2a hazel:8e7618 sienna:a0522d umber:635147 sepia:704214
alabaster:edeae0 ebony:555d50 charcoal:36454f ash:b2beb5 ecru:c2b280 cream:fffdd0 buff:f0dc82 fawn:e5aa70
russet:80461b puce:cc8899 claret:7f1734 bordeaux:5c0120 fuchsia:ff00ff fuschia:ff00ff heliotrope:df73ff
amethyst:9966cc violet:8f00ff ultramarine:3f00ff azure:007fff navy:000080 prussian:003153 aquamarine:7fffd4
mint:98ff98 celadon:ace1af viridian:40826d moss:8a9a5b forest:228b22 lime:32cd32 citron:9fa91f mustard:e1ad01
saffron:f4c430 apricot:fbceb1 peach:ffcba4 terracotta:e2725b rust:b7410e cinnabar:e44d2e carmine:960018
rose:ff007f blush:de5d83 cerise:de3163 aqua:00ffff tan:d2b48c canary:ffef00 tangerine:f28500 rosewood:65000b
rouge:a94064 byzantium:702963 tyrian:66023c cardinal:c41e3a oxblood:4a0000 sangria:92000a cornflower:6495ed
midnight:191970 powder:b0e0e6 peacock:005f6a lagoon:017987 cadet:5f9ea0 seafoam:93e9be pistachio:93c572
shamrock:009e60 lichen:85a389 asparagus:87a96b camel:c19a6b espresso:4e3629 butterscotch:e3a857
goldenrod:daa520 marigold:eaa221 gamboge:e49b0f vermillion:e34234 bisque:ffe4c4 bistre:3d2b1f carnelian:b31b1b
citrine:e4d00a cordovan:893f45 falu:801818 fulvous:e48400 glaucous:6082b6 harlequin:3fff00 jonquil:f4ca16
lapis:26619c liver:674c47 malachite:0bda51 maize:fbec5d mantis:74c365 olivine:9ab973 opal:a8c3bc
persimmon:ec5800 razzmatazz:e3256b redwood:a45a52 rufous:a81c07 sable:3c2f2f sinopia:cb410b tawny:cd5700
verdigris:43b3ae xanadu:738678 zaffre:0014a8 ruddy:ff0028 amaranth:e52b50 bittersweet:fe6f5e aureolin:f0ea00
bole:79443b celeste:b2ffff eburnean:fffff0 isabelline:f4f0ec jasmine:f8de7e lemonade:fff7a1 mikado:ffc40c
sunglow:ffcc33 sunray:e3ab57 navyblue:000080
`;
export const COLOR_SWATCHES = Object.freeze(Object.fromEntries(COLOR_DATA.trim().split(/\s+/).map(p => { const i = p.indexOf(":"); return [p.slice(0, i), "#" + p.slice(i + 1)]; })));
export function lookupColorHex(word) {
  const k = String(word ?? "").toLowerCase().trim().replace(/^(?:a|an|the)\s+/, "").replace(/[^a-z]/g, "");
  return Object.prototype.hasOwnProperty.call(COLOR_SWATCHES, k) ? COLOR_SWATCHES[k] : null;
}

/* ===== v3.3: ценность слова, усечение определений, фото существительных ===== */
export function classifyWordValue({ zipf, awl = false, threshold = 2.5 } = {}) {
  const z = Number(zipf);
  if (threshold > 0 && z > 0 && z < threshold) return { kind: "rare", label: "Редкое (Zipf " + z.toFixed(1) + ") · для сюжета, учить не обязательно", autoRu: true };
  if (awl) return { kind: "important", label: "Важное · AWL", autoRu: false };
  if (z >= 3.3) return { kind: "frequent", label: "Частое B2–C1", autoRu: false };
  if (z > 0) return { kind: "selective", label: "Выборочно", autoRu: false };
  return { kind: "none", label: "", autoRu: false };
}
export function limitDefinitions(list, max = 3) {
  const items = Array.isArray(list) ? list : [];
  const n = Math.max(0, Math.floor(max));
  return { shown: items.slice(0, n), hidden: items.slice(n), hiddenCount: Math.max(0, items.length - n) };
}
export function countAddedToday(cards, now = Date.now()) {
  const day = d => { const x = new Date(d); return x.getFullYear() * 400 + x.getMonth() * 32 + x.getDate(); }, today = day(now);
  return (Array.isArray(cards) ? cards : []).filter(c => Number.isFinite(c?.created_at) && c.created_at > 0 && day(c.created_at) === today).length;
}
const PHOTO_STOP = new Set("a an the of to in on at by for with from and or but is are was were be been it its this that these those he she they we you i his her their our my your not no as if so than then there here very just into out up down over under again more most some any all one two".split(" "));
export function isNounSense(pos) { return /^(?:n|noun)\b/i.test(String(pos || "").trim()); }
export function photoCandidates(words, wordIndex, lemma) {
  const tok = (Array.isArray(words) ? words : []).map(w => String(Array.isArray(w) ? w[0] : w || "").toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ""));
  const base = String(lemma || tok[wordIndex] || "").toLowerCase().trim(), out = [];
  const ok = w => w && w.length >= 3 && !PHOTO_STOP.has(w) && /^[\p{L}'’-]+$/u.test(w);
  const surface = tok[wordIndex] || base;
  if (ok(tok[wordIndex - 1]) && ok(surface)) out.push(tok[wordIndex - 1] + " " + surface);
  if (ok(surface) && ok(tok[wordIndex + 1])) out.push(surface + " " + tok[wordIndex + 1]);
  if (base) out.push(base);
  return [...new Set(out)];
}
const WIKI_SUMMARY = "https://en.wikipedia.org/api/rest_v1/page/summary/";
export async function fetchWikiThumbnail(title, { fetchFn = globalThis.fetch?.bind(globalThis), cache = null, needle = "" } = {}) {
  const t = String(title || "").trim(); if (!t) return null;
  const url = WIKI_SUMMARY + encodeURIComponent(t.replace(/\s+/g, "_"));
  let data = null;
  try { const hit = cache ? await cache.match(url) : null; if (hit) data = await hit.json(); } catch { data = null; }
  if (!data) {
    if (typeof fetchFn !== "function" || globalThis.navigator?.onLine === false) return null;
    let r; try { r = await fetchFn(url, { headers: { Accept: "application/json" } }); } catch { return null; }
    if (r.status === 404) { try { await cache?.put(url, new Response('{"type":"missing"}', { headers: { "Content-Type": "application/json" } })); } catch { /* кэш недоступен */ } return null; }
    if (!r.ok) return null;
    try { await cache?.put(url, r.clone()); } catch { /* кэш недоступен */ }
    try { data = await r.json(); } catch { return null; }
  }
  if (!data || data.type === "disambiguation" || data.type === "missing") return null;
  const src = data.thumbnail?.source; if (typeof src !== "string" || !/^https:\/\//.test(src) || src.length > 500) return null;
  if (needle && !String(data.title || "").toLowerCase().includes(String(needle).toLowerCase())) return null;
  return { title: String(data.title || t), url: src };
}
const HIDDEN_PHOTO_KEY = "ear_photo_hidden_v1";
function hiddenPhotos() { try { const v = JSON.parse(globalThis.localStorage?.getItem(HIDDEN_PHOTO_KEY) || "[]"); return Array.isArray(v) ? v.filter(x => typeof x === "string") : []; } catch { return []; } }
function hidePhotoFor(lemma) { try { const list = [...new Set([...hiddenPhotos(), String(lemma).toLowerCase()])].slice(-500); globalThis.localStorage?.setItem(HIDDEN_PHOTO_KEY, JSON.stringify(list)); } catch { /* localStorage недоступен */ } }
async function thumbBlobSrc(url, cache) {
  try {
    let r = cache ? await cache.match(url) : null;
    if (!r && globalThis.navigator?.onLine !== false) { r = await fetch(url, { mode: "cors" }); if (!r.ok) throw new Error("img"); try { await cache?.put(url, r.clone()); } catch { /* ok */ } }
    if (r) return URL.createObjectURL(await r.blob());
  } catch { /* прямая ссылка */ }
  return url;
}
const EXT_CACHE_NAME = "ear-dict-ext-v7b-1";
const openExtCache = async () => { try { return globalThis.caches ? await globalThis.caches.open(EXT_CACHE_NAME) : null; } catch { return null; } };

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

  function stopClip(s, pause = true, restore = true) {
    if (!s?.clip) return;
    const clip = s.clip;
    s.clip = null;
    clip.dispose();
    if (pause) internalPause(s);
    /* v1.9: прослушивание примера не сдвигает место чтения — возвращаем исходную позицию книги. */
    if (pause && restore && Number.isFinite(clip.origin) && !s.closedPosition && audio.loaded && sameSource(s)) {
      try { internalSeek(s, clip.origin); } catch { /* позиция не критична */ }
    }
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
    closeMini(s); defCancel(s);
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
      const startMs = s.payload?.chunk?.start_ms;
      if (Number.isFinite(startMs)) { try { audio.seekMs(startMs, { manual: false }); } catch { /* позиция не критична */ } }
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
    const origin = audio.timeMs;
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
      origin,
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
    stopClip(s, true, false);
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

  function legacyResultDOM(result, { noContext = false, original = false } = {}) {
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


  const DEF_WORD = /([\p{L}][\p{L}'’-]*)/u;
  function defWords(text) {
    const frag = document.createDocumentFragment();
    for (const part of String(text).split(DEF_WORD)) {
      if (!part) continue;
      if (DEF_WORD.test(part) && part.length >= 2) frag.append(element("span", part, "dict-def-word"));
      else frag.append(document.createTextNode(part));
    }
    return frag;
  }
  function isAwlEntry(e) { return e.awl === true || e.awl === 1 || ["sm","wn","wk"].some(f => rows(e,f).some(r => Array.isArray(r[3]) && r[3].some(t => /^awl$/i.test(String(t))))); }
  function metaBadges(result) {
    const e = mergeEN(result.enCore, result.enExt), out = [];
    if (e.i) out.push(element("span", e.i, "dict-ipa"));
    if (e.iu && e.iu !== e.i) out.push(element("span", "US " + e.iu, "dict-ipa"));
    if (Number.isFinite(e.z) && e.z > 0) {
      const tiers = e.z >= 5 ? ["Базовое",5] : e.z >= 4 ? ["Ядро B1–B2",4] : e.z >= 3 ? ["IELTS B2–C1",3] : e.z >= 2 ? ["Книжное C2",2] : ["Редкое",1];
      // Russian text here is an interface label, never a translation.
      out.push(element("span", tiers[0] + " · " + e.z.toFixed(1), "dict-zipf dict-zipf-" + tiers[1]));
    }
    if (isAwlEntry(e)) out.push(element("span", "AWL", "dict-badge dict-awl"));
    return out;
  }
  function englishDOM(result, {base = false, main = false} = {}) {
    if (result.v1) {
      const p = element("p", "English definitions unavailable in dictionary v1.", "dict-empty"); return p;
    }
    const e = mergeEN(result.enCore, result.enExt);
    const box = element("section", undefined, "dict-en"); box.lang = "en";
    const header = element("div", undefined, "dict-entry-head");
    if (!main) {
      header.append(element(base ? "h4" : "h3", result.lemma));
      if (base) header.append(element("span", "Base form", "dict-badge"));
      for (const badge of metaBadges(result)) header.append(badge);
      box.append(header);
    }
    const modern = ["sm", "wn", "wk"].flatMap(f => rows(e,f).map(r => ({f,r})));
    const sense = ({f,r}) => {
      const li = element("li", undefined, f === "sm" ? "dict-simple" : "");
      if (r[0]) li.append(element("span", r[0], "dict-badge dict-pos"));
      li.append(document.createTextNode(" "), defWords(r[1]));
      if (Array.isArray(r[2])) for (const ex of r[2]) li.append(element("p", String(ex), "dict-example"));
      if (f === "wn") {
        if (Array.isArray(r[3]) && r[3].length) li.append(element("p", "Syn: " + r[3].join(", "), "dict-note"));
        if (Array.isArray(r[4]) && r[4].length) li.append(element("p", "Ant: " + r[4].join(", "), "dict-note"));
      } else if (Array.isArray(r[3])) {
        for (const tag of r[3]) li.append(element("span", String(tag), "dict-badge"));
      }
      return li;
    };
    const list = element("ol", undefined, "dict-senses");
    const lim = limitDefinitions(modern, 3);
    lim.shown.forEach(x => list.append(sense(x))); box.append(list);
    if (lim.hiddenCount > 0) {
      const details = element("details", undefined, "dict-more");
      details.append(element("summary", "Показать ещё " + lim.hiddenCount, "dict-more-btn"));
      const rest = element("ol", undefined,"dict-senses"); rest.start = 4;
      lim.hidden.forEach(x => rest.append(sense(x))); details.append(rest); box.append(details);
    }
    if (rows(e,"wb").length) {
      const details = element("details", undefined, "dict-classic"); details.open = !modern.length;
      details.append(element("summary", "Классика (Webster 1913)"));
      const list = element("ol", undefined,"dict-senses"); rows(e,"wb").forEach(r => list.append(sense({f:"wb",r})));
      details.append(list); box.append(details);
    }
    if (!modern.length && !rows(e,"wb").length) box.append(element("p", globalThis.navigator?.onLine === false
      ? "Слово не входит в офлайн-базу — подключитесь к интернету для расширенного словаря"
      : result.extChecked ? "No English entry found in the available dictionaries." : "No English entry in core. Checking the extended dictionary…", "dict-empty"));
    if (result.baseCore && result.generalLemmaWord !== result.lemma) {
      box.append(englishDOM({...result,lemma:result.generalLemmaWord,enCore:result.baseCore,enExt:result.baseExt,baseCore:null}, {base:true}));
    }
    return box;
  }

  function russianDOM(result, russian) {
    const box = element("section", undefined,"dict-ru"); box.lang = "ru";
    if (result.v1) { box.append(legacyResultDOM(result)); return box; }
    const seen = new Set();
    for (const m of [...result.idiomMatches, result.contextMatch].filter(Boolean)) {
      if (!seen.has(m.key)) { seen.add(m.key); box.append(entryDOM(m.key,m.entry)); }
    }
    const core = russian?.ruCore, ext = russian?.ruExt;
    for (const f of ["wd","w1","ml"]) {
      const records = f === "ml" && ext?.ml ? rows(ext,f) : [...rows(core,f), ...rows(ext,f)];
      const sec = element("section",undefined,"dict-layer");
      sec.append(element("h3", f === "ml" ? "Словарь Мюллера" : f === "wd" ? "Современный перевод" : "Резервный перевод"));
      const texts = new Set();
      let count = 0;
      const content = element("div");
      for (const [pos, raw, extra] of records) {
        if (!pos && /^\d+\.?$/.test(raw.trim())) continue;
        const text = dedupeStress(raw);
        const k = pos + text.replace(/\u0301/g, "");
        if (!text || texts.has(k)) continue;
        texts.add(k); count++;
        const p = element("p");
        if (pos) p.append(element("span",pos + " ","dict-pos"));
        p.append(document.createTextNode(text));
        if (f === "wd" && typeof extra === "string" && extra) p.append(element("em"," (" + extra + ")","dict-gloss"));
        if (f === "ml" && Array.isArray(extra)) for (const ex of extra) p.append(element("span",String(ex),"dict-example"));
        content.append(p);
      }
      if (!count) continue;
      sec.append(content);
      box.append(sec);
    }
    {
      const all = [...box.querySelectorAll(".dict-layer p")], lim = limitDefinitions(all, 3);
      if (lim.hiddenCount > 0) {
        const details = element("details", undefined, "dict-more"), rest = element("div", undefined, "dict-ru-rest");
        details.append(element("summary", "Показать ещё " + lim.hiddenCount, "dict-more-btn"), rest);
        for (const p of lim.hidden) rest.append(p);
        for (const sec of [...box.querySelectorAll(".dict-layer")]) if (!sec.querySelector("p")) sec.remove();
        box.append(details);
      }
    }
    if (!box.textContent) box.append(element("p","Перевод в доступных словарях не найден.","dict-empty"));
    return box;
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
      zipf: result.zipf ?? null, ipa_us: result.ipaUs || "",
      en_def: result.enDef || "", en_example: result.enExample || "",
      pos: getSenses(entry)[0]?.[0] || enFields.flatMap(f => rows(mergeEN(result.enCore,result.enExt),f))[0]?.[0] || "",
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
    const rare = !c2 && classifyWordValue({ zipf: data.zipf, awl: false, threshold: rareThreshold() }).kind === "rare";
    let exists = false;
    let busy = false;
    let moreEl = null;
    const render = () => {
      if (moreEl) moreEl.hidden = !exists;
      const target = Number(app.srs?.options?.dailyNewWordTarget) || 10, n = countAddedToday(app.srs?.cards);
      button.textContent = exists ? "★ В словаре (убрать)" : (c2 ? "★ В словарь (C2)" : "★ В словарь (SRS)") + " · " + n + "/" + target;
      button.classList.toggle("dict-save-secondary", rare && !exists);
      button.setAttribute("aria-pressed", String(exists));
    };
    const refresh = async () => {
      exists = await api.hasCard(key);
      if (!busy) render();
    };
    try { await refresh(); }
    catch (error) { app.notify("Не удалось проверить сохранённые слова: " + error.message); render(); }
    button.disabled = false;
    const more = element("button", "+ Добавить ещё значение / пример", "dict-add-more");
    more.type = "button"; more.hidden = !exists;
    more.addEventListener("click", async () => {
      if (!isCurrent(s) || !app.srs?.openAddWithContext) { app.notify("Тренажёр SRS ещё загружается."); return; }
      const p = s.payload;
      s.allowResume = false; stopClip(s, true); cancelSpeech(); internalPause(s); finishSession(s, { resume: false }); app.closeSheets();
      try { await app.srs.openAddWithContext({ bookId: p.bookId, chapterId: p.chapterId, chunk: p.chunk, wordIndex: p.wordIndex, wordText: data.lemma, cleanWord: data.lemma }); }
      catch (error) { app.notify(error.message); }
    });
    const row = element("div", undefined, "dict-save-row");
    row.append(button, more); moreEl = more;
    if (!isCurrent(s) || revision !== s.revision) return row;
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
          if (!c2) { const v = s.visual || {}; if (v.colorHex) data.colorHex = v.colorHex; if (v.imageUrl && !v.hidden) data.imageUrl = v.imageUrl; }
          await api.saveCard(data);
          exists = true;
          app.notify("Добавлено в словарь (повтор через 1 ч)");
        }
      } catch (error) { app.notify("Не удалось изменить словарь: " + error.message); }
      finally { busy = false; button.disabled = false; render(); }
    });
    return row;
  }


  function rareThreshold() { const v = Number(app.settings?.rareZipfThreshold); return [0, 2.5, 2.8, 3].includes(v) && app.settings?.rareZipfThreshold !== null ? v : 2.5; }
  function renderValue(s, info) {
    if (!s.valueSlot) return;
    if (!info.label) { s.valueSlot.replaceChildren(); return; }
    s.valueSlot.replaceChildren(element("span", info.label, "dict-value dict-value-" + info.kind));
  }
  const QUICK_RU_KEY = "ear_quick_ru_v1";
  async function quickTranslate(word, context) {
    const key = normalizeKey(word); if (!key) return "";
    let store = {}; try { store = JSON.parse(localStorage.getItem(QUICK_RU_KEY) || "{}") || {}; } catch { store = {}; }
    if (typeof store[key] === "string" && store[key]) return store[key];
    const ai = app.aiTutor; if (!ai?.callJson || globalThis.navigator?.onLine === false) return "";
    try {
      const res = await ai.callJson({ system: 'Ты словарь. Верни только JSON {"translation":"1-3 коротких русских перевода через запятую"} для английского слова с учётом контекста.', user: JSON.stringify({ word, context: String(context || "").slice(0, 240) }), profile: "fast", maxTokens: 200, timeoutMs: 15000, temperature: 0 });
      const tr = String(res?.data?.translation || "").trim().slice(0, 120); if (!tr) return "";
      const keys = Object.keys(store); if (keys.length > 300) for (const k of keys.slice(0, keys.length - 250)) delete store[k];
      store[key] = tr; try { localStorage.setItem(QUICK_RU_KEY, JSON.stringify(store)); } catch { /* квота */ }
      return tr;
    } catch { return ""; }
  }
  async function enhanceVisual(s, value, e, current) {
    if (!s.visualSlot || s.visualFor === value.lemma) return;
    s.visualFor = value.lemma; s.visual = { colorHex: "", imageUrl: "", hidden: false };
    const word = value.cleanWord || value.lemma, hex = lookupColorHex(word) || lookupColorHex(value.lemma);
    if (hex) {
      s.visual.colorHex = hex;
      const box = element("div", undefined, "dict-swatch-box"), sw = element("span", undefined, "dict-swatch"); sw.style.backgroundColor = hex; sw.setAttribute("role", "img"); sw.setAttribute("aria-label", "Цвет " + word + " " + hex);
      box.append(sw, element("span", word + " · " + hex.toUpperCase(), "dict-swatch-hex")); s.visualSlot.replaceChildren(box); return;
    }
    if (s.payload.replacementMatch) return;
    const nounRows = ["sm", "wn", "wk"].flatMap(f => rows(e, f)).slice(0, 2);
    if (!nounRows.some(r => isNounSense(r[0])) || String(value.lemma).length < 3 || PHOTO_STOP.has(String(value.lemma).toLowerCase())) return;
    const lemma = String(value.lemma).toLowerCase();
    if (hiddenPhotos().includes(lemma)) return;
    const cache = await openExtCache(); let hit = null;
    for (const cand of photoCandidates(s.payload.chunk?.words, s.payload.wordIndex, value.lemma)) {
      if (!current() && !isCurrent(s)) return;
      hit = await fetchWikiThumbnail(cand, { cache, needle: lemma.slice(0, Math.max(3, lemma.length - 1)) });
      if (hit) break;
    }
    if (!hit || !isCurrent(s) || !s.visualSlot.isConnected) return;
    s.visual.imageUrl = hit.url;
    const src = await thumbBlobSrc(hit.url, cache);
    if (!isCurrent(s)) return;
    const box = element("figure", undefined, "dict-photo"), img = element("img"), hide = element("button", "× Скрыть", "dict-photo-hide");
    img.alt = hit.title; img.loading = "lazy"; img.decoding = "async"; img.referrerPolicy = "no-referrer"; hide.type = "button";
    img.addEventListener("error", () => { s.visual.imageUrl = ""; box.remove(); }, { once: true });
    hide.addEventListener("click", () => { hidePhotoFor(lemma); s.visual.hidden = true; s.visual.imageUrl = ""; box.remove(); });
    box.append(img, hide, element("figcaption", hit.title + " · Wikipedia", "dict-photo-cap")); img.src = src;
    s.visualSlot.replaceChildren(box);
  }
  function closeMini(s) {
    if (!s.mini) return;
    s.mini.remove(); s.mini = null;
    if (s.miniOff) { document.removeEventListener("pointerdown", s.miniOff, true); s.miniOff = null; }
  }
  function defCancel(s) { clearTimeout(s.defTimer); s.defTimer = 0; s.defStart = null; }
  function defMove(s, event) {
    if (s.defStart && Math.hypot(event.clientX - s.defStart.x, event.clientY - s.defStart.y) > 10) defCancel(s);
  }
  function defPointerDown(s, event, host) {
    const target = event.target.closest?.(".dict-def-word");
    if (!target || !isCurrent(s)) return;
    defCancel(s);
    s.defStart = { x: event.clientX, y: event.clientY, target, long: false };
    s.defTimer = setTimeout(() => {
      s.defTimer = 0;
      if (!s.defStart) return;
      s.defStart.long = true;
      void showMini(s, target, host);
    }, 350);
  }
  function defPointerUp(s, event, host) {
    const start = s.defStart; clearTimeout(s.defTimer); s.defTimer = 0; s.defStart = null;
    if (!start || start.long) return;
    const now = Date.now();
    if (s.lastTap && s.lastTap.target === start.target && now - s.lastTap.at < 350) { s.lastTap = null; void showMini(s, start.target, host); }
    else s.lastTap = { target: start.target, at: now };
  }
  async function showMini(s, target, host) {
    if (!isCurrent(s) || !target.isConnected) return;
    closeMini(s);
    const word = target.textContent;
    const mini = element("div", word + " — …", "dict-mini-tr");
    mini.setAttribute("role", "status");
    const li = target.closest("li") || host;
    li.append(mini);
    s.mini = mini;
    s.miniOff = () => closeMini(s);
    document.addEventListener("pointerdown", s.miniOff, true);
    let tr = "";
    try {
      const r = await api.lookupWord(word, {includeRu: true, includeExt: false});
      const senses = [["wd","w1","ml"]].flatMap(fs => fs.flatMap(f => rows(r.ruCore, f)));
      tr = String(r.bestTranslation || senses[0]?.[1] || "").trim();
    } catch { tr = ""; }
    if (s.mini !== mini) return;
    mini.textContent = word + " — " + (tr || "нет в офлайн-словаре");
  }

  async function populate(s, selectedWord = null) {
    const revision = ++s.revision; // renderToken: invalidates closed, replaced and switched cards.
    (s.resultCleanups || []).forEach(fn => fn()); s.resultCleanups = [];
    const current = () => isCurrent(s) && revision === s.revision;
    const replacement = s.payload.replacementMatch;
    const word = selectedWord || s.payload.cleanWord || s.payload.wordText;
    s.results.replaceChildren(element("p","Loading English definitions…","dict-loading"));
    if (s.c2Results) s.c2Results.replaceChildren(element("p","Loading original…","dict-loading"));
    try {
      const result = await api.lookupWord(word, {bookId:s.bookId,chunk:s.payload.chunk,wordIndex:s.payload.wordIndex,includeRu:false});
      if (!current()) return;
      let original = null, ruVisible = false, ruGeneration = 0;
      const ruBox = element("div"); ruBox.hidden = true;
      const mainEN = element("div"), originalEN = element("div");
      const phrases = element("div",undefined,"dict-phrase-chips");
      const matches = [...result.phraseMatches, ...result.idiomMatches].filter((m,i,a) => a.findIndex(x=>x.key===m.key)===i);
      if (selectedWord) {
        const back = element("button","Отдельное слово: " + s.payload.wordText); back.type="button";
        back.addEventListener("click",()=> { if(current()) populate(s); }); phrases.append(back);
      }
      for (const m of matches) {
        if (normalizeKey(word) === m.key) continue;
        const chip = element("button",m.key,"dict-phrase-chip"); chip.type="button";
        chip.addEventListener("click",()=> { if(current()) populate(s,m.key); }); phrases.append(chip);
      }
      const toggle = element("button","Показать перевод на русский","dict-translate"); toggle.type="button";
      toggle.setAttribute("aria-expanded","false");
      let autoRuDone = false;
      const afterMain = value => {
        try {
          const e = mergeEN(value.enCore, value.enExt), z = Number.isFinite(value.zipf) && value.zipf > 0 ? value.zipf : e.z;
          const info = classifyWordValue({ zipf: z, awl: isAwlEntry(e), threshold: rareThreshold() });
          renderValue(s, info);
          if (info.autoRu && !autoRuDone && !ruVisible) {
            autoRuDone = true; ruVisible = true; ruBox.hidden = false;
            toggle.textContent = "Скрыть перевод на русский"; toggle.setAttribute("aria-expanded", "true"); loadRU();
          }
          void enhanceVisual(s, value, e, current);
        } catch { /* украшения карточки не должны ломать словарь */ }
      };
      const drawEN = async (target, value, c2) => {
        const content = englishDOM(value, {main: !c2});
        if (!current()) return;
        target.replaceChildren(content);
        if (!c2 && s.meta) s.meta.replaceChildren(...metaBadges(value));
        content.addEventListener("pointerdown", event => defPointerDown(s, event, content));
        content.addEventListener("pointerup", event => defPointerUp(s, event, content));
        content.addEventListener("pointercancel", () => defCancel(s));
        content.addEventListener("pointermove", event => defMove(s, event));
        content.addEventListener("contextmenu", event => { if (event.target.closest?.(".dict-def-word")) event.preventDefault(); });
        const save = await srsButton(s,value,c2,revision);
        if (!current()) return;
        if (!c2 && s.saveSlot) s.saveSlot.replaceChildren(save);
        else if (target.contains(content)) target.prepend(save);
        if (!c2) afterMain(value);
      };
      const loadRU = async () => {
        const generation = ++ruGeneration;
        ruBox.replaceChildren(element("p","Загружаем перевод…"));
        const entries = [{r:result,title:result.lemma}];
        if (result.generalLemmaWord && result.generalLemmaWord !== result.lemma) entries.push({r:{...result,lemma:result.generalLemmaWord,contextMatch:null,idiomMatches:[]},title:"Базовая форма: " + result.generalLemmaWord});
        if (original) entries.push({r:original,title:"Оригинал C2: " + original.lemma});
        const sections = await Promise.all(entries.map(async ({r,title}) => {
          const box = element("section"); box.append(element("h3",title));
          try {
            const ru = await api.loadRussian(r.lemma);
            const dom = russianDOM(r,ru); box.append(dom);
            if (dom.querySelector(".dict-empty") && !r.v1) {
              const tr = await quickTranslate(r.lemma, s.payload.chunk?.text || "");
              if (tr) { dom.replaceChildren(element("p", tr, "dict-quick-ru"), element("p", "Быстрый ИИ-перевод (сохранён локально)", "dict-note")); }
              else dom.querySelector(".dict-empty").textContent = "Офлайн-перевода нет. Подключитесь к сети или добавьте быстрый ИИ-ключ — перевод сохранится в кэш.";
            }
            if (current() && generation === ruGeneration && globalThis.navigator?.onLine !== false && (!ru.ruCore || ru.ruCore.x===1)) {
              api.loadRussian(r.lemma,{includeExt:true}).then(full => {
                if(current() && ruVisible && generation === ruGeneration) box.replaceChildren(element("h3",title),russianDOM(r,full));
              }).catch(()=>{});
            }
          } catch { box.append(russianDOM(r,null)); }
          return box;
        }));
        if(current() && ruVisible && generation === ruGeneration) ruBox.replaceChildren(...sections);
      };
      toggle.addEventListener("click",()=> {
        ruVisible=!ruVisible; ruBox.hidden=!ruVisible;
        toggle.textContent=ruVisible ? "Скрыть перевод на русский" : "Показать перевод на русский";
        toggle.setAttribute("aria-expanded",String(ruVisible));
        if(ruVisible) loadRU(); else ruGeneration++;
      });
      const actions = element("div",undefined,"dict-actions");
      actions.append(toggle);
      if (s.collocation) actions.append(s.collocation);
      s.results.replaceChildren(phrases,mainEN,actions,ruBox);
      await drawEN(mainEN,result,false);
      if (!current()) return;
      const extend = async (value,target,c2) => {
        if(globalThis.navigator?.onLine === false || (value.enCore && value.enCore.x !== 1)) return;
        try {
          const full = await api.lookupWord(value.cleanWord,{bookId:s.bookId,chunk:c2 ? undefined : s.payload.chunk,wordIndex:c2 ? undefined : s.payload.wordIndex,includeRu:false,includeExt:true});
          if (!current()) return;
          Object.assign(value,full,{extChecked:true});
          await drawEN(target,value,c2);
        } catch { /* Core stays available, including offline. */ }
      };
      void extend(result,mainEN,false);
      if(replacement && s.c2Results) {
        original = await api.lookupWord(withoutArticle(replacement.from),{bookId:s.bookId,includeRu:false});
        if(!current()) return;
        const speak = element("button","🔊 UK — original"); speak.type="button";
        speak.addEventListener("click",()=>api.speak(original.lemma));
        s.c2Results.replaceChildren(speak,originalEN);
        await drawEN(originalEN,original,true);
        void extend(original,originalEN,true);
        if(ruVisible) void loadRU();
      }
    } catch (error) {
      if(current()) {
        const fb = element("button","Показать перевод на русский","dict-translate"), out = element("div", undefined, "dict-ru-fallback"), row = element("div", undefined, "dict-actions");
        fb.type = "button"; out.hidden = true; out.setAttribute("aria-live", "polite");
        fb.addEventListener("click", async () => {
          out.hidden = !out.hidden; fb.textContent = out.hidden ? "Показать перевод на русский" : "Скрыть перевод на русский";
          if (!out.hidden && !out.textContent) { out.textContent = "Переводим…"; const tr = await quickTranslate(word, s.payload.chunk?.text || ""); if (current()) out.textContent = tr || "Перевод недоступен: нет сети или ИИ-ключа."; }
        });
        row.append(fb, ...(s.collocation ? [s.collocation] : []));
        s.results.replaceChildren(element("p","Dictionary unavailable. Try again when online.","dict-warning"), row, out);
      }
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
        element("span", "Original (C2)", "dict-badge dict-badge-c2"),
        element("h3", "Original (C2): " + replacement.from),
        element("p", "Adaptation: " + replacement.to, "dict-note")
      );
      s.c2Results = element("div");
      c2.append(s.c2Results);
      card.append(c2);
    }
    const title = element("div", undefined, "dict-title-row");
    s.meta = element("span", undefined, "dict-top-meta");
    s.saveSlot = element("div", undefined, "dict-save-slot");
    const word = element("h2", payload.wordText, "dict-word");
    word.lang = "en";
    const speak = element("button", "🔊 UK");
    speak.type = "button";
    speak.setAttribute("aria-label", "Произнести слово британским голосом");
    speak.addEventListener("click", () => api.speak(payload.cleanWord || payload.wordText));
    title.append(word, s.meta, speak);
    s.valueSlot = element("div", undefined, "dict-value-row");
    s.visualSlot = element("div", undefined, "dict-visual-slot");
    card.append(title, s.saveSlot, s.valueSlot, s.visualSlot);

    const option = element("label", undefined, "dict-autopause");
    const checkbox = element("input");
    checkbox.type = "checkbox";
    checkbox.checked = options.autoPauseOnWordTap;
    checkbox.addEventListener("change", () => {
      api.setOptions({ autoPauseOnWordTap: checkbox.checked })
        .catch(error => app.notify(error.message));
    });
    option.append(checkbox, document.createTextNode("Автопауза при открытии слова"));

    const tools = element("div", undefined, "dict-audio-actions");
    const clip = element("button", "🎧 Послушать фразу из книги");
    const read = element("button", "▶ Читать с этого места");
    for (const button of [clip, read]) button.type = "button";
    clip.addEventListener("click", () => playClip(s, clip));
    read.addEventListener("click", () => readFromWord(s));
    tools.append(clip, read);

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
    s.collocation = collocation;
    s.results = element("div", undefined, "dict-results");
    s.results.setAttribute("aria-live", "polite");
    card.append(s.results, quote, toggle, translation, tools, option);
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

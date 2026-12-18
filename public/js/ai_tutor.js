/* Release v1.3 (расширение v1.2) — выход в актив, Connected Speech 0.80×, культурные сноски, Colab-импорт.
   Release v1.2 — «ИИ-репетитор на полях». Изолированный ES-модуль: BYOK, фиксированные блоки, кэш ear_ai_cache_db.
   Работает только через публичный window.earApp. Весь текст ИИ вставляется через createElement/textContent. */

import { resolvePath, fetchJSON } from "./storage.js";
import { findPhraseAudioSlice, pcm16ToWav } from "./audio.js";
export { findPhraseAudioSlice };

export const AI_KEYS_LS = "ear_ai_keys_v1";
export const AI_DB_NAME = "ear_ai_cache_db";
export const AI_DB_VERSION = 3;
export const AI_STORES = Object.freeze(["blocks", "phrases", "recaps", "ielts_drills"]);
export const DRILL_TYPES = Object.freeze(["collocation_cloze", "paraphrase_match", "speaking_prompt", "register_upgrade"]);
export const CS_TYPES = Object.freeze(["linking", "elision", "assimilation", "weak_form"]);
export const SLOW_RATE = 0.8;
export const SLOW_TAIL_MS = 80;
export const LEVELS = Object.freeze(["A1", "A2", "B1", "B2", "C1", "C2"]);
export const NOTE_TYPES = Object.freeze(["grammar", "collocation", "idiom", "punctuation", "tone", "culture", "false_friend"]);
export const REGISTER_TAGS = Object.freeze(["academic", "neutral", "spoken", "literary", "slang"]);
export const REGISTER_LABELS = Object.freeze({ academic: "академ.", neutral: "нейтр.", spoken: "разг.", literary: "книжн.", slang: "сленг" });
export const DEFAULT_MODELS = Object.freeze({
  geminiDeep: "gemini-4-hydrogen", geminiMain: "gemini-3.8-flash", groqMain: "openai/gpt-oss-120b",
  openrouterMain: "openrouter/free", geminiLite: "gemini-3.5-flash-lite"
});
/* v1.6: проверенные модели провайдеров для выпадающих списков (id + короткая пометка). */
export const CUSTOM_MODEL_VALUE = "__custom__";
export const CUSTOM_MODEL_LABEL = "Своё имя модели...";
/* v1.7: ТОЛЬКО текстовые chat/reasoning-модели (сверено по документации Gemini API, Groq и OpenRouter, декабрь 2026). */
export const NON_TEXT_MODEL_RE = /(?:^|[\/\-_.:~])(?:tts|image|imagen|veo|lyria|nano-banana|whisper|toolcall|embed|embedding|embeddings|aqa|orpheus|playai|guard|safeguard|rerank|transcribe|live|genie|omni|audio|speech|vision-only)(?:$|[\/\-_.:])|nano-banana|safeguard|-image|-tts|toolcall/i;
export const isTextModelId = id => typeof id === "string" && id.trim().length > 0 && !NON_TEXT_MODEL_RE.test(id.trim());
const GEMINI_PRESETS = Object.freeze([
    { id: "gemini-4-hydrogen", note: "основной по умолчанию (Google)" },
    { id: "gemini-3.5-flash-lite", note: "лёгкий: быстро и дёшево" },
    { id: "gemini-3.8-flash", note: "стабильный Flash, может думать долго" },
    { id: "gemini-3.6-flash", note: "предыдущий Flash" },
    { id: "gemini-3.1-flash-lite", note: "стабильный lite" },
    { id: "gemini-4-carbon", note: "флагман, рассуждения" },
    { id: "gemini-4-neon", note: "флагман" },
    { id: "gemini-3.1-pro-preview", note: "Pro, preview" },
    { id: "gemini-3-flash-preview", note: "Flash, preview" },
    { id: "gemini-flash-latest", note: "алиас на последний Flash" },
    { id: "gemini-flash-lite-latest", note: "алиас на последний Flash-Lite" },
    { id: "gemini-pro-latest", note: "алиас на последний Pro" },
    { id: "gemini-2.5-flash-lite", note: "нужен прежний доступ к 2.5" },
    { id: "gemma-4-26b-a4b-it", note: "открытая Gemma 4, MoE" },
    { id: "gemma-4-31b-it", note: "открытая Gemma 4" }
  ].map(Object.freeze));
export const MODEL_PRESETS = Object.freeze({
  geminiDeep: GEMINI_PRESETS,
  geminiMain: GEMINI_PRESETS,
  geminiLite: GEMINI_PRESETS,
  groqMain: Object.freeze([
    { id: "openai/gpt-oss-120b", note: "по умолчанию, ~500 tok/s" },
    { id: "openai/gpt-oss-20b", note: "самая быстрая, ~1000 tok/s" },
    { id: "qwen/qwen3.8-27b", note: "preview, ~450 tok/s" },
    { id: "minimaxai/minimax-m2.7", note: "preview, ~260 tok/s" },
    { id: "meta-models/muse-spark-open", note: "preview, ~350 tok/s" }
  ].map(Object.freeze)),
  openrouterMain: Object.freeze([
    { id: "openrouter/free", note: "по умолчанию, авто-выбор" },
    { id: "nvidia/nemotron-3-ultra-550b-a55b:free", note: "Nemotron 3 Ultra 550B — топ качество" },
    { id: "z-ai/glm-5.3:free", note: "GLM 5.3, reasoning" },
    { id: "nvidia/nemotron-3.5-lightning:free", note: "Nemotron 3.5 Lightning" },
    { id: "recursive/flint-v1.1:free", note: "Flint 1.1" },
    { id: "meta/muse-ember-1.1:free", note: "Muse Ember 1.1" },
    { id: "google/gemma-4-26b-a4b-it:free", note: "Gemma 4 26B" },
    { id: "google/gemma-4-31b-it:free", note: "Gemma 4 31B" },
    { id: "liquid/lfm-3-1.7b:free", note: "LFM3 1.7B, компактная" }
  ].map(Object.freeze))
});
/* v1.7: сохранённые модели, снятые с обслуживания или не работавшие, мягко заменяются при загрузке настроек. */
export const LEGACY_MODEL_FIXES = Object.freeze({
  geminiMain: { "gemini-2.5-flash": "gemini-4-hydrogen", "gemini-2.5-pro": "gemini-3.8-flash", "gemini-4-argon": "gemini-4-carbon", "gemini-3.7-flash": "gemini-3.8-flash", "gemini-3.5-flash": "gemini-3.6-flash", "gemini-3.1-flash-lite-preview": "gemini-3.1-flash-lite", "gemini-3.1-pro-preview-customtools": "gemini-3.1-pro-preview" },
  geminiLite: { "gemini-2.5-flash-lite": "gemini-3.5-flash-lite", "gemini-2.5-flash": "gemini-3.5-flash-lite", "gemini-3.1-flash-lite-preview": "gemini-3.1-flash-lite", "gemini-3.5-flash": "gemini-3.6-flash", "gemini-4-argon": "gemini-4-carbon" },
  groqMain: { "llama-3.3-70b-versatile": "openai/gpt-oss-120b", "openai/gpt-oss-safeguard-20b": "openai/gpt-oss-120b" },
  openrouterMain: { "z-ai/glm-latest:free": "openrouter/free", "~z-ai/glm-latest:free": "openrouter/free", "recursive/flint-latest:free": "openrouter/free", "~recursive/flint-latest:free": "openrouter/free" }
});
export const DEFAULT_AI = Object.freeze({
  enabled: true, consentAccepted: false, consentState: "unset", level: "B2", minPriority: 7, nightHide: false, explainLang: "ru",
  geminiThinking: "balanced", prefetchAhead: 2,
  models: DEFAULT_MODELS, ignoredPatterns: []
});
export const BLOCK_MAX_CHUNKS = 12;
export const BLOCK_MAX_WORDS = 420;
export const CONTEXT_CHUNKS = 4;
export const CONTEXT_AFTER_CHUNKS = 2;
export const REQUEST_TIMEOUT_MS = 32000;
/* v1.8: reasoning-модели Gemini получают больше времени в фоне; ping диагностики — короткий и отдельный. */
export const HOLD_MAX_MS = 90000;
export const PING_TIMEOUT_MS = 30000;
export const PING_TIMEOUT_GEMINI_MS = 48000;
export const PING_MAX_OUTPUT_TOKENS = 256;
export const MAIN_ANALYSIS_TIMEOUT_MS = 70000;
/* v2.6: профиль deep — скрытые токены рассуждений не должны обрезать JSON, поэтому таймаут и лимиты токенов больше. */
export const DEEP_ANALYSIS_TIMEOUT_MS = 105000;
export const DEFAULT_TEMPERATURE = 0.3;
export const MODEL_COOLDOWN_MS = 6 * 3600 * 1000;
export const GEMINI_THINKING_MODES = Object.freeze(["fast", "balanced", "deep", "auto"]);
export const THINKING_BUDGETS = Object.freeze({ fast: 0, balanced: 512, deep: 2048 });
/* Профиль запроса: deep (IELTS, разбор фразы, проверки) использует «deep» thinking, если пользователь не выбрал «fast»/«auto». */
export function effectiveThinking(profile = "fast", userMode = "balanced") {
  if (userMode === "fast" || userMode === "auto") return userMode;
  return profile === "deep" ? "deep" : "balanced";
}
export const THINKING_FALLBACK_BUDGET = 128;
export const PREFETCH_AHEAD_VALUES = Object.freeze([1, 2, 3, 5, "all"]);
export const COOLDOWN_MS = 60000;
export const COOLDOWN_AUTH_MS = 300000;
export const OVERLOAD_COOLDOWN_MS = 180000;
export const MAX_KEYS_PER_PROVIDER = 20;
export const QUEUE_GAP_MS = 3500;
export const SCROLL_DEBOUNCE_MS = 2000;
export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
export const MAX_IGNORED = 300;
export const PROMPT_IGNORED = 20;
export const AI_USAGE_LS = "ear_ai_usage_v1";
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export function readUsage(storage = globalThis.localStorage) {
  try { const v = JSON.parse(storage.getItem(AI_USAGE_LS) || "null"); if (v && v.date === todayKey()) return { date: v.date, requests: Math.max(0, v.requests | 0), errors: Math.max(0, v.errors | 0) }; } catch {}
  return { date: todayKey(), requests: 0, errors: 0 };
}
export function bumpUsage(kind = "requests", storage = globalThis.localStorage) {
  const u = readUsage(storage); u[kind === "errors" ? "errors" : "requests"] += 1;
  try { storage.setItem(AI_USAGE_LS, JSON.stringify(u)); } catch {}
  return u;
}
export const CONSENT_TEXT = "Текст читаемых фрагментов и ваши пересказы будут отправляться напрямую в выбранный вами API (Gemini / Groq / OpenRouter) по вашим ключам. Файл книги целиком никуда не загружается.";
export const CONSENT_DICTATION_TEXT = "При использовании голосового ввода 🎤 браузер может отправлять аудио на сервер распознавания речи ОС/Google.";
export const CONSENT_STATES = Object.freeze(["unset", "accepted", "declined"]);
/* v2.2: при старте автоматически принимаем ТОЛЬКО для старых пользователей с ключами, у которых состояние ещё не задано; явный отказ уважается. */
export function resolveStartupConsent(options, hasKeys) {
  return options?.consentState === "unset" && Boolean(hasKeys) ? "accepted" : (options?.consentState || "unset");
}
export function locateQuote(chunkText, quote) {
  const text = String(chunkText || ""), q = String(quote || "").trim();
  if (q) { const i = text.toLowerCase().indexOf(q.toLowerCase()); if (i >= 0) return { start: i, end: i + q.length, exact: true }; }
  return { start: 0, end: text.length, exact: false };
}
export function dotTop({ markTop, markHeight, parentTop, parentHeight, dotSize = 22 }) {
  const raw = markTop - parentTop + markHeight / 2 - dotSize / 2;
  return Math.min(Math.max(0, parentHeight - dotSize), Math.max(0, raw));
}
export function quoteInChunk(quote, chunkText) {
  const norm = s => String(s || "").toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\s+/g, " ").trim();
  const q = norm(quote), t = norm(chunkText);
  if (!q) return true;
  if (!t) return false;
  if (t.includes(q)) return true;
  const all = q.split(" ").filter(Boolean);
  /* Короткие фразы/идиомы из 1–2-буквенных слов («in on it») проверяем только как целое нормализованное вхождение. */
  if (all.length && all.every(w => w.length <= 2)) return (" " + t + " ").includes(" " + q + " ");
  const words = all.filter(w => w.length > 2);
  if (!words.length) return false;
  const set = new Set(t.split(" "));
  return words.filter(w => set.has(w)).length / words.length >= 0.6;
}
export const MAX_NOTES_PER_BLOCK = 6;
export const GEMINI_SAFETY = Object.freeze([
  "HARM_CATEGORY_HARASSMENT", "HARM_CATEGORY_HATE_SPEECH",
  "HARM_CATEGORY_SEXUALLY_EXPLICIT", "HARM_CATEGORY_DANGEROUS_CONTENT"
].map(category => Object.freeze({ category, threshold: "BLOCK_NONE" })));

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isObj = v => v && typeof v === "object" && !Array.isArray(v);

/* ---------------- нормализация ---------------- */
export function normalizeTag(tag) {
  return String(tag ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60);
}

export function normalizeAiSettings(value = {}) {
  const v = isObj(value) ? value : {};
  const models = {};
  for (const k of Object.keys(DEFAULT_MODELS)) { const raw = str(v.models?.[k], 120) || DEFAULT_MODELS[k]; models[k] = LEGACY_MODEL_FIXES[k]?.[raw] ?? raw; }
  /* v2.9: одноразовая мягкая миграция. После флага ручной выбор любой модели (включая neon) сохраняется. */
  const modelsMigratedV29 = v.modelsMigratedV29 === true;
  if (!modelsMigratedV29) {
    if (models.geminiDeep === "gemini-4-neon") models.geminiDeep = "gemini-4-hydrogen";
    if (models.geminiMain === "gemini-4-hydrogen") models.geminiMain = "gemini-3.8-flash";
  }
  const seen = new Set(), ignored = [];
  for (const raw of Array.isArray(v.ignoredPatterns) ? v.ignoredPatterns : []) {
    const tag = normalizeTag(raw);
    if (tag && !seen.has(tag)) { seen.add(tag); ignored.push(tag); }
  }
  const mp = Math.round(Number(v.minPriority));
  const consentState = CONSENT_STATES.includes(v.consentState) ? v.consentState : (v.consentAccepted === true ? "accepted" : "unset");
  const aheadNum = Math.round(Number(v.prefetchAhead));
  const prefetchAhead = v.prefetchAhead === "all" ? "all" : PREFETCH_AHEAD_VALUES.includes(aheadNum) ? aheadNum : DEFAULT_AI.prefetchAhead;
  return {
    enabled: typeof v.enabled === "boolean" ? v.enabled : DEFAULT_AI.enabled,
    consentAccepted: consentState === "accepted",
    consentState,
    level: LEVELS.includes(v.level) ? v.level : DEFAULT_AI.level,
    minPriority: Number.isFinite(mp) ? Math.min(10, Math.max(1, mp)) : DEFAULT_AI.minPriority,
    nightHide: v.nightHide === true,
    explainLang: v.explainLang === "en" ? "en" : "ru",
    geminiThinking: GEMINI_THINKING_MODES.includes(v.geminiThinking) ? v.geminiThinking : DEFAULT_AI.geminiThinking,
    prefetchAhead,
    models,
    modelsMigratedV29: true,
    ignoredPatterns: ignored.slice(-MAX_IGNORED)
  };
}

/* v1.5: пул ключей. Строка поля может содержать несколько ключей через \n , ; (хранится как есть, по одному на строку). */
export function parseKeyList(raw, limit = MAX_KEYS_PER_PROVIDER) {
  const parts = Array.isArray(raw) ? raw : String(raw ?? "").split(/[\n\r,;]+/);
  const out = [], seen = new Set();
  for (const part of parts) {
    const key = String(part ?? "").trim().slice(0, 300);
    if (!key || seen.has(key)) continue;
    seen.add(key); out.push(key);
    if (out.length >= limit) break;
  }
  return out;
}
export function keyHash(key) {
  let h = 2166136261;
  for (const ch of String(key)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(36);
}
export function normalizeKeys(value = {}) {
  const v = isObj(value) ? value : {};
  return { geminiKey: parseKeyList(v.geminiKey).join("\n"), groqKey: parseKeyList(v.groqKey).join("\n"), openrouterKey: parseKeyList(v.openrouterKey).join("\n") };
}
export function expandKeys(keys) {
  const k = normalizeKeys(keys);
  return { gemini: parseKeyList(k.geminiKey), groq: parseKeyList(k.groqKey), openrouter: parseKeyList(k.openrouterKey) };
}
export function keysView(keys) {
  const k = normalizeKeys(keys), e = expandKeys(k);
  return { ...k, geminiKeys: e.gemini, groqKeys: e.groq, openrouterKeys: e.openrouter, totalCount: e.gemini.length + e.groq.length + e.openrouter.length };
}
export function loadKeys(ls = globalThis.localStorage) {
  try { return normalizeKeys(JSON.parse(ls?.getItem(AI_KEYS_LS) || "{}")); } catch { return normalizeKeys(); }
}
export function saveKeys(keys, ls = globalThis.localStorage) {
  const clean = normalizeKeys(keys);
  ls.setItem(AI_KEYS_LS, JSON.stringify(clean));
  return clean;
}
export const hasAnyKey = keys => keysView(keys).totalCount > 0;

/* ---------------- блоки главы ---------------- */
const wordCount = text => (String(text || "").match(/\S+/g) || []).length;

/* Детерминированные блоки: зависят только от структуры главы (chapter_header пропускается). */
export function buildChapterBlocks(chunks, { maxChunks = BLOCK_MAX_CHUNKS, maxWords = BLOCK_MAX_WORDS } = {}) {
  const blocks = [];
  let current = null;
  (Array.isArray(chunks) ? chunks : []).forEach((chunk, ci) => {
    if (!chunk || chunk.type === "chapter_header") return;
    const w = wordCount(chunk.text);
    if (current && (current.items.length >= maxChunks || (current.words + w > maxWords && current.items.length))) {
      blocks.push(current); current = null;
    }
    if (!current) current = { index: blocks.length, items: [], words: 0 };
    current.items.push({ ci, id: chunk.id, chunk });
    current.words += w;
  });
  if (current) blocks.push(current);
  return blocks.map((b, i) => ({ ...b, index: i }));
}

export function blockContext(chunks, block, n = CONTEXT_CHUNKS) {
  if (!block?.items?.length) return [];
  const first = block.items[0].ci, out = [];
  for (let i = first - 1; i >= 0 && out.length < n; i--) {
    if (chunks[i] && chunks[i].type !== "chapter_header") out.unshift({ ci: i, id: chunks[i].id, chunk: chunks[i] });
  }
  return out;
}
export function blockContextAfter(chunks, block, n = CONTEXT_AFTER_CHUNKS) {
  if (!block?.items?.length) return [];
  const last = block.items[block.items.length - 1].ci, out = [];
  for (let i = last + 1; i < chunks.length && out.length < n; i++) {
    if (chunks[i] && chunks[i].type !== "chapter_header") out.push({ ci: i, id: chunks[i].id, chunk: chunks[i] });
  }
  return out;
}
/* v1.9: отпечаток текста главы (число чанков + хеш id/текста) — защита кэша при замене текста книги с тем же book_id. */
export function chapterRevision(chapter) {
  const chunks = Array.isArray(chapter?.chunks) ? chapter.chunks : [];
  let h = 2166136261 >>> 0;
  for (const c of chunks) {
    const s = String(c?.id ?? "") + "|" + String(c?.text ?? "") + "|" + String(c?.type ?? "");
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  }
  return `${chunks.length}:${h.toString(36)}`;
}
export function isFreshBlock(rec, revision, chunkIds) {
  if (!rec) return false;
  if (rec.revision) return rec.revision === revision;
  return Array.isArray(rec.notes) && rec.notes.every(n => chunkIds?.has?.(n.chunk_id));
}
export const blockKey = (bookId, chapterId, blockIndex, level) => `${bookId}:${chapterId}:b${blockIndex}:${level}`;
export const phraseKey = (bookId, chapterId, chunkId, level, lang) => `${bookId}:${chapterId}:${chunkId}:${level}:${lang}`;

export function blockIndexForChunk(blocks, ci) {
  for (const b of blocks) if (b.items.some(it => it.ci === ci)) return b.index;
  let best = -1;
  for (const b of blocks) if (b.items[0].ci <= ci) best = b.index;
  return Math.max(0, best);
}

/* ---------------- промпт ---------------- */
export const LEVEL_PROFILES = Object.freeze({
  A1: "CATCH: SVO word order; be / have got / there is; Present Simple vs Present Continuous; basic Past Simple; can; basic articles a/an/the and prepositions of time/place; high-frequency everyday collocations (make breakfast, do homework); literal phrasal verbs (sit down, come in); basic contractions and sentence punctuation. IGNORE: rare idioms and literary syntax.",
  A2: "CATCH: Past Continuous vs Past Simple; will vs going to; introductory Present Perfect (ever/never/just/yet); comparatives and superlatives; must / have to / should; countable and uncountable nouns; easily confused core verbs (say/tell, borrow/lend); frequent everyday phrasal verbs (look for, find out, turn off); possessive apostrophe (Tom's vs friends'); basic connectors (because, so, although). IGNORE: A1 basics.",
  B1: "CATCH: Present Perfect vs Past Simple/Continuous; Past Perfect; Conditionals 0/1/2; core Passive; Reported Speech; used to; Gerund vs Infinitive (stop doing/to do); relative clauses; common verb-noun collocations (make a decision, take advantage); frequent figurative phrasal verbs (give up, run out of, put up with); commas in introductory clauses and direct speech quotes; discourse connectors (however, in fact, by the way). IGNORE: A1–A2 basics.",
  B2: "CATCH: Past modals (must have / should have / can't have); 3rd and Mixed Conditionals; passive with modals/reporting (is said to); wish / if only / would rather; participle clauses; precise academic and book collocations and preposition patterns; idiomatic phrasal verbs (come off as, make do with, stumble upon); meaning-changing punctuation (restrictive vs non-restrictive commas, colon vs semicolon, em-dash); discourse markers (whereas, nonetheless, mind you, sentence-final though); register contrasts and false friends. IGNORE: B1 and below.",
  C1: "CATCH: negative inversion (Rarely have…, Not only…); cleft sentences (What strikes me is…); formal conditionals (Were they to…, Had it not been for…); subjunctive; ellipsis and substitution (does so); hedging (tend to, arguably, is liable to, may well); fine synonym distinctions; rare idioms and figurative senses of common words (settle, charge, mean, fabric); semicolon for contrast and rhetorical dash; pragmatics, indirect politeness, irony and register shifts. IGNORE: standard B2 grammar and everyday idioms.",
  C2: "CATCH: authorial syntax; fronting; complex appositions; historic present and distancing past; archaisms and dialect/literary lexis; wordplay, puns and double irony; literary allusions; stylistic punctuation (ironic quotes, rhythmic pacing); deep implicature (what is left unsaid); British understatement and subtle cultural realia. IGNORE: anything a fluent C1 reader processes effortlessly."
});
export const CATEGORY_RULES = [
  "TWO SPECIAL CATEGORIES — hunt for them actively at every level:",
  "type=\"culture\" (editor's cultural footnote): British everyday, education, legal and cultural realia, brands and places (Waitrose, cattle grid, A-levels, car-boot sale, pub quiz, Guy Fawkes, parish council…), puns and hidden references when the context does not explain them. Explain in 2–3 lively sentences (up to ~340 characters), no encyclopedic filler.",
  "type=\"false_friend\" (figurative meaning / false friends): familiar-looking words used in a rare, idiomatic or deceptive sense (actually, eventually, pretty, mean, settle, charge, sympathetic, accurate, fabric, trivial…) where a literal translation would distort the scene. Say what the word means HERE and what it does NOT mean."
].join("\n");

/* v1.8: «полуучебник» — живые фишки английского вместо дубля словаря. */
export const TEXTBOOK_RULES = [
  "ROLE: you are a perceptive native-speaker teacher reading this book with the learner. The built-in dictionary already covers single-word translations, so you add what a dictionary cannot.",
  "WHAT TO LOOK FOR (only at or above the learner level):",
  "1) Non-obvious phrasal verbs, idioms and fixed collocations whose meaning is not the sum of the words (stumble upon, come off as, make do with).",
  "2) collocation — stable word partnerships and governed prepositions that matter for natural English and IELTS (make a decision, take advantage of, depend on, a heavy responsibility). Give the whole pattern, not a lone synonym.",
  "3) Living spoken and written grammar in action: discourse markers (\"now that's usually the hard part\", sentence-final \"though\"), ellipsis, inversion, modal shades (must have / would rather), subtle tense choice.",
  "4) punctuation — ONLY meaningful or stylistic punctuation: commas that change meaning (restrictive vs non-restrictive), semicolon vs colon, rhetorical dashes, British quotation marks. NEVER spend a note on an ordinary full stop or basic capitalisation.",
  "5) Tone, irony, British understatement, wordplay and the hidden subtext of dialogue.",
  "6) Translator's false friends and unexpected contextual meanings of familiar words (actually, eventually, pretty, mean).",
  "7) Cultural and everyday realia (Waitrose, cattle grid and the like).",
  "8) A practical speech frame: pattern.template plus 1–2 FRESH everyday examples (pattern.examples_en) that are NOT taken from the book and that the learner can reuse in speech and IELTS.",
  "ANTI-NOISE: NEVER spend a note on the literal translation of a single word (the tap-to-translate dictionary does that) and NEVER on basic school grammar below the learner level. Skip anything the learner would understand without effort.",
  "PRIORITY SCALE (honest, 5–9; do not output notes below 5):",
  "9 = a critical meaning trap, false friend or idiom that changes the scene (usually only 0–1 per block).",
  "7–8 = the main useful constructions of this level: key grammar shades, strong collocations and speech frames.",
  "5–6 = subtle details and meaningful punctuation; useful polish, never filler.",
  "Use the full scale so the reader's density slider (5–9) works on top of one cached result."
].join("\n");

export function buildSystemPrompt({ level = "B2", explainLang = "ru", ignored = [], mode = "block" } = {}) {
  const ru = explainLang !== "en";
  const tags = ignored.slice(-PROMPT_IGNORED);
  return [
    "You are an English tutor annotating an audiobook for a learner. Return ONLY one JSON object, no prose, no markdown.",
    `Learner level: ${level}. ${LEVEL_PROFILES[level] || LEVEL_PROFILES.B2}`,
    TEXTBOOK_RULES,
    mode === "block"
      ? `Find at most ${MAX_NOTES_PER_BLOCK} genuinely valuable items for this level in the TARGET BLOCK chunks. If there is nothing worthwhile, return {"notes": []}. Never invent items to fill space. Chunks under CONTEXT BEFORE and CONTEXT AFTER are only context for dialogue, jokes and references that cross block borders; every chunk_id in the output MUST be a chunk id from the TARGET BLOCK.`
      : "Analyse the single TARGET chunk in depth and return exactly one note in {\"notes\":[...]}. Always include contrast, xray when the sentence is longer than 18 words, simplify_en and pattern when a reusable frame exists. Dig into subtext, register and what a native speaker would feel here.",
    (mode === "block" ? "BREVITY (background mode): hook ≤ 90 characters, explanation ≤ 220 characters (type=culture may use up to 340 characters), contrast ≤ 140 characters. No filler: exact quote → what it does in this line → what not to confuse it with → a short frame. Full X-ray, simplify and extended examples are only for the on-demand deep dive." : ""),
    "QUOTE RULE: quote MUST be a verbatim, continuous substring of the TARGET chunk text — copy it character by character; never paraphrase, never join words from different chunks, never repair punctuation or spelling.",
    "Note schema: {chunk_id, quote (verbatim continuous substring of the chunk), type (grammar|collocation|idiom|punctuation|tone|culture|false_friend), pattern_tag (snake_case id of the construction), priority (5..9 per the scale above), tone_tag? (one or two words), hook (short catchy title), explanation, contrast? (how a different wording would change meaning/tone), simplify_en? (A2/B1 paraphrase), xray?: {core, modifiers: []} (only for sentences longer than 18 words), pattern?: {template, examples_en: [2 fresh examples that are NOT from the book: 1 natural spoken + 1 neutral/academic usable in IELTS]}, register_tag? (academic|neutral|spoken|literary|slang — the register of the quoted item itself; use literary for archaic or bookish wording and slang for informal slang, so the learner does not carry them into IELTS Writing)}.",
    ru
      ? "LANGUAGE: simplify_en, pattern.template and pattern.examples_en MUST be in English. hook, explanation, contrast and tone_tag MUST be in Russian."
      : "LANGUAGE: write every field in English (learner is C1–C2).",
    CATEGORY_RULES,
    tags.length ? `DO NOT explain these already mastered constructions (pattern_tag): ${tags.join(", ")}.` : ""
  ].filter(Boolean).join("\n");
}

const fmtChunk = it => `[${it.id}] (${it.chunk.speaker || "NARRATOR"}): ${it.chunk.text}`;

export function buildBlockUserPrompt(chunks, block) {
  const before = blockContext(chunks, block), after = blockContextAfter(chunks, block);
  const parts = [];
  if (before.length) parts.push("CONTEXT BEFORE — DO NOT ANNOTATE:", ...before.map(fmtChunk), "");
  parts.push("TARGET BLOCK — ANNOTATE ONLY THESE CHUNK IDs:", ...block.items.map(fmtChunk), "");
  if (after.length) parts.push("CONTEXT AFTER — DO NOT ANNOTATE:", ...after.map(fmtChunk), "");
  parts.push("Return JSON: {\"notes\": [...]}");
  return parts.join("\n");
}

export function buildPhraseUserPrompt(chunks, ci, tappedWord = "") {
  const lo = Math.max(0, ci - 2), hi = Math.min(chunks.length - 1, ci + 2);
  const mk = i => ({ id: chunks[i].id, chunk: chunks[i] });
  const parts = ["CONTEXT ONLY — DO NOT ANNOTATE:"];
  for (let i = lo; i <= hi; i++) if (i !== ci && chunks[i].type !== "chapter_header") parts.push(fmtChunk(mk(i)));
  parts.push("", "TARGET CHUNK:", fmtChunk(mk(ci)));
  if (tappedWord) parts.push("", `The reader tapped the word: ${tappedWord}`);
  parts.push("", "Return JSON: {\"notes\": [one note]}");
  return parts.join("\n");
}

/* ---------------- парсер ---------------- */
export class AiParseError extends Error {}

function extractJsonText(text) {
  const src = String(text ?? "").replace(/^\uFEFF/, "").trim();
  try { JSON.parse(src); return src; } catch { /* дальше */ }
  const fence = src.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) { try { JSON.parse(fence[1].trim()); return fence[1].trim(); } catch { /* дальше */ } }
  for (let start = src.search(/[\[{]/); start >= 0 && start < src.length;) {
    const open = src[start], close = open === "{" ? "}" : "]";
    let depth = 0, inStr = false, esc = false;
    for (let i = start; i < src.length; i++) {
      const c = src[i];
      if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === "\"") inStr = false; continue; }
      if (c === "\"") inStr = true;
      else if (c === open) depth++;
      else if (c === close && --depth === 0) {
        const cand = src.slice(start, i + 1);
        try { JSON.parse(cand); return cand; } catch { break; }
      }
    }
    const next = src.slice(start + 1).search(/[\[{]/);
    if (next < 0) break;
    start += 1 + next;
  }
  throw new AiParseError("В ответе нет валидного JSON.");
}

export function sanitizeNote(raw, allowedIds = null) {
  if (!isObj(raw)) return null;
  const chunk_id = str(raw.chunk_id, 80);
  if (!chunk_id || (allowedIds && !allowedIds.has(chunk_id))) return null;
  const type = str(raw.type, 20).toLowerCase();
  const hook = str(raw.hook, 140), explanation = str(raw.explanation, 900);
  const pattern_tag = normalizeTag(raw.pattern_tag);
  const prio = Math.round(Number(raw.priority));
  if (!NOTE_TYPES.includes(type) || !hook || !explanation || !pattern_tag || !Number.isFinite(prio)) return null;
  const note = { chunk_id, quote: str(raw.quote, 240), type, pattern_tag, priority: Math.min(10, Math.max(1, prio)), hook, explanation };
  const reg = str(raw.register_tag, 20).toLowerCase();
  if (REGISTER_TAGS.includes(reg)) note.register_tag = reg;
  const tone = str(raw.tone_tag, 60), contrast = str(raw.contrast, 500), simplify = str(raw.simplify_en, 300);
  if (tone) note.tone_tag = tone;
  if (contrast) note.contrast = contrast;
  if (simplify) note.simplify_en = simplify;
  if (isObj(raw.xray) && str(raw.xray.core, 240)) {
    note.xray = { core: str(raw.xray.core, 240),
      modifiers: (Array.isArray(raw.xray.modifiers) ? raw.xray.modifiers : []).map(m => str(m, 160)).filter(Boolean).slice(0, 6) };
  }
  if (isObj(raw.pattern) && str(raw.pattern.template, 140)) {
    const examples = (Array.isArray(raw.pattern.examples_en) ? raw.pattern.examples_en : []).map(e => str(e, 200)).filter(Boolean).slice(0, 3);
    note.pattern = { template: str(raw.pattern.template, 140), examples_en: examples };
  }
  return note;
}

export function parseAiJson(text, { allowedIds = null, max = MAX_NOTES_PER_BLOCK, chunkTexts = null } = {}) {
  const data = JSON.parse(extractJsonText(text));
  let list;
  if (Array.isArray(data)) list = data;
  else if (isObj(data) && Array.isArray(data.notes)) list = data.notes;
  else if (isObj(data) && isObj(data.note)) list = [data.note];
  else throw new AiParseError("В JSON нет поля notes.");
  const out = [];
  for (const raw of list) { const n = sanitizeNote(raw, allowedIds); if (n && (!chunkTexts || !chunkTexts.has(n.chunk_id) || quoteInChunk(n.quote, chunkTexts.get(n.chunk_id)))) out.push(n); }
  return out.sort((a, b) => b.priority - a.priority).slice(0, max);
}

/* ---------------- фильтрация (без сети) ---------------- */
export function filterNotes(notes, minPriority, ignored) {
  const skip = new Set(ignored || []);
  return (notes || []).filter(n => n.priority >= minPriority && !skip.has(n.pattern_tag));
}

export function shouldSleep({ readingMode, enabled, nightHide, view, hasKeys, online, nightPeek = false, paused = false }) {
  return paused || readingMode === "listen" || !enabled || nightHide || view !== "reader" || nightPeek || !hasKeys || !online;
}
export function markersVisible({ readingMode, enabled, nightHide, nightPeek = false }) {
  return Boolean(enabled) && !nightHide && readingMode !== "listen" && !nightPeek;
}

/* ---------------- провайдеры ---------------- */
export class AiError extends Error {
  constructor(message, status = 0, link = "") { super(message); this.status = status; this.link = link; }
}

export const COOLDOWN_STORAGE_KEY = "ear_ai_cooldowns_v1";
export function parseRetryAfter(value, now = Date.now()) {
  if (value === null || value === undefined || value === "") return 0;
  const text = String(value).trim();
  if (/^\d+(?:\.\d+)?$/.test(text)) { const sec = Number.parseFloat(text); return Number.isFinite(sec) && sec > 0 ? Math.round(sec * 1000) : 0; }
  const when = Date.parse(text);
  return Number.isFinite(when) && when > now ? when - now : 0;
}
/* Ближайшая полночь America/Los_Angeles (00:00 PT) в мс epoch; fallback — 08:00 UTC (PST). */
export function nextPacificMidnight(now = Date.now()) {
  try {
    const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const parts = Object.fromEntries(fmt.formatToParts(new Date(now)).map(p => [p.type, p.value]));
    const elapsed = (((Number(parts.hour) % 24) * 60 + Number(parts.minute)) * 60 + Number(parts.second)) * 1000 + (((now % 1000) + 1000) % 1000);
    if (Number.isFinite(elapsed)) return now + (86400000 - elapsed);
  } catch { /* ниже — запасной расчёт */ }
  const d = new Date(now); d.setUTCHours(8, 0, 0, 0);
  if (d.getTime() <= now) d.setUTCDate(d.getUTCDate() + 1);
  return d.getTime();
}
export function classify429(detail = "", retryAfter = null, now = Date.now(), provider = "gemini") {
  const text = String(detail || "").toLowerCase();
  const minuteHint = /per\s*minute|perminute|rpm|requests per min|tokens per min|\btpm\b/.test(text);
  const daily = /per\s*day|perday|daily|requests_per_day|generaterequestsperday|\brpd\b|limit:\s*0/.test(text);
  const ra = parseRetryAfter(retryAfter, now), DAYMS = 24 * 3600000;
  if (daily && !minuteHint) {
    let reset;
    if (provider === "gemini") reset = nextPacificMidnight(now) + 5000 - now;
    else { const d = new Date(now); d.setHours(24, 0, 5, 0); reset = d.getTime() - now; }
    const ms = Math.min(DAYMS, Math.max(30000, reset, ra));
    return { kind: "daily", ms, label: "Дневная квота исчерпана" };
  }
  if (minuteHint) {
    const ms = ra > 0 && ra <= 3600000 ? ra : (60 + Math.floor(Math.random() * 31)) * 1000;
    return { kind: "minute", ms: Math.max(ms, 1000), label: "Минутный лимит" };
  }
  /* Неоднозначный 429 (в т.ч. просто слово quota): короткая консервативная пауза 90–120 с. */
  const ms = ra > 0 && ra <= 3600000 ? ra : (90 + Math.floor(Math.random() * 31)) * 1000;
  return { kind: "minute", ms: Math.max(ms, 1000), label: "Лимит запросов (пауза)" };
}
export function loadCooldowns(storage = globalThis.localStorage, now = Date.now()) {
  const out = new Map(), kinds = new Map();
  try {
    const data = JSON.parse(storage?.getItem(COOLDOWN_STORAGE_KEY) || "{}");
    for (const [k, v] of Object.entries(data || {})) if (/^[a-zA-Z]+:[\w-]+$/.test(k) && Number.isFinite(v?.until) && v.until > now) { out.set(k, v.until); kinds.set(k, String(v.kind || "")); }
  } catch { /* повреждённое хранилище игнорируем */ }
  return { out, kinds };
}
export const LINK_ORDER_FAST = Object.freeze(["gemini", "groq", "openrouter", "geminiLite"]);
export const LINK_ORDER_DEEP = Object.freeze(["geminiDeep", "gemini", "groq", "openrouter", "geminiLite"]);
export const LINK_ORDER = LINK_ORDER_FAST;
export const linkOrderFor = profile => (profile === "deep" ? LINK_ORDER_DEEP : LINK_ORDER_FAST);
/* v3.3: две явные скорости разбора. «Быстро» — Groq / Flash-Lite первыми; «Качественно» — Deep → Main. */
export const LINK_ORDER_SPEED_FAST = Object.freeze(["groq", "geminiLite", "gemini", "openrouter"]);
export const speedLinkOrder = speed => (speed === "fast" ? LINK_ORDER_SPEED_FAST : LINK_ORDER_DEEP);
export function buildLinks(keys, models) {
  const e = expandKeys(keys), links = [];
  const add = (id, provider, model, list) => list.forEach((key, index) => {
    const hash = keyHash(key);
    links.push({ id, provider, model, key, index, keyHash: hash, cooldownKey: `${id === "geminiLite" || id === "geminiDeep" ? id : provider}:${hash}` });
  });
  /* geminiDeep: тот же пул ключей, но отдельный cooldownKey; при совпадении модели с geminiMain дубль не создаётся. */
  const deep = String(models.geminiDeep || "").trim();
  if (deep && deep !== String(models.geminiMain || "").trim()) add("geminiDeep", "gemini", deep, e.gemini);
  add("gemini", "gemini", models.geminiMain, e.gemini);
  add("groq", "groq", models.groqMain, e.groq);
  add("openrouter", "openrouter", models.openrouterMain, e.openrouter);
  add("geminiLite", "gemini", models.geminiLite, e.gemini);
  return links;
}

/* v1.9: краткая сырая причина ошибки API: «HTTP 401 · API_KEY_INVALID» / «HTTP 400 · thinkingBudget not supported». Ключи вырезаются. */
export function rawApiError(status, bodyText) {
  let reason = "";
  const text = String(bodyText || "");
  try {
    const parsed = JSON.parse(text);
    const err = parsed?.error ?? parsed;
    const details = Array.isArray(err?.details) ? err.details : [];
    const info = details.find(d => d?.reason) || null;
    const msg = typeof err?.message === "string" ? err.message : (typeof err === "string" ? err : "");
    reason = info?.reason || "";
    if (!reason) reason = [err?.status, msg].filter(Boolean).join(": ");
  } catch { reason = text.replace(/\s+/g, " ").trim(); }
  reason = String(reason).replace(/(key=|AIza)[\w-]+/g, "$1***").replace(/\s+/g, " ").trim().slice(0, 140);
  return `HTTP ${status || 0}` + (reason ? " · " + reason : "");
}

/* v1.8: thinkingConfig. override: "min" (бюджет 128) или "none" (без поля) — запоминается на сессию после HTTP 400 про thinking. */
export const isNoThinkingModel = model => /lite|gemma/i.test(String(model || ""));
export function resolveThinkingConfig(mode = "balanced", override = null, model = "") {
  if (override === "none" || isNoThinkingModel(model)) return null;
  if (override === "min") return { thinkingBudget: THINKING_FALLBACK_BUDGET };
  if (mode === "fast") return { thinkingBudget: THINKING_BUDGETS.fast };
  if (mode === "balanced") return { thinkingBudget: THINKING_BUDGETS.balanced };
  if (mode === "deep") return { thinkingBudget: THINKING_BUDGETS.deep };
  return null;
}
export const isAuthKeyError = text => /API_KEY_INVALID|INVALID_API_KEY|API key not valid|key not valid|permission[\s_]denied/i.test(String(text || ""));
export const isThinkingError = text => /thinking(?:config|budget)?/i.test(String(text || ""));

export function buildRequest(link, system, user, opts = {}) {
  if (link.provider === "gemini") {
    const temperature = Number.isFinite(opts.temperature) ? Math.min(2, Math.max(0, opts.temperature)) : DEFAULT_TEMPERATURE;
    const generationConfig = { responseMimeType: "application/json", temperature };
    const thinking = resolveThinkingConfig(opts.thinking, opts.thinkingOverride, link.model);
    if (thinking) generationConfig.thinkingConfig = thinking;
    if (Number.isFinite(opts.maxOutputTokens) && opts.maxOutputTokens > 0) generationConfig.maxOutputTokens = Math.floor(opts.maxOutputTokens);
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(link.model)}:generateContent`,
      init: { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": link.key }, body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig,
        safetySettings: GEMINI_SAFETY.map(s => ({ ...s }))
      }) }
    };
  }
  const temperature = Number.isFinite(opts.temperature) ? Math.min(2, Math.max(0, opts.temperature)) : DEFAULT_TEMPERATURE;
  const body = { model: link.model, temperature, messages: [{ role: "system", content: system }, { role: "user", content: user }] };
  if (link.provider === "groq") body.response_format = { type: "json_object" };
  if (Number.isFinite(opts.maxOutputTokens) && opts.maxOutputTokens > 0) body.max_tokens = Math.floor(opts.maxOutputTokens);
  return {
    url: link.provider === "groq" ? "https://api.groq.com/openai/v1/chat/completions" : "https://openrouter.ai/api/v1/chat/completions",
    init: { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${link.key}` }, body: JSON.stringify(body) }
  };
}

export const isMaxTokens = (link, data) => link?.provider === "gemini" && data?.candidates?.[0]?.finishReason === "MAX_TOKENS";
export function extractText(link, data) {
  if (link.provider === "gemini") {
    const parts = data?.candidates?.[0]?.content?.parts;
    const text = Array.isArray(parts) ? parts.map(p => p?.text || "").join("") : "";
    if (!text) throw new AiError("Пустой ответ Gemini" + (isMaxTokens(link, data) ? ": MAX_TOKENS" : data?.promptFeedback?.blockReason ? ": " + data.promptFeedback.blockReason : ""), 0, link.id);
    return text;
  }
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text) throw new AiError("Пустой ответ модели", 0, link.id);
  return text;
}

export class ProviderChain {
  constructor({ getKeys, getModels, fetchImpl, now = () => Date.now(), timeoutMs = REQUEST_TIMEOUT_MS, mainTimeoutMs = MAIN_ANALYSIS_TIMEOUT_MS, deepTimeoutMs = DEEP_ANALYSIS_TIMEOUT_MS, getThinking = () => DEFAULT_AI.geminiThinking, onAttempt = null, cooldownMs = COOLDOWN_MS, authCooldownMs = COOLDOWN_AUTH_MS }) {
    this.getKeys = getKeys; this.getModels = getModels; this.fetchImpl = fetchImpl || ((...a) => globalThis.fetch(...a));
    this.now = now; this.timeoutMs = timeoutMs; this.cooldownMs = cooldownMs; this.authCooldownMs = authCooldownMs;
    const loaded = loadCooldowns(globalThis.localStorage, this.now());
    this.cooldown = loaded.out; this.cooldownKinds = loaded.kinds; this.rr = new Map();
    this.mainTimeoutMs = mainTimeoutMs; this.deepTimeoutMs = deepTimeoutMs; this.getThinking = getThinking; this.onAttempt = onAttempt;
    this.thinkingOverride = new Map(); this.noThinkingModels = new Set(); this.current = null;
    this.lastOk = null; this.lastError = null;
  }
  links() { return buildLinks(this.getKeys(), this.getModels()); }
  persistCooldowns() {
    try {
      const data = {}, t = this.now();
      for (const [k, until] of this.cooldown) if (until > t) data[k] = { until, kind: this.cooldownKinds.get(k) || "" };
      globalThis.localStorage?.setItem(COOLDOWN_STORAGE_KEY, JSON.stringify(data));
    } catch { /* квота/приватный режим */ }
  }
  setCooldown(key, until, kind = "") { this.cooldown.set(key, until); this.cooldownKinds.set(key, kind); this.persistCooldowns(); }
  resetCooldowns() { this.cooldown.clear(); this.cooldownKinds.clear(); try { globalThis.localStorage?.removeItem(COOLDOWN_STORAGE_KEY); } catch { /* ok */ } }
  isCoolingKey(cooldownKey) { return (this.cooldown.get(cooldownKey) || 0) > this.now(); }
  /* Принимает cooldownKey (provider:hash) или id группы (тогда true, если ВСЕ ключи группы на паузе). */
  isCooling(id) {
    if (this.cooldown.has(id)) return this.isCoolingKey(id);
    const group = this.links().filter(l => l.id === id);
    return group.length > 0 && group.every(l => this.isCoolingKey(l.cooldownKey));
  }

  async callLink(link, system, user, signal, opts = {}) {
    const deepProfile = opts.profile === "deep";
    const timeoutMs = opts.timeoutMs ?? (link.id === "geminiDeep" ? this.deepTimeoutMs : link.id === "gemini" ? (deepProfile ? this.deepTimeoutMs : this.mainTimeoutMs) : this.timeoutMs);
    const mode = opts.thinking ?? effectiveThinking(opts.profile || "fast", this.getThinking());
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    const onAbort = () => controller.abort();
    if (signal) { if (signal.aborted) controller.abort(); else signal.addEventListener("abort", onAbort, { once: true }); }
    try {
      let override = link.provider === "gemini" ? (this.noThinkingModels.has(link.model) ? "none" : (this.thinkingOverride.get(link.model) || null)) : null;
      let probing = false, truncRetried = false;
      for (let attempt = 0; ; attempt++) {
        const { url, init } = buildRequest(link, system, user, { thinking: mode, thinkingOverride: override, maxOutputTokens: opts.maxOutputTokens, temperature: opts.temperature });
        const response = await this.fetchImpl(url, { ...init, signal: controller.signal });
        /* Модель запоминается как «без thinking» только после того, как повтор без thinkingConfig не вернул HTTP 400. */
        if (probing) {
          probing = false;
          if (response.status !== 400) { this.noThinkingModels.add(link.model); this.thinkingOverride.set(link.model, "none"); }
        }
        if (response.ok) {
          const data = await response.json();
          /* v2.8.1: обрезка по MAX_TOKENS при включённом thinking — один повтор на той же модели с меньшим бюджетом. */
          if (!truncRetried && isMaxTokens(link, data) && (resolveThinkingConfig(mode, override, link.model)?.thinkingBudget || 0) > 0) {
            truncRetried = true; override = override === "min" ? "none" : "min"; continue;
          }
          return extractText(link, data);
        }
        let detail = ""; try { detail = await response.text(); } catch { /* тело недоступно */ }
        const raw = rawApiError(response.status, detail);
        const authKey = response.status === 400 && link.provider === "gemini" && isAuthKeyError(detail + " " + raw);
        if (response.status === 400 && link.provider === "gemini" && !authKey && attempt < 2) {
          const had = resolveThinkingConfig(mode, override, link.model);
          if (had) { override = "none"; probing = true; continue; }
        }
        /* v1.9: статус не маскируется — 400/403/404 остаются собой, сырая причина уходит в диагностику. */
        throw Object.assign(new AiError("HTTP " + response.status, response.status, link.id), { detail: String(detail).slice(0, 300), raw, authKey, retryAfter: response.headers?.get?.("Retry-After") || null });
      }
    } catch (error) {
      if (signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
      if (timedOut) throw Object.assign(new AiError("Таймаут", 0, link.id), { timeoutMs });
      if (error instanceof AiError) throw error;
      throw new AiError(String(error?.message || error), 0, link.id);
    } finally { clearTimeout(timer); signal?.removeEventListener?.("abort", onAbort); }
  }

  /* Каскад: все ключи Gemini Main → Groq → OpenRouter → Gemini Lite. Cooldown привязан к конкретному ключу. */
  async run({ system, user, validate, signal, timeoutMs, thinking, maxOutputTokens, temperature, profile = "fast", order = null }) {
    const links = this.links();
    if (!links.length) throw new AiError("Нет API-ключей", 0);
    let last = null;
    for (const group of (Array.isArray(order) && order.length ? order : linkOrderFor(profile))) {
      const list = links.filter(l => l.id === group);
      if (!list.length) continue;
      const start = (this.rr.get(group) || 0) % list.length;
      for (let n = 0; n < list.length; n++) {
        const idx = (start + n) % list.length, link = list[idx];
        if (this.isCoolingKey(link.cooldownKey)) { last = last || new AiError("429 cooldown", 429, link.id); continue; }
        const t0 = this.now();
        this.current = { provider: link.provider, model: link.model, link: link.id, since: t0 };
        try { this.onAttempt?.(this.current); } catch { /* UI не должен ломать запрос */ }
        try {
          const text = await this.callLink(link, system, user, signal, { timeoutMs, thinking, maxOutputTokens, temperature, profile });
          const result = validate ? validate(text) : text;
          this.rr.set(group, (idx + 1) % list.length);
          this.current = null; this.lastOk = { provider: link.provider, model: link.model, link: link.id, at: this.now(), ms: this.now() - t0 };
          return { result, provider: link.provider, model: link.model, link: link.id, keyIndex: link.index };
        } catch (error) {
          this.current = null;
          if (error?.name === "AbortError") throw error;
          this.lastError = { provider: link.provider, model: link.model, link: link.id, status: error?.status || 0, message: String(error?.message || error).slice(0, 160), raw: error?.raw || "", timeoutMs: error?.timeoutMs || 0, at: this.now() };
          if (error?.status === 429) { const c = classify429(error.detail || error.raw, error.retryAfter, this.now(), link.provider); this.setCooldown(link.cooldownKey, this.now() + c.ms, c.kind); }
          else if (error?.status === 503 && link.id === "geminiDeep") {
            /* v2.9: перегрузка deep-модели — короткая пауза только для этого ключа и сразу основная Gemini. */
            this.setCooldown(link.cooldownKey, this.now() + OVERLOAD_COOLDOWN_MS, "overload");
            break;
          }
          else if (link.id === "geminiDeep" && (error?.status === 404 || (error?.status === 403 && error?.authKey !== true))) this.setCooldown(link.cooldownKey, this.now() + MODEL_COOLDOWN_MS, "model");
          else if (error?.status === 401 || error?.status === 403 || error?.authKey === true) this.setCooldown(link.cooldownKey, this.now() + this.authCooldownMs, "auth");
          last = error;
        }
      }
    }
    throw last || new AiError("Все провайдеры недоступны", 0);
  }
}

/* ---------------- v1.6: диагностика и модели аккаунта ---------------- */
export function describeAiError(status, message, timeoutMs = REQUEST_TIMEOUT_MS) {
  const sec = Math.round(timeoutMs / 1000);
  if (status === 404) return { short: "404 Нет доступа к модели или модель не найдена", hint: "Выберите другую модель из списка или нажмите «Обновить модели из API»." };
  if (status === 429) return { short: "429 Лимит или квота исчерпаны", hint: "Подождите минуту, добавьте ещё один ключ или выберите другую модель." };
  if (status === 401 || status === 403) return { short: `${status} Ключ не принят или нет доступа`, hint: "Проверьте ключ провайдера и права проекта на выбранную модель." };
  if (status === 400) return { short: "400 Запрос отклонён", hint: "Для Gemini это часто неверный ключ или неподдерживаемая модель." };
  if (status >= 500) return { short: `${status} Сбой на стороне провайдера`, hint: "Повторите позже или переключитесь на другую модель." };
  if (/^Таймаут/i.test(String(message || ""))) return { short: `Таймаут ${sec} с`, hint: "Модель долго рассуждает: в настройках ИИ выберите «Рассуждения Gemini» → «Быстро» или flash/lite-модель." };
  return { short: String(message || "Ошибка").slice(0, 160), hint: "" };
}

export function mergeModelOptions(presetIds, extraIds = []) {
  const seen = new Set(), out = [];
  for (const raw of [...presetIds, ...extraIds]) {
    const id = typeof raw === "string" ? raw.trim() : "";
    if (id && !seen.has(id)) { seen.add(id); out.push(id); }
  }
  return out;
}

const GROQ_NON_CHAT = /whisper|tts|orpheus|playai|prompt-guard|embed/i;
export async function fetchProviderModels(provider, key, fetchImpl) {
  const f = fetchImpl || ((...a) => globalThis.fetch(...a));
  if (!key) return [];
  if (provider === "gemini") {
    const r = await f("https://generativelanguage.googleapis.com/v1beta/models", { headers: { "x-goog-api-key": key } });
    if (!r.ok) throw new AiError("HTTP " + r.status, r.status, "gemini");
    const data = await r.json();
    return mergeModelOptions((data.models || []).filter(m => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map(m => String(m.name || "").replace(/^models\//, "")).filter(id => /^(?:gemini|gemma)-/.test(id) && isTextModelId(id)));
  }
  if (provider === "groq") {
    const r = await f("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${key}` } });
    if (!r.ok) throw new AiError("HTTP " + r.status, r.status, "groq");
    const data = await r.json();
    return mergeModelOptions((data.data || []).map(m => String(m.id || "")).filter(id => id && !GROQ_NON_CHAT.test(id) && isTextModelId(id)));
  }
  return [];
}

/* ---------------- v1.7: живая диагностика репетитора ---------------- */
export function describeLiveStatus({ enabled, nightHide, nightPeek = false, readingMode, view, hasKeys, online, cachedBlocks = 0, pending = 0, paused = false }) {
  let code, label;
  if (!enabled) { code = "off"; label = "выключен тумблером"; }
  else if (paused) { code = "paused"; label = "пауза предзагрузки"; }
  else if (!hasKeys) { code = "nokeys"; label = "нет ключей"; }
  else if (!online) { code = "offline"; label = "офлайн"; }
  else if (nightHide || nightPeek) { code = "night"; label = "скрыто «Ночное чтение»"; }
  else if (readingMode === "listen") { code = "listen"; label = "пауза: режим «Слушать»"; }
  else if (view !== "reader") { code = "idle"; label = "пауза: книга не открыта"; }
  else { code = "active"; label = "активен"; }
  return { code, label, line: `${label} · кэшировано блоков: ${cachedBlocks}` + (pending ? ` · в очереди: ${pending}` : "") };
}
/* v1.8: буфер N..N+ahead и вид кнопки ✦ (чистые функции, без DOM и сети). */
export function computeBufferStatus({ total = 0, cached = [], n = 0, ahead = DEFAULT_AI.prefetchAhead } = {}) {
  const have = cached instanceof Set ? cached : new Set(cached);
  let doneInChapter = 0; for (let i = 0; i < total; i++) if (have.has(i)) doneInChapter++;
  const windowIdx = [];
  if (ahead === "all") { for (let i = 0; i < total; i++) windowIdx.push(i); }
  else { for (let i = n; i <= n + ahead && i < total; i++) windowIdx.push(i); }
  const windowDone = windowIdx.filter(i => have.has(i)).length;
  let readyAhead = 0; for (let i = n + 1; i < total && have.has(i); i++) readyAhead++;
  let allAheadReady = total > 0; for (let i = n; i < total; i++) if (!have.has(i)) { allAheadReady = false; break; }
  return { total, doneInChapter, windowDone, windowTotal: windowIdx.length, readyAhead, allAheadReady };
}
export function buildStatusButtonView({ liveCode = "off", buffer, busy = false } = {}) {
  if (liveCode !== "active") return { state: "off", count: "", text: "✦" };
  if (busy) { const c = buffer ? `${buffer.windowDone}/${buffer.windowTotal}` : ""; return { state: "busy", count: c, text: c ? `✦ ${c}` : "✦" }; }
  if (buffer?.allAheadReady) return { state: "ready", count: "✓", text: "✦ ✓" };
  if (buffer?.readyAhead > 0) return { state: "ready", count: "+" + buffer.readyAhead, text: "✦ +" + buffer.readyAhead };
  return { state: "idle", count: "", text: "✦" };
}
export function describeLastRun(chain, now = Date.now()) {
  const ago = at => { const s = Math.max(0, Math.round((now - at) / 1000)); return s < 90 ? `${s} с назад` : `${Math.round(s / 60)} мин назад`; };
  const ok = chain?.lastOk, err = chain?.lastError;
  return {
    ok: ok ? `${ok.provider} · ${ok.model} (${ago(ok.at)})` : "ещё не было успешных запросов",
    error: err ? `${err.provider} · ${err.model}: ${describeAiError(err.status, err.message, err.timeoutMs || chain.timeoutMs).short}${err.raw ? " [" + err.raw + "]" : ""} (${ago(err.at)})` : "ошибок нет"
  };
}
export const DIAG_SAMPLE_CHUNK = Object.freeze({ id: "diag_1", speaker: "NARRATOR", type: "narration", text: "She had a lot on her plate, so she decided to call it a day." });
export const AI_ACTIVATION_HELP = Object.freeze({
  enable: "Включение: включите тумблер «ИИ-репетитор», выберите уровень (B1–C2) и добавьте хотя бы один рабочий API-ключ — проверьте его кнопкой «Проверить ключи и модели».",
  activate: "Активация: откройте книгу в режиме «Вместе» или «Читать» (в режиме «Слушать» и при «Ночном чтении» маркеры скрыты) и прокрутите или остановитесь на блоке текста — фоновый анализ разберёт блоки и поставит маркеры справа; тап по маркеру откроет карточку разбора."
});

export function buildDiagnosticReport(items, { timeoutMs = REQUEST_TIMEOUT_MS, when = new Date() } = {}) {
  const lines = [`Ear PWA · отчёт диагностики ИИ · ${when.toISOString()}`, `Таймаут запроса: ${Math.round(timeoutMs / 1000)} с`];
  for (const it of items) {
    lines.push(`- ${it.label}${it.model ? " · " + it.model : ""}: ${it.ok ? "OK" : "ОШИБКА"} — ${it.text}`);
    if (it.raw) lines.push(`  Ответ API: ${it.raw}`);
    if (it.hint) lines.push(`  Подсказка: ${it.hint}`);
    if (it.suggestions?.length) lines.push(`  Доступные модели: ${it.suggestions.join(", ")}`);
  }
  lines.push("Ключи в отчёт не включаются.");
  return lines.join("\n");
}

export const pingTimeoutFor = link => (link?.provider === "gemini" ? PING_TIMEOUT_GEMINI_MS : PING_TIMEOUT_MS);
export async function checkLink(link, chain, fetchImpl, now = () => Date.now()) {
  if (!link.key) return { id: link.id, ok: false, label: "Нет ключа", hint: "" };
  const t0 = now();
  try {
    await chain.callLink(link, "Reply with the JSON object {\"ok\":true}.", "ping JSON", null, { timeoutMs: pingTimeoutFor(link), thinking: "fast", maxOutputTokens: PING_MAX_OUTPUT_TOKENS });
    return { id: link.id, ok: true, label: `OK · ${((now() - t0) / 1000).toFixed(1)} с`, hint: "" };
  } catch (error) {
    const s = error?.status;
    const info = describeAiError(s, error?.message, error?.timeoutMs || pingTimeoutFor(link));
    const raw = error?.raw || (s ? `HTTP ${s}` : String(error?.message || "").slice(0, 140));
    const out = { id: link.id, ok: false, status: s || 0, label: info.short, hint: info.hint, raw };
    if (s === 400 && /API_KEY_INVALID|API key not valid/i.test(raw)) out.hint = "Ключ Gemini отклонён API: проверьте, что он скопирован целиком и проект Google AI Studio активен.";
    if (s === 404 && link.provider === "gemini") {
      try {
        const r = await fetchImpl("https://generativelanguage.googleapis.com/v1beta/models", { headers: { "x-goog-api-key": link.key } });
        if (r.ok) {
          const data = await r.json();
          out.suggestions = (data.models || []).filter(m => /flash/i.test(m.name) && (m.supportedGenerationMethods || []).includes("generateContent"))
            .map(m => String(m.name).replace(/^models\//, "")).slice(0, 8);
        }
      } catch { /* подсказка необязательна */ }
    }
    return out;
  }
}

/* ---------------- хранилище кэша ---------------- */
export class MemoryBackend {
  constructor() { this.stores = { blocks: new Map(), phrases: new Map(), recaps: new Map(), ielts_drills: new Map() }; }
  async get(s, k) { return this.stores[s].get(k); }
  async put(s, rec) { this.stores[s].set(rec.key, structuredClone(rec)); }
  async putMany(s, recs) { for (const r of recs) this.stores[s].set(r.key, structuredClone(r)); return recs.length; }
  async del(s, k) { this.stores[s].delete(k); }
  async range(s, prefix) { return [...this.stores[s].values()].filter(r => r.key.startsWith(prefix)); }
  async all(s) { return [...this.stores[s].values()]; }
  async count(s) { return this.stores[s].size; }
  async clear() { for (const m of Object.values(this.stores)) m.clear(); }
}

/* v1 -> v2 -> v3: существующие blocks/phrases/recaps НЕ трогаем, только создаём недостающие stores (recaps, ielts_drills). */
export function upgradeAiDb(db, oldVersion = 0) {
  for (const name of AI_STORES) {
    if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "key" });
  }
  return { oldVersion, stores: [...AI_STORES] };
}

export class IdbBackend {
  constructor(factory = globalThis.indexedDB) {
    this.db = new Promise((resolve, reject) => {
      const req = factory.open(AI_DB_NAME, AI_DB_VERSION);
      req.onupgradeneeded = event => upgradeAiDb(req.result, event?.oldVersion ?? 0);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async tx(store, mode, fn) {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode), s = t.objectStore(store);
      let result;
      const req = fn(s);
      if (req) req.onsuccess = () => { result = req.result; };
      t.oncomplete = () => resolve(result);
      t.onerror = t.onabort = () => reject(t.error);
    });
  }
  get(s, k) { return this.tx(s, "readonly", st => st.get(k)); }
  put(s, rec) { return this.tx(s, "readwrite", st => st.put(rec)); }
  async putMany(s, recs) {
    const db = await this.db;
    return new Promise((resolve, reject) => {
      const t = db.transaction(s, "readwrite"), st = t.objectStore(s);
      for (const r of recs) st.put(r);
      t.oncomplete = () => resolve(recs.length); t.onerror = t.onabort = () => reject(t.error);
    });
  }
  del(s, k) { return this.tx(s, "readwrite", st => st.delete(k)); }
  range(s, prefix) { return this.tx(s, "readonly", st => st.getAll(IDBKeyRange.bound(prefix, prefix + "\uffff"))); }
  all(s) { return this.tx(s, "readonly", st => st.getAll()); }
  count(s) { return this.tx(s, "readonly", st => st.count()); }
  async clear() { for (const name of AI_STORES) await this.tx(name, "readwrite", s => s.clear()); }
}

export function sanitizeBlockRecord(r) {
  if (!isObj(r) || typeof r.key !== "string" || r.key.length > 300) return null;
  const m = r.key.match(/^(.+):([^:]+):b(\d+):(A1|A2|B1|B2|C1|C2)$/);
  if (!m || !Array.isArray(r.notes)) return null;
  const notes = r.notes.map(n => sanitizeNote(n)).filter(Boolean).slice(0, 12);
  return { key: r.key, book_id: m[1], chapter_id: m[2], block_index: Number(m[3]), level: m[4], notes,
    provider: str(r.provider, 40), model: str(r.model, 120), created_at: Number.isFinite(r.created_at) ? r.created_at : Date.now() };
}
export function sanitizePhraseRecord(r) {
  if (!isObj(r) || typeof r.key !== "string" || r.key.length > 300) return null;
  if (r.key.startsWith("scene:")) {
    const m = r.key.match(/^scene:(.+):([^:]+):([^:]+):(ru|en)$/), scene = sanitizeScene(r.scene);
    if (!m || !scene) return null;
    return { key: r.key, book_id: m[1], chapter_id: m[2], chunk_id: m[3], explain_lang: m[4], scene, created_at: Number.isFinite(r.created_at) ? r.created_at : Date.now() };
  }
  if (r.key.startsWith("cs:")) {
    const m = r.key.match(/^cs:(.+):([^:]+):([^:]+):(ru|en)$/), cs = sanitizeConnected(r.cs);
    if (!m || !cs) return null;
    return { key: r.key, book_id: m[1], chapter_id: m[2], chunk_id: m[3], explain_lang: m[4], cs, created_at: Number.isFinite(r.created_at) ? r.created_at : Date.now() };
  }
  const m = r.key.match(/^(.+):([^:]+):([^:]+):(A1|A2|B1|B2|C1|C2):(ru|en)$/);
  const note = sanitizeNote(r.note);
  if (!m || !note) return null;
  return { key: r.key, book_id: m[1], chapter_id: m[2], chunk_id: m[3], level: m[4], note, created_at: Number.isFinite(r.created_at) ? r.created_at : Date.now() };
}


/* ---------------- v2.2: пример для тренажёра переноса и ключ кэша разбора фразы ---------------- */
export function sentenceHasTarget(sentence, word) {
  const w = String(word || "").trim();
  if (!w) return false;
  const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp("(^|[^\\p{L}\\p{N}])" + esc + "(?=$|[^\\p{L}\\p{N}])", "iu").test(sentence)) return true;
  if (/\s/.test(w) || w.length < 5) return false;
  const stem = w.slice(0, Math.max(4, w.length - 2)).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("(^|[^\\p{L}\\p{N}])" + stem + "[\\p{L}']*", "iu").test(sentence);
}
export function parseTransferJson(text, word) {
  const data = JSON.parse(extractJsonText(text));
  const s = isObj(data) && typeof data.sentence === "string" ? data.sentence.replace(/\s+/g, " ").trim() : "";
  const words = (s.match(/\S+/g) || []).length;
  if (s.length < 12 || s.length > 240) throw new AiParseError("Длина примера вне 12–240 символов.");
  if (words < 6 || words > 26) throw new AiParseError("Пример должен содержать 6–26 слов.");
  if (!sentenceHasTarget(s, word)) throw new AiParseError("Пример не содержит слово в нужной форме");
  return s;
}
export function phraseWordSlug(word) {
  const slug = String(word || "").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}']+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  return slug || "_full";
}
export const phraseCacheChunkId = (chunkId, word) => `${chunkId}~${phraseWordSlug(word)}`;

/* ---------------- Connected Speech ---------------- */
export function sanitizeConnected(raw) {
  if (!isObj(raw)) return null;
  const connected_text = str(raw.connected_text, 500);
  const items = [];
  for (const it of Array.isArray(raw.items) ? raw.items : []) {
    if (!isObj(it)) continue;
    const type = str(it.type, 20).toLowerCase(), fragment = str(it.fragment, 120), note = str(it.note, 240);
    if (!CS_TYPES.includes(type) || !fragment || !note) continue;
    items.push({ type, fragment, ipa: str(it.ipa, 120), note });
  }
  if (!connected_text || !items.length) return null;
  const stress_words = (Array.isArray(raw.stress_words) ? raw.stress_words : []).map(w => str(w, 40)).filter(Boolean).slice(0, 8);
  return stress_words.length ? { connected_text, items: items.slice(0, 5), stress_words } : { connected_text, items: items.slice(0, 5) };
}
export function parseConnectedJson(text) {
  const data = JSON.parse(extractJsonText(text));
  const cs = sanitizeConnected(isObj(data?.connected_speech) ? data.connected_speech : data);
  if (!cs) throw new AiParseError("Нет данных о беглой речи.");
  return cs;
}
export const csKey = (bookId, chapterId, chunkId, lang) => `cs:${bookId}:${chapterId}:${chunkId}:${lang}`;
export function buildConnectedSystemPrompt({ explainLang = "ru" } = {}) {
  return [
    "You are a British English phonetics coach. Return ONLY one JSON object, no prose, no markdown.",
    "Describe how the TARGET sentence is actually pronounced in natural connected British speech (RP / Modern RP), not citation forms.",
    "Schema: {\"connected_text\": the sentence with visible markup (pick‿it‿up, nex(t) day, did‿you → /dɪdʒu/), \"items\": [1 to 4 genuine phenomena {type: linking|elision|assimilation|weak_form, fragment, ipa: /.../, note: one short line}], \"stress_words\": [the key content words that carry sentence stress, in order]}.",
    "Never invent assimilation or elision if the sentence is short; only list real Modern RP phenomena. If the sentence has fewer real phenomena, return fewer items.",
    "type meanings: linking = sounds joined across words; elision = a sound dropped; assimilation = a sound changes under a neighbour; weak_form = function word reduced (schwa etc).",
    explainLang === "en" ? "Write note in English." : "Write note in Russian; connected_text, fragment and ipa stay in English/IPA."
  ].join("\n");
}
export function buildConnectedUserPrompt(chunk) { return `TARGET sentence:\n${chunk.text}\n\nReturn JSON: {"connected_text": "...", "items": [...]}`; }

/* Проигрывание фразы на 0.80× с гарантированным восстановлением скорости. */
export function createSlowPlayback({ audio, dictionary, hasAudio, rate = SLOW_RATE, tailMs = SLOW_TAIL_MS, setIntervalFn = setInterval, clearIntervalFn = clearInterval }) {
  let run = null;
  const api = {
    get active() { return Boolean(run); },
    stop() {
      const r = run; if (!r) return false;
      run = null;
      clearIntervalFn(r.timer);
      r.el?.removeEventListener?.("timeupdate", r.tick);
      for (const [ev, fn] of r.guards) r.el?.removeEventListener?.(ev, fn);
      try { audio.pause(); } catch { /* уже на паузе */ }
      try { audio.setRate(r.prevRate); } catch { /* ниже — прямой откат */ }
      if (r.el && r.el.playbackRate !== r.prevRate) r.el.playbackRate = r.prevRate;
      return true;
    },
    async start(chunk, opts = {}) {
      const useRate = Number.isFinite(opts.rate) ? opts.rate : rate, useTail = Number.isFinite(opts.tailMs) ? opts.tailMs : tailMs;
      api.stop(); dictionary?.cancelSpeech?.();
      const ok = typeof hasAudio === "function" ? await hasAudio() : true;
      if (!ok || !Number.isFinite(chunk?.start_ms) || !Number.isFinite(chunk?.end_ms)) {
        await dictionary?.speak?.(opts.ttsText || chunk.text, { rate: useRate }); return "tts";
      }
      const el = audio.el, prevRate = el.playbackRate;
      const r = { el, prevRate, timer: 0, guards: [], tick: null };
      run = r;
      const end = chunk.end_ms + useTail;
      r.tick = () => { if (run === r && audio.timeMs >= end) api.stop(); };
      try {
        audio.setRate(useRate);
        audio.seekMs(chunk.start_ms, { manual: false });
        r.timer = setIntervalFn(r.tick, 25);
        el.addEventListener?.("timeupdate", r.tick);
        await audio.play();
        /* внешняя пауза/перемотка — только откат скорости */
        const external = () => { if (run === r) api.stop(); };
        for (const ev of ["pause", "emptied"]) { el.addEventListener?.(ev, external); r.guards.push([ev, external]); }
      } catch (error) { api.stop(); throw error; }
      return "audio";
    }
  };
  return api;
}

/* ---------------- Микро-пересказ ---------------- */
export const recapKey = (bookId, chapterId, level) => `${bookId}:${chapterId}:${level}`;
export function countWords(text) { return (String(text || "").match(/[\p{L}\p{N}'’-]+/gu) || []).length; }

export function buildChapterDigest(chunks, maxWords = 380) {
  const list = (Array.isArray(chunks) ? chunks : []).filter(c => c && c.type !== "chapter_header" && c.text);
  const total = list.reduce((n, c) => n + countWords(c.text), 0);
  let picked = list;
  if (total > maxWords && list.length > 6) {
    const step = Math.ceil(total / maxWords), tail = new Set(list.slice(-3));
    picked = list.filter((c, i) => i % step === 0 || tail.has(c));
  }
  const out = []; let used = 0;
  for (const c of picked) { const w = countWords(c.text); if (used + w > maxWords * 1.3) break; out.push(c.text); used += w; }
  return out.join(" ");
}

export function pickRecapTargets({ cards = [], notes = [], bookId, chapterId, max = 3 }) {
  const out = [], seen = new Set();
  const add = w => { const v = str(w, 60), k = v.toLowerCase(); if (v && !seen.has(k) && out.length < max) { seen.add(k); out.push(v); } };
  const mine = cards.filter(c => c && c.book_id === bookId && c.status !== "known" && !(c.tags || []).includes("IELTS-recap-skip"))
    .sort((a, b) => (Number(b.chapter_id === chapterId) - Number(a.chapter_id === chapterId)) || ((b.updated_at || 0) - (a.updated_at || 0)));
  for (const c of mine.slice(0, 2)) add(c.lemma || c.surface);
  for (const n of [...notes].sort((a, b) => b.priority - a.priority)) { add(n.pattern?.template || n.quote); }
  for (const c of mine.slice(2)) add(c.lemma || c.surface);
  return out;
}

export function buildRecapTaskPrompts({ level, digest, targets }) {
  return {
    system: ["You are an English speaking coach. Return ONLY one JSON object, no markdown.",
      `Learner level: ${level}. Ask ONE short analytical question in the style of IELTS Speaking Part 3 about the chapter digest (why did it happen / how does a character feel or change / what might happen if…), not a plain recall of facts. It must be answerable in 2–4 English sentences and be written in English.`,
      "Schema: {\"question\": string, \"target_words\": [2-3 words or sentence frames the learner should try to use]}.",
      targets.length ? `Prefer these targets if they fit: ${targets.join(", ")}.` : "Choose 2–3 useful words/frames from the digest."].join("\n"),
    user: `CHAPTER DIGEST:\n${digest}\n\nReturn JSON.`
  };
}
export function buildRecapReviewPrompts({ level, explainLang, digest, question, targets, answer }) {
  const ru = explainLang !== "en";
  return {
    system: ["You are a kind but precise English coach. Return ONLY one JSON object, no markdown.",
      `Learner level: ${level}. Judge the answer for meaning against the chapter digest, and for language at that level.`,
      "Schema: {\"praise\": [1-2 specific things done well], \"native_version\": how a native speaker would say it (natural, not formal), \"fixes\": [0-3 of {original, better, reason}], \"useful_pattern\"?: {template, examples_en: [2 items]}}.",
      ru ? "LANGUAGE: praise and fixes[].reason in Russian; native_version, fixes[].original/better, useful_pattern in English."
        : "LANGUAGE: everything in English.",
      "Never invent errors; if the answer is fine, fixes may be empty. Each fixes[].original MUST be an exact, continuous substring of the learner's answer.",
      "Do NOT give any IELTS band score, grade or numeric rating anywhere in the output. Judge word choice, collocations and naturalness; be specific and brief."].join("\n"),
    user: `CHAPTER DIGEST:\n${digest}\n\nQUESTION: ${question}\nTARGETS: ${targets.join(", ")}\nLEARNER ANSWER:\n${answer}\n\nReturn JSON.`
  };
}

export function sanitizeRecapTask(raw) {
  if (!isObj(raw)) return null;
  const question = str(raw.question, 320);
  const words = (Array.isArray(raw.target_words) ? raw.target_words : []).map(w => str(w, 60)).filter(Boolean).slice(0, 4);
  return question && words.length ? { question, target_words: words } : null;
}
const BAND_EN_RE = /\b(?:ielts\s*)?band(?:\s*score)?\s*[:—-]?\s*[0-9](?:[.,][05])?/i;
const BAND_RU_RE = /(?:оценк[аи]|балл[ао]?в?)\s*[:—-]?\s*[0-9](?:[.,][05])?(?:\s*(?:из|\/)\s*9)?/i;
const hasBandText = s => BAND_EN_RE.test(s) || BAND_RU_RE.test(s);
export function sanitizeRecapReview(raw, answer = null) {
  if (!isObj(raw)) return null;
  const haystack = typeof answer === "string" && answer.trim() ? answer.replace(/\s+/g, " ").toLocaleLowerCase() : null;
  const native_version = str(raw.native_version, 800);
  if (!native_version) return null;
  const praiseSrc = Array.isArray(raw.praise) ? raw.praise : (raw.praise ? [raw.praise] : []);
  const fixes = [];
  for (const f of Array.isArray(raw.fixes) ? raw.fixes : []) {
    if (!isObj(f)) continue;
    const original = str(f.original, 300), better = str(f.better, 300);
    if (original && better && (!haystack || haystack.includes(original.replace(/\s+/g, " ").toLocaleLowerCase()))) { const reason = str(f.reason, 300); fixes.push({ original, better, reason: hasBandText(reason) ? "" : reason }); }
  }
  const review = { praise: praiseSrc.map(p => str(p, 320)).filter(p => p && !hasBandText(p)).slice(0, 2), native_version, fixes: fixes.slice(0, 3) };
  if (isObj(raw.useful_pattern) && str(raw.useful_pattern.template, 140)) {
    review.useful_pattern = { template: str(raw.useful_pattern.template, 140),
      examples_en: (Array.isArray(raw.useful_pattern.examples_en) ? raw.useful_pattern.examples_en : []).map(e => str(e, 200)).filter(Boolean).slice(0, 3) };
  }
  return review;
}
export function parseRecapTask(text) {
  const v = sanitizeRecapTask(JSON.parse(extractJsonText(text)));
  if (!v) throw new AiParseError("Нет вопроса в ответе."); return v;
}
export function parseRecapReview(text, answer = null) {
  const v = sanitizeRecapReview(JSON.parse(extractJsonText(text)), answer);
  if (!v) throw new AiParseError("Нет разбора ответа."); return v;
}
export function sanitizeRecapRecord(r) {
  if (!isObj(r) || typeof r.key !== "string" || r.key.length > 300) return null;
  const m = r.key.match(/^(.+):([^:]+):(A1|A2|B1|B2|C1|C2)$/);
  const task = sanitizeRecapTask(r.task);
  if (!m || !task) return null;
  const rec = { key: r.key, book_id: m[1], chapter_id: m[2], level: m[3], task, answer: str(r.answer, 1200),
    created_at: Number.isFinite(r.created_at) ? r.created_at : Date.now(), updated_at: Number.isFinite(r.updated_at) ? r.updated_at : Date.now() };
  const review = sanitizeRecapReview(r.review, rec.answer); if (review) rec.review = review;
  if (r.explain_lang === "en" || r.explain_lang === "ru") rec.explain_lang = r.explain_lang;
  return rec;
}
export function buildRecapIeltsCard(pattern, { bookId, chapterId, lastChunk, nativeVersion }) {
  return {
    lemma: pattern.template, surface: pattern.template, en_def: nativeVersion || pattern.template,
    en_example: pattern.examples_en?.[0] || "", context: lastChunk?.text || "", context_ru: lastChunk?.ru || "", translation: "",
    book_id: bookId, chapter_id: chapterId, chunk_id: lastChunk?.id || "",
    audio_start_ms: lastChunk?.start_ms || 0, audio_end_ms: lastChunk?.end_ms || 0, tags: ["IELTS"]
  };
}

/* ---------------- Импорт: собственный формат + Colab ai_notes/ch_XXX.json ---------------- */
export function normalizeNotesPackage(obj, defaultLevel = "B2") {
  if (!isObj(obj)) return [];
  const lvl = v => (LEVELS.includes(v) ? v : defaultLevel);
  const out = [];
  if (isObj(obj.chapters)) {
    for (const [chapterId, body] of Object.entries(obj.chapters)) {
      const notes = Array.isArray(body) ? body : body?.notes;
      if (Array.isArray(notes)) out.push({ bookId: str(obj.book_id, 80), chapterId, level: lvl(body?.level ?? obj.level), notes });
    }
  } else if (Array.isArray(obj.notes) && obj.chapter_id) {
    out.push({ bookId: str(obj.book_id, 80), chapterId: str(obj.chapter_id, 60), level: lvl(obj.level), notes: obj.notes });
  }
  return out.filter(p => p.bookId && /^[A-Za-z0-9_-]+$/.test(p.chapterId));
}

export async function importColabPackage(cache, obj, { resolveChunks, defaultLevel = "B2" } = {}) {
  const pk = normalizeNotesPackage(obj, defaultLevel);
  const res = { blocks: 0, phrases: 0, recaps: 0, skipped: 0, chapters: 0, missingChapters: [], touched: [] };
  if (!pk.length) throw new Error("Файл не похож на пакет ИИ-заметок.");
  for (const p of pk) {
    const chunks = await resolveChunks?.(p.bookId, p.chapterId);
    if (!chunks?.length) { res.missingChapters.push(`${p.bookId}/${p.chapterId}`); continue; }
    const blocks = buildChapterBlocks(chunks), where = new Map();
    for (const b of blocks) for (const it of b.items) where.set(it.id, b.index);
    const per = new Map(blocks.map(b => [b.index, []]));
    for (const raw of p.notes) {
      const n = sanitizeNote(raw);
      if (!n || !where.has(n.chunk_id)) { res.skipped++; continue; }
      per.get(where.get(n.chunk_id)).push(n);
    }
    for (const [idx, list] of per) {
      const key = blockKey(p.bookId, p.chapterId, idx, p.level), ex = await cache.getBlock(key);
      const merged = [...(ex?.notes || [])];
      for (const n of list) if (!merged.some(x => x.chunk_id === n.chunk_id && x.pattern_tag === n.pattern_tag)) merged.push(n);
      await cache.putBlock({ bookId: p.bookId, chapterId: p.chapterId, blockIndex: idx, level: p.level, notes: merged.sort((a, b) => b.priority - a.priority).slice(0, 12), provider: ex?.provider || "colab", model: ex?.model || "import" });
      res.blocks++;
    }
    res.chapters++; res.touched.push({ bookId: p.bookId, chapterId: p.chapterId, level: p.level });
  }
  return res;
}


/* ---------------- v1.4Б: «Напомнить сцену» ---------------- */
export const SCENE_CONTEXT_CHUNKS = 12;
export const sceneKey = (bookId, chapterId, chunkId, lang) => `scene:${bookId}:${chapterId}:${chunkId}:${lang}`;
export function sanitizeScene(raw) {
  if (!isObj(raw)) return null;
  const summary = str(raw.summary, 600);
  return summary ? { summary } : null;
}
export function parseSceneJson(text) {
  const data = JSON.parse(extractJsonText(text));
  const scene = sanitizeScene(data);
  if (!scene) throw new AiParseError("Нет поля summary.");
  return scene;
}
export function buildSceneSystemPrompt({ explainLang = "ru" } = {}) {
  return [
    "You help a reader who returns to an audiobook after a long break. Return ONLY one JSON object: {\"summary\": string}.",
    "Using ONLY the preceding chunks, write 1–2 short, clear sentences reminding what is happening in the scene right now: who is present, what they are doing or discussing.",
    "NO spoilers: never speculate about or reveal anything beyond the given text. No quotes, no lists.",
    "Keep character names exactly as written in the book text: never translate, transliterate or alter them.",
    explainLang === "en" ? "Write the summary in simple English." : "Write the summary in Russian."
  ].join("\n");
}
export function sceneContext(chunks, chunkIndex, limit = SCENE_CONTEXT_CHUNKS) {
  const list = Array.isArray(chunks) ? chunks : [], out = [];
  for (let i = Math.min(chunkIndex, list.length) - 1; i >= 0 && out.length < limit; i--) {
    if (list[i] && list[i].type !== "chapter_header" && list[i].text) out.unshift(list[i]);
  }
  if (!out.length && list[chunkIndex]?.text) out.push(list[chunkIndex]);
  return out;
}
export function buildSceneUserPrompt(chunks, chunkIndex) {
  const ctx = sceneContext(chunks, chunkIndex);
  return `PRECEDING CHUNKS (oldest first):\n${ctx.map(c => `(${c.speaker || "NARRATOR"}): ${c.text}`).join("\n")}\n\nReturn JSON: {"summary": "..."}`;
}

/* v2.4: записи IELTS-тренажёра (ielts_drills). Только белый список полей, без ключей и личных заметок. */
export function sanitizeDrillRecord(r) {
  if (!isObj(r) || typeof r.key !== "string" || r.key.length > 300) return null;
  const m = r.key.match(/^drill:(collocation_cloze|paraphrase_match|speaking_prompt|register_upgrade):(.+):v1$/);
  if (!m || r.type !== m[1] || !isObj(r.payload)) return null;
  const ne = v => typeof v === "string" && v.trim().length > 0, p = r.payload;
  const okPayload = r.type === "collocation_cloze" ? ne(p.stem) && ne(p.answer) && Array.isArray(p.distractors) && p.distractors.length === 3 && p.distractors.every(d => isObj(d) && ne(d.word))
    : r.type === "paraphrase_match" ? ne(p.passage) && Array.isArray(p.options) && p.options.length === 3 && p.options.every(o => isObj(o) && ne(o.text) && typeof o.is_correct === "boolean")
    : r.type === "speaking_prompt" ? ne(p.question_en) && Array.isArray(p.target_lemmas) && p.target_lemmas.length > 0 && p.target_lemmas.every(ne)
    : ne(p.b1_sentence) && ne(p.model_c1);
  if (!okPayload) return null;
  let size = 0; try { size = JSON.stringify(r.payload).length; } catch { return null; }
  if (size > 8000) return null;
  const ts = v => (Number.isFinite(v) && v >= 0 ? v : 0);
  return { key: r.key, type: r.type, card_key: str(r.card_key, 300), sense_id: str(r.sense_id, 120), payload: JSON.parse(JSON.stringify(r.payload)),
    verified: r.verified === true, provider: str(r.provider, 60), model: str(r.model, 120), created_at: ts(r.created_at), last_used_at: ts(r.last_used_at) };
}

export class AiCache {
  constructor(backend) { this.backend = backend; }
  getBlock(key) { return this.backend.get("blocks", key); }
  async putBlock({ bookId, chapterId, blockIndex, level, notes, provider, model, revision = "" }) {
    const rec = { key: blockKey(bookId, chapterId, blockIndex, level), book_id: bookId, chapter_id: chapterId, block_index: blockIndex, level, notes, provider, model, revision, created_at: Date.now() };
    await this.backend.put("blocks", rec); return rec;
  }
  getPhrase(key) { return this.backend.get("phrases", key); }
  async putPhrase({ bookId, chapterId, chunkId, level, explainLang, note }) {
    const rec = { key: phraseKey(bookId, chapterId, chunkId, level, explainLang), book_id: bookId, chapter_id: chapterId, chunk_id: chunkId, level, note, created_at: Date.now() };
    await this.backend.put("phrases", rec); return rec;
  }
  async chapterBlocks(bookId, chapterId, level) {
    const rows = await this.backend.range("blocks", `${bookId}:${chapterId}:b`);
    return rows.filter(r => r.level === level);
  }
  /* v2.9: точечно удаляет блоки только этой книги/главы/уровня; phrases, recaps и IELTS не затрагивает. */
  async deleteChapterBlocks(bookId, chapterId, level) {
    const rows = await this.chapterBlocks(bookId, chapterId, level);
    for (const r of rows) await this.backend.del("blocks", r.key);
    return rows.length;
  }
  getCs(key) { return this.backend.get("phrases", key); }
  async putCs({ bookId, chapterId, chunkId, explainLang, cs }) {
    const rec = { key: csKey(bookId, chapterId, chunkId, explainLang), book_id: bookId, chapter_id: chapterId, chunk_id: chunkId, explain_lang: explainLang, cs, created_at: Date.now() };
    await this.backend.put("phrases", rec); return rec;
  }
  getScene(key) { return this.backend.get("phrases", key); }
  async putScene({ bookId, chapterId, chunkId, explainLang, scene }) {
    const rec = { key: sceneKey(bookId, chapterId, chunkId, explainLang), book_id: bookId, chapter_id: chapterId, chunk_id: chunkId, explain_lang: explainLang, scene, created_at: Date.now() };
    await this.backend.put("phrases", rec); return rec;
  }
  getRecap(key) { return this.backend.get("recaps", key); }
  async putRecap(rec) {
    const clean = sanitizeRecapRecord({ ...rec, updated_at: Date.now() });
    if (!clean) throw new Error("Некорректная запись пересказа.");
    await this.backend.put("recaps", clean); return clean;
  }
  async listDrills() { return (await this.backend.all("ielts_drills")).map(sanitizeDrillRecord).filter(Boolean); }
  async putDrills(items) { const recs = (Array.isArray(items) ? items : []).map(sanitizeDrillRecord).filter(Boolean); if (!recs.length) return 0; return this.backend.putMany("ielts_drills", recs); }
  async deleteDrill(key) { await this.backend.del("ielts_drills", String(key)); }
  async clearDrills() { for (const r of await this.backend.all("ielts_drills")) await this.backend.del("ielts_drills", r.key); }
  async stats() { return { blocks: await this.backend.count("blocks"), phrases: await this.backend.count("phrases"), recaps: await this.backend.count("recaps"), ielts_drills: await this.backend.count("ielts_drills") }; }
  async exportData() {
    return { schema: "ear_ai_notes", version: 3, exported_at: new Date().toISOString(),
      ielts_drills: (await this.backend.all("ielts_drills")).map(sanitizeDrillRecord).filter(Boolean),
      recaps: (await this.backend.all("recaps")).map(sanitizeRecapRecord).filter(Boolean),
      blocks: (await this.backend.all("blocks")).map(sanitizeBlockRecord).filter(Boolean),
      phrases: (await this.backend.all("phrases")).map(sanitizePhraseRecord).filter(Boolean) };
  }
  async importData(obj) {
    if (!isObj(obj) || obj.schema !== "ear_ai_notes" || !Array.isArray(obj.blocks || []) || !Array.isArray(obj.phrases || [])) throw new Error("Файл не похож на экспорт ИИ-заметок.");
    let blocks = 0, phrases = 0, recaps = 0, skipped = 0, ielts_drills = 0;
    if (obj.version !== undefined && ![1, 2, 3].includes(obj.version)) throw new Error("Неподдерживаемая версия файла ИИ-заметок.");
    for (const raw of Array.isArray(obj.ielts_drills) ? obj.ielts_drills : []) {
      const rec = sanitizeDrillRecord(raw); if (!rec) { skipped++; continue; }
      const ex = await this.backend.get("ielts_drills", rec.key);
      if (!ex || Math.max(ex.created_at || 0, ex.last_used_at || 0) <= Math.max(rec.created_at, rec.last_used_at)) { await this.backend.put("ielts_drills", rec); ielts_drills++; }
    }
    for (const raw of Array.isArray(obj.recaps) ? obj.recaps : []) {
      const rec = sanitizeRecapRecord(raw); if (!rec) { skipped++; continue; }
      const ex = await this.backend.get("recaps", rec.key);
      if (!ex || ex.updated_at <= rec.updated_at) { await this.backend.put("recaps", rec); recaps++; }
    }
    for (const raw of obj.blocks || []) {
      const rec = sanitizeBlockRecord(raw); if (!rec) { skipped++; continue; }
      const ex = await this.backend.get("blocks", rec.key);
      if (!ex || ex.created_at <= rec.created_at) { await this.backend.put("blocks", rec); blocks++; }
    }
    for (const raw of obj.phrases || []) {
      const rec = sanitizePhraseRecord(raw); if (!rec) { skipped++; continue; }
      const ex = await this.backend.get("phrases", rec.key);
      if (!ex || ex.created_at <= rec.created_at) { await this.backend.put("phrases", rec); phrases++; }
    }
    return { blocks, phrases, recaps, ielts_drills, skipped };
  }
  /* Оба формата: ear_ai_notes и пакет Colab (ai_notes/ch_XXX.json). */
  async importNotes(obj, opts = {}) {
    if (isObj(obj) && obj.schema === "ear_ai_notes") return { format: "ear_ai_notes", ...(await this.importData(obj)) };
    return { format: "colab", ...(await importColabPackage(this, obj, opts)) };
  }
  clear() { return this.backend.clear(); }
}

/* ---------------- последовательная очередь ---------------- */
export const delay = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
  const t = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); reject(Object.assign(new Error("aborted"), { name: "AbortError" })); }, { once: true });
});

export class PrefetchQueue {
  constructor({ isAsleep, gapMs = QUEUE_GAP_MS, sleep = delay, onChange = null }) {
    this.isAsleep = isAsleep; this.gapMs = gapMs; this.sleep = sleep; this.onChange = onChange;
    this.jobs = []; this.keys = new Set(); this.running = false; this.controller = new AbortController();
    this.current = null; this.idle = Promise.resolve();
    this.holds = 0; this.waiters = new Set();
  }
  /* v1.9: ручной запрос пользователя ставит фон на паузу (текущая задача дорабатывает, новые не стартуют). Возвращает release(). */
  hold() {
    this.holds++; let done = false;
    return () => {
      if (done) return; done = true; this.holds = Math.max(0, this.holds - 1);
      if (!this.holds) for (const w of [...this.waiters]) w();
    };
  }
  waitHolds(signal, maxMs = HOLD_MAX_MS) {
    if (!this.holds) return Promise.resolve();
    return new Promise(resolve => {
      let timer = 0;
      const finish = () => { clearTimeout(timer); this.waiters.delete(finish); signal?.removeEventListener?.("abort", finish); resolve(); };
      timer = setTimeout(() => { this.holds = 0; finish(); }, maxMs);
      this.waiters.add(finish); signal?.addEventListener?.("abort", finish, { once: true });
    });
  }
  get held() { return this.holds > 0; }
  emit() { try { this.onChange?.(); } catch { /* UI не ломает очередь */ } }
  enqueue(key, run, meta = null) {
    if (this.isAsleep() || this.keys.has(key)) return false;
    this.keys.add(key); this.jobs.push({ key, run, meta });
    if (!this.running) this.idle = this.loop();
    this.emit();
    return true;
  }
  /* Оставляет в очереди только ждущие задачи из keep (текущая выполняется до конца). */
  retain(keep) {
    this.jobs = this.jobs.filter(j => keep.has(j.key));
    this.keys = new Set(this.jobs.map(j => j.key)); if (this.current) this.keys.add(this.current.key);
    this.emit();
  }
  abort() {
    this.controller.abort(); this.controller = new AbortController();
    this.jobs = []; this.keys.clear(); this.current = null; this.emit();
  }
  async loop() {
    this.running = true;
    const { signal } = this.controller;
    try {
      while (this.jobs.length) {
        if (this.isAsleep()) { this.jobs = []; this.keys.clear(); break; }
        if (this.holds) { await this.waitHolds(signal); if (signal.aborted) break; if (!this.jobs.length) break; }
        const job = this.jobs.shift();
        this.current = job; this.emit();
        let network = false;
        try { network = (await job.run(signal))?.network === true; }
        catch (error) { if (error?.name === "AbortError") break; network = true; }
        finally { this.keys.delete(job.key); this.current = null; this.emit(); }
        if (network && this.jobs.length) await this.sleep(this.gapMs, signal);
      }
    } catch { /* abort */ }
    finally { this.running = false; this.current = null; this.emit(); }
  }
}

/* ---------------- IELTS-карточка ---------------- */
export function buildIeltsCard(note, { bookId, chapterId, chunk }) {
  const p = note.pattern;
  return {
    lemma: p.template, surface: note.quote || p.template, en_def: note.explanation || note.hook,
    en_example: p.examples_en?.[0] || "", context: chunk.text, context_ru: chunk.ru || "", translation: note.hook,
    book_id: bookId, chapter_id: chapterId, chunk_id: chunk.id,
    audio_start_ms: chunk.start_ms || 0, audio_end_ms: chunk.end_ms || 0, tags: ["IELTS"]
  };
}

/* ---------------- Store настроек ---------------- */
export class AiStore {
  constructor(storage) {
    this.storage = storage; this.options = normalizeAiSettings(); this.queue = Promise.resolve(); this.listeners = new Set();
    this.ready = storage.get("settings", "ai").then(r => { this.options = normalizeAiSettings(r?.value); }).catch(() => {});
  }
  subscribe(cb) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  update(patch) {
    this.queue = this.queue.catch(() => {}).then(async () => {
      await this.ready;
      const current = normalizeAiSettings((await this.storage.get("settings", "ai"))?.value || this.options);
      let p = typeof patch === "function" ? patch(current) : patch;
      if (isObj(p) && "consentAccepted" in p && !("consentState" in p)) p = { ...p, consentState: p.consentAccepted === true ? "accepted" : "unset" };
      const next = normalizeAiSettings({ ...current, ...p });
      await this.storage.put("settings", { key: "ai", value: next });
      this.options = next;
      for (const l of this.listeners) l(next);
      return next;
    });
    return this.queue;
  }
  async reload() {
    await this.queue.catch(() => {});
    this.options = normalizeAiSettings((await this.storage.get("settings", "ai"))?.value);
    for (const l of this.listeners) l(this.options);
    return this.options;
  }
}

/* ======================= UI ======================= */
const $el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const TYPE_LABELS = { grammar: "Грамматика", collocation: "Сочетаемость", idiom: "Идиома", punctuation: "Пунктуация", tone: "Тон", culture: "Культура", false_friend: "Ложный друг" };
const LEVEL_LABELS = {
  A1: "A1 — Начальный", A2: "A2 — Элементарный", B1: "B1 — Средний",
  B2: "B2 — Выше среднего", C1: "C1 — Продвинутый (ориентир под IELTS)", C2: "C2 — Мастер / Литература"
};


/* ---------------- v2.0: голосовой микро-Output ---------------- */
export const PRACTICE_VERDICTS = Object.freeze({ natural: "Естественный вариант", bookish: "Допустимо, но звучит книжно", error: "Есть ошибка" });
export function buildPracticePrompts({ level = "B2", explainLang = "ru", template = "", quote = "", sentence = "" } = {}) {
  const ru = explainLang !== "en";
  return {
    system: [
      "You are a strict but kind English tutor. Return ONLY one JSON object, no prose, no markdown.",
      `Learner level: ${level}. The learner wrote ONE own sentence using the frame given. Judge only that sentence.`,
      'Schema: {"verdict": "natural" | "bookish" | "error", "good": "one short line about what works", "fix": "one minimal targeted correction (quote the fragment and the better version) or empty string if natural"}.',
      "Explicitly judge register fit: does the sentence sound natural in speech, or too bookish / bureaucratic (verdict \"bookish\")? A grammatical error means \"error\".",
      "In fix, quote the exact problematic fragment copied verbatim from the learner sentence, then the better version. Do NOT rewrite the whole thought. Do NOT give any IELTS band score or numeric grade.",
      ru ? '"good" and "fix" explanations MUST be in Russian; English fragments stay in English.' : '"good" and "fix" MUST be in English.'
    ].join("\n"),
    user: `FRAME: ${str(template, 140)}\nORIGINAL QUOTE (context): ${str(quote, 240)}\nLEARNER SENTENCE: ${str(sentence, 400)}`
  };
}
export function parsePracticeReview(text) {
  const v = JSON.parse(extractJsonText(text));
  if (!isObj(v)) throw new AiParseError("Нет разбора.");
  const verdict = ["natural", "bookish", "error"].includes(v.verdict) ? v.verdict : "";
  if (!verdict) throw new AiParseError("Нет вердикта.");
  return { verdict, good: str(v.good, 240), fix: str(v.fix, 300) };
}
export const DICTATION_FALLBACK = "Используйте микрофон на клавиатуре Android для диктовки на английском";
export const DICTATION_MESSAGES = Object.freeze({
  denied: "Нет доступа к микрофону: разрешите его для сайта в настройках Chrome или диктуйте микрофоном клавиатуры Android.",
  "no-speech": "Речь не услышана. Попробуйте ещё раз ближе к микрофону.",
  network: "Нет сети для распознавания речи. " + DICTATION_FALLBACK,
  unsupported: DICTATION_FALLBACK,
  error: DICTATION_FALLBACK
});
export function dictationErrorKind(code) {
  if (code === "not-allowed" || code === "service-not-allowed") return "denied";
  if (code === "no-speech") return "no-speech";
  if (code === "network") return "network";
  return "error";
}
/* v2.2: единый адаптер диктовки. attachDictation(btn, input, { lang, continuous, onState, onText, dialogEl, status, win, maxMs }).
   Старая форма attachDictation({ textarea, button, status }) тоже поддерживается. Экспортируется как earApp.aiTutor.attachDictation. */
/* v2.5: Android Chrome в continuous-режиме нередко повторяет уже финализированный текст внутри следующего сегмента:
   если новый сегмент начинается с предыдущего, предыдущий заменяется, а не дописывается. */
export function joinTranscripts(parts) {
  const out = [];
  for (const raw of parts || []) {
    const seg = String(raw || "").trim(); if (!seg) continue;
    const prev = out[out.length - 1];
    if (prev && prev.length >= 4 && seg.toLocaleLowerCase().startsWith(prev.toLocaleLowerCase())) out[out.length - 1] = seg;
    else if (prev && seg.length >= 4 && prev.toLocaleLowerCase().endsWith(seg.toLocaleLowerCase())) continue;
    else out.push(seg);
  }
  return out.join(" ");
}
export function attachDictation(arg1, arg2, arg3 = {}) {
  let btn = arg1, input = arg2, opts = arg3 || {};
  if (arg1 && typeof arg1.addEventListener !== "function" && (arg1.button || arg1.textarea)) { opts = arg1; btn = arg1.button; input = arg1.textarea; }
  const win = opts.win || globalThis.window;
  const doc = win?.document || globalThis.document;
  const Ctor = win?.SpeechRecognition || win?.webkitSpeechRecognition;
  const lang = opts.lang || "en-US", continuous = opts.continuous === true, maxMs = Number.isFinite(opts.maxMs) ? opts.maxMs : 120000;
  const label = btn.textContent;
  let rec = null, base = "", on = false, userStop = false, fatal = false, noSpeech = 0, restartTimer = 0, limitTimer = 0, session = 0;
  const bound = new Set();
  const cap = text => text.slice(0, input.maxLength > 0 ? input.maxLength : 1200);
  const emit = (state, info = {}) => { try { opts.onState?.(state, info); } catch { /* UI не ломает диктовку */ } };
  const say = (kind) => {
    const text = DICTATION_MESSAGES[kind] || DICTATION_FALLBACK;
    if (opts.status) opts.status.textContent = text;
    emit("error", { kind, message: text });
  };
  const paint = active => { btn.textContent = active ? "⏹ Остановить" : label; btn.setAttribute("aria-pressed", String(active)); };
  const release = () => {
    on = false; userStop = false; session++;
    clearTimeout(restartTimer); restartTimer = 0; clearTimeout(limitTimer); limitTimer = 0;
    const r = rec; rec = null;
    if (r) { r.onresult = r.onerror = r.onend = null; try { r.abort?.(); } catch { /* уже остановлено */ } }
    paint(false);
  };
  const finish = () => { const was = on; release(); if (was) emit("idle"); };
  const abort = () => { if (rec || on) finish(); };
  const bindDialog = () => {
    const dlg = opts.dialogEl || btn.closest?.("dialog");
    if (!dlg || bound.has(dlg)) return;
    bound.add(dlg); dlg.addEventListener("close", abort);
  };
  const begin = () => {
    const mySession = session;
    const r = new Ctor(); rec = r;
    r.lang = lang; r.interimResults = true; r.continuous = continuous;
    r.onresult = e => {
      if (mySession !== session) return;
      const segs = [];
      for (let i = 0; i < e.results.length; i++) segs.push(e.results[i][0]?.transcript || "");
      const t = continuous ? joinTranscripts(segs) : segs.join("");
      if (t.trim()) noSpeech = 0;
      input.value = cap(base + t.replace(/^\s+/, ""));
      input.dispatchEvent(new Event("input"));
      try { opts.onText?.(input.value, { final: Boolean(e.results[e.results.length - 1]?.isFinal) }); } catch { /* ok */ }
    };
    r.onerror = e => {
      if (mySession !== session) return;
      const kind = dictationErrorKind(e?.error);
      if (e?.error === "aborted") return;
      if (kind === "no-speech" && continuous && !userStop && ++noSpeech < 3) return;
      fatal = true; finish(); say(kind);
      try { input.focus(); } catch { /* ok */ }
    };
    r.onend = () => {
      if (mySession !== session) return;
      if (continuous && on && !userStop && !fatal) {
        /* Android Chrome обрывает continuous после коротких пауз: берём накопленный текст как новую основу и перезапускаем. */
        base = input.value ? input.value.replace(/\s+$/, "") + " " : "";
        rec = null; clearTimeout(restartTimer);
        restartTimer = setTimeout(() => {
          restartTimer = 0;
          if (!on || userStop || mySession !== session) return;
          try { begin(); } catch { finish(); say("error"); }
        }, 200);
        return;
      }
      finish();
    };
    r.start();
  };
  btn.addEventListener("click", () => {
    bindDialog();
    if (on) { userStop = true; clearTimeout(restartTimer); try { rec ? rec.stop() : finish(); } catch { finish(); } return; }
    const offline = win?.navigator && win.navigator.onLine === false;
    if (!Ctor) { say("unsupported"); try { input.focus(); } catch { /* ok */ } return; }
    if (offline) { say("network"); try { input.focus(); } catch { /* ok */ } return; }
    try {
      fatal = false; userStop = false; noSpeech = 0;
      base = input.value ? input.value.replace(/\s+$/, "") + " " : "";
      if (opts.status) opts.status.textContent = "";
      on = true; paint(true); emit("listening");
      begin();
      if (continuous && maxMs > 0) limitTimer = setTimeout(() => { limitTimer = 0; if (on) { userStop = true; try { rec ? rec.stop() : finish(); } catch { finish(); } } }, maxMs);
    } catch { finish(); say("error"); try { input.focus(); } catch { /* ok */ } }
  });
  bindDialog();
  const onHide = () => abort();
  win?.addEventListener?.("pagehide", onHide);
  const onVis = () => { if (doc?.hidden) abort(); };
  doc?.addEventListener?.("visibilitychange", onVis);
  return {
    stop: abort, abort,
    get active() { return on; },
    dispose() { abort(); win?.removeEventListener?.("pagehide", onHide); doc?.removeEventListener?.("visibilitychange", onVis); for (const d of bound) d.removeEventListener("close", abort); bound.clear(); }
  };
}

function renderNote(app, note, ctx, { onIgnore, onPractice, onDispose } = {}) {
  const card = $el("article", "ai-note-card");
  card.dataset.type = note.type;
  const top = $el("div", "ai-note-top");
  top.append($el("span", "ai-badge", TYPE_LABELS[note.type] || note.type));
  if (note.tone_tag) top.append($el("span", "ai-tone", "◔ " + note.tone_tag));
  if (note.register_tag) { const rg = $el("span", "ai-register", REGISTER_LABELS[note.register_tag] || note.register_tag); rg.dataset.register = note.register_tag; rg.title = "Регистр"; top.append(rg); }
  card.append(top, $el("h3", "ai-note-hook", note.hook));
  if (note.quote) {
    const q = $el("blockquote", "ai-quote");
    q.lang = "en";
    const text = ctx.chunk?.text || "";
    const pos = note.quote && text ? text.toLowerCase().indexOf(note.quote.toLowerCase()) : -1;
    if (pos >= 0) {
      q.append(document.createTextNode(text.slice(0, pos)), $el("mark", "ai-quote-mark", text.slice(pos, pos + note.quote.length)), document.createTextNode(text.slice(pos + note.quote.length)));
    } else q.textContent = note.quote;
    card.append(q);
  }
  card.append($el("p", "ai-explain", note.explanation));
  if (note.contrast) {
    const b = $el("section", "ai-block ai-contrast");
    b.append($el("h4", undefined, "А если сказать иначе?"), $el("p", undefined, note.contrast));
    card.append(b);
  }
  if (note.xray) {
    const b = $el("section", "ai-block ai-xray");
    b.append($el("h4", undefined, "Рентген фразы"));
    const core = $el("p", "ai-xray-core"); core.lang = "en";
    core.append($el("span", "ai-xray-label", "Основа: "), document.createTextNode(note.xray.core));
    b.append(core);
    if (note.xray.modifiers.length) {
      const ul = $el("ul", "ai-xray-mods");
      for (const m of note.xray.modifiers) { const li = $el("li", undefined, m); li.lang = "en"; ul.append(li); }
      b.append($el("span", "ai-xray-label", "Пояснения и обороты:"), ul);
    }
    card.append(b);
  }
  if (note.simplify_en) {
    const b = $el("section", "ai-block ai-simplify");
    const p = $el("p", undefined, note.simplify_en); p.lang = "en";
    b.append($el("h4", undefined, "Проще на английском (A2/B1)"), p);
    card.append(b);
  }
  if (note.pattern) {
    const b = $el("section", "ai-block ai-pattern");
    const tpl = $el("p", "ai-template", note.pattern.template); tpl.lang = "en";
    b.append($el("h4", undefined, "Речевой каркас"), tpl);
    const ul = $el("ul", "ai-examples");
    for (const ex of note.pattern.examples_en.slice(0, 2)) { const li = $el("li", undefined, ex); li.lang = "en"; ul.append(li); }
    b.append(ul);
    const add = $el("button", "ai-add-ielts", "+ В колоду IELTS");
    add.type = "button";
    const done = () => { add.textContent = "✓ В колоде IELTS"; add.disabled = true; };
    try {
      const d = app.dictionary, key = d?.getCardKey?.(note.pattern.template);
      Promise.resolve(key && d.hasCard?.(key)).then(v => { if (v) done(); }).catch(() => {});
    } catch { /* не критично */ }
    add.addEventListener("click", async () => {
      if (!app.dictionary?.saveCard || !ctx.chunk) return app.notify("Словарь недоступен.");
      add.disabled = true;
      try {
        const card = buildIeltsCard(note, ctx), risky = note.register_tag === "literary" || note.register_tag === "slang";
        if (risky) { card.tags = [...new Set([...(card.tags || []), "register_" + note.register_tag])]; app.notify(note.register_tag === "slang" ? "Это сленг: в IELTS Writing Task 2 лучше нейтральный вариант." : "Это книжный оборот: в IELTS Writing Task 2 он может звучать неестественно."); }
        await app.dictionary.saveCard(card); done();
      }
      catch (error) { add.disabled = false; app.notify("Не удалось сохранить: " + error.message); }
    });
    const archive = $el("button", "ai-archive-phrase", "★ В Архив фраз");
    archive.type = "button";
    archive.addEventListener("click", async () => {
      const text = String(note.quote || note.pattern?.template || "").trim();
      if (!text) { app.notify("Нет фразы для Архива."); return; }
      if (!app.zone?.savePhrase) { app.notify("Архив фраз ещё загружается."); return; }
      archive.disabled = true;
      try { await app.zone.savePhrase({ text, source: "ИИ-заметка", sourceType: "ai", bookTitle: app.reader?.book?.title || app.reader?.book?.name || "", chapterTitle: app.reader?.chapter?.title || app.reader?.chapter?.name || "", note: note.hook || "" }); }
      catch (error) { app.notify("Не удалось сохранить фразу: " + error.message); }
      finally { archive.disabled = false; }
    });
    const acts = $el("div", "ai-pattern-actions"); acts.append(add, archive); b.append(acts);
    card.append(b);
    if (onPractice) {
      const det = $el("details", "ai-practice");
      det.append($el("summary", undefined, "💬 Попробовать в своей фразе"));
      const ta = $el("textarea", "ai-practice-input"); ta.rows = 2; ta.maxLength = 300; ta.lang = "en"; ta.placeholder = "Write ONE sentence of your own with this frame…";
      const mic = $el("button", "ai-mic", "🎤 Надиктовать (EN)"); mic.type = "button";
      const go = $el("button", "ai-practice-check", "Проверить"); go.type = "button";
      const st = $el("p", "ai-recap-status muted small"), out = $el("div", "ai-practice-result");
      const dict = attachDictation(mic, ta, { status: st, lang: "en-US" });
      onDispose?.(dict.stop);
      go.addEventListener("click", async () => {
        const sentence = ta.value.trim();
        if (sentence.split(/\s+/).filter(Boolean).length < 3) { st.textContent = "Напишите одно целое предложение (минимум 3 слова)."; return; }
        go.disabled = true; st.textContent = "Проверяю…";
        try {
          const rv = await onPractice(note, sentence);
          const v = $el("p", "ai-practice-verdict", "Вердикт: " + PRACTICE_VERDICTS[rv.verdict]);
          const parts = [v];
          if (rv.good) parts.push($el("p", undefined, "Что хорошо: " + rv.good));
          if (rv.fix) parts.push($el("p", undefined, "Точечная правка: " + rv.fix));
          out.replaceChildren(...parts); st.textContent = "";
        } catch (e) { st.textContent = "Не удалось проверить: " + (e.message || e); }
        finally { go.disabled = false; }
      });
      const row = $el("div", "button-row"); row.append(mic, go);
      det.append(ta, row, st, out); card.append(det);
    }
  }
  if (onIgnore) {
    const know = $el("button", "ai-know", "Я это знаю (не показывать)");
    know.type = "button";
    know.addEventListener("click", () => onIgnore(note));
    card.append(know);
  }
  return card;
}

export function installAiTutor(app) {
  if (app.aiTutor) return app.aiTutor;
  const store = new AiStore(app.storage);
  const cache = new AiCache(new IdbBackend());
  let keys = loadKeys();
  const chain = new ProviderChain({ getKeys: () => keys, getModels: () => store.options.models, getThinking: () => store.options.geminiThinking, onAttempt: () => paintStatus() });
  const reader = app.reader;
  const state = { notes: new Map(), blocks: [], chapter: null, bookId: "", pending: new Set(), lastWord: null, generation: 0, userPaused: false, cachedIdx: new Set(), lastBlock: 0, chapterModel: "", chapterLite: false };
  const content = document.getElementById("reader-content");
  const scroll = document.getElementById("reader-scroll");
  const ui = { btn: null, panel: null };
  const online = () => globalThis.navigator?.onLine !== false;
  const mode = () => app.settings.readingMode;
  const nightPeek = () => { const n = document.getElementById("night-peek"); return Boolean(n && !n.hidden); };
  const sleepInput = () => ({ readingMode: mode(), enabled: store.options.enabled, nightHide: store.options.nightHide, view: app.view, hasKeys: hasAnyKey(keys), online: online(), nightPeek: nightPeek(), paused: state.userPaused || !store.options.consentAccepted });
  const isAsleep = () => shouldSleep(sleepInput());
  const queue = new PrefetchQueue({ isAsleep, onChange: () => paintStatus() });
  /* v1.9: ручные запросы (фраза, Connected Speech, микро-пересказ, тест разбора, сцена) имеют приоритет над фоном. */
  const waits = { ctls: new Set(), t0: 0, timer: 0 };
  const paintWait = () => {
    const p = ui.panel; if (!p?.wait) return;
    const active = waits.ctls.size > 0;
    p.wait.hidden = !active; p.cancel.hidden = !active;
    if (active) p.wait.textContent = `Ожидание ответа ИИ: ${Math.max(0, Math.round((Date.now() - waits.t0) / 1000))} с`;
  };
  const cancelCurrent = () => { for (const ctl of [...waits.ctls]) ctl.abort(); queue.abort(); waits.ctls.clear(); clearInterval(waits.timer); waits.timer = 0; paintWait(); };
  const countedRun = async options => {
    bumpUsage("requests"); paintUsage();
    const ctl = new AbortController(), ext = options?.signal;
    if (ext) { if (ext.aborted) ctl.abort(); else ext.addEventListener("abort", () => ctl.abort(), { once: true }); }
    if (!waits.ctls.size) { waits.t0 = Date.now(); waits.timer = setInterval(paintWait, 1000); }
    waits.ctls.add(ctl); paintWait();
    try { return await chain.run({ ...options, signal: ctl.signal }); } catch (e) { if (e?.name !== "AbortError") bumpUsage("errors"); throw e; }
    finally { waits.ctls.delete(ctl); if (!waits.ctls.size) { clearInterval(waits.timer); waits.timer = 0; } paintUsage(); paintWait(); }
  };
  const paintUsage = () => { if (ui.panel?.usage) ui.panel.usage.textContent = `Сегодня запросов ИИ: ${readUsage().requests}`; };
  /* v2.2: согласие — нативный <dialog> в top-layer (поверх любой открытой шторки); закрытие/Android Back = отказ. */
  const consentDialog = $el("dialog", "bottom-sheet ai-consent-dialog");
  consentDialog.id = "dialog-ai-consent"; consentDialog.setAttribute("aria-labelledby", "ai-consent-title");
  const consentTitle = $el("h2", undefined, "Отправка текста в ИИ"); consentTitle.id = "ai-consent-title";
  const consentOk = $el("button", "ai-consent-ok", "Понятно, включить"); consentOk.type = "button";
  const consentNo = $el("button", "ai-consent-no", "Отмена"); consentNo.type = "button";
  const consentRow = $el("div", "ai-consent-actions"); consentRow.append(consentOk, consentNo);
  consentDialog.append(consentTitle, $el("p", undefined, CONSENT_TEXT), $el("p", "ai-consent-dictation", CONSENT_DICTATION_TEXT), consentRow);
  document.body.append(consentDialog);
  let consentPromise = null, consentResolve = null, consentChoice = "declined";
  consentOk.addEventListener("click", () => { consentChoice = "accepted"; consentDialog.close(); });
  consentNo.addEventListener("click", () => { consentChoice = "declined"; consentDialog.close(); });
  consentDialog.addEventListener("close", async () => {
    const accepted = consentChoice === "accepted", resolve = consentResolve;
    consentResolve = null; consentPromise = null; consentChoice = "declined";
    try { await store.update({ consentState: accepted ? "accepted" : "declined" }); }
    catch { resolve?.(false); return; }
    if (accepted) schedule(200); else queue.abort();
    resolve?.(accepted);
  });
  const ensureConsent = () => {
    if (store.options.consentState === "accepted") return Promise.resolve(true);
    if (consentPromise) return consentPromise;
    consentChoice = "declined";
    consentPromise = new Promise(resolve => { consentResolve = resolve; });
    try { if (!consentDialog.open) consentDialog.showModal(); }
    catch { const r = consentResolve; consentResolve = null; consentPromise = null; r?.(false); return Promise.resolve(false); }
    return consentPromise;
  };
  /* v2.2: у каждой шторки/ручного запроса свой AbortController + requestId: закрытие шторки или «Отменить» прерывает именно его. */
  const scopes = new Map(); let requestSeq = 0;
  const beginScope = owner => {
    scopes.get(owner)?.ctl.abort();
    const ctl = new AbortController(), scope = { id: ++requestSeq, owner, ctl, signal: ctl.signal, alive: () => scopes.get(owner) === scope && !ctl.signal.aborted };
    scopes.set(owner, scope); return scope;
  };
  const endScope = owner => { const s = scopes.get(owner); if (s) { s.ctl.abort(); scopes.delete(owner); } };
  const manualRun = async options => {
    if (!await ensureConsent()) throw new AiError("Для отправки текста нужно согласие.", 0);
    const release = queue.hold(); try { return await countedRun(options); } finally { release(); }
  };

  /* ---- точки ---- */
  function visibleByChunk() {
    const out = new Map();
    for (const [id, notes] of state.notes) {
      const list = filterNotes(notes, store.options.minPriority, store.options.ignoredPatterns);
      if (list.length) out.set(id, list.sort((a, b) => b.priority - a.priority));
    }
    return out;
  }
  const DOT_SIZE = 22;
  let placeRaf = 0, dotObserver = null, resizeTimer = 0, dotsOn = false;
  function clearDots() { content.querySelectorAll(".ai-margin-dot, .ai-mark").forEach(d => d.remove()); }
  function stopDotObserver() { dotObserver?.disconnect(); dotObserver = null; clearTimeout(resizeTimer); cancelAnimationFrame(placeRaf); }
  function startDotObserver() {
    if (dotObserver || typeof ResizeObserver !== "function") return;
    dotObserver = new ResizeObserver(() => placeDots());
    dotObserver.observe(content);
  }
  function renderDots() {
    if (reader.chapter && reader.book && state.chapter?.chapter_id !== reader.chapter.chapter_id) { loadChapterCache(); return; }
    const on = markersVisible({ readingMode: mode(), enabled: store.options.enabled, nightHide: store.options.nightHide, nightPeek: nightPeek() });
    content.classList.toggle("ai-gutter-on", on);
    clearDots();
    dotsOn = Boolean(on && state.chapter && app.view === "reader" && visibleByChunk().size);
    if (!dotsOn) { stopDotObserver(); return; }
    startDotObserver();
    placeDots();
  }
  /* v3.2.3: точка стоит напротив самой фразы (.ai-mark), а не абзаца целиком. */
  function quoteRects(el, quote) {
    const text = el.textContent || "", span = locateQuote(text, quote);
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node, pos = 0, startNode = null, startOff = 0, endNode = null, endOff = 0;
    while ((node = walker.nextNode())) {
      const len = node.nodeValue.length;
      if (!startNode && span.start < pos + len) { startNode = node; startOff = span.start - pos; }
      if (startNode && span.end <= pos + len) { endNode = node; endOff = span.end - pos; break; }
      pos += len;
    }
    if (!startNode || !endNode) return [...el.getClientRects()];
    const range = document.createRange();
    try { range.setStart(startNode, Math.max(0, startOff)); range.setEnd(endNode, Math.max(0, endOff)); } catch { return [...el.getClientRects()]; }
    const raw = [...range.getClientRects()].filter(r => r.width > 1 && r.height > 1).sort((x, y) => x.top - y.top || x.left - y.left), rects = [];
    for (const r of raw) {
      const last = rects.at(-1);
      if (last && Math.abs(r.top - last.top) < 4) { const left = Math.min(last.left, r.left), right = Math.max(last.right, r.right); rects[rects.length - 1] = { top: Math.min(last.top, r.top), bottom: Math.max(last.bottom, r.bottom), height: Math.max(last.bottom, r.bottom) - Math.min(last.top, r.top), left, right, width: right - left }; }
      else rects.push(r);
    }
    return rects.length ? rects : [...el.getClientRects()];
  }
  function placeDots() {
    cancelAnimationFrame(placeRaf);
    placeRaf = requestAnimationFrame(() => {
      if (!dotsOn || !state.chapter) return;
      clearDots();
      const byId = visibleByChunk(), perP = new Map();
      state.chapter.chunks.forEach((chunk, ci) => {
        const list = byId.get(chunk.id), el = reader.chunkElements?.[ci], p = el?.parentElement;
        if (!list || !p) return;
        const pRect = p.getBoundingClientRect(), group = perP.get(p) || { p, pRect, items: [] };
        perP.set(p, group);
        for (const note of list) {
          const rects = quoteRects(el, note.quote);
          if (!rects.length) continue;
          const first = rects[0], center = first.top - pRect.top + first.height / 2;
          for (const r of rects) {
            const mark = $el("button", "ai-mark"); mark.type = "button"; mark.tabIndex = -1; mark.dataset.ci = String(ci); mark.dataset.type = note.type;
            mark.setAttribute("aria-label", "ИИ-заметка: " + note.hook);
            mark.style.left = (r.left - pRect.left) + "px"; mark.style.top = (r.bottom - pRect.top - 3) + "px"; mark.style.width = r.width + "px";
            p.append(mark);
          }
          group.items.push({ ci, list, note, center });
        }
      });
      for (const { p, pRect, items } of perP.values()) {
        const clusters = [];
        for (const item of items.sort((x, y) => x.center - y.center)) {
          const last = clusters.at(-1);
          if (last && item.center - last.center < 24) last.items.push(item); else clusters.push({ center: item.center, items: [item] });
        }
        let prevTop = -Infinity; const maxTop = Math.max(0, pRect.height - DOT_SIZE);
        for (const cluster of clusters) {
          let top = Math.min(maxTop, Math.max(0, cluster.center - DOT_SIZE / 2));
          if (top - prevTop < 24) top = Math.min(maxTop, prevTop + 24);
          prevTop = top;
          const lead = cluster.items[0], own = cluster.items.map(it => it.note);
          const dot = $el("button", "ai-margin-dot");
          dot.type = "button"; dot.dataset.ci = String(lead.ci); dot.dataset.type = own[0].type;
          if (own.length > 1) dot.dataset.count = String(Math.min(own.length, 9));
          dot.setAttribute("aria-label", "ИИ-заметка: " + own[0].hook);
          dot.addEventListener("click", event => { event.stopPropagation(); event.preventDefault(); openNotes(lead.ci, own); });
          dot.style.top = top + "px";
          p.append(dot);
        }
      }
    });
  }
  window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(placeDots, 120); });
  document.addEventListener("ear:chapterchange", stopDotObserver);
  document.addEventListener("ear:bookchange", stopDotObserver);

  /* ---- карточки ---- */
  const dialog = $el("dialog", "bottom-sheet ai-note-dialog");
  dialog.id = "dialog-ai-note";
  dialog.setAttribute("aria-label", "ИИ-разбор");
  document.body.append(dialog);
  dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
  const session = { startMs: NaN, wasPlaying: false, pausedByMe: false, allowResume: false, expectedPause: 0, bookId: "", src: "" };
  const el = app.audio?.el;
  const onAudioPause = () => { if (session.expectedPause > 0) { session.expectedPause--; return; } session.allowResume = false; };
  const stopResume = () => { session.allowResume = false; };
  if (el) for (const [ev, fn] of [["pause", onAudioPause], ["play", stopResume], ["seeking", stopResume], ["emptied", stopResume]]) el.addEventListener(ev, fn);
  app.audio?.addEventListener?.("sleepchange", stopResume);
  document.addEventListener("ear:chapterchange", stopResume);
  document.addEventListener("ear:bookchange", stopResume);

  const practiceStops = [];
  const stopPractice = () => { while (practiceStops.length) { try { practiceStops.pop()(); } catch {} } };
  async function runPractice(note, sentence) {
    if (!hasAnyKey(keys)) throw new AiError("Добавьте API-ключ в настройках ИИ.", 0);
    if (!online()) throw new AiError("Нет сети.", 0);
    const p = buildPracticePrompts({ level: store.options.level, explainLang: store.options.explainLang, template: note.pattern?.template, quote: note.quote, sentence });
    const scope = beginScope("practice");
    try {
      const res = await manualRun({ system: p.system, user: p.user, validate: parsePracticeReview, signal: scope.signal, profile: "deep", maxOutputTokens: 4096 });
      if (!scope.alive()) throw Object.assign(new Error("Проверка отменена."), { name: "AbortError" });
      return res.result;
    } finally { if (scopes.get("practice") === scope) scopes.delete("practice"); }
  }
  const practiceOpts = { onPractice: runPractice, onDispose: fn => practiceStops.push(fn) };
  function ignorePattern(note) {
    store.update(cur => ({ ignoredPatterns: [...cur.ignoredPatterns.filter(t => t !== note.pattern_tag), note.pattern_tag] }))
      .then(() => { renderDots(); refreshSettings(); }).catch(e => app.notify(e.message));
    dialog.close();
  }
  function openNotes(ci, list) {  /* v3.2.3: пауза на время заметки; при закрытии — повтор фразы с начала */
    const chunk = state.chapter.chunks[ci];
    const head = $el("div", "sheet-heading");
    const close = $el("button", undefined, "Закрыть"); close.type = "button";
    close.addEventListener("click", () => dialog.close());
    head.append($el("h2", undefined, "ИИ-репетитор"), close);
    const body = $el("div", "ai-note-body");
    const ctx = { bookId: state.bookId, chapterId: state.chapter.chapter_id, chunk };
    stopPractice();
    for (const n of list) body.append(renderNote(app, n, ctx, { onIgnore: ignorePattern, ...practiceOpts }));
    dialog.replaceChildren(head, body);
    session.wasPlaying = Boolean(app.audio?.playing);
    session.pausedByMe = false; session.allowResume = true;
    session.bookId = state.bookId; session.src = el?.getAttribute("src") || "";
    session.startMs = Number.isFinite(chunk?.start_ms) ? chunk.start_ms : NaN;
    if (session.wasPlaying) {
      session.pausedByMe = true; session.expectedPause++; app.audio.pause();
    }
    dialog.showModal();
    body.scrollTop = 0;
  }
  dialog.addEventListener("close", () => {
    stopPractice(); endScope("note"); endScope("practice");
    const s = { ...session };
    session.allowResume = false;
    if (!s.wasPlaying || !s.pausedByMe || !s.allowResume) return;
    if (s.bookId !== state.bookId || s.src !== (el?.getAttribute("src") || "")) return;
    queueMicrotask(() => {
      if (dialog.open || app.audio.playing || document.getElementById("bottom-sheet-word")?.open) return;
      if (Number.isFinite(s.startMs)) { try { app.audio.seekMs(s.startMs, { manual: false }); } catch { /* позиция не критична */ } }
      app.audio.play().catch(e => app.notify("Нажмите Play для продолжения: " + e.message));
    });
  });

  /* ---- анализ блоков ---- */
  async function loadChapterCache() {
    const chapter = reader.chapter, book = reader.book;
    if (!chapter || !book) return;
    state.notes = new Map(); state.chapter = chapter; state.bookId = book.book_id; state.cachedIdx = new Set();
    state.chapterModel = ""; state.chapterLite = false;
    state.blocks = buildChapterBlocks(chapter.chunks);
    state.revision = chapterRevision(chapter); state.chunkIds = new Set(chapter.chunks.map(c => c.id));
    const gen = ++state.generation, revision = state.revision, chunkIds = state.chunkIds;
    try {
      const rows = await cache.chapterBlocks(state.bookId, chapter.chapter_id, store.options.level);
      if (gen !== state.generation) return;
      const models = new Map();
      for (const r of rows) {
        if (!isFreshBlock(r, revision, chunkIds)) continue;
        if (Number.isInteger(r.block_index)) state.cachedIdx.add(r.block_index);
        if (r.model) { models.set(r.model, (models.get(r.model) || 0) + 1); if (/lite/i.test(r.model)) state.chapterLite = true; }
        for (const n of r.notes) { const a = state.notes.get(n.chunk_id) || []; a.push(n); state.notes.set(n.chunk_id, a); }
      }
      state.chapterModel = [...models.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
    } catch { /* кэш недоступен */ }
    renderDots(); refreshSettings(); ensureRecap(); paintStatus(); schedule(400);
  }
  function addNotes(notes) {
    for (const n of notes) { const a = state.notes.get(n.chunk_id) || []; if (!a.some(x => x.pattern_tag === n.pattern_tag && x.quote === n.quote)) a.push(n); state.notes.set(n.chunk_id, a); }
  }
  async function analyseBlock(block, gen, signal) {
    const chapter = state.chapter, bookId = state.bookId, level = store.options.level, lang = store.options.explainLang;
    const revision = state.revision, chunkIds = state.chunkIds, chapterId = chapter.chapter_id;
    /* v1.9: токен сессии — поздний ответ после смены книги/главы/текста, выключения ИИ или режима ничего не рисует. */
    const alive = () => gen === state.generation && state.bookId === bookId && state.chapter?.chapter_id === chapterId && state.revision === revision && !isAsleep();
    const key = blockKey(bookId, chapterId, block.index, level);
    if (isFreshBlock(await cache.getBlock(key), revision, chunkIds)) { if (alive()) state.cachedIdx.add(block.index); return { network: false }; }
    if (!alive()) return { network: false };
    const allowed = new Set(block.items.map(i => i.id));
    const out = await countedRun({
      system: buildSystemPrompt({ level, explainLang: lang, ignored: store.options.ignoredPatterns }),
      user: buildBlockUserPrompt(chapter.chunks, block), signal,
      validate: text => parseAiJson(text, { allowedIds: allowed, chunkTexts: new Map(block.items.map(i => [i.id, i.chunk.text])) })
    });
    if (!alive()) return { network: true };
    await cache.putBlock({ bookId, chapterId, blockIndex: block.index, level, notes: out.result, provider: out.provider, model: out.model, revision });
    if (!alive()) return { network: true };
    state.cachedIdx.add(block.index); state.lastBlockDone = block.index;
    addNotes(out.result); renderDots(); refreshSettings(); paintStatus();
    return { network: true };
  }
  function currentChunkIndex() {
    if (!state.chapter) return -1;
    if (mode() === "sync" && app.audio?.playing && reader.chunkIndex >= 0) return reader.chunkIndex;
    const top = scroll.getBoundingClientRect().top + 70, els = reader.chunkElements || [];
    for (let i = 0; i < els.length; i++) {
      const e = els[i]; if (!e) continue;
      const rects = e.getClientRects(), r = rects[rects.length - 1];
      if (r && r.bottom > top) return i;
    }
    return els.length - 1;
  }
  /* v2.9: буфер N…N+ahead или вся глава; «вся» идёт от текущего блока вперёд, затем добирает пропущенное позади. */
  async function pump({ force = false } = {}) {
    if (isAsleep() || !state.chapter) return;
    const ci = currentChunkIndex(); if (ci < 0) return;
    const n = blockIndexForChunk(state.blocks, ci), gen = state.generation;
    state.lastBlock = n;
    const ahead = store.options.prefetchAhead, keep = new Set(), wanted = [], indices = [];
    if (ahead === "all") {
      for (let idx = n; idx < state.blocks.length; idx++) indices.push(idx);
      for (let idx = 0; idx < n; idx++) indices.push(idx);
    } else {
      for (let idx = n; idx <= n + ahead; idx++) indices.push(idx);
    }
    for (const idx of indices) {
      const block = state.blocks[idx]; if (!block) continue;
      const key = blockKey(state.bookId, state.chapter.chapter_id, idx, store.options.level);
      keep.add(key);
      if (state.cachedIdx.has(idx)) continue;
      if (isFreshBlock(await cache.getBlock(key).catch(() => null), state.revision, state.chunkIds)) { state.cachedIdx.add(idx); continue; }
      wanted.push({ idx, block, key });
    }
    queue.retain(keep);
    for (const w of wanted) queue.enqueue(w.key, signal => analyseBlock(w.block, gen, signal), { index: w.idx });
    paintStatus();
  }
  let timer = 0;
  function schedule(ms = SCROLL_DEBOUNCE_MS) { clearTimeout(timer); timer = setTimeout(() => { pump().catch(() => {}); }, ms); }
  scroll.addEventListener("scroll", () => schedule(), { passive: true });
  let pollTimer = 0;
  const poll = () => { if (!document.hidden && !isAsleep() && mode() === "sync" && app.audio?.playing) schedule(300); };
  const startPoll = () => { if (!pollTimer && !document.hidden) pollTimer = setInterval(poll, 5000); };
  const stopPoll = () => { clearInterval(pollTimer); pollTimer = 0; };
  document.addEventListener("visibilitychange", () => { if (document.hidden) stopPoll(); else { startPoll(); poll(); } });
  startPoll();
  const resetQueue = () => { queue.abort(); state.generation++; state.revision = ""; };
  document.addEventListener("ear:chapterchange", () => { resetQueue(); loadChapterCache(); });
  document.addEventListener("ear:bookchange", () => { resetQueue(); state.chapter = null; state.notes = new Map(); state.cachedIdx = new Set(); state.blocks = []; clearDots(); paintStatus(); });
  document.addEventListener("ear:navigate", event => {
    if (event.detail?.view !== "reader") { queue.abort(); clearDots(); closePanel(); } else { renderDots(); schedule(600); }
    paintStatus();
  });
  document.addEventListener("ear:settingschange", () => { applyAll(); });
  window.addEventListener("online", () => schedule(500));
  window.addEventListener("offline", () => queue.abort());
  window.addEventListener("resize", placeDots);
  if (globalThis.ResizeObserver) new ResizeObserver(placeDots).observe(content);
  document.addEventListener("ear:wordtap", e => { state.lastWord = e.detail; });
  new MutationObserver(() => { if (!dialogHasNightChange()) return; applyAll(); }).observe(document.getElementById("night-peek") || document.body, { attributes: true, attributeFilter: ["hidden"] });
  let lastNight = nightPeek();
  function dialogHasNightChange() { const n = nightPeek(); const ch = n !== lastNight; lastNight = n; return ch; }

  function applyAll() {
    if (isAsleep()) queue.abort();
    ensureRecap();
    renderDots();
    if (!isAsleep()) schedule(600);
    syncQuick(); paintStatus();
  }
  store.subscribe(() => { applyAll(); refreshSettings(); });
  document.addEventListener("ear:settingschange", () => refreshSettings());

  /* chunks любой главы открытой книги для раскладки импортируемых заметок по блокам */
  async function resolveChunks(bookId, chapterId) {
    if (reader.book?.book_id !== bookId) return null;
    if (reader.chapter?.chapter_id === chapterId) return reader.chapter.chunks;
    const idx = (app.meta?.chapters || []).findIndex(c => c.chapter_id === chapterId);
    if (idx < 0) return null;
    try { return (await reader.loadChapter(idx))?.chunks || null; } catch { return null; }
  }

  /* ---- v1.8: живая кнопка ✦ и мини-панель ---- */
  const PROVIDER_NAMES = { gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter" };
  const runLabel = r => `${PROVIDER_NAMES[r?.provider] || r?.provider || "ИИ"} (${r?.model || "?"})`;
  function bufferNow() {
    return computeBufferStatus({ total: state.blocks.length, cached: state.cachedIdx, n: Math.max(0, state.lastBlock || 0), ahead: store.options.prefetchAhead });
  }
  function liveNow() {
    return describeLiveStatus({ enabled: store.options.enabled, nightHide: store.options.nightHide, nightPeek: nightPeek(), readingMode: mode(), view: app.view, hasKeys: hasAnyKey(keys), online: online(), paused: state.userPaused, pending: queue.jobs.length });
  }
  function paintStatus() {
    const btn = ui.btn; if (!btn) return;
    const live = liveNow(), buffer = bufferNow(), busy = Boolean(queue.current) || (queue.running && queue.jobs.length > 0);
    const v = buildStatusButtonView({ liveCode: live.code, buffer, busy });
    btn.dataset.aiState = v.state;
    const count = btn.querySelector(".ai-st-count"); if (count && count.textContent !== v.count) count.textContent = v.count;
    const label = `ИИ-репетитор: ${live.label}` + (v.count ? ` (${v.count})` : "");
    if (btn.getAttribute("aria-label") !== label) btn.setAttribute("aria-label", label);
    if (ui.panel && !ui.panel.hidden) paintPanel(live, buffer, busy);
  }
  function paintPanel(live, buffer, busy) {
    const p = ui.panel;
    p.toggle.textContent = state.userPaused ? "Запустить предзагрузку" : "Пауза предзагрузки";
    p.toggle.setAttribute("aria-pressed", String(state.userPaused));
    p.progress.textContent = `Готово в главе: ${buffer.doneInChapter} из ${buffer.total} блоков · буфер впереди: +${buffer.readyAhead}`;
    p.bar.style.width = (buffer.total ? Math.round(buffer.doneInChapter / buffer.total * 100) : 0) + "%";
    const ahead = store.options.prefetchAhead;
    p.now.textContent = `Сейчас ${live.label}.`;
    if (busy && queue.current) {
      const idx = queue.current.meta?.index, via = chain.current ? ` через ${runLabel(chain.current)}` : "";
      p.action.textContent = `Анализирую блок ${Number.isInteger(idx) ? idx + 1 : "…"}${via}…`; p.action.className = "ai-mp-line";
    } else if (chain.lastError && (!chain.lastOk || chain.lastError.at > chain.lastOk.at)) {
      const e = chain.lastError; p.action.textContent = `Последняя ошибка: ${runLabel(e)}: ${describeAiError(e.status, e.message, e.timeoutMs || chain.timeoutMs).short}`; p.action.className = "ai-mp-line ai-mp-err";
    } else if (chain.lastOk) {
      p.action.textContent = `Последний ответ: ${runLabel(chain.lastOk)}${Number.isFinite(chain.lastOk.ms) ? " · " + (chain.lastOk.ms / 1000).toFixed(1) + " с" : ""}`; p.action.className = "ai-mp-line";
    } else { p.action.textContent = "Запросов в этой сессии ещё не было."; p.action.className = "ai-mp-line"; }
    p.load.textContent = ahead === "all" ? "Прогрузить всю главу" : `Прогрузить сейчас (+${ahead} вперёд)`;
    const allNotes = [...state.notes.values()].flat();
    const shownNotes = filterNotes(allNotes, store.options.minPriority, store.options.ignoredPatterns).length;
    p.filterStat.textContent = `Показано в главе: ${shownNotes} из ${allNotes.length} заметок (в кэше)` + (allNotes.length > 0 && shownNotes === 0 ? ` · все заметки ниже порога ${store.options.minPriority}, сдвиньте фильтр влево` : "");
    p.chapterModel.textContent = state.chapterModel ? `Модель главы: ${state.chapterModel}${state.chapterLite ? " (можно улучшить)" : ""}` : "";
    p.chapterModel.hidden = !state.chapterModel;
    if (document.activeElement !== p.range) { p.range.value = String(Math.min(9, Math.max(5, store.options.minPriority))); p.rangeOut.textContent = p.range.value; }
  }
  let paintTimer = 0;
  function openPanel() {
    if (!ui.panel) return;
    ui.panel.hidden = false; ui.btn?.setAttribute("aria-expanded", "true");
    clearInterval(paintTimer); paintTimer = document.hidden ? 0 : setInterval(paintStatus, 1000);
    paintStatus(); pump().catch(() => {});
  }
  document.addEventListener("visibilitychange", () => {
    clearInterval(paintTimer); paintTimer = 0;
    if (!document.hidden && ui.panel && !ui.panel.hidden) { paintTimer = setInterval(paintStatus, 1000); paintStatus(); }
  });
  function closePanel() {
    if (!ui.panel || ui.panel.hidden) return;
    ui.panel.hidden = true; ui.btn?.setAttribute("aria-expanded", "false"); clearInterval(paintTimer);
  }
  async function reanalyseChapter() {
    if (reader.chapter && state.chapter?.chapter_id !== reader.chapter.chapter_id) await loadChapterCache();
    if (!state.chapter || !state.bookId) throw new Error("Сначала откройте главу.");
    if (state.cachedIdx.size > 0 && !globalThis.confirm("Удалить кэш блоков этой главы для текущего уровня и разобрать её заново?")) return { cancelled: true };
    const bookId = state.bookId, chapterId = state.chapter.chapter_id, level = store.options.level;
    const deleted = await cache.deleteChapterBlocks(bookId, chapterId, level);
    state.notes = new Map(); state.cachedIdx = new Set(); state.chapterModel = ""; state.chapterLite = false;
    renderDots(); paintStatus();
    await loadChapterCache();
    await pump({ force: true });
    app.notify(`Глава переразобрана: удалено блоков ${deleted}, запущен новый разбор.`);
    return { deleted };
  }
  const road = { ctl: null, running: false, progress: null, start: null, cancel: null };
  function roadProgress(text) { if (road.progress) road.progress.textContent = text; }
  function setRoadBusy(busy) {
    road.running = busy;
    if (road.start) road.start.disabled = busy;
    if (road.cancel) road.cancel.hidden = !busy;
  }
  function abortRoad(show = true) {
    if (road.ctl) { road.ctl.abort(); road.ctl = null; }
    if (road.running && show) roadProgress("Прогрузка отменена.");
    setRoadBusy(false);
  }
  async function preloadChapters(count = 3) {
    const n = count === 5 ? 5 : 3;
    if (road.running) throw new Error("Прогрузка уже идёт.");
    if (!await ensureConsent()) return { cancelled: true, blocks: 0, chapters: 0 };
    if (!online()) throw new Error("Нет сети для прогрузки глав.");
    const current = app.currentBook || reader.book;
    const bookId = current?.book_id || reader.book?.book_id;
    const catalog = Array.isArray(app.meta?.chapters) ? app.meta.chapters : [];
    const currentId = reader.chapter?.chapter_id;
    let idx = catalog.findIndex(c => c.chapter_id === currentId);
    if (idx < 0 && Number.isInteger(reader.chapter?.chapter_index)) idx = reader.chapter.chapter_index;
    if (!bookId || idx < 0) throw new Error("Не удалось определить текущую книгу и главу.");
    const planned = catalog.slice(idx + 1, idx + 1 + n).filter(c => c?.file);
    if (!planned.length) throw new Error("В этой книге нет следующих глав для прогрузки.");
    const metaUrl = app.currentBook?.meta_url || reader.book?.meta_url || current?.meta_url;
    if (!metaUrl) throw new Error("Не найден адрес метаданных книги.");
    const level = store.options.level, lang = store.options.explainLang;
    road.ctl = new AbortController();
    const signal = road.ctl.signal;
    setRoadBusy(true);
    let newBlocks = 0, cached = 0, chaptersWithNew = 0, lastNetwork = false;
    try {
      for (let ci = 0; ci < planned.length; ci++) {
        if (signal.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
        if (!online()) throw new Error("Сеть пропала: прогрузка остановлена.");
        const ch = planned[ci];
        if (lastNetwork) { await delay(QUEUE_GAP_MS, signal); lastNetwork = false; }
        roadProgress(`Глава ${ci + 1} из ${planned.length} · блок 0 из … (кэшировано: ${cached})`);
        const raw = await fetchJSON(resolvePath(ch.file, metaUrl));
        lastNetwork = true;
        if (signal.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
        const chapterData = raw?.chapter && Array.isArray(raw.chapter.chunks) ? raw.chapter : raw;
        if (!chapterData?.chunks?.length) continue;
        const chapterId = chapterData.chapter_id || ch.chapter_id;
        if (!chapterId) continue;
        const blocks = buildChapterBlocks(chapterData.chunks);
        const revision = chapterRevision(chapterData), chunkIds = new Set(chapterData.chunks.map(c => c.id));
        let chapterNew = 0;
        for (let bi = 0; bi < blocks.length; bi++) {
          if (signal.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
          if (!online()) throw new Error("Сеть пропала: прогрузка остановлена.");
          const block = blocks[bi], key = blockKey(bookId, chapterId, block.index, level);
          roadProgress(`Глава ${ci + 1} из ${planned.length} · блок ${bi + 1} из ${blocks.length} (кэшировано: ${cached})`);
          if (isFreshBlock(await cache.getBlock(key).catch(() => null), revision, chunkIds)) { cached++; continue; }
          if (lastNetwork) { await delay(QUEUE_GAP_MS, signal); lastNetwork = false; }
          const allowed = new Set(block.items.map(i => i.id));
          const out = await manualRun({
            system: buildSystemPrompt({ level, explainLang: lang, ignored: store.options.ignoredPatterns }),
            user: buildBlockUserPrompt(chapterData.chunks, block), signal, profile: "fast",
            validate: text => parseAiJson(text, { allowedIds: allowed, chunkTexts: new Map(block.items.map(i => [i.id, i.chunk.text])) })
          });
          lastNetwork = true;
          await cache.putBlock({ bookId, chapterId, blockIndex: block.index, level, notes: out.result, provider: out.provider, model: out.model, revision });
          newBlocks++; chapterNew++; cached++;
        }
        if (chapterNew > 0) chaptersWithNew++;
      }
      const result = { blocks: newBlocks, chapters: chaptersWithNew };
      roadProgress(`Готово для офлайна: прогружено ${newBlocks} новых блоков в ${chaptersWithNew} главах`);
      app.notify(`Готово для офлайна: прогружено ${newBlocks} новых блоков в ${chaptersWithNew} главах`);
      return result;
    } catch (error) {
      if (error?.name !== "AbortError") { app.notify("Прогрузка на дорогу: " + (error.message || error)); throw error; }
      return { cancelled: true, blocks: newBlocks, chapters: chaptersWithNew };
    } finally {
      road.ctl = null; setRoadBusy(false);
    }
  }
  window.addEventListener("pagehide", () => abortRoad(false));
  window.addEventListener("offline", () => abortRoad(false));
  document.addEventListener("ear:bookchange", () => abortRoad(false));
  function buildPanel() {
    const btn = document.getElementById("ai-status-open"), host = document.getElementById("app");
    if (!btn || !host || document.getElementById("ai-mini-panel")) return;
    ui.btn = btn;
    const panel = $el("section", undefined); panel.id = "ai-mini-panel"; panel.hidden = true; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "ИИ-репетитор · Глава");
    const head = $el("div", "ai-mp-head"), close = $el("button", "ai-mp-close", "Закрыть"); close.type = "button";
    head.append($el("h2", undefined, "ИИ-репетитор · Глава"), close);
    const now = $el("p", "ai-mp-line");
    const toggle = $el("button", "ai-mp-toggle"); toggle.type = "button";
    const progress = $el("p", "ai-mp-line"), bar = $el("div", "ai-mp-bar"), fill = $el("i"); bar.append(fill);
    const chapterModel = $el("p", "ai-mp-chapter-model"); chapterModel.hidden = true;
    const action = $el("p", "ai-mp-line");
    const load = $el("button", "ai-mp-load"); load.type = "button";
    const reanalyse = $el("button", "ai-mp-reanalyse", "↻ Переразобрать главу"); reanalyse.type = "button";
    const actions = $el("div", "ai-mp-actions"); actions.append(load, reanalyse);
    const range = $el("input"); range.type = "range"; range.min = "5"; range.max = "9"; range.step = "1";
    const rangeOut = $el("output"), rl = $el("label"); rl.append(document.createTextNode("Фильтр показа (из кэша): 5 подробнее — 9 главное "), rangeOut, range);
    const filterStat = $el("p", "ai-mp-filter-stat");
    const roadBox = $el("details", "ai-mp-road"), roadSum = $el("summary", undefined, "📦 Прогрузить главы на дорогу");
    const roadBody = $el("div", "ai-mp-road-body"), roadCount = $el("select", "ai-mp-road-count");
    for (const n of [3, 5]) { const op = $el("option", undefined, `+${n} главы`); op.value = String(n); roadCount.append(op); }
    const roadStart = $el("button", "ai-mp-road-start", "Начать прогрузку"); roadStart.type = "button";
    const roadCancel = $el("button", "ai-mp-road-cancel", "Отменить"); roadCancel.type = "button"; roadCancel.hidden = true;
    const roadActions = $el("div", "button-row"); roadActions.append(roadStart, roadCancel);
    const roadProgressEl = $el("p", "ai-mp-road-progress");
    roadBody.append(roadCount, roadActions, roadProgressEl); roadBox.append(roadSum, roadBody);
    road.progress = roadProgressEl; road.start = roadStart; road.cancel = roadCancel;
    const all = $el("button", "ai-mp-all", "Все настройки ИИ…"); all.type = "button";
    const usage = $el("p", "ai-mp-usage", `Сегодня запросов ИИ: ${readUsage().requests}`);
    const wait = $el("p", "ai-mp-line ai-mp-wait"); wait.hidden = true; wait.setAttribute("aria-live", "polite");
    const cancel = $el("button", "ai-mp-cancel", "Отменить"); cancel.type = "button"; cancel.hidden = true;
    cancel.addEventListener("click", () => cancelCurrent());
    panel.append(head, now, toggle, progress, bar, chapterModel, action, wait, cancel, actions, rl, filterStat, roadBox, usage, all);
    Object.assign(panel, { wait, cancel, usage, toggle, progress, bar: fill, now, action, load, range, rangeOut, filterStat, chapterModel, reanalyse });
    host.append(panel); ui.panel = panel;
    btn.addEventListener("click", () => { if (panel.hidden) openPanel(); else closePanel(); });
    close.addEventListener("click", closePanel);
    toggle.addEventListener("click", () => {
      if (!store.options.consentAccepted) { ensureConsent(); return; }
      state.userPaused = !state.userPaused;
      if (state.userPaused) queue.abort(); else { schedule(100); pump({ force: true }).catch(() => {}); }
      paintStatus();
    });
    load.addEventListener("click", () => {
      if (!store.options.consentAccepted) { ensureConsent(); return; }
      state.userPaused = false;
      const live = liveNow();
      if (live.code !== "active") { app.notify("Предзагрузка сейчас спит: " + live.label + "."); paintStatus(); return; }
      pump({ force: true }).catch(() => {}); paintStatus();
    });
    reanalyse.addEventListener("click", () => { reanalyseChapter().catch(e => app.notify("Переразбор: " + e.message)); });
    roadStart.addEventListener("click", () => { preloadChapters(Number(roadCount.value)).catch(() => {}); });
    roadCancel.addEventListener("click", () => abortRoad());
    range.addEventListener("input", () => { rangeOut.textContent = range.value; store.options.minPriority = Number(range.value); renderDots(); });
    range.addEventListener("change", () => store.update({ minPriority: Number(range.value) }));
    all.addEventListener("click", () => {
      closePanel(); document.dispatchEvent(new CustomEvent("ear:opensettings", { detail: { tab: "system", scroll: "settings-group-ai" } }));
    });
    document.addEventListener("pointerdown", e => { if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) closePanel(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") closePanel(); });
    paintStatus();
  }

  /* ---- настройки ---- */
  const refreshers = [];
  function refreshSettings() { for (const f of refreshers) f(); }
  function row(labelText, input) { const l = $el("label"); l.append(document.createTextNode(labelText), input); return l; }
  function check(labelText, getter, setter) {
    const l = $el("label", "check"), i = $el("input"); i.type = "checkbox";
    i.addEventListener("change", () => setter(i.checked));
    l.append(i, document.createTextNode(labelText)); refreshers.push(() => { i.checked = getter(); });
    return l;
  }
  function buildSettings() {
    const grid = document.getElementById("settings-grid");
    if (!grid || document.getElementById("settings-group-ai")) return;
    const g = $el("details", "settings-group"); g.id = "settings-group-ai";
    const sum = $el("summary"); sum.append($el("span", undefined, "✦ "), document.createTextNode("ИИ-репетитор"));
    const body = $el("div", "settings-body ai-settings");
    const o = () => store.options;
    body.append(
      check("Включить ИИ-репетитора", () => o().enabled, v => store.update({ enabled: v })),
      check("Ночное чтение (скрыть маркеры)", () => o().nightHide, v => store.update({ nightHide: v }))
    );
    const level = $el("select"); for (const l of LEVELS) { const op = $el("option", undefined, LEVEL_LABELS[l] || l); op.value = l; level.append(op); }
    level.addEventListener("change", () => store.update({ level: level.value }).then(() => loadChapterCache()));
    refreshers.push(() => { level.value = o().level; });
    body.append(row("Уровень английского", level));
    const range = $el("input"); range.type = "range"; range.min = "5"; range.max = "9"; range.step = "1";
    const out = $el("output");
    range.addEventListener("input", () => { out.textContent = range.value; store.options.minPriority = Number(range.value); renderDots(); });
    range.addEventListener("change", () => store.update({ minPriority: Number(range.value) }));
    refreshers.push(() => { range.value = String(Math.min(9, Math.max(5, o().minPriority))); out.textContent = range.value; });
    const rl = row("Фильтр показа (из кэша): 5 подробнее — 9 главное ", range); rl.append(out); body.append(rl);
    const lang = $el("select");
    for (const [v, t] of [["ru", "Русский (упрощение и каркасы — EN)"], ["en", "Только английский (C1–C2)"]]) { const op = $el("option", undefined, t); op.value = v; lang.append(op); }
    lang.addEventListener("change", () => store.update({ explainLang: lang.value }));
    refreshers.push(() => { lang.value = o().explainLang; });
    body.append(row("Язык объяснений", lang));
    const think = $el("select"); think.id = "ai-gemini-thinking";
    for (const [v, t] of [["fast", "Быстро — без рассуждений (budget 0)"], ["balanced", "Сбалансированно — budget 512 (по умолчанию)"], ["deep", "Глубоко — budget 2048 для IELTS и разбора фразы"], ["auto", "Авто — решает модель"]]) { const op = $el("option", undefined, t); op.value = v; think.append(op); }
    think.addEventListener("change", () => store.update({ geminiThinking: think.value }));
    refreshers.push(() => { think.value = o().geminiThinking; });
    body.append(row("Рассуждения Gemini", think), $el("p", "muted small", "Если модель не принимает бюджет рассуждений (HTTP 400), приложение само повторит запрос без него и запомнит это до перезапуска."));
    const ahead = $el("select"); ahead.id = "ai-prefetch-ahead";
    for (const n of PREFETCH_AHEAD_VALUES) {
      const op = $el("option", undefined, n === "all" ? "Вся глава" : `+${n} ${n === 1 ? "блок" : "блока"}${n === 2 ? " (по умолчанию)" : ""}`);
      op.value = String(n); ahead.append(op);
    }
    ahead.addEventListener("change", () => store.update({ prefetchAhead: ahead.value === "all" ? "all" : Number(ahead.value) }).then(() => schedule(200)));
    refreshers.push(() => { ahead.value = String(o().prefetchAhead); });
    body.append(row("Запас предзагрузки вперёд: +1 / +2 / +3 / +5 / вся глава", ahead));
    const keyFields = {};
    for (const [prop, label] of [["geminiKey", "Google Gemini API Key"], ["groqKey", "Groq API Key"], ["openrouterKey", "OpenRouter API Key (опционально)"]]) {
      const wrap = $el("div", "ai-key-row"), input = $el("textarea", "ai-key-input ai-key-masked");
      input.rows = 2; input.autocomplete = "off"; input.spellcheck = false; input.setAttribute("autocapitalize", "off"); input.setAttribute("autocorrect", "off");
      const eye = $el("button", "ai-eye", "Показать"); eye.type = "button";
      eye.addEventListener("click", () => { const hidden = input.classList.toggle("ai-key-masked"); eye.textContent = hidden ? "Показать" : "Скрыть"; });
      const count = $el("p", "muted small ai-key-count"), hint = $el("p", "muted small", "Можно несколько: по одному на строку или через запятую");
      const updateCount = () => { count.textContent = "Ключей: " + parseKeyList(input.value).length; };
      input.addEventListener("input", updateCount);
      input.addEventListener("change", () => { keys = saveKeys({ ...keys, [prop]: input.value }); applyAll(); updateCount(); if (hasAnyKey(keys) && store.options.consentState === "unset") ensureConsent(); });
      keyFields[prop] = input; refreshers.push(() => { input.value = keys[prop] || ""; updateCount(); });
      const l = $el("label"); l.append(document.createTextNode(label), input); wrap.append(l, eye); body.append(wrap, count, hint);
    }
    body.append($el("p", "muted small", "Ключи хранятся только на этом устройстве и не входят в бэкап."));
    const consentLine = $el("p", "muted small ai-consent-status"), consentBtn = $el("button", "ai-consent-toggle"); consentBtn.type = "button";
    refreshers.push(() => {
      const st = o().consentState;
      consentLine.textContent = "Согласие на отправку текста в ИИ: " + ({ accepted: "дано", declined: "отклонено", unset: "не задано" })[st];
      consentBtn.textContent = st === "accepted" ? "Отозвать согласие" : "Включить согласие…";
    });
    consentBtn.addEventListener("click", () => {
      if (o().consentState === "accepted") { queue.abort(); store.update({ consentState: "declined" }).catch(e => app.notify(e.message)); }
      else ensureConsent();
    });
    body.append(consentLine, consentBtn);
    const models = $el("details", "ai-models"); models.append($el("summary", undefined, "Модели и порядок резерва"));
    const mInputs = {}, mSelects = {}, accountModels = { gemini: [], groq: [] };
    const SLOT_PROVIDER = { geminiDeep: "gemini", geminiMain: "gemini", geminiLite: "gemini", groqMain: "groq", openrouterMain: "openrouter" };
    const fillSelect = k => {
      const sel = mSelects[k], current = (mInputs[k].value || "").trim();
      const ids = mergeModelOptions(MODEL_PRESETS[k].map(p => p.id), accountModels[SLOT_PROVIDER[k]] || []);
      const options = ids.map(id => {
        const preset = MODEL_PRESETS[k].find(p => p.id === id);
        const op = $el("option", undefined, preset?.note ? `${id} — ${preset.note}` : id); op.value = id; return op;
      });
      const custom = $el("option", undefined, CUSTOM_MODEL_LABEL); custom.value = CUSTOM_MODEL_VALUE;
      sel.replaceChildren(...options, custom);
      sel.value = ids.includes(current) ? current : CUSTOM_MODEL_VALUE;
    };
    const saveModel = (k, value) => store.update(cur => ({ models: { ...cur.models, [k]: value || DEFAULT_MODELS[k] } }));
    for (const [k, t] of [["geminiDeep", "0. Gemini Deep — сложные задачи и IELTS"], ["geminiMain", "1. Gemini (основная)"], ["groqMain", "2. Groq"], ["openrouterMain", "3. OpenRouter"], ["geminiLite", "4. Gemini Lite (в последнюю очередь)"]]) {
      const i = $el("input", "ai-model-input"); i.type = "text"; i.spellcheck = false; i.placeholder = "ID модели"; mInputs[k] = i;
      i.setAttribute("autocapitalize", "off"); i.setAttribute("autocorrect", "off");
      const sel = $el("select", "ai-model-select"); sel.id = "ai-model-select-" + k; sel.setAttribute("aria-label", t + ": выбрать модель"); mSelects[k] = sel;
      i.id = "ai-model-input-" + k;
      sel.addEventListener("change", () => {
        if (sel.value === CUSTOM_MODEL_VALUE) { i.focus(); i.select?.(); return; }
        i.value = sel.value; saveModel(k, sel.value);
      });
      i.addEventListener("change", () => { i.value = i.value.trim(); saveModel(k, i.value); fillSelect(k); });
      const wrap = $el("div", "ai-model-row"); wrap.dataset.slot = k;
      wrap.append($el("span", "ai-model-label", t), sel, i);
      models.append(wrap);
      fillSelect(k);
    }
    refreshers.push(() => { for (const k in mInputs) { mInputs[k].value = o().models[k]; fillSelect(k); } });
    const modelStatus = $el("p", "muted small ai-model-status");
    const refreshModels = async () => {
      const pool = expandKeys(keys), parts = [];
      for (const [prov, name] of [["gemini", "Gemini"], ["groq", "Groq"]]) {
        if (!pool[prov].length) { parts.push(`${name}: нет ключа`); continue; }
        let lastErr = null, found = null;
        for (const key of pool[prov]) {
          try { found = await fetchProviderModels(prov, key, (...a) => fetch(...a)); break; } catch (e) { lastErr = e; }
        }
        if (found) { accountModels[prov] = found; parts.push(`${name}: ${found.length} моделей`); }
        else parts.push(`${name}: ${describeAiError(lastErr?.status, lastErr?.message, chain.timeoutMs).short}`);
      }
      for (const k in mSelects) fillSelect(k);
      return parts.join(" · ");
    };
    const refreshBtn = $el("button", "ai-refresh-models", "Обновить модели из API"); refreshBtn.type = "button";
    refreshBtn.addEventListener("click", async () => {
      refreshBtn.disabled = true; modelStatus.textContent = "Запрашиваю список моделей…";
      try { modelStatus.textContent = await refreshModels(); } catch (e) { modelStatus.textContent = "Не удалось обновить: " + e.message; }
      refreshBtn.disabled = false;
    });
    const reset = $el("button", undefined, "Сбросить модели по умолчанию"); reset.type = "button";
    reset.addEventListener("click", () => store.update({ models: { ...DEFAULT_MODELS } }));
    models.append(refreshBtn, modelStatus, reset); body.append(models);
    const diag = $el("details", "ai-diag"); diag.append($el("summary", undefined, "Проверка ключей и диагностика"));
    const test = $el("button", undefined, "Проверить ключи и модели"); test.type = "button";
    const result = $el("ul", "ai-check-list");
    const copyBtn = $el("button", "ai-copy-report", "Копировать отчёт"); copyBtn.type = "button"; copyBtn.hidden = true;
    let lastReport = "";
    copyBtn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(lastReport); }
      catch {
        const ta = $el("textarea"); ta.value = lastReport; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
        document.body.append(ta); ta.select(); try { document.execCommand("copy"); } catch { /* буфер недоступен */ } ta.remove();
      }
      app.notify("Отчёт скопирован");
    });
    test.addEventListener("click", async () => {
      test.disabled = true; copyBtn.hidden = true; diag.open = true; result.replaceChildren($el("li", undefined, "Проверка…"));
      const names = { gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter" }, pool = expandKeys(keys), items = [], report = [];
      const plan = [];
      for (const p of ["gemini", "groq", "openrouter"]) pool[p].forEach((key, i) => plan.push({ id: p, provider: p, model: o().models[p + "Main"], key, label: `${names[p]} #${i + 1}` }));
      if (pool.gemini[0] && o().models.geminiDeep && o().models.geminiDeep !== o().models.geminiMain) plan.unshift({ id: "geminiDeep", provider: "gemini", model: o().models.geminiDeep, key: pool.gemini[0], label: "Gemini Deep" });
      if (pool.gemini[0]) plan.push({ id: "geminiLite", provider: "gemini", model: o().models.geminiLite, key: pool.gemini[0], label: "Gemini Lite" });
      if (!plan.length) items.push($el("li", "bad", "Нет ключей"));
      for (const link of plan) {
        const r = await checkLink(link, chain, (...a) => fetch(...a));
        const li = $el("li", r.ok ? "ok" : "bad", `${link.label} · ${link.model}: ${r.label}`);
        if (r.raw) li.append($el("div", "ai-diag-raw", "Ответ API: " + r.raw));
        if (r.hint) li.append($el("div", "muted small", r.hint));
        if (link.id === "geminiDeep" && !r.ok && (r.status === 404 || r.status === 403)) li.append($el("div", "muted small", "Модель Gemini Deep пока не открыта на этом аккаунте: каскад автоматически использует Gemini Main (gemini-4-hydrogen), пауза Deep — 6 часов."));
        if (r.suggestions?.length) li.append($el("div", "muted small", "Доступные flash-модели: " + r.suggestions.join(", ")));
        report.push({ label: link.label, model: link.model, ok: r.ok, text: r.label, raw: r.raw, hint: r.hint, suggestions: r.suggestions });
        items.push(li); result.replaceChildren(...items);
      }
      try { modelStatus.textContent = await refreshModels(); } catch { /* список моделей необязателен */ }
      result.replaceChildren(...items);
      if (report.length) { lastReport = buildDiagnosticReport(report, { timeoutMs: PING_TIMEOUT_GEMINI_MS }); copyBtn.hidden = false; }
      test.disabled = false;
    });
    const cdStatus = $el("p", "muted small ai-cooldown-status"), cdReset = $el("button", "ai-cooldown-reset", "Сбросить паузы ключей"); cdReset.type = "button";
    const paintCd = () => {
      const t = Date.now(), act = [...chain.cooldown].filter(([, until]) => until > t);
      cdStatus.textContent = act.length ? act.map(([k, until]) => `${k.split(":")[0]}: ${({ daily: "дневная квота", minute: "минутный лимит", auth: "ключ не принят" })[chain.cooldownKinds.get(k)] || "пауза"}, ещё ${Math.ceil((until - t) / 60000)} мин`).join(" · ") : "Паузы ключей: нет";
    };
    cdReset.addEventListener("click", () => { chain.resetCooldowns(); paintCd(); app.notify("Паузы ключей сброшены"); });
    diag.addEventListener("toggle", paintCd); paintCd();
    diag.append(test, result, copyBtn, cdStatus, cdReset); body.append(diag);
    const help = $el("div", "ai-help"); help.append($el("p", "muted small", AI_ACTIVATION_HELP.enable), $el("p", "muted small", AI_ACTIVATION_HELP.activate));
    body.insertBefore(help, body.firstChild);
    const live = $el("details", "ai-live"); live.id = "ai-live-diag"; live.append($el("summary", undefined, "Диагностика работы репетитора"));
    const liveStatus = $el("p", "ai-stat ai-live-status"), liveOk = $el("p", "ai-stat ai-live-ok"), liveErr = $el("p", "ai-stat ai-live-err");
    const liveOut = $el("div", "ai-live-result"); liveOut.setAttribute("aria-live", "polite");
    let cachedBlocks = 0;
    const paintLive = () => {
      const st = describeLiveStatus({ enabled: o().enabled, nightHide: o().nightHide, nightPeek: nightPeek(), readingMode: mode(), view: app.view, hasKeys: hasAnyKey(keys), online: online(), cachedBlocks, pending: queue.jobs.length });
      liveStatus.textContent = "Статус: " + st.line; liveStatus.dataset.state = st.code;
      const last = describeLastRun(chain);
      liveOk.textContent = "Последний успех: " + last.ok; liveErr.textContent = "Последняя ошибка: " + last.error;
    };
    refreshers.push(() => { cache.stats().then(s => { cachedBlocks = s.blocks || 0; paintLive(); }).catch(paintLive); });
    live.addEventListener("toggle", () => { if (live.open) refreshSettings(); });
    const liveTest = $el("button", "ai-live-test", "Тест разбора на фрагменте"); liveTest.type = "button";
    liveTest.addEventListener("click", async () => {
      liveTest.disabled = true; liveOut.replaceChildren($el("p", "muted small", "Отправляю фрагмент через каскад…"));
      const t0 = Date.now(), chunk = DIAG_SAMPLE_CHUNK, block = { index: 0, items: [{ ci: 0, id: chunk.id, chunk }] };
      try {
        if (!hasAnyKey(keys)) throw new AiError("Нет API-ключей", 0);
        if (!online()) throw new AiError("Нет сети", 0);
        const res = await manualRun({ system: buildSystemPrompt({ level: o().level, explainLang: o().explainLang, ignored: [] }), user: buildBlockUserPrompt([chunk], block), validate: text => parseAiJson(text, { allowedIds: new Set([chunk.id]), chunkTexts: new Map([[chunk.id, chunk.text]]) }) });
        const sec = ((Date.now() - t0) / 1000).toFixed(1), first = res.result[0];
        const items = [$el("p", "ok", `OK · ${sec} с · ${res.provider} · ${res.model} · заметок: ${res.result.length}`)];
        if (first) { const q = $el("p", "muted small", `«${first.quote}» — ${first.hook}`); q.lang = "ru"; items.push(q); }
        else items.push($el("p", "muted small", "Модель ответила корректным JSON без заметок — разбор работает."));
        liveOut.replaceChildren(...items);
      } catch (error) {
        const info = describeAiError(error?.status, error?.message, error?.timeoutMs || chain.timeoutMs);
        liveOut.replaceChildren($el("p", "bad", `Ошибка · ${((Date.now() - t0) / 1000).toFixed(1)} с · ${info.short}`), $el("p", "muted small", info.hint || String(error?.message || "")));
      }
      paintLive(); liveTest.disabled = false;
    });
    live.append(liveStatus, liveOk, liveErr, liveTest, liveOut); body.append(live);
    const ignoredLine = $el("p", "ai-stat"), reIgn = $el("button", undefined, "Сбросить скрытые темы"); reIgn.type = "button";
    reIgn.addEventListener("click", () => store.update({ ignoredPatterns: [] }).then(() => renderDots()));
    refreshers.push(() => { ignoredLine.textContent = `Я это знаю: ${o().ignoredPatterns.length} тем`; });
    const cacheLine = $el("p", "ai-stat");
    refreshers.push(() => { cache.stats().then(s => { cacheLine.textContent = `Сохранено блоков: ${s.blocks}` + (s.recaps ? ` · пересказов: ${s.recaps}` : ""); }).catch(() => {}); });
    const exp = $el("button", undefined, "Экспорт ИИ-заметок (.json)"); exp.type = "button";
    exp.addEventListener("click", async () => {
      try {
        const data = await cache.exportData();
        const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
        const a = $el("a"); a.href = URL.createObjectURL(blob); a.download = `ear_ai_notes_${new Date().toISOString().slice(0, 10)}.json`;
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      } catch (e) { app.notify("Экспорт не удался: " + e.message); }
    });
    const file = $el("input"); file.type = "file"; file.accept = ".json,application/json"; file.multiple = true; file.hidden = true;
    const imp = $el("button", undefined, "Импорт ИИ-заметок (.json)"); imp.type = "button";
    imp.addEventListener("click", () => file.click());
    file.addEventListener("change", async () => {
      const files = [...(file.files || [])]; file.value = ""; if (!files.length) return;
      const sum = { blocks: 0, phrases: 0, recaps: 0, skipped: 0, missing: 0 };
      try {
        for (const f of files) {
          if (f.size > MAX_IMPORT_BYTES) { app.notify(`Файл ${f.name} больше 25 МБ.`); continue; }
          const r = await cache.importNotes(JSON.parse(await f.text()), { resolveChunks, defaultLevel: store.options.level });
          for (const k of ["blocks", "phrases", "recaps", "skipped"]) sum[k] += r[k] || 0;
          sum.missing += r.missingChapters?.length || 0;
        }
        app.notify(`Импортировано блоков: ${sum.blocks}, фраз: ${sum.phrases}, пересказов: ${sum.recaps}` + (sum.skipped ? `, пропущено: ${sum.skipped}` : "") + (sum.missing ? `; глав без текста: ${sum.missing} (откройте нужную книгу)` : ""));
        await loadChapterCache();
      } catch (e) { app.notify("Импорт не удался: " + e.message); }
    });
    const clr = $el("button", undefined, "Очистить кэш ИИ"); clr.type = "button";
    clr.addEventListener("click", async () => {
      if (!globalThis.confirm("Удалить все сохранённые ИИ-заметки на этом устройстве?")) return;
      await cache.clear(); state.notes = new Map(); renderDots(); refreshSettings(); app.notify("Кэш ИИ очищен.");
    });
    const rowBtns = $el("div", "button-row"); rowBtns.append(exp, imp, clr, file);
    body.append(ignoredLine, reIgn, cacheLine, rowBtns);
    g.append(sum, body); grid.append(g);
    refreshSettings();
  }

  /* ---- быстрый переключатель в «Ещё» ---- */
  let quick = null;
  function syncQuick() { if (quick) quick.querySelector("input").checked = store.options.enabled; }
  function buildQuick() {
    const grid = document.getElementById("more-grid");
    if (!grid || (quick && grid.contains(quick))) return;
    quick = $el("label", "check ai-quick");
    const i = $el("input"); i.type = "checkbox"; i.checked = store.options.enabled;
    i.addEventListener("change", () => store.update({ enabled: i.checked }));
    quick.append(i, document.createTextNode("✦ ИИ-пометки на полях"));
    grid.append(quick);
  }
  const more = document.getElementById("bottom-sheet-more");
  if (more) new MutationObserver(() => { if (more.open) { buildQuick(); syncQuick(); } }).observe(more, { attributes: true, attributeFilter: ["open"] });

  /* ---- выход в актив: микро-пересказ в конце главы ---- */
  const recap = { box: null, chapterId: "" };
  const recapAllowed = () => store.options.enabled && !store.options.nightHide && mode() !== "listen" && Boolean(state.chapter);
  function recapInPlace() {
    const box = recap.box; if (!box || box.parentElement !== content) return false;
    const ritual = content.querySelector(".learning-ritual");
    return ritual ? box.previousElementSibling === ritual : content.lastElementChild === box;
  }
  function placeRecap() {
    const box = recap.box; if (!box || recapInPlace()) return;
    const ritual = content.querySelector(".learning-ritual");
    if (ritual) ritual.after(box); else content.append(box);
  }
  function lastChunkOf(chapter) { return [...chapter.chunks].reverse().find(c => c.type !== "chapter_header") || null; }
  function ensureRecap() {
    if (!recapAllowed()) { recap.box?._stopDictation?.(); recap.box?.remove(); recap.box = null; return; }
    if (recap.box && recap.chapterId === state.chapter.chapter_id && recap.box.isConnected) { placeRecap(); return; }
    recap.box?._stopDictation?.();
    recap.box?.remove();
    recap.chapterId = state.chapter.chapter_id;
    recap.box = buildRecapBox(state.chapter, state.bookId);
    placeRecap();
  }
  if (globalThis.MutationObserver) new MutationObserver(() => { if (recap.box && !recapInPlace()) placeRecap(); }).observe(content, { childList: true });

  function buildRecapBox(chapter, bookId) {
    const box = $el("section", "ai-recap-box"); box.dataset.chapterId = chapter.chapter_id;
    const head = $el("div", "ai-recap-head");
    head.append($el("span", "ai-recap-title", "✦ Выход в актив: 2–3 предложения по главе"));
    const start = $el("button", "ai-recap-start", "Начать практику"); start.type = "button";
    head.append(start);
    const body = $el("div", "ai-recap-body"); body.hidden = true;
    box.append(head, body);
    let rec = null, busy = false, opened = false;
    const level = () => store.options.level, lang = () => store.options.explainLang;
    const key = () => recapKey(bookId, chapter.chapter_id, level());
    const status = $el("p", "ai-recap-status muted small");
    const alive = () => box.isConnected && recap.box === box;

    function renderReview(holder, review) {
      const out = [];
      if (review.praise.length) {
        const b = $el("section", "ai-block ai-praise"); b.append($el("h4", undefined, "Что получилось"));
        const ul = $el("ul"); for (const p of review.praise) ul.append($el("li", undefined, p)); b.append(ul); out.push(b);
      }
      const nv = $el("section", "ai-block ai-native"); const np = $el("p", undefined, review.native_version); np.lang = "en";
      nv.append($el("h4", undefined, "Как сказал бы носитель"), np); out.push(nv);
      if (review.fixes.length) {
        const b = $el("section", "ai-block ai-fixes"); b.append($el("h4", undefined, "Точечные правки"));
        for (const f of review.fixes) {
          const item = $el("div", "ai-fix");
          const line = $el("p"); line.lang = "en";
          line.append($el("span", "ai-fix-old", f.original), document.createTextNode(" → "), $el("span", "ai-fix-new", f.better));
          item.append(line); if (f.reason) item.append($el("p", "muted small", f.reason)); b.append(item);
        }
        out.push(b);
      }
      if (review.useful_pattern) {
        const b = $el("section", "ai-block ai-pattern"), up = review.useful_pattern;
        const tpl = $el("p", "ai-template", up.template); tpl.lang = "en"; b.append($el("h4", undefined, "Полезный каркас"), tpl);
        const ul = $el("ul", "ai-examples"); for (const ex of up.examples_en.slice(0, 2)) { const li = $el("li", undefined, ex); li.lang = "en"; ul.append(li); }
        b.append(ul);
        const add = $el("button", "ai-add-ielts", "+ В колоду IELTS"); add.type = "button";
        add.addEventListener("click", async () => {
          if (!app.dictionary?.saveCard) return app.notify("Словарь недоступен.");
          add.disabled = true;
          try { await app.dictionary.saveCard(buildRecapIeltsCard(up, { bookId, chapterId: chapter.chapter_id, lastChunk: lastChunkOf(chapter), nativeVersion: review.native_version })); add.textContent = "✓ В колоде IELTS"; }
          catch (e) { add.disabled = false; app.notify("Не удалось сохранить: " + e.message); }
        });
        b.append(add); out.push(b);
      }
      holder.replaceChildren(...out);
    }

    function renderTask() {
      const q = $el("p", "ai-recap-q", rec.task.question); q.lang = "en";
      const chips = $el("div", "ai-recap-chips"); chips.append($el("span", "muted small", "Опорные слова: "));
      for (const w of rec.task.target_words) { const c = $el("span", "ai-chip", w); c.lang = "en"; chips.append(c); }
      const ta = $el("textarea", "ai-recap-input"); ta.rows = 4; ta.maxLength = 800; ta.lang = "en"; ta.spellcheck = true;
      ta.placeholder = "Write 2–3 sentences in English…"; ta.value = rec.answer || "";
      const counter = $el("span", "ai-recap-count muted small");
      const upd = () => { counter.textContent = "Слов: " + countWords(ta.value); };
      ta.addEventListener("input", upd); upd();
      const result = $el("div", "ai-recap-result");
      const check = $el("button", "ai-recap-check", "Проверить ответ"); check.type = "button";
      const retry = $el("button", "ai-recap-retry", "Повторить"); retry.type = "button"; retry.hidden = true;
      const mic = $el("button", "ai-mic", "🎤 Надиктовать (EN)"); mic.type = "button";
      const dict = attachDictation(mic, ta, { status, lang: "en-US", continuous: true });
      box._stopDictation?.(); box._stopDictation = dict.stop;
      const row = $el("div", "button-row"); row.append(mic, check, retry, counter);
      status.textContent = ""; 
      body.replaceChildren(q, chips, ta, row, status, result);
      if (rec.review) renderReview(result, rec.review);
      const run = async () => {
        if (busy) return;
        const answer = ta.value.trim();
        if (countWords(answer) < 3) { status.textContent = "Напишите хотя бы 2–3 коротких предложения (минимум 3 слова)."; return; }
        if (!hasAnyKey(keys)) { status.textContent = "Добавьте API-ключ в настройках ИИ."; return; }
        if (!online()) { status.textContent = "Нет сети."; retry.hidden = false; return; }
        busy = true; check.disabled = retry.disabled = true; retry.hidden = true; status.textContent = "Проверяю…";
        try {
          const p = buildRecapReviewPrompts({ level: level(), explainLang: lang(), digest: buildChapterDigest(chapter.chunks), question: rec.task.question, targets: rec.task.target_words, answer });
          const res = await manualRun({ system: p.system, user: p.user, validate: text => parseRecapReview(text, answer), profile: "deep", maxOutputTokens: 4096 });
          rec = await cache.putRecap({ ...rec, answer, review: res.result, explain_lang: lang() });
          if (alive()) { status.textContent = ""; renderReview(result, rec.review); }
        } catch (e) { if (alive()) { status.textContent = "Не удалось проверить: " + (e.message || e); retry.hidden = false; } }
        finally { busy = false; check.disabled = retry.disabled = false; }
      };
      check.addEventListener("click", run); retry.addEventListener("click", run);
    }

    async function begin() {
      if (busy) return;
      opened = !opened || !rec;
      if (!opened) { body.hidden = true; start.textContent = "Начать практику"; return; }
      body.hidden = false; start.textContent = "Свернуть";
      if (!rec) {
        try { rec = (await cache.getRecap(key())) || null; } catch { rec = null; }
        if (rec && !sanitizeRecapTask(rec.task)) rec = null;
      }
      if (!rec) {
        if (!hasAnyKey(keys)) { body.replaceChildren($el("p", "muted", "Для задания нужен API-ключ (настройки → ИИ-репетитор).")); return; }
        if (!online()) { body.replaceChildren($el("p", "muted", "Нет сети: задание ещё не сохранено в кэше.")); return; }
        busy = true; start.disabled = true; body.replaceChildren($el("p", "muted", "Готовлю вопрос…"));
        try {
          const cards = Array.isArray(app.srs?.cards) ? app.srs.cards : [];
          const notes = [...state.notes.values()].flat();
          const targets = pickRecapTargets({ cards, notes, bookId, chapterId: chapter.chapter_id });
          const p = buildRecapTaskPrompts({ level: level(), digest: buildChapterDigest(chapter.chunks), targets });
          const res = await manualRun({ system: p.system, user: p.user, validate: parseRecapTask });
          rec = await cache.putRecap({ key: key(), book_id: bookId, chapter_id: chapter.chapter_id, level: level(), task: res.result, answer: "", explain_lang: lang(), created_at: Date.now() });
        } catch (e) {
          if (alive()) { const retry = $el("button", undefined, "Получить задание"); retry.type = "button"; retry.addEventListener("click", () => { opened = false; begin(); });
            body.replaceChildren($el("p", "muted", "Не удалось получить задание: " + (e.message || e)), retry); }
          opened = false; return;
        } finally { busy = false; start.disabled = false; }
      }
      if (alive()) renderTask();
    }
    start.addEventListener("click", () => { begin(); });
    return box;
  }

  /* ---- запасной разбор в карточке слова ---- */
  const wordSheet = document.getElementById("bottom-sheet-word");
  const PROVIDER_LABEL = { gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter" };
  async function analysePhrase(box, payload, owner = "word", opts = {}) {
    const speed = opts.speed === "fast" ? "fast" : "quality";
    const out = $el("div", "ai-phrase-out"); box.replaceChildren(out);
    const scope = beginScope(owner), live = () => scope.alive() && out.isConnected;
    const chapter = payload.chapter || reader.chapter, book = reader.book;
    const ci = chapter?.chunks.findIndex(c => c.id === payload.chunk.id) ?? -1;
    if (ci < 0) { out.textContent = "Фраза не найдена в текущей главе."; return; }
    const o = store.options, bookId = payload.bookId || book?.book_id, chunk = chapter.chunks[ci];
    if (!bookId) { out.textContent = "Книга не определена."; return; }
    const wordText = String(payload.wordText || "").trim();
    const cacheChunkId = phraseCacheChunkId(chunk.id, wordText);
    const key = phraseKey(bookId, chapter.chapter_id, cacheChunkId, o.level, o.explainLang);
    const t0 = Date.now(), statusEl = $el("p", "ai-phrase-status muted small"), liveBox = $el("div", "ai-phrase-live");
    const statusText = () => { const c = chain.current, name = PROVIDER_LABEL[c?.provider] || (speed === "fast" ? "Быстрый слот" : "ИИ"); return `${name} · ${Math.floor((Date.now() - t0) / 1000)} с…`; };
    statusEl.textContent = statusText(); statusEl.setAttribute("role", "status"); liveBox.append(statusEl);
    if (speed !== "fast" && hasAnyKey(keys)) {
      const faster = $el("button", "ai-phrase-faster", "⚡ Быстрее"); faster.type = "button";
      faster.addEventListener("click", () => { if (live()) analysePhrase(box, payload, owner, { speed: "fast" }); });
      liveBox.append(faster);
    }
    out.replaceChildren(liveBox);
    const tick = setInterval(() => { if (!live() || !statusEl.isConnected) { clearInterval(tick); return; } statusEl.textContent = statusText(); }, 1000);
    try {
      let rec = await cache.getPhrase(key), note = rec?.note;
      if (!live()) return;
      if (!note) {
        if (!online()) throw new Error("Нет сети, а в кэше разбора ещё нет.");
        const res = await manualRun({
          system: buildSystemPrompt({ level: o.level, explainLang: o.explainLang, ignored: [], mode: "phrase" }),
          user: buildPhraseUserPrompt(chapter.chunks, ci, wordText), signal: scope.signal, profile: speed === "fast" ? "fast" : "deep", order: speedLinkOrder(speed), maxOutputTokens: 6144,
          validate: text => {
            const n = parseAiJson(text, { allowedIds: new Set([chunk.id]), max: 1 });
            if (!n.length) throw new AiParseError("Пустой разбор");
            const note0 = n[0];
            /* Цитата, которой нет в тексте фрагмента, — возможная галлюцинация: отбрасываем её, а не подменяем. */
            if (note0.quote && !quoteInChunk(note0.quote, chunk.text)) note0.quote = "";
            return note0;
          }
        });
        if (!live()) return;
        note = res.result;
        await cache.putPhrase({ bookId, chapterId: chapter.chapter_id, chunkId: cacheChunkId, level: o.level, explainLang: o.explainLang, note });
      }
      if (!live()) return;
      out.replaceChildren(renderNote(app, note, { bookId, chapterId: chapter.chapter_id, chunk }, practiceOpts));
    } catch (e) { if (live()) out.textContent = e?.name === "AbortError" ? "Запрос отменён." : "Не удалось разобрать: " + e.message; }
    finally { clearInterval(tick); if (scopes.get(owner) === scope && !scope.alive()) scopes.delete(owner); }
  }
  /* ---- Connected Speech + 0.80× ---- */
  const slow = createSlowPlayback({
    audio: app.audio,
    dictionary: { cancelSpeech: () => app.dictionary?.cancelSpeech?.(), speak: (...a) => app.dictionary?.speak?.(...a) },
    hasAudio: async () => {
      if (!app.audio?.loaded || !state.bookId) return false;
      try { return (await app.storage.audioStatus(state.bookId)) !== "none"; } catch { return true; }
    }
  });
  window.addEventListener("pagehide", () => slow.stop());
  const CS_LABELS = { linking: "Слияние", elision: "Выпадение звука", assimilation: "Ассимиляция", weak_form: "Редукция слабой формы" };
  /* v3.3: «🎧 Из книги» (отрезок голосом диктора, офлайн) и «🎙 Вариант ИИ» (BYOK TTS, кэш). */
  const AI_VOICES = ["Kore", "Puck", "Charon", "Aoede", "Fenrir", "Zephyr"], ttsMem = new Map(); let ttsVoiceIdx = 0, ttsAudio = null;
  const ttsCacheReq = (voice, text) => "https://ear.local/tts/" + voice + "/" + encodeURIComponent(text.slice(0, 200));
  async function ttsCache() { try { return globalThis.caches ? await caches.open("ear-dict-ext-v7b-1") : null; } catch { return null; } }
  async function fetchAiVoice(text, voice, signal) {
    const e = expandKeys(keys), gem = e.gemini[0], groq = e.groq[0];
    if (!gem && !groq) throw new Error("Добавьте ключ Gemini или Groq в настройках ИИ.");
    if (!online()) throw new Error("Нет сети: вариант ИИ можно получить только онлайн.");
    if (gem) {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent", { method: "POST", signal,
        headers: { "Content-Type": "application/json", "x-goog-api-key": gem },
        body: JSON.stringify({ contents: [{ parts: [{ text: "Say naturally, like a native British speaker, at a natural pace: " + text }] }], generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } } }) });
      if (!r.ok) throw new Error("Gemini TTS: HTTP " + r.status);
      const j = await r.json(), part = j?.candidates?.[0]?.content?.parts?.find(p => p.inlineData?.data), b64 = part?.inlineData?.data;
      if (!b64) throw new Error("Gemini TTS не вернул аудио.");
      const bin = atob(b64), pcm = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) pcm[i] = bin.charCodeAt(i);
      const rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType || "")?.[1]) || 24000;
      return new Blob([pcm16ToWav(pcm, rate)], { type: "audio/wav" });
    }
    const r = await fetch("https://api.groq.com/openai/v1/audio/speech", { method: "POST", signal, headers: { "Content-Type": "application/json", Authorization: "Bearer " + groq },
      body: JSON.stringify({ model: "playai-tts", input: text, voice: "Arista-PlayAI", response_format: "wav" }) });
    if (!r.ok) throw new Error("Groq TTS: HTTP " + r.status);
    return await r.blob();
  }
  async function playAiVoice(text, btn, again) {
    const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 200); if (!clean) return;
    if (ttsAudio) { try { ttsAudio.pause(); } catch {} ttsAudio = null; }
    slow.stop(); try { app.audio?.pause?.(); } catch {}
    const voice = AI_VOICES[(again ? ++ttsVoiceIdx : ttsVoiceIdx) % AI_VOICES.length], key = voice + "|" + clean, label = btn.textContent;
    btn.disabled = true; btn.textContent = "🎙 Генерирую…";
    try {
      let blob = ttsMem.get(key);
      if (!blob) {
        const c = await ttsCache(), req = ttsCacheReq(voice, clean), hit = c ? await c.match(req) : null;
        if (hit) blob = await hit.blob();
        else { blob = await fetchAiVoice(clean, voice, undefined); try { await c?.put(req, new Response(blob, { headers: { "Content-Type": blob.type || "audio/wav" } })); } catch {} }
        ttsMem.set(key, blob); if (ttsMem.size > 20) ttsMem.delete(ttsMem.keys().next().value);
      }
      const url = URL.createObjectURL(blob), a = new Audio(url); ttsAudio = a;
      a.addEventListener("ended", () => { URL.revokeObjectURL(url); if (ttsAudio === a) ttsAudio = null; }, { once: true });
      await a.play();
    } catch (e) { app.notify("Вариант ИИ недоступен: " + String(e?.message || e).slice(0, 90)); }
    finally { btn.disabled = false; btn.textContent = label; }
  }
  function csAudioRow(phrase, slice, chunk) {
    const row = $el("div", "ai-cs-audio"), book = $el("button", "ai-cs-sub ai-cs-book", "🎧 Из книги"), slowBtn = $el("button", "ai-cs-sub ai-cs-slow", "0.80×"), ai = $el("button", "ai-cs-sub ai-cs-ai", "🎙 Вариант ИИ");
    for (const b of [book, slowBtn, ai]) b.type = "button";
    slowBtn.setAttribute("aria-pressed", "false"); slowBtn.title = "Медленнее: 0.80×";
    slowBtn.addEventListener("click", () => { const on = slowBtn.getAttribute("aria-pressed") !== "true"; slowBtn.setAttribute("aria-pressed", String(on)); });
    book.addEventListener("click", async () => {
      if (slow.active) { slow.stop(); book.textContent = "🎧 Из книги"; return; }
      if (ttsAudio) { try { ttsAudio.pause(); } catch {} ttsAudio = null; }
      const rate = slowBtn.getAttribute("aria-pressed") === "true" ? SLOW_RATE : 1;
      const src = slice ? { start_ms: slice.startMs, end_ms: slice.endMs, text: phrase } : chunk;
      book.textContent = "⏹ Стоп";
      try { await slow.start(src, { rate, tailMs: 0, ttsText: phrase }); }
      catch (e) { app.notify("Не удалось воспроизвести: " + e.message); }
      const poll = setInterval(() => { if (!slow.active || !book.isConnected) { clearInterval(poll); book.textContent = "🎧 Из книги"; } }, 200);
    });
    let n = 0; ai.addEventListener("click", () => playAiVoice(phrase, ai, n++ > 0));
    row.append(book, slowBtn, ai); return row;
  }
  function renderConnected(holder, cs, chunk) {
    const text = $el("p", "ai-cs-text", cs.connected_text); text.lang = "en";
    const ul = $el("ul", "ai-cs-items");
    let stress = null;
    if (cs.stress_words?.length) { stress = $el("p", "ai-cs-stress"); stress.lang = "en"; stress.append($el("span", "ai-cs-stress-label", "Ударные слова: "), document.createTextNode(cs.stress_words.join(" · "))); }
    for (const it of cs.items) {
      const li = $el("li", "ai-cs-item"); li.dataset.type = it.type;
      const frag = $el("strong", "ai-cs-frag", it.fragment); frag.lang = "en";
      li.append($el("span", "ai-cs-badge", CS_LABELS[it.type]), document.createTextNode(" "), frag);
      if (it.ipa) { li.append(document.createTextNode(" ")); const ipa = $el("span", "ai-cs-ipa", it.ipa); ipa.lang = "en"; li.append(ipa); }
      li.append($el("div", "ai-cs-note", it.note)); ul.append(li);
    }
    const mkAudio = (phrase, slice) => csAudioRow(phrase, slice, chunk);
    ul.querySelectorAll(".ai-cs-item").forEach((li, n) => {
      const fragText = String(cs.items[n]?.fragment || "").replace(/[…/|]+/g, " ");
      li.append(mkAudio(fragText, findPhraseAudioSlice(fragText, chunk.words, chunk)));
    });
    const whole = csAudioRow(chunk.text, { startMs: chunk.start_ms, endMs: chunk.end_ms }, chunk);
    holder.replaceChildren(...[text, stress, ul, whole].filter(Boolean));
  }
  async function analyseConnected(holder, payload) {
    const out = $el("div", "ai-phrase-out"); holder.replaceChildren(out);
    const scope = beginScope("word"), live = () => scope.alive() && out.isConnected;
    const chapter = reader.chapter, book = reader.book;
    const chunk = chapter?.chunks.find(c => c.id === payload.chunk.id);
    if (!chunk) { out.textContent = "Фраза не найдена в текущей главе."; return; }
    const bookId = book.book_id, lang = store.options.explainLang;
    out.textContent = "Разбираю произношение…";
    try {
      const rec = await cache.getCs(csKey(bookId, chapter.chapter_id, chunk.id, lang));
      let cs = rec?.cs;
      if (!live()) return;
      if (!cs) {
        if (!online()) throw new Error("Нет сети, а в кэше разбора ещё нет.");
        const res = await manualRun({ system: buildConnectedSystemPrompt({ explainLang: lang }), user: buildConnectedUserPrompt(chunk), validate: parseConnectedJson, signal: scope.signal });
        if (!live()) return;
        cs = res.result;
        await cache.putCs({ bookId, chapterId: chapter.chapter_id, chunkId: chunk.id, explainLang: lang, cs });
      }
      if (live()) renderConnected(out, cs, chunk);
    } catch (e) { if (live()) out.textContent = e?.name === "AbortError" ? "Запрос отменён." : "Не удалось разобрать: " + e.message; }
  }
  function wordInsideMark(el) {
    try {
      const p = el?.closest?.("p"); if (!p) return false; const w = el.getBoundingClientRect(), cx = (w.left + w.right) / 2;
      for (const m of p.querySelectorAll(".ai-mark")) { const r = m.getBoundingClientRect(); if (cx >= r.left - 1 && cx <= r.right + 1 && Math.abs(r.top - w.bottom) <= Math.max(10, w.height * 0.6)) return true; }
    } catch { /* геометрия недоступна */ }
    return false;
  }
  function decorateWordSheet() {
    if (!wordSheet?.open || wordSheet.querySelector(".ai-phrase-box")) return;
    const payload = state.lastWord;
    if (!payload?.chunk || !store.options.enabled || !wordSheet.querySelector(".dictionary-card")) return;
    const box = $el("div", "ai-phrase-box"), actions = $el("div", "ai-phrase-actions"), result = $el("div", "ai-phrase-result");
    box.append(actions, result); wordSheet.append(box);
    try {
      const ci = state.chapter?.chunks?.findIndex(c => c.id === payload.chunk.id) ?? -1, list = visibleByChunk().get(payload.chunk.id);
      if (ci >= 0 && list?.length && wordInsideMark(payload.targetEl)) {
        const link = $el("button", "ai-note-link", "✦ Заметка ИИ по этой фразе →"); link.type = "button";
        link.addEventListener("click", () => { wordSheet.close(); openNotes(ci, list); });
        box.prepend(link);
      }
    } catch { /* ссылка необязательна */ }
    const addCs = () => {
      if (actions.querySelector(".ai-cs-btn")) return;
      const b = $el("button", "ai-phrase-btn ai-cs-btn", "🎧 Беглая речь (Connected Speech)"); b.type = "button";
      b.addEventListener("click", () => analyseConnected(result, payload)); actions.append(b);
    };
    if (hasAnyKey(keys)) {
      const row = $el("div", "ai-speed-row");
      const fast = $el("button", "ai-phrase-btn ai-speed-btn", "⚡ Быстро"), deep = $el("button", "ai-phrase-btn ai-speed-btn", "✦ Качественно");
      fast.type = deep.type = "button"; fast.title = "Groq / Flash-Lite — самый быстрый слот"; deep.title = "Основной / глубокий слот (Gemini)";
      fast.addEventListener("click", () => analysePhrase(result, payload, "word", { speed: "fast" }));
      deep.addEventListener("click", () => analysePhrase(result, payload, "word", { speed: "quality" }));
      row.append(fast, deep); actions.append(row); addCs();
    } else if (reader.book && reader.chapter) {
      cache.getCs(csKey(reader.book.book_id, reader.chapter.chapter_id, payload.chunk.id, store.options.explainLang))
        .then(r => { if (r?.cs) addCs(); }).catch(() => {});
    }
  }
  if (wordSheet) {
    new MutationObserver(decorateWordSheet).observe(wordSheet, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
    wordSheet.addEventListener("close", () => { state.lastWord = null; slow.stop(); endScope("word"); });
  }

  document.addEventListener("ear:srschange", e => { if (e.detail?.action === "import") store.reload().then(() => { loadChapterCache(); }); });

  const api = {
    ready: store.ready, store, cache, chain, queue, get options() { return { ...store.options, models: { ...store.options.models } }; },
    setOptions: patch => store.update(patch), getKeys: () => keysView(keys),
    setKeys: next => { keys = saveKeys({ ...keys, ...next }); applyAll(); return keysView(keys); },
    isAsleep, refresh: () => { renderDots(); ensureRecap(); schedule(300); },
    reanalyseChapter, preloadChapters,
    importNotes: (obj, opts = {}) => cache.importNotes(obj, { resolveChunks, defaultLevel: store.options.level, ...opts }), slowPlayback: slow,
    hasKeys: () => hasAnyKey(keys), attachDictation,
    ieltsCache: { listDrills: () => cache.listDrills(), putDrills: items => cache.putDrills(items), deleteDrill: key => cache.deleteDrill(key), clearDrills: () => cache.clearDrills() },
    /* v2.4: публичный JSON-шлюз (каскад провайдеров, cooldown, счётчик, согласие, пауза фона). */
    async callJson({ system, user, timeoutMs, signal, maxTokens, profile = "deep", temperature, thinking } = {}) {
      if (!String(system || "").trim() || !String(user || "").trim()) throw new AiError("Пустой запрос к ИИ.", 0);
      if (!hasAnyKey(keys)) throw new AiError("Добавьте API-ключ в настройках ИИ.", 0);
      if (!online()) throw new AiError("Нет сети.", 0);
      const t0 = Date.now();
      const res = await manualRun({ system, user, signal, timeoutMs, maxOutputTokens: maxTokens, profile: profile === "fast" ? "fast" : "deep", temperature, thinking, validate: text => { try { return JSON.parse(extractJsonText(text)); } catch { throw new AiParseError("Ответ ИИ не JSON."); } } });
      return { data: res.result, provider: res.provider, model: res.model, ms: Date.now() - t0 };
    },
    /* v2.1: один короткий новый пример для тренажёра переноса (кэшируется в карточке вызывающим кодом). */
    async generateTransferExample({ lemma, meaning = "", pos = "", avoidContext = "" } = {}) {
      const word = String(lemma || "").trim().slice(0, 80);
      if (!word) throw new AiError("Нет слова для примера.", 0);
      if (!store.options.enabled) throw new AiError("ИИ-репетитор выключен.", 0);
      if (!hasAnyKey(keys)) throw new AiError("Добавьте API-ключ в настройках ИИ.", 0);
      if (!online()) throw new AiError("Нет сети.", 0);
      const res = await manualRun({
        system: ["You write one natural English example sentence for a language learner (level B2–C1).",
          "Use the target word EXACTLY in the given base form (or its regular inflection), in the given meaning. 10–20 words, no translation, no explanations.",
          "Make the context rich and disambiguating: a reader who does not see the target word must be able to infer which meaning is meant (critical for polysemous words and homonyms). Do not reuse the situation, nouns or wording of the AVOID sentence.",
          'Return ONLY a JSON object of the form {"sentence": "..."} — valid JSON, nothing else.'].join("\n"),
        user: `Target word: ${word}\nMeaning (Russian): ${String(meaning).slice(0, 120)}\nPart of speech: ${String(pos).slice(0, 20) || "any"}${avoidContext ? `\nAVOID (do not resemble): ${String(avoidContext).slice(0, 300)}` : ""}\n\nReturn JSON: {"sentence": "..."}`,
        profile: "fast", maxOutputTokens: 1024,
        validate: text => parseTransferJson(text, word)
      });
      return res.result;
    },
    /* v2.1: разбор конкретной фразы (очередь «С прогулки»). */
    async openPhrase({ bookId, chapterIndex, chunkId, chapter: givenChapter, chunk: givenChunk, readOnly = false } = {}) {
      let chapter, chunk;
      if (givenChapter && givenChunk) {
        /* v2.3: read-only разбор — без reader.loadChapter / openBook, позиция чтения не двигается. */
        chapter = givenChapter; chunk = givenChunk;
        if (!bookId) throw new AiError("Не указана книга для разбора фразы.", 0);
      } else {
        if (!reader.book || reader.book.book_id !== bookId) throw new AiError("Откройте эту книгу, чтобы разобрать фразу с ИИ.", 0);
        chapter = reader.chapter?.chapter_index === chapterIndex ? reader.chapter : await reader.loadChapter(chapterIndex);
        chunk = chapter?.chunks?.find(x => x.id === chunkId);
      }
      if (!chunk) throw new AiError("Фраза не найдена в главе.", 0);
      const head = $el("div", "sheet-heading"), close = $el("button", undefined, "Закрыть"); close.type = "button";
      close.addEventListener("click", () => dialog.close());
      head.append($el("h2", undefined, "ИИ-разбор фразы"), close);
      const body = $el("div", "ai-note-body"), box = $el("div");
      body.append($el("blockquote", "ai-quote", chunk.text), box);
      dialog.replaceChildren(head, body);
      session.wasPlaying = false; session.pausedByMe = false; session.allowResume = false;
      if (!dialog.open) dialog.showModal();
      await analysePhrase(box, { chunk, wordText: "", chapter, bookId, readOnly }, "note");
    },
    /* v1.4Б: короткое напоминание сцены перед текущей точкой (кэш phrases → каскад провайдеров). */
    async recapScene({ bookId, chapter, chunkIndex } = {}) {
      const chunks = chapter?.chunks, chunk = chunks?.[chunkIndex];
      if (!bookId || !chapter?.chapter_id || !chunk?.id) throw new Error("Нет данных о текущей сцене.");
      const lang = store.options.explainLang, key = sceneKey(bookId, chapter.chapter_id, chunk.id, lang);
      const hit = await cache.getScene(key).catch(() => null);
      if (hit?.scene?.summary) return { summary: hit.scene.summary, fromCache: true };
      if (!store.options.enabled) throw new Error("ИИ-репетитор выключен.");
      if (!hasAnyKey(keys)) throw new Error("Добавьте API-ключ в настройках ИИ.");
      if (!online()) throw new Error("Нет сети: напоминание ещё не сохранено в кэше.");
      const res = await manualRun({ system: buildSceneSystemPrompt({ explainLang: lang }), user: buildSceneUserPrompt(chunks, chunkIndex), validate: parseSceneJson });
      await cache.putScene({ bookId, chapterId: chapter.chapter_id, chunkId: chunk.id, explainLang: lang, scene: res.result });
      return { summary: res.result.summary, fromCache: false };
    }
  };
  app.aiTutor = api;
  store.ready.then(() => {
    if (resolveStartupConsent(store.options, hasAnyKey(keys)) === "accepted" && store.options.consentState !== "accepted") { store.update({ consentState: "accepted" }).catch(() => {}); app.notify("ИИ отправляет читаемые фрагменты в ваш API (Gemini / Groq / OpenRouter) по вашим ключам; книга целиком не загружается."); }
    buildSettings(); buildQuick(); buildPanel(); applyAll();
    if (reader.chapter) loadChapterCache();
    document.dispatchEvent(new CustomEvent("ear:aitutorready", { detail: api }));
  });
  return api;
}

function boot(app) { try { installAiTutor(app); } catch (error) { app?.notify?.("ИИ-репетитор: " + error.message); } }
if (globalThis.window?.earApp) boot(window.earApp);
else if (globalThis.document) document.addEventListener("ear:ready", e => boot(e.detail || window.earApp), { once: true });


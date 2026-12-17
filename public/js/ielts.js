// Release v2.4: IELTS Lab — Academic Collocation Cloze & Paraphrase Match.
// Весь DOM строится через createElement / textContent / createTextNode. Без innerHTML.

export const DRILL_TTL_MS = 45 * 24 * 3600 * 1000;
export const DRILL_TYPES = Object.freeze(["collocation_cloze", "paraphrase_match"]);
export const TRAP_LABELS = Object.freeze({ quantifier: "Подмена квантора", reverse_cause: "Обратная причина", not_given: "Not Given", false: "False" });
export const drillKey = (type, cardKey, senseId) => `drill:${type}:${cardKey}:${senseId || "main"}:v1`;

const norm = s => String(s ?? "").normalize("NFKC").toLocaleLowerCase("en").replace(/[’‘ʼ]/g, "'").replace(/\s+/g, " ").trim();
const wordsOf = s => norm(s).split(/[^\p{L}\p{N}']+/u).filter(Boolean);
const strOf = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isObj = v => v && typeof v === "object" && !Array.isArray(v);
const stripTo = s => norm(s).replace(/^to\s+(?=\S)/, "");
const blanks = stem => (String(stem).match(/_{3,}/g) || []).length;

export function shuffle(list, rng = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ---------------- отбор целевых слов ---------------- */
export function selectTargets(pool, type, limit = 8, { drills = [], now = Date.now(), ttl = DRILL_TTL_MS } = {}) {
  const fresh = new Set(drills.filter(d => d?.verified === true && d.type === type && now - (d.created_at || 0) < ttl).map(d => d.key));
  const entries = [];
  for (const c of Array.isArray(pool) ? pool : []) {
    if (!c || c.status === "known" || !c.key || !c.lemma) continue;
    const base = { cardKey: c.key, lemma: String(c.lemma), pos: strOf(c.pos, 20), en_def: strOf(c.en_def, 300) };
    const hint = strOf(c.en_example, 140);
    const variants = [{ senseId: "", meaning_ru: strOf(c.translation, 200) }];
    for (const s of Array.isArray(c.senses) ? c.senses.slice(0, 2) : []) if (s?.id && s.meaning_ru) variants.push({ senseId: String(s.id), meaning_ru: strOf(s.meaning_ru, 200) });
    for (const v of variants) {
      if (!v.meaning_ru && !base.en_def) continue;
      if (fresh.has(drillKey(type, c.key, v.senseId))) continue;
      const zipf = Number.isFinite(c.zipf) ? c.zipf : null;
      const bucket = zipf !== null && zipf >= 2.0 && zipf <= 4.6 ? 0 : (c.fsrs_state && c.fsrs_state !== "new") ? 1 : 2;
      const item = { ...base, senseId: v.senseId, meaning_ru: v.meaning_ru };
      if (hint) item.col_hint = hint;
      entries.push({ item, bucket, due: Number(c.due_at) || 0 });
    }
  }
  entries.sort((a, b) => a.bucket - b.bucket || a.due - b.due || a.item.cardKey.localeCompare(b.item.cardKey));
  return entries.slice(0, Math.max(0, limit)).map(e => e.item);
}

/* ---------------- слой 1: промпты ---------------- */
export function buildClozePrompt(items) {
  const system = [
    "You are an IELTS Academic Reading/Writing item writer. Return ONLY one JSON object: {\"items\": [...]}.",
    "For EACH target create ONE natural academic or journalistic sentence (B2–C1, 12–24 words) with EXACTLY ONE blank written as ____ . The answer word must NOT appear anywhere else in the sentence.",
    "Each item: {\"cardKey\",\"senseId\",\"stem\",\"answer\",\"collocation_anchor\",\"distractors\":[{\"word\",\"why_wrong_ru\"}],\"explanation_ru\",\"paraphrase_en\"}. Copy cardKey and senseId exactly from the target.",
    "EXACTLY 3 distractors: same part of speech and the SAME grammatical form as the answer (all infinitives, or all -ed participles, etc.), semantically close or collocational/register traps (e.g. mitigate / abolish / alleviate / diminish; conduct / make / do / perform).",
    "The collocation_anchor (a preposition, object noun or sentence logic) must make EXACTLY ONE of the four words correct. Distractors must clearly NOT fit. why_wrong_ru is a short Russian explanation.",
    "answer must be the target lemma or its natural inflected form required by the sentence. No personal data."
  ].join("\n");
  return { system, user: `TARGETS:\n${JSON.stringify(items)}\n\nReturn JSON: {"items": [ ... ]}` };
}
export function buildParaphrasePrompt(items) {
  const system = [
    "You are an IELTS Academic Reading item writer. Return ONLY one JSON object: {\"items\": [...]}.",
    "For EACH target write a short academic micro-passage (2–3 sentences, 35–65 words) that naturally contains the target word or collocation, and EXACTLY 3 options (ids A, B, C): ONE accurate paraphrase of a sentence from the passage and TWO classic IELTS traps (quantifier swap some/all/only; reversed cause; Not Given — not stated; False — contradiction).",
    "Each item: {\"cardKey\",\"senseId\",\"passage\",\"target_word\",\"proof_sentence\",\"options\":[{\"id\",\"text\",\"is_correct\",\"trap_type\",\"why_ru\"}]}. proof_sentence must be copied verbatim from the passage. Exactly one option has is_correct true; trap_type for wrong options is one of quantifier, reverse_cause, not_given, false (use \"\" for the correct one). why_ru is a short Russian explanation.",
    "Copy cardKey and senseId exactly from the target."
  ].join("\n");
  return { system, user: `TARGETS:\n${JSON.stringify(items)}\n\nReturn JSON: {"items": [ ... ]}` };
}

/* ---------------- слой 2: локальные валидаторы ---------------- */
const inflectionOk = (answer, card) => {
  const a = stripTo(answer), l = stripTo(card?.lemma || ""), s = stripTo(card?.surface || "");
  if (!a || !l) return false;
  if (a === l || a === s) return true;
  if (/\s/.test(l)) return a === l;
  const stem = l.length > 4 ? l.slice(0, l.length - 2) : l;
  return a.startsWith(stem) && a.length <= l.length + 4;
};
const wholeWordIn = (text, word) => {
  const w = norm(word); if (!w) return false;
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^\\p{L}\\p{N}])`, "iu");
  return re.test(norm(text));
};
export function validateClozeDrill(item, card = {}, meta = {}) {
  const fail = reason => ({ ok: false, reason });
  if (!isObj(item)) return fail("not_object");
  const stem = strOf(item.stem, 400), answer = strOf(item.answer, 80), anchor = strOf(item.collocation_anchor, 160);
  if (!stem || blanks(stem) !== 1) return fail("blank_count");
  const wc = wordsOf(stem.replace(/_{3,}/g, " ")).length;
  if (wc < 7 || wc > 40) return fail("stem_length");
  if (!answer || !inflectionOk(answer, card)) return fail("answer_mismatch");
  if (wholeWordIn(stem.replace(/_{3,}/g, " "), answer) || wholeWordIn(stem.replace(/_{3,}/g, " "), card.lemma || "")) return fail("answer_in_stem");
  if (!anchor) return fail("no_anchor");
  if (!Array.isArray(item.distractors) || item.distractors.length !== 3) return fail("distractor_count");
  const syn = new Set((Array.isArray(card.synonyms_en) ? card.synonyms_en : []).map(stripTo));
  const seen = new Set([stripTo(answer)]);
  const distractors = [];
  for (const d of item.distractors) {
    const word = strOf(d?.word, 80), why = strOf(d?.why_wrong_ru, 300), n = stripTo(word);
    if (!word || !why) return fail("distractor_incomplete");
    if (seen.has(n)) return fail("duplicate_option");
    if (syn.has(n)) return fail("distractor_is_synonym");
    seen.add(n); distractors.push({ word, why_wrong_ru: why });
  }
  const type = "collocation_cloze", cardKey = strOf(item.cardKey, 300) || card.key, senseId = strOf(item.senseId, 120);
  if (!cardKey || (card.key && cardKey !== card.key)) return fail("card_mismatch");
  return { ok: true, drill: { key: drillKey(type, cardKey, senseId), type, card_key: cardKey, sense_id: senseId, verified: false, created_at: meta.now ?? Date.now(), last_used_at: 0, provider: meta.provider || "", model: meta.model || "",
    payload: { stem, answer, collocation_anchor: anchor, distractors, explanation_ru: strOf(item.explanation_ru, 400), paraphrase_en: strOf(item.paraphrase_en, 240) } } };
}
export function validateParaphraseDrill(item, card = {}, meta = {}) {
  const fail = reason => ({ ok: false, reason });
  if (!isObj(item)) return fail("not_object");
  const passage = strOf(item.passage, 900), proof = strOf(item.proof_sentence, 400), target = strOf(item.target_word, 80);
  const wc = wordsOf(passage).length;
  if (wc < 25 || wc > 100) return fail("passage_length");
  if (!target) return fail("no_target");
  const pw = new Set(wordsOf(passage)), proofWords = wordsOf(proof);
  if (proofWords.length < 4) return fail("proof_short");
  const inText = norm(passage).includes(norm(proof)), overlap = proofWords.filter(w => pw.has(w)).length / proofWords.length;
  if (!inText && overlap < 0.75) return fail("proof_not_in_passage");
  if (!Array.isArray(item.options) || item.options.length !== 3) return fail("option_count");
  const ids = ["A", "B", "C"], seen = new Set(), options = [];
  let correct = 0;
  for (let i = 0; i < 3; i++) {
    const o = item.options[i];
    if (!isObj(o)) return fail("option_shape");
    const text = strOf(o.text, 300), why = strOf(o.why_ru, 300), n = norm(text);
    if (!text || !why) return fail("option_incomplete");
    if (typeof o.is_correct !== "boolean") return fail("is_correct_type");
    if (seen.has(n)) return fail("duplicate_option");
    seen.add(n);
    if (o.is_correct) correct++;
    options.push({ id: ids[i], text, is_correct: o.is_correct, trap_type: o.is_correct ? "" : (Object.keys(TRAP_LABELS).includes(strOf(o.trap_type, 30)) ? strOf(o.trap_type, 30) : "false"), why_ru: why });
  }
  if (correct !== 1) return fail("correct_count");
  const type = "paraphrase_match", cardKey = strOf(item.cardKey, 300) || card.key, senseId = strOf(item.senseId, 120);
  if (!cardKey || (card.key && cardKey !== card.key)) return fail("card_mismatch");
  return { ok: true, drill: { key: drillKey(type, cardKey, senseId), type, card_key: cardKey, sense_id: senseId, verified: false, created_at: meta.now ?? Date.now(), last_used_at: 0, provider: meta.provider || "", model: meta.model || "",
    payload: { passage, target_word: target, proof_sentence: proof, options } } };
}

/* ---------------- слой 3: батч-судья однозначности ---------------- */
const validIndices = (v, n) => (Array.isArray(v) ? [...new Set(v.filter(i => Number.isInteger(i) && i >= 0 && i < n))] : null);
async function judgeBatch(drills, callJson, { signal, rng = Math.random, build, correctOf, optionsOf, system }) {
  if (!drills.length) return { accepted: [], rejected: 0, judged: true, unverified: [] };
  const prepared = drills.map((d, id) => {
    const opts = shuffle(optionsOf(d), rng);
    return { id, drill: d, opts, correctIndex: opts.findIndex(o => o.correct) };
  });
  let res;
  try {
    res = await callJson({ system, user: JSON.stringify({ items: prepared.map(p => build(p)) }), signal, timeoutMs: 45000, maxTokens: 1500 });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    return { accepted: [], rejected: 0, judged: false, error, unverified: drills };
  }
  const list = Array.isArray(res?.data?.results) ? res.data.results : null;
  if (!list) return { accepted: [], rejected: 0, judged: false, error: new Error("Судья вернул неверный формат"), unverified: drills };
  const byId = new Map(list.filter(r => isObj(r)).map(r => [r.id, r]));
  const accepted = [];
  for (const p of prepared) {
    const valid = validIndices(byId.get(p.id)?.valid_indices, p.opts.length);
    if (valid && valid.length === 1 && valid[0] === p.correctIndex) accepted.push({ ...p.drill, verified: true, provider: res.provider || p.drill.provider, model: res.model || p.drill.model });
  }
  return { accepted, rejected: drills.length - accepted.length, judged: true, unverified: [] };
}
export function judgeClozeBatch(drills, callJson, opts = {}) {
  return judgeBatch(drills, callJson, { ...opts,
    system: "You are a strict English grammar and collocation judge. For each item, decide which of the options fit the blank grammatically AND naturally in meaning/collocation. Do not guess an intended answer: list ALL fitting options. Return ONLY JSON: {\"results\":[{\"id\":number,\"valid_indices\":[numbers]}]}.",
    optionsOf: d => [{ text: d.payload.answer, correct: true }, ...d.payload.distractors.map(x => ({ text: x.word, correct: false }))],
    build: p => ({ id: p.id, sentence: p.drill.payload.stem, options: p.opts.map(o => o.text) }) });
}
export function judgeParaphraseBatch(drills, callJson, opts = {}) {
  return judgeBatch(drills, callJson, { ...opts,
    system: "You are a strict IELTS Reading judge. For each item, decide which options are an ACCURATE paraphrase fully supported by the passage (True). Options with changed quantifiers, reversed causes, contradictions or facts not stated are NOT valid. List ALL valid options. Return ONLY JSON: {\"results\":[{\"id\":number,\"valid_indices\":[numbers]}]}.",
    optionsOf: d => d.payload.options.map(o => ({ text: o.text, correct: o.is_correct })),
    build: p => ({ id: p.id, passage: p.drill.payload.passage, options: p.opts.map(o => o.text) }) });
}

/* ---------------- офлайн-база (без ИИ) ---------------- */
export function buildOfflineClozes(pool, count = 8, rng = Math.random) {
  const cards = (Array.isArray(pool) ? pool : []).filter(c => c?.lemma && !/\s/.test(c.lemma));
  const out = [];
  for (const c of shuffle(cards, rng)) {
    if (out.length >= count) break;
    const text = [c.en_example, c.context].find(t => typeof t === "string" && wholeWordIn(t, c.lemma));
    if (!text) continue;
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${c.lemma.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?=$|[^\\p{L}\\p{N}])`, "iu");
    const stem = text.replace(re, (_, p) => p + "____");
    if (blanks(stem) !== 1) continue;
    const syn = new Set((c.synonyms_en || []).map(stripTo));
    const others = shuffle(cards.filter(o => o.key !== c.key && o.pos && o.pos === c.pos && stripTo(o.lemma) !== stripTo(c.lemma) && !syn.has(stripTo(o.lemma))), rng);
    const dis = []; const seen = new Set([stripTo(c.lemma)]);
    for (const o of others) { const n = stripTo(o.lemma); if (seen.has(n)) continue; seen.add(n); dis.push({ word: o.lemma, why_wrong_ru: "Не подходит по смыслу или сочетаемости в этом предложении." }); if (dis.length === 3) break; }
    if (dis.length < 3) continue;
    out.push({ key: drillKey("collocation_cloze", c.key, ""), type: "collocation_cloze", card_key: c.key, sense_id: "", verified: false, offline: true, created_at: Date.now(), last_used_at: 0,
      payload: { stem: stem.slice(0, 400), answer: c.lemma, collocation_anchor: "Контекст из вашей карточки", distractors: dis, explanation_ru: c.translation ? `Перевод: ${c.translation}` : "", paraphrase_en: c.en_def || "" } });
  }
  return out;
}

/* ---------------- пакетная подготовка ---------------- */
export function isFresh(d, now = Date.now()) { return d?.verified === true && now - (d.created_at || 0) < DRILL_TTL_MS; }
export async function prepareBatchWith({ pool, cache, callJson, type, count = 8, signal, onStatus = () => {}, now = Date.now(), rng = Math.random }) {
  const n = Math.min(8, Math.max(1, Math.floor(count)));
  const types = type === "mix" ? [["collocation_cloze", Math.ceil(n / 2)], ["paraphrase_match", Math.floor(n / 2) || 1]] : [[type, n]];
  const total = { requested: 0, generated: 0, valid: 0, verified: 0, rejected: 0, unjudged: 0, judged: true };
  for (const [t, c] of types) {
    const drills = await cache.listDrills();
    const targets = selectTargets(pool, t, c, { drills, now });
    if (!targets.length) continue;
    total.requested += targets.length;
    const byKey = new Map(pool.map(p => [p.key, p]));
    onStatus("Генерация пакета…");
    const p = t === "collocation_cloze" ? buildClozePrompt(targets) : buildParaphrasePrompt(targets);
    const res = await callJson({ system: p.system, user: p.user, signal, timeoutMs: 60000, maxTokens: 4500 });
    const raw = Array.isArray(res?.data?.items) ? res.data.items : Array.isArray(res?.data) ? res.data : [];
    total.generated += raw.length;
    const allowed = new Set(targets.map(x => `${x.cardKey}|${x.senseId}`));
    const valid = [];
    for (const item of raw) {
      if (!isObj(item) || !allowed.has(`${strOf(item.cardKey, 300)}|${strOf(item.senseId, 120)}`)) continue;
      const card = byKey.get(strOf(item.cardKey, 300)); if (!card) continue;
      const r = (t === "collocation_cloze" ? validateClozeDrill : validateParaphraseDrill)(item, card, { now, provider: res.provider, model: res.model });
      if (r.ok) valid.push(r.drill);
    }
    total.valid += valid.length;
    onStatus("Проверка однозначности…");
    const j = await (t === "collocation_cloze" ? judgeClozeBatch : judgeParaphraseBatch)(valid, callJson, { signal, rng });
    if (!j.judged) { total.judged = false; total.unjudged += j.unverified.length; }
    total.rejected += j.rejected;
    if (j.accepted.length) { await cache.putDrills(j.accepted); total.verified += j.accepted.length; }
  }
  return total;
}
export function describeBatch(r) {
  if (!r.requested) return "Новых слов для заданий пока нет: добавьте карточки или дождитесь окончания срока кэша.";
  if (!r.judged) return `Проверка однозначности недоступна (сбой ИИ): ${r.unjudged} из ${r.valid} заданий не сохранены как проверенные. Повторите позже.`;
  return `Готово: ${r.verified} из ${r.requested} прошли проверку однозначности.`;
}

/* ---------------- сессия (без записи в SRS без явной кнопки) ---------------- */
export class IeltsSession {
  constructor({ drills, cache = null, srs = null, rng = Math.random }) {
    this.items = drills; this.cache = cache; this.srs = srs; this.rng = rng;
    this.index = 0; this.results = []; this.choicesShown = false; this.alwaysChoices = false; this.answered = false; this.current = null;
    this.prepare();
  }
  get total() { return this.items.length; }
  get drill() { return this.items[this.index] || null; }
  get finished() { return this.index >= this.items.length; }
  prepare() {
    const d = this.drill; this.choicesShown = this.alwaysChoices && d?.type === "collocation_cloze"; this.answered = false; this.current = null;
    if (!d) return;
    if (d.type === "collocation_cloze") {
      const p = d.payload;
      this.options = shuffle([{ text: p.answer, correct: true }, ...p.distractors.map(x => ({ text: x.word, correct: false, why: x.why_wrong_ru }))], this.rng);
    } else this.options = shuffle(d.payload.options.map(o => ({ ...o, text: o.text, correct: o.is_correct })), this.rng);
  }
  showChoices() { this.choicesShown = true; }
  answerTyped(text) {
    const d = this.drill; if (!d || this.answered || d.type !== "collocation_cloze") return null;
    const a = stripTo(text), want = stripTo(d.payload.answer);
    const correct = a === want;
    const close = !correct && a.length >= 4 && want.length >= 4 && Math.abs(a.length - want.length) <= 1 && levenshtein(a, want) <= 1;
    this.answered = true; this.current = { key: d.key, cardKey: d.card_key, mode: this.choicesShown ? "choice" : "typed", selfRecalled: correct && !this.choicesShown, correct, close };
    this.results.push(this.current); return this.current;
  }
  answerChoice(index) {
    const d = this.drill, o = this.options?.[index]; if (!d || this.answered || !o) return null;
    this.answered = true;
    this.current = { key: d.key, cardKey: d.card_key, mode: "choice", selfRecalled: false, correct: o.correct === true, chosen: index };
    this.results.push(this.current); return this.current;
  }
  async dispute() {
    const d = this.drill; if (!d) return false;
    if (this.current) { const i = this.results.indexOf(this.current); if (i >= 0) this.results.splice(i, 1); }
    this.results.push({ key: d.key, cardKey: d.card_key, disputed: true, correct: null });
    if (!d.offline && this.cache) await this.cache.deleteDrill(d.key);
    this.items.splice(this.index, 1); this.answered = false; this.current = null; this.prepare();
    return true;
  }
  next() { this.index++; this.prepare(); }
  /* Только по явному нажатию пользователя. Угадывание из 4 вариантов не засчитывается никогда. */
  async creditSrs() {
    const r = this.current; if (!r || !r.selfRecalled || !r.correct || !this.srs?.rate) return false;
    await this.srs.rate(r.cardKey, "good", { mode: "active" }); return true;
  }
  async requeueSrs() {
    const r = this.current; if (!r || r.correct || !this.srs?.rate) return false;
    await this.srs.rate(r.cardKey, "again", { mode: "active" }); return true;
  }
  summary() {
    const done = this.results.filter(r => !r.disputed);
    return { total: done.length, firstTry: done.filter(r => r.correct).length, selfRecalled: done.filter(r => r.selfRecalled).length, wrong: done.filter(r => !r.correct), disputed: this.results.filter(r => r.disputed).length };
  }
  async markUsed(now = Date.now()) {
    if (!this.cache) return 0;
    const used = new Set(this.results.filter(r => !r.disputed).map(r => r.key));
    const recs = this.items.filter(d => used.has(d.key) && !d.offline).map(d => ({ ...d, last_used_at: now }));
    return recs.length ? this.cache.putDrills(recs) : 0;
  }
}
function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
export const pickSessionDrills = (drills, type, n = 8, now = Date.now()) =>
  drills.filter(d => d.type === type && isFresh(d, now)).sort((a, b) => (a.last_used_at || 0) - (b.last_used_at || 0) || (b.created_at || 0) - (a.created_at || 0)).slice(0, n);
export function countDrills(drills, now = Date.now()) {
  const c = { total: 0, collocation_cloze: 0, paraphrase_match: 0 };
  for (const d of drills) if (isFresh(d, now) && DRILL_TYPES.includes(d.type)) { c[d.type]++; c.total++; }
  return c;
}

/* ---------------- UI ---------------- */
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const btn = (text, cls, fn) => { const b = h("button", cls, text); b.type = "button"; if (fn) b.addEventListener("click", fn); return b; };

export function installIelts(app) {
  if (app.ielts) return app.ielts;
  let snapshot = { total: 0, collocation_cloze: 0, paraphrase_match: 0 };
  const cache = () => app.aiTutor?.ieltsCache || null;
  const status = async () => {
    const c = cache(); if (!c) return snapshot;
    try { snapshot = countDrills(await c.listDrills()); } catch { /* кэш недоступен */ }
    document.dispatchEvent(new CustomEvent("ear:ieltsstatus", { detail: { ...snapshot } }));
    return snapshot;
  };
  const dlg = h("dialog", "bottom-sheet ielts-dialog"); dlg.id = "dialog-ielts-lab"; dlg.setAttribute("aria-label", "IELTS Lab");
  document.body.append(dlg);
  let session = null, genCtl = null, running = false, genText = "", lastResult = "";

  const stopGen = () => { genCtl?.abort(); genCtl = null; };
  const close = () => { try { dlg.close(); } catch { /* уже закрыт */ } };
  dlg.addEventListener("close", () => { stopGen(); running = false; session = null; });
  window.addEventListener("pagehide", () => { stopGen(); });

  function header(counter) {
    const head = h("div", "ielts-head");
    head.append(h("h2", "ielts-title", "IELTS Lab"));
    if (counter) head.append(h("span", "ielts-counter", counter));
    const x = btn("×", "ielts-close", close); x.setAttribute("aria-label", "Закрыть"); head.append(x);
    return head;
  }
  function hub() {
    const body = h("div", "ielts-body");
    const tiles = h("div", "ielts-tiles");
    for (const [type, title, sub] of [["collocation_cloze", "Academic Collocation Cloze", "Reading / Writing · Ввод → 1 из 4"], ["paraphrase_match", "Paraphrase Match", "Reading T/F/NG & Headings"]]) {
      const t = btn("", "ielts-tile", () => startType(type).catch(e => app.notify(e.message)));
      t.append(h("strong", "", title), h("span", "ielts-sub", sub), h("span", "ielts-count", `Готово офлайн: ${snapshot[type]}`));
      tiles.append(t);
    }
    body.append(tiles);
    const prep = h("section", "ielts-prep");
    prep.append(h("h3", "", "Офлайн-запас"));
    const sel = h("select", "ielts-select"); sel.setAttribute("aria-label", "Тип заданий");
    for (const [v, t] of [["collocation_cloze", "Коллокации"], ["paraphrase_match", "Перефраз"], ["mix", "Микс 5+5"]]) { const o = h("option", "", t); o.value = v; sel.append(o); }
    const go = btn("⚡ Подготовить пакет (8 заданий)", "ielts-primary"), cancel = btn("Отменить", "ielts-secondary"), st = h("p", "ielts-status", genText || lastResult); st.setAttribute("aria-live", "polite");
    cancel.hidden = !running; go.disabled = running;
    go.addEventListener("click", async () => {
      const type = sel.value; running = true; go.disabled = true; cancel.hidden = false; genCtl = new AbortController();
      try {
        const r = await prepareBatchWith({ pool: app.srs?.getIeltsPool?.() || [], cache: cache(), callJson: o => app.aiTutor.callJson(o), type: type === "mix" ? "mix" : type, count: type === "mix" ? 10 : 8, signal: genCtl.signal, onStatus: t => { genText = t; st.textContent = t; } });
        lastResult = describeBatch(r);
      } catch (e) { lastResult = e?.name === "AbortError" ? "Генерация отменена." : "Не удалось подготовить пакет: " + (e?.message || e); }
      running = false; genText = ""; genCtl = null; await status(); if (dlg.open && !session) render();
    });
    cancel.addEventListener("click", stopGen);
    const row = h("div", "ielts-row"); row.append(sel, go, cancel);
    prep.append(row, st);
    if (!app.aiTutor?.hasKeys?.()) prep.append(h("p", "ielts-note", "Для генерации нужен API-ключ ИИ (Настройки → Система и ИИ)."));
    body.append(prep);
    if (snapshot.total === 0) {
      const empty = h("section", "ielts-empty");
      empty.append(h("p", "", "Подключите сеть и нажмите «Подготовить пакет», чтобы задания работали в метро офлайн."),
        btn("Быстрый офлайн-режим (без ИИ)", "ielts-secondary", () => startOffline()));
      body.append(empty);
    }
    dlg.replaceChildren(header(""), body);
  }
  async function startType(type) {
    const all = await cache().listDrills(), list = pickSessionDrills(all, type);
    if (!list.length) { app.notify("Нет готовых заданий этого типа: подготовьте пакет."); return; }
    begin(list);
  }
  function startOffline() {
    const list = buildOfflineClozes(app.srs?.getIeltsPool?.() || [], 8);
    if (!list.length) { app.notify("Недостаточно карточек с примерами и однотипными словами для офлайн-режима."); return; }
    begin(list);
  }
  function begin(list) { session = new IeltsSession({ drills: list, cache: cache(), srs: app.srs }); render(); }

  function blankParts(stem) {
    const p = h("p", "ielts-stem"); const parts = String(stem).split(/_{3,}/);
    p.append(document.createTextNode(parts[0]), h("span", "ielts-blank", "____"), document.createTextNode(parts[1] || ""));
    return p;
  }
  function flash(el, cls) { el.classList.add(cls); }
  function renderCloze() {
    const s = session, d = s.drill, p = d.payload, body = h("div", "ielts-body");
    if (d.offline) body.append(h("span", "ielts-badge", "Офлайн-база"));
    body.append(blankParts(p.stem));
    const hintBox = h("p", "ielts-hint", p.paraphrase_en || "Подсказки нет."); hintBox.hidden = true;
    if (p.paraphrase_en) { const hb = btn("Подсказка (смысл)", "ielts-secondary", () => { hintBox.hidden = !hintBox.hidden; }); body.append(hb); }
    body.append(hintBox);
    const area = h("div", "ielts-answer"); body.append(area);
    const feedback = h("div", "ielts-feedback"); feedback.hidden = true; body.append(feedback);
    const toggle = h("label", "ielts-toggle"); const cb = h("input"); cb.type = "checkbox"; cb.checked = s.alwaysChoices;
    cb.addEventListener("change", () => { s.alwaysChoices = cb.checked; if (!s.answered && cb.checked) { s.showChoices(); drawInput(); } });
    toggle.append(cb, document.createTextNode(" Сразу 4 варианта")); body.append(toggle);
    function review(res) {
      area.querySelectorAll("button,input").forEach(x => { x.disabled = true; });
      feedback.hidden = false; feedback.replaceChildren();
      const v = h("p", res.correct ? "ielts-verdict ielts-ok" : "ielts-verdict ielts-bad", res.correct ? "Верно!" : (res.close ? `Почти — правильно: ${p.answer}` : `Не то — правильно: ${p.answer}`));
      feedback.append(v, h("p", "ielts-anchor", "Якорь сочетаемости: " + p.collocation_anchor));
      if (p.explanation_ru) feedback.append(h("p", "ielts-muted", p.explanation_ru));
      const ul = h("ul", "ielts-why");
      for (const x of p.distractors) { const li = h("li"); li.append(h("strong", "", x.word), document.createTextNode(" — " + x.why_wrong_ru)); ul.append(li); }
      feedback.append(ul);
      const row = h("div", "ielts-row");
      row.append(btn("⚑ Спорно (подходит другой вариант)", "ielts-secondary", async () => { await s.dispute(); render(); }));
      if (res.selfRecalled && res.correct && !d.offline) { const b = btn("Засчитать как повтор SRS", "ielts-secondary", async () => { b.disabled = true; try { await s.creditSrs(); app.notify("Повтор записан в SRS"); } catch (e) { app.notify(e.message); } }); row.append(b); }
      if (!res.correct && !d.offline) { const b = btn("Вернуть слово в ближайший повтор", "ielts-secondary", async () => { b.disabled = true; try { await s.requeueSrs(); app.notify("Слово вернётся в ближайший повтор"); } catch (e) { app.notify(e.message); } }); row.append(b); }
      row.append(btn(s.index + 1 >= s.total ? "Завершить" : "Дальше", "ielts-primary", () => { s.next(); render(); }));
      feedback.append(row);
      feedback.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
    }
    function drawInput() {
      area.replaceChildren();
      if (s.choicesShown) {
        const grid = h("div", "ielts-choices");
        s.options.forEach((o, i) => { const b = btn(o.text, "ielts-choice", () => { const r = s.answerChoice(i); grid.querySelectorAll("button").forEach((x, k) => { x.disabled = true; if (s.options[k].correct) flash(x, "ielts-choice-ok"); else if (k === i) flash(x, "ielts-choice-bad"); }); review(r); }); grid.append(b); });
        area.append(grid); return;
      }
      const lab = h("label", "ielts-label", "Попробуй вспомнить сам (EN)"), input = h("input", "ielts-input"); input.type = "text"; input.autocomplete = "off"; input.spellcheck = false; input.maxLength = 80;
      input.setAttribute("enterkeyhint", "done"); input.setAttribute("autocapitalize", "none"); lab.append(input);
      const check = () => { const r = s.answerTyped(input.value); if (r) { input.blur(); review(r); } };
      input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); check(); } });
      input.addEventListener("focus", () => { try { input.scrollIntoView({ block: "center", behavior: "smooth" }); } catch { /* ok */ } });
      const row = h("div", "ielts-row"); row.append(btn("Проверить", "ielts-primary", check), btn("Показать 4 варианта", "ielts-secondary", () => { s.showChoices(); drawInput(); }));
      area.append(lab, row);
    }
    drawInput();
    return body;
  }
  function passageNode(d, mark) {
    const p = h("p", "ielts-passage"), text = d.payload.passage, proof = d.payload.proof_sentence;
    const at = mark ? text.toLocaleLowerCase().indexOf(proof.toLocaleLowerCase()) : -1;
    if (at < 0) { p.append(document.createTextNode(text)); return p; }
    const m = h("mark", "ielts-proof", text.slice(at, at + proof.length));
    p.append(document.createTextNode(text.slice(0, at)), m, document.createTextNode(text.slice(at + proof.length)));
    return p;
  }
  function renderParaphrase() {
    const s = session, d = s.drill, body = h("div", "ielts-body");
    let pn = passageNode(d, false); body.append(pn, h("p", "ielts-question", "Какая перефразировка точно соответствует тексту?"));
    const list = h("div", "ielts-options"), feedback = h("div", "ielts-feedback"); feedback.hidden = true;
    s.options.forEach((o, i) => {
      const b = btn("", "ielts-option", () => {
        const r = s.answerChoice(i); if (!r) return;
        const np = passageNode(d, true); pn.replaceWith(np); pn = np;
        list.querySelectorAll("button").forEach((x, k) => {
          x.disabled = true; const oo = s.options[k];
          if (oo.correct) flash(x, "ielts-choice-ok"); else if (k === i) flash(x, "ielts-choice-bad");
          const note = h("span", "ielts-opt-note", oo.correct ? oo.why_ru : `${TRAP_LABELS[oo.trap_type] || "Ловушка"}: ${oo.why_ru}`); x.append(note);
        });
        feedback.hidden = false; feedback.replaceChildren();
        feedback.append(h("p", r.correct ? "ielts-verdict ielts-ok" : "ielts-verdict ielts-bad", r.correct ? "Верно!" : "Не то"));
        if (!np.querySelector("mark")) feedback.append(h("p", "ielts-anchor", "Доказательство: " + d.payload.proof_sentence));
        const row = h("div", "ielts-row");
        row.append(btn("⚑ Спорно", "ielts-secondary", async () => { await s.dispute(); render(); }), btn(s.index + 1 >= s.total ? "Завершить" : "Дальше", "ielts-primary", () => { s.next(); render(); }));
        feedback.append(row); feedback.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
      });
      b.append(h("strong", "ielts-letter", o.id || "ABC"[i]), h("span", "ielts-opt-text", o.text));
      list.append(b);
    });
    body.append(list, feedback);
    return body;
  }
  async function finish() {
    const s = session, sum = s.summary(); await s.markUsed().catch(() => {}); await status();
    const body = h("div", "ielts-body");
    body.append(h("h3", "", "Готово"), h("p", "", `Верно: ${sum.firstTry} из ${sum.total}`), h("p", "ielts-muted", `Самостоятельно (без 4 вариантов): ${sum.selfRecalled}${sum.disputed ? ` · Спорных исключено: ${sum.disputed}` : ""}`));
    if (sum.wrong.length) {
      const ul = h("ul", "ielts-why"); const keys = new Set();
      for (const r of sum.wrong) { if (keys.has(r.cardKey)) continue; keys.add(r.cardKey); const c = (app.srs?.cards || []).find(x => x.key === r.cardKey); ul.append(h("li", "", c?.lemma || r.cardKey)); }
      body.append(h("p", "ielts-muted", "Слова для повторения:"), ul);
    }
    const row = h("div", "ielts-row"), retry = sum.wrong.map(r => r.key);
    if (retry.length) row.append(btn("Повторить", "ielts-primary", () => { const again = s.items.filter(d => retry.includes(d.key)); if (again.length) begin(again); }));
    row.append(btn("К словам", "ielts-secondary", close)); body.append(row);
    dlg.replaceChildren(header(""), body);
  }
  function render() {
    if (!session) return hub();
    if (session.finished) { void finish(); return; }
    const s = session, body = s.drill.type === "collocation_cloze" ? renderCloze() : renderParaphrase();
    dlg.replaceChildren(header(`${s.index + 1} / ${s.total}`), body);
    dlg.querySelector(".ielts-body")?.scrollTo?.(0, 0);
  }
  const api = {
    async open() { session = null; await status(); render(); if (!dlg.open) dlg.showModal(); },
    getStatus: status, statusSnapshot: () => ({ ...snapshot }),
    selectTargets: (pool, type, limit, opts) => selectTargets(pool, type, limit, opts),
    async prepareBatch({ type = "collocation_cloze", count = 8, signal, onStatus } = {}) {
      return prepareBatchWith({ pool: app.srs?.getIeltsPool?.() || [], cache: cache(), callJson: o => app.aiTutor.callJson(o), type, count, signal, onStatus });
    },
    startOfflineBase: startOffline,
    startSession: list => { begin(list); if (!dlg.open) dlg.showModal(); }
  };
  app.ielts = api;
  document.addEventListener("ear:aitutorready", () => { void status(); });
  void status();
  document.dispatchEvent(new CustomEvent("ear:ieltsready", { detail: api }));
  return api;
}

function boot(app) { try { installIelts(app); } catch (error) { app?.notify?.("IELTS Lab: " + error.message); } }
if (globalThis.window?.earApp) boot(window.earApp);
else if (globalThis.document) document.addEventListener("ear:ready", e => boot(e.detail || window.earApp), { once: true });

// Release v2.4: IELTS Lab — Academic Collocation Cloze & Paraphrase Match.
// Весь DOM строится через createElement / textContent / createTextNode. Без небезопасной HTML-вставки.

/* v2.6: бюджеты запросов — скрытые токены рассуждений не должны обрезать JSON. */
export const GEN_MAX_TOKENS = 8192, GEN_TIMEOUT_MS = 105000, GEN_TEMPERATURE = 0.25;
export const JUDGE_MAX_TOKENS = 6144, JUDGE_TIMEOUT_MS = 95000;
export const OUTPUT_GEN_MAX_TOKENS = 6144, OUTPUT_GEN_TIMEOUT_MS = 95000;
export const OUTPUT_CHECK_MAX_TOKENS = 6144, OUTPUT_CHECK_TIMEOUT_MS = 85000, OUTPUT_CHECK_TEMPERATURE = 0.15;
export const DRILL_TTL_MS = 45 * 24 * 3600 * 1000;
export const DRILL_TYPES = Object.freeze(["collocation_cloze", "paraphrase_match", "speaking_prompt", "register_upgrade"]);
export const TRAP_LABELS = Object.freeze({ quantifier: "Подмена квантора", reverse_cause: "Обратная причина", not_given: "Not Given", false: "False" });
export const drillKey = (type, cardKey, senseId) => `drill:${type}:${cardKey}:${senseId || "main"}:v1`;

export const SPEAKING_432_PRESETS = Object.freeze({
  quick: Object.freeze({ id: "quick", label: "Быстрый: 2 → 1.5 → 1 мин", seconds: Object.freeze([120, 90, 60]) }),
  classic: Object.freeze({ id: "classic", label: "Классика: 4 → 3 → 2 мин", seconds: Object.freeze([240, 180, 120]) })
});
export const SPEAKING_432_PRESET_LIST = Object.freeze([SPEAKING_432_PRESETS.quick, SPEAKING_432_PRESETS.classic]);
export function speaking432Rounds(preset = "quick") { return [...(SPEAKING_432_PRESETS[preset] || SPEAKING_432_PRESETS.quick).seconds]; }
export function wordDiff(beforeText, afterText) {
  const a = String(beforeText ?? "").trim() ? String(beforeText).trim().split(/\s+/u) : [];
  const b = String(afterText ?? "").trim() ? String(afterText).trim().split(/\s+/u) : [];
  const dp = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) { out.push({ kind: "same", text: a[i] }); i++; j++; }
    else if (j < b.length && (i >= a.length || dp[i][j + 1] > dp[i + 1][j])) { out.push({ kind: "add", text: b[j++] }); }
    else { out.push({ kind: "del", text: a[i++] }); }
  }
  return out;
}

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
export function cardRegister(card) {
  const raw = [card?.register_tag, ...(Array.isArray(card?.tags) ? card.tags : [])].map(x => norm(x).replace(/^register[_:\s-]*/, ""));
  if (raw.some(x => x === "slang" || x === "сленг")) return "slang";
  if (raw.some(x => x === "literary" || x === "книжное")) return "literary";
  return "";
}
const TEMPLATE_LEMMA_RE = /\.\.\.|…|\[|\]|\bsomeone\b|\bsomebody\b|\bone's\b|\bsth\b|\bsb\b/i;
const longestRun = (a, b) => {
  let best = 0; const prev = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) for (let j = b.length; j >= 1; j--) { prev[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : 0; if (prev[j] > best) best = prev[j]; }
  return best;
};
export function selectTargets(pool, type, limit = 8, { drills = [], now = Date.now(), ttl = DRILL_TTL_MS } = {}) {
  const fresh = new Set(drills.filter(d => d?.verified === true && d.type === type && now - (d.created_at || 0) < ttl).map(d => d.key));
  const entries = [];
  for (const c of Array.isArray(pool) ? pool : []) {
    if (!c || c.status === "known" || !c.key || !c.lemma) continue;
    if (type === "collocation_cloze" && TEMPLATE_LEMMA_RE.test(String(c.lemma))) continue;
    if (type === "register_upgrade" || type === "speaking_prompt") {
      const reg = cardRegister(c);
      if (reg === "literary" || (type === "register_upgrade" && reg === "slang")) continue;
    }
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
    "EXACTLY 3 distractors: same part of speech and the SAME grammatical form as the answer (all infinitives, or all -ed participles, etc.), semantically close or collocational/register traps. Good trap sets: conduct / make / do / produce research; mitigate / abolish / cure / erase the impact. Never use a set where two options both fit (e.g. mitigate / diminish without a decisive anchor).",
    "The collocation_anchor (a preposition, object noun or sentence logic) must make EXACTLY ONE of the four words correct. Distractors must clearly NOT fit. why_wrong_ru is a short Russian explanation.",
    "SELF-CHECK before output: mentally test all 4 options in the blank. If ANY distractor is also grammatically and collocationally acceptable in natural C1 English, strengthen the collocation_anchor (preposition, verb-noun partner, or logical contrast) or replace the distractor.",
    "answer must be the target lemma or its natural inflected form required by the sentence. No personal data."
  ].join("\n");
  return { system, user: `TARGETS:\n${JSON.stringify(items)}\n\nReturn JSON: {"items": [ ... ]}` };
}
export function buildParaphrasePrompt(items) {
  const system = [
    "You are an IELTS Academic Reading item writer. Return ONLY one JSON object: {\"items\": [...]}.",
    "For EACH target write a short academic micro-passage (2–3 sentences, 35–65 words) that naturally contains the target word or collocation, and EXACTLY 3 options (ids A, B, C): ONE accurate paraphrase of a sentence from the passage and TWO classic IELTS traps (quantifier swap some/all/only; reversed cause; Not Given — not stated; False — contradiction).",
    "Each item: {\"cardKey\",\"senseId\",\"passage\",\"target_word\",\"proof_sentence\",\"options\":[{\"id\",\"text\",\"is_correct\",\"trap_type\",\"why_ru\"}]}. proof_sentence must be copied verbatim from the passage. Exactly one option has is_correct true; trap_type for wrong options is one of quantifier, reverse_cause, not_given, false (use \"\" for the correct one). why_ru is a short Russian explanation.",
    "EXAM RULES: the correct paraphrase must change the vocabulary and/or syntax — never copy more than 4 consecutive words from proof_sentence (otherwise it can be matched by eye without understanding). All three options A / B / C must be of comparable length (within ±25%) so the correct one is not the longest.",
    "Copy cardKey and senseId exactly from the target."
  ].join("\n");
  return { system, user: `TARGETS:\n${JSON.stringify(items)}\n\nReturn JSON: {"items": [ ... ]}` };
}

/* ---------------- слой 2: локальные валидаторы ---------------- */
/* v3.1: регулярные и нерегулярные формы не должны давать ложные answer_mismatch. */
export const IRREGULAR_FORMS = Object.freeze({
  be: ["am", "is", "are", "was", "were", "been", "being"], have: ["has", "had", "having"], do: ["does", "did", "done", "doing"],
  go: ["goes", "went", "gone", "going"], say: ["says", "said", "saying"], make: ["made", "making"], know: ["knew", "known", "knowing"],
  think: ["thought", "thinking"], take: ["took", "taken", "taking"], see: ["saw", "seen", "seeing"], come: ["came", "coming"],
  get: ["got", "gotten", "getting"], give: ["gave", "given", "giving"], find: ["found", "finding"], tell: ["told", "telling"],
  become: ["became", "becoming"], show: ["shown", "showing"], leave: ["left", "leaving"], feel: ["felt", "feeling"],
  put: ["putting"], bring: ["brought", "bringing"], begin: ["began", "begun", "beginning"], keep: ["kept", "keeping"],
  hold: ["held", "holding"], write: ["wrote", "written", "writing"], stand: ["stood", "standing"], hear: ["heard", "hearing"],
  let: ["letting"], mean: ["meant", "meaning"], set: ["setting"], meet: ["met", "meeting"], run: ["ran", "running"],
  pay: ["paid", "paying"], sit: ["sat", "sitting"], speak: ["spoke", "spoken", "speaking"], lie: ["lay", "lain", "lying"],
  lead: ["led", "leading"], read: ["reading"], grow: ["grew", "grown", "growing"], lose: ["lost", "losing"],
  fall: ["fell", "fallen", "falling"], send: ["sent", "sending"], build: ["built", "building"], understand: ["understood", "understanding"],
  draw: ["drew", "drawn", "drawing"], break: ["broke", "broken", "breaking"], spend: ["spent", "spending"], cut: ["cutting"],
  rise: ["rose", "risen", "rising"], drive: ["drove", "driven", "driving"], buy: ["bought", "buying"], wear: ["wore", "worn", "wearing"],
  choose: ["chose", "chosen", "choosing"], seek: ["sought", "seeking"], throw: ["threw", "thrown", "throwing"], catch: ["caught", "catching"],
  deal: ["dealt", "dealing"], win: ["won", "winning"], forget: ["forgot", "forgotten", "forgetting"], eat: ["ate", "eaten", "eating"],
  drink: ["drank", "drunk", "drinking"], sleep: ["slept", "sleeping"], swim: ["swam", "swum", "swimming"], fly: ["flew", "flown", "flying"],
  teach: ["taught", "teaching"], fight: ["fought", "fighting"], strike: ["struck", "striking"], hang: ["hung", "hanging"],
  shake: ["shook", "shaken", "shaking"], sing: ["sang", "sung", "singing"], ring: ["rang", "rung", "ringing"], sink: ["sank", "sunk", "sinking"],
  spring: ["sprang", "sprung", "springing"], steal: ["stole", "stolen", "stealing"], bear: ["bore", "borne", "bearing"], beat: ["beaten", "beating"],
  bend: ["bent", "bending"], bite: ["bit", "bitten", "biting"], blow: ["blew", "blown", "blowing"], burn: ["burnt", "burning"],
  cost: ["costing"], dig: ["dug", "digging"], feed: ["fed", "feeding"], hide: ["hid", "hidden", "hiding"], hit: ["hitting"],
  hurt: ["hurting"], lend: ["lent", "lending"], light: ["lit", "lighting"], ride: ["rode", "ridden", "riding"], sell: ["sold", "selling"],
  shut: ["shutting"], spread: ["spreading"], stick: ["stuck", "sticking"], tear: ["tore", "torn", "tearing"], wake: ["woke", "woken", "waking"],
  child: ["children"], person: ["people"], man: ["men"], woman: ["women"], mouse: ["mice"], goose: ["geese"], foot: ["feet"], tooth: ["teeth"],
  ox: ["oxen"], datum: ["data"], criterion: ["criteria"], phenomenon: ["phenomena"], analysis: ["analyses"], thesis: ["theses"], crisis: ["crises"],
  index: ["indices", "indexes"], matrix: ["matrices"], leaf: ["leaves"], life: ["lives"], knife: ["knives"], wife: ["wives"], wolf: ["wolves"],
  half: ["halves"], shelf: ["shelves"], self: ["selves"], thief: ["thieves"], loaf: ["loaves"], calf: ["calves"], good: ["better", "best"],
  bad: ["worse", "worst"], far: ["farther", "farthest", "further", "furthest"]
});
const vowel = ch => "aeiou".includes(ch);
const addS = w => /(?:s|x|z|ch|sh|o)$/.test(w) ? w + "es" : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + "ies" : w + "s";
const addEd = w => w.endsWith("e") ? w + "d" : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + "ied" : (w.length > 2 && !vowel(w.at(-3)) && vowel(w.at(-2)) && !vowel(w.at(-1)) && !"wxy".includes(w.at(-1)) ? w + w.at(-1) : w) + "ed";
const addIng = w => w.endsWith("ie") ? w.slice(0, -2) + "ying" : w.endsWith("e") && !w.endsWith("ee") ? w.slice(0, -1) + "ing" : (w.length > 2 && !vowel(w.at(-3)) && vowel(w.at(-2)) && !vowel(w.at(-1)) && !"wxy".includes(w.at(-1)) ? w + w.at(-1) : w) + "ing";
const addVes = w => w.endsWith("fe") ? w.slice(0, -2) + "ves" : w.endsWith("f") ? w.slice(0, -1) + "ves" : "";
const addEr = w => w.endsWith("e") ? w + "r" : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + "ier" : (w.length > 2 && !vowel(w.at(-3)) && vowel(w.at(-2)) && !vowel(w.at(-1)) && !"wxy".includes(w.at(-1)) ? w + w.at(-1) : w) + "er";
const addEst = w => w.endsWith("e") ? w + "st" : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + "iest" : (w.length > 2 && !vowel(w.at(-3)) && vowel(w.at(-2)) && !vowel(w.at(-1)) && !"wxy".includes(w.at(-1)) ? w + w.at(-1) : w) + "est";
function formsFromMap(formsMap, lemma) {
  if (!formsMap) return [];
  try {
    const value = formsMap instanceof Map ? formsMap.get(lemma) : (formsMap && typeof formsMap === "object" ? formsMap[lemma] : null);
    return Array.isArray(value) ? value.map(stripTo).filter(Boolean) : [];
  } catch { return []; }
}
export function inflectionOk(answer, card = {}, formsMap = null) {
  const a = stripTo(answer), l = stripTo(card?.lemma || ""), s = stripTo(card?.surface || "");
  if (!a || !l) return false;
  if (a === l || a === s) return true;
  if (/\s/.test(l)) return a === l;
  const irregular = [...(IRREGULAR_FORMS[l] || []), ...formsFromMap(formsMap, l), ...formsFromMap(card?.formsMap, l)].map(stripTo);
  if (irregular.includes(a)) return true;
  const regular = [addS(l), addEd(l), addIng(l), addVes(l), addEr(l), addEst(l), addS(addEd(l))].filter(Boolean);
  return regular.includes(a);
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
  if (!answer || !inflectionOk(answer, card, meta.formsMap)) return fail("answer_mismatch");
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
  {
    const right = options.find(o => o.is_correct), wrong = options.filter(o => !o.is_correct);
    const rw = wordsOf(right.text);
    if (proofWords.length >= 8 && longestRun(rw, proofWords) >= 6) return fail("verbatim_copy");
    const avgWrong = wrong.reduce((n, o) => n + wordsOf(o.text).length, 0) / wrong.length;
    if (avgWrong > 0 && rw.length > avgWrong * 1.75) return fail("length_bias");
  }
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
    res = await callJson({ system, user: JSON.stringify({ items: prepared.map(p => build(p)) }), signal, profile: "deep", temperature: 0, timeoutMs: JUDGE_TIMEOUT_MS, maxTokens: JUDGE_MAX_TOKENS });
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
    system: "You are a strict English grammar and collocation judge. For each item, decide which options fit the blank grammatically AND naturally in meaning/collocation. Mark an option valid if a C1 native speaker would accept it in an academic text without strain. Do not guess an intended answer: list ALL acceptable options, so ambiguous items are exposed. Return ONLY JSON: {\"results\":[{\"id\":number,\"valid_indices\":[numbers]}]}.",
    optionsOf: d => [{ text: d.payload.answer, correct: true }, ...d.payload.distractors.map(x => ({ text: x.word, correct: false }))],
    build: p => ({ id: p.id, sentence: p.drill.payload.stem, options: p.opts.map(o => o.text) }) });
}
export function judgeParaphraseBatch(drills, callJson, opts = {}) {
  return judgeBatch(drills, callJson, { ...opts,
    system: "You are a strict IELTS Reading judge. For each item, decide which options are an ACCURATE paraphrase fully supported by the passage (True). Reject Not Given (extra information that does not follow from the text), quantifier swaps (some/many to all/only), reversed cause and effect, and contradictions. List ALL valid options. Return ONLY JSON: {\"results\":[{\"id\":number,\"valid_indices\":[numbers]}]}.",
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
  const q = Math.max(1, Math.ceil(n / 4));
  const types = type === "mix" ? [["collocation_cloze", q], ["paraphrase_match", q], ["speaking_prompt", q], ["register_upgrade", q]] : [[type, n]];
  const total = { requested: 0, generated: 0, valid: 0, verified: 0, rejected: 0, unjudged: 0, judged: true };
  for (const [t, c] of types) {
    const byKey = new Map(pool.map(p => [p.key, p]));
    if (t === "speaking_prompt") {
      const groups = buildSpeakingGroups(pool, c, rng, now); if (!groups.length) continue;
      total.requested += groups.length; onStatus("Генерация пакета… (Deep)");
      const p = buildSpeakingPrompt(groups);
      const res = await callJson({ system: p.system, user: p.user, signal, profile: "deep", timeoutMs: OUTPUT_GEN_TIMEOUT_MS, maxTokens: OUTPUT_GEN_MAX_TOKENS });
      const raw = Array.isArray(res?.data?.items) ? res.data.items : [];
      total.generated += raw.length;
      const valid = raw.map(it => validateSpeakingPrompt(it, groups, { now, provider: res.provider, model: res.model })).filter(r => r.ok).map(r => r.drill);
      total.valid += valid.length; total.rejected += raw.length - valid.length;
      if (valid.length) { await cache.putDrills(valid); total.verified += valid.length; }
      continue;
    }
    const drills = await cache.listDrills();
    const targets = selectTargets(pool, t, c, { drills, now });
    if (!targets.length) continue;
    total.requested += targets.length;
    onStatus("Генерация пакета… (Deep)");
    const p = t === "collocation_cloze" ? buildClozePrompt(targets) : t === "paraphrase_match" ? buildParaphrasePrompt(targets) : buildRegisterPrompt(targets);
    const res = await callJson(t === "register_upgrade" ? { system: p.system, user: p.user, signal, profile: "deep", timeoutMs: OUTPUT_GEN_TIMEOUT_MS, maxTokens: OUTPUT_GEN_MAX_TOKENS } : { system: p.system, user: p.user, signal, profile: "deep", temperature: GEN_TEMPERATURE, timeoutMs: GEN_TIMEOUT_MS, maxTokens: GEN_MAX_TOKENS });
    const raw = Array.isArray(res?.data?.items) ? res.data.items : Array.isArray(res?.data) ? res.data : [];
    total.generated += raw.length;
    const allowed = new Set(targets.map(x => `${x.cardKey}|${x.senseId}`));
    const validator = t === "collocation_cloze" ? validateClozeDrill : t === "paraphrase_match" ? validateParaphraseDrill : validateRegisterDrill;
    const valid = [];
    for (const item of raw) {
      if (!isObj(item) || !allowed.has(`${strOf(item.cardKey, 300)}|${strOf(item.senseId, 120)}`)) continue;
      const card = byKey.get(strOf(item.cardKey, 300)); if (!card) continue;
      const r = validator(item, card, { now, provider: res.provider, model: res.model });
      if (r.ok) valid.push(r.drill);
    }
    total.valid += valid.length;
    if (t === "register_upgrade") { if (valid.length) { await cache.putDrills(valid); total.verified += valid.length; } total.rejected += raw.length - valid.length; continue; }
    onStatus(`Проверка однозначности… (Deep${res.model ? " · " + res.model : ""})`);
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
  return `Готово: ${r.verified} из ${r.requested} заданий прошли проверку.`;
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
    const r = this.current; if (!r || r.correct) return false;
    if (this.srs?.flagOutputWeak) return this.srs.flagOutputWeak(r.cardKey);
    if (!this.srs?.rate) return false;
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
  const c = { total: 0, collocation_cloze: 0, paraphrase_match: 0, speaking_prompt: 0, register_upgrade: 0 };
  for (const d of drills) if (isFresh(d, now) && DRILL_TYPES.includes(d.type)) { c[d.type]++; if (d.type === "collocation_cloze" || d.type === "paraphrase_match") c.total++; }
  return c;
}


/* ================= v2.5: Speaking 45s + Register Upgrade ================= */
export const DRAFTS_KEY = "ear_ielts_drafts_v1", DRAFTS_MAX = 30, SPEAKING_SECONDS = 45;
export const OFFLINE_QUESTIONS = Object.freeze([
  { id: "q01", part: "Part 2", topic_en: "technology", question_en: "Describe a piece of technology that you find very useful. You should say what it is, how often you use it, and explain why it is useful to you.", cues_ru: ["что это за устройство", "как часто пользуетесь", "чем оно полезно"] },
  { id: "q02", part: "Part 3", topic_en: "technology", question_en: "How has technology changed the way people communicate with each other, and are all of these changes positive?", cues_ru: ["плюсы и минусы", "личное общение vs онлайн"] },
  { id: "q03", part: "Part 2", topic_en: "education", question_en: "Describe a teacher who has had a strong influence on you. You should say who the teacher was, what they taught, and explain how they influenced you.", cues_ru: ["кто этот человек", "чему учил", "как повлиял"] },
  { id: "q04", part: "Part 3", topic_en: "education", question_en: "Should university education be free for everyone, or should students contribute to the cost?", cues_ru: ["доступность", "качество и ответственность"] },
  { id: "q05", part: "Part 2", topic_en: "work", question_en: "Describe a job that you would like to do in the future. You should say what the job is, what skills it requires, and explain why it appeals to you.", cues_ru: ["что за работа", "какие навыки", "почему привлекает"] },
  { id: "q06", part: "Part 3", topic_en: "work", question_en: "What makes a job satisfying, and is a high salary the most important factor for most people?", cues_ru: ["деньги vs смысл", "баланс жизни и работы"] },
  { id: "q07", part: "Part 2", topic_en: "cities", question_en: "Describe a place in your city that you enjoy visiting. You should say where it is, what you do there, and explain why you like it.", cues_ru: ["где находится", "что делаете там", "почему нравится"] },
  { id: "q08", part: "Part 3", topic_en: "cities", question_en: "Is it better to live in a large city or in a small town? Why do you think so?", cues_ru: ["возможности", "стоимость и качество жизни"] },
  { id: "q09", part: "Part 2", topic_en: "environment", question_en: "Describe something you do to help protect the environment. You should say what you do, how often you do it, and explain why it matters.", cues_ru: ["что делаете", "как часто", "почему это важно"] },
  { id: "q10", part: "Part 3", topic_en: "environment", question_en: "Who should take more responsibility for protecting the environment: governments, companies or individuals?", cues_ru: ["роль государства", "роль бизнеса и людей"] },
  { id: "q11", part: "Part 2", topic_en: "habits", question_en: "Describe a good habit that you have. You should say what it is, when you developed it, and explain how it benefits you.", cues_ru: ["какая привычка", "как появилась", "чем полезна"] },
  { id: "q12", part: "Part 3", topic_en: "habits", question_en: "Why do many people find it difficult to change their habits, even when they know the change would be good for them?", cues_ru: ["мотивация", "окружение и усталость"] },
  { id: "q13", part: "Part 2", topic_en: "culture", question_en: "Describe a traditional festival or celebration in your country. You should say when it takes place, what people do, and explain what it means to you.", cues_ru: ["когда проходит", "что делают люди", "что значит для вас"] },
  { id: "q14", part: "Part 3", topic_en: "culture", question_en: "Do traditions still matter in modern society, or are they becoming less important?", cues_ru: ["идентичность", "изменения у молодёжи"] },
  { id: "q15", part: "Part 2", topic_en: "health", question_en: "Describe a time when you tried to improve your health. You should say what you did, how long you did it, and explain how it affected you.", cues_ru: ["что делали", "как долго", "какой эффект"] },
  { id: "q16", part: "Part 3", topic_en: "health", question_en: "What can governments do to encourage people to adopt healthier lifestyles?", cues_ru: ["налоги и реклама", "школы и спорт"] },
  { id: "q17", part: "Part 2", topic_en: "education", question_en: "Describe a skill that you have learned recently. You should say what the skill is, how you learned it, and explain why you wanted to learn it.", cues_ru: ["какой навык", "как учились", "зачем нужен"] },
  { id: "q18", part: "Part 3", topic_en: "work", question_en: "How is automation likely to change the kinds of jobs that are available in the future?", cues_ru: ["какие профессии исчезнут", "новые навыки"] }
]);

export function wordForms(b) {
  const f = new Set([b]);
  if (/[^aeiou]y$/.test(b)) { const x = b.slice(0, -1); f.add(x + "ies"); f.add(x + "ied"); f.add(b + "ing"); f.add(b + "s"); }
  else {
    f.add(b + "s"); f.add(b + "es"); f.add(b + "ed"); f.add(b + "ing"); f.add(b + "d");
    if (b.endsWith("e")) f.add(b.slice(0, -1) + "ing");
    if (/[^aeiou][aeiou][^aeiouwxy]$/.test(b)) { const l = b.slice(-1); f.add(b + l + "ed"); f.add(b + l + "ing"); }
  }
  return [...f];
}
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export function usesLemma(text, lemma) {
  const words = norm(lemma).replace(/^to\s+(?=\S)/, "").split(/\s+/).filter(Boolean); if (!words.length) return false;
  const first = words[0], forms = /^[a-z]+$/.test(first) ? wordForms(first).sort((a, b) => b.length - a.length) : [first];
  const rest = words.slice(1).map(w => "\\s+" + reEsc(w));
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])(?:${forms.map(reEsc).join("|")})${rest.join("")}(?=$|[^\\p{L}\\p{N}])`, "iu");
  return re.test(norm(text));
}
export function detectUsedWords(text, lemmas) { const out = {}; for (const l of lemmas || []) out[l] = usesLemma(text, l); return out; }

export function pickSpeakingTargets(pool, n = 3, { now = Date.now(), rng = Math.random } = {}) {
  const rows = [];
  for (const c of Array.isArray(pool) ? pool : []) {
    if (!c?.key || !c.lemma || c.status === "known" || /\s/.test(c.lemma) || !(c.translation || c.en_def)) continue;
    const zipf = Number.isFinite(c.zipf) ? c.zipf : null, learned = c.fsrs_state && c.fsrs_state !== "new";
    const mature = (Number(c.repetitions) >= 2 || Number(c.stability) >= 5) && zipf !== null && zipf >= 2.0 && zipf <= 4.6;
    const bucket = learned && Number(c.due_at) <= now ? 0 : mature ? 1 : 2;
    rows.push({ bucket, r: rng(), t: { cardKey: c.key, lemma: String(c.lemma), meaning_ru: strOf(c.translation, 120), pos: strOf(c.pos, 20) } });
  }
  rows.sort((a, b) => a.bucket - b.bucket || a.r - b.r);
  const out = rows.slice(0, Math.max(0, Math.min(3, n))).map(x => x.t);
  return out.length >= 2 ? out : [];
}
export function buildSpeakingGroups(pool, count, rng = Math.random, now = Date.now()) {
  const groups = [], used = new Set();
  for (let i = 0; i < count; i++) {
    const left = pool.filter(c => !used.has(c.key)), t = pickSpeakingTargets(left, 3, { now, rng });
    if (!t.length) break; t.forEach(x => used.add(x.cardKey)); groups.push({ id: groups.length, targets: t });
  }
  return groups;
}
export function buildSpeakingPrompt(groups) {
  const system = [
    "You write IELTS Speaking prompts. Return ONLY one JSON object: {\"items\": [...]}.",
    "For EACH group create ONE question: either Part 2 (a cue-card style 'Describe ...' task with 'You should say ...') or Part 3 (an abstract discussion question). Pick a natural IELTS topic where the group's target words could be used organically; never force them. Part 2 cue-card questions must sound like everyday spoken English: if a target word is academic or bookish, build an analytical Part 3 question instead of a conversational Part 2 one.",
    "Each item: {\"group\": number, \"part\": \"Part 2\"|\"Part 3\", \"question_en\": string, \"cues_ru\": [2-3 short Russian cues], \"topic_en\": string, \"follow_up_hint_ru\": string}. Do not mention scores or bands."
  ].join("\n");
  return { system, user: `GROUPS:\n${JSON.stringify(groups)}\n\nReturn JSON: {"items": [ ... ]}` };
}
const hash8 = s => { let h = 5381; for (const ch of String(s)) h = ((h << 5) + h + ch.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };
export const hasBandScore = s => /\b(?:ielts\s*)?band\b[^.\n]{0,12}\d|\b[4-9](?:\.5)?\s*\/\s*9\b|\bbands?\s+score|(?:оценк[аи]|балл[ао]?в?)\s*[:—-]?\s*[0-9](?:[.,][05])?(?:\s*(?:из|\/)\s*9)?/i.test(String(s || ""));
export function validateSpeakingPrompt(item, groups, meta = {}) {
  const fail = reason => ({ ok: false, reason });
  if (!isObj(item)) return fail("not_object");
  const g = groups.find(x => x.id === item.group); if (!g) return fail("group");
  const part = strOf(item.part, 10), q = strOf(item.question_en, 320);
  if (!["Part 2", "Part 3"].includes(part)) return fail("part");
  if (q.length < 20 || wordsOf(q).length < 6) return fail("question_short");
  const cues = (Array.isArray(item.cues_ru) ? item.cues_ru : []).map(x => strOf(x, 80)).filter(Boolean).slice(0, 4);
  if ([q, ...cues, strOf(item.topic_en, 80), strOf(item.follow_up_hint_ru, 200)].some(hasBandScore)) return fail("band_score");
  const lemmas = g.targets.map(t => t.lemma), keys = g.targets.map(t => t.cardKey);
  return { ok: true, drill: { key: drillKey("speaking_prompt", keys[0], hash8(q)), type: "speaking_prompt", card_key: keys[0], sense_id: "", verified: true, created_at: meta.now ?? Date.now(), last_used_at: 0, provider: meta.provider || "", model: meta.model || "",
    payload: { part, question_en: q, cues_ru: cues, target_lemmas: lemmas, target_keys: keys, topic_en: strOf(item.topic_en, 80), follow_up_hint_ru: strOf(item.follow_up_hint_ru, 200) } } };
}

export function buildRegisterPrompt(items) {
  const system = [
    "You are an IELTS Writing Task 2 coach. Return ONLY one JSON object: {\"items\": [...]}.",
    "For EACH target write: b1_sentence — a plain, conversational B1-level sentence (10–20 words) on a typical IELTS Task 2 topic that the learner must rewrite into precise, natural academic C1 (NOT merely longer or more bureaucratic), organically using the target word AND a hedging device (may, tends to, is likely to, in many contexts).",
    "Each item: {\"cardKey\",\"senseId\",\"target_lemma\",\"b1_sentence\",\"task_hint_ru\",\"hedging_cue_en\",\"model_c1\",\"checklist_ru\":[2-4 short Russian checks]}. model_c1 must contain the target word (any natural form) and exactly one clear hedging device; no bloated legalese — aim for concise, natural Academic C1 (never longer or more bureaucratic just for show). Copy cardKey and senseId exactly. Never mention scores or bands."
  ].join("\n");
  return { system, user: `TARGETS:\n${JSON.stringify(items)}\n\nReturn JSON: {"items": [ ... ]}` };
}
const HEDGE_RE = /\b(may|might|could|can|tends?|tend|likely|unlikely|often|generally|largely|arguably|appears?|seems?|suggests?|perhaps|probably|to some extent|in many (?:contexts|cases)|in some cases|typically|usually)\b/i;
export function validateRegisterDrill(item, card = {}, meta = {}) {
  const fail = reason => ({ ok: false, reason });
  if (!isObj(item)) return fail("not_object");
  const b1 = strOf(item.b1_sentence, 300), c1 = strOf(item.model_c1, 400), lemma = strOf(item.target_lemma, 80) || card.lemma || "";
  const bw = wordsOf(b1).length; if (bw < 8 || bw > 28) return fail("b1_length");
  if (!c1 || norm(c1) === norm(b1)) return fail("c1_same");
  if (!usesLemma(c1, card.lemma || lemma)) return fail("c1_no_target");
  if (!HEDGE_RE.test(c1)) return fail("c1_no_hedge");
  const checklist = (Array.isArray(item.checklist_ru) ? item.checklist_ru : []).map(x => strOf(x, 160)).filter(Boolean);
  if (checklist.length < 2 || checklist.length > 4) return fail("checklist");
  const cue = strOf(item.hedging_cue_en, 160); if (!cue) return fail("no_cue");
  const hint = strOf(item.task_hint_ru, 200);
  if ([b1, c1, cue, hint, ...checklist].some(hasBandScore)) return fail("band_score");
  const cardKey = strOf(item.cardKey, 300) || card.key, senseId = strOf(item.senseId, 120);
  if (!cardKey || (card.key && cardKey !== card.key)) return fail("card_mismatch");
  return { ok: true, drill: { key: drillKey("register_upgrade", cardKey, senseId), type: "register_upgrade", card_key: cardKey, sense_id: senseId, verified: true, created_at: meta.now ?? Date.now(), last_used_at: 0, provider: meta.provider || "", model: meta.model || "",
    payload: { target_lemma: card.lemma || lemma, b1_sentence: b1, task_hint_ru: hint, hedging_cue_en: cue, model_c1: c1, checklist_ru: checklist } } };
}

/* Цитата правки обязана быть подстрокой текста пользователя; иначе quote_fix отбрасывается. */
export function verifyQuoteFix(qf, userText) {
  if (!isObj(qf)) return null;
  const bad = strOf(qf.bad_quote, 200), better = strOf(qf.better, 240), why = strOf(qf.why_ru, 300);
  if (bad.length < 3 || !better || norm(bad) === norm(better)) return null;
  if (!norm(userText).includes(norm(bad))) return null;
  if (hasBandScore(bad + better + why)) return null;
  return { bad_quote: bad, better, why_ru: why };
}
const clean = s => { const t = strOf(s, 500); return hasBandScore(t) ? "" : t; };
export function buildSpeakingCheckPrompt({ question, part, targets, text }) {
  const system = [
    "You are an English speaking coach reviewing a learner's answer to an IELTS Speaking question. The text is an automatic speech transcript or typed text.",
    "Do NOT assess pronunciation or fluency of sound. Do NOT give an IELTS Band or any numeric score. Review ONLY word choice, collocations, naturalness for spoken English.",
    "Return ONLY JSON: {\"verdict_ru\": string, \"naturalness_ru\": string, \"target_usage\": [{\"lemma\": string, \"used\": boolean, \"natural\": boolean, \"note_ru\": string}], \"quote_fix\": {\"bad_quote\": string, \"better\": string, \"why_ru\": string} | null, \"stronger_phrase_en\": string}.",
    "bad_quote MUST be copied verbatim from the learner's text. If nothing needs fixing set quote_fix to null. Write explanations in Russian."
  ].join("\n");
  return { system, user: JSON.stringify({ part, question, target_words: targets, learner_text: String(text).slice(0, 2000) }) };
}
export function parseSpeakingCheck(data, userText, lemmas = []) {
  if (!isObj(data)) throw new Error("Невалидный ответ модели: ожидался объект");
  const hasUsage = Array.isArray(data.target_usage) && data.target_usage.some(isObj);
  if (!strOf(data.verdict_ru, 500) || !(strOf(data.naturalness_ru, 500) || hasUsage)) throw new Error("Невалидный ответ модели: нет вердикта");
  const d = data, usage = [];
  const byLemma = new Map((Array.isArray(d.target_usage) ? d.target_usage : []).filter(isObj).map(u => [norm(u.lemma), u]));
  for (const lemma of lemmas) {
    const m = byLemma.get(norm(lemma)), used = usesLemma(userText, lemma);
    usage.push({ lemma, used, natural: used && m?.natural === true, note_ru: clean(m?.note_ru) });
  }
  return { verdict_ru: clean(d.verdict_ru), naturalness_ru: clean(d.naturalness_ru), target_usage: usage, quote_fix: verifyQuoteFix(d.quote_fix, userText), stronger_phrase_en: clean(d.stronger_phrase_en) };
}
export function buildRegisterCheckPrompt({ b1, target, text, hint, attempt = 1 }) {
  const system = [
    "You are an academic writing coach (IELTS Task 2, B1 to C1 register upgrade). Judge ONE rewritten sentence. Do NOT give an IELTS Band or any numeric score.",
    "Return ONLY JSON: {\"verdict_ru\": string, \"target_used\": boolean, \"register_ok\": boolean, \"hedging_ok\": boolean, \"good_ru\": string, \"quote_fix\": {\"bad_quote\": string, \"better\": string, \"why_ru\": string} | null}.",
    "register_ok = precise, natural academic C1 (not just longer). bad_quote MUST be copied verbatim from the learner's sentence; otherwise null. Write explanations in Russian."
  ].join("\n");
  return { system, user: JSON.stringify({ original_b1: b1, target_word: target, hedging_hint: hint, attempt, learner_text: String(text).slice(0, 1000) }) };
}
export function parseRegisterCheck(data, userText, lemma) {
  if (!isObj(data) || !strOf(data.verdict_ru, 500) || typeof data.target_used !== "boolean" || typeof data.register_ok !== "boolean") throw new Error("Невалидный ответ модели: неполная проверка");
  const d = data, used = usesLemma(userText, lemma);
  return { verdict_ru: clean(d.verdict_ru), target_used: used && d.target_used === true, register_ok: d.register_ok === true, hedging_ok: d.hedging_ok === true, good_ru: clean(d.good_ru), quote_fix: verifyQuoteFix(d.quote_fix, userText) };
}

/* ---- черновики на отложенную проверку (localStorage, ≤30) ---- */
export function readDrafts(storage) {
  try {
    const list = JSON.parse(storage.getItem(DRAFTS_KEY) || "[]");
    return (Array.isArray(list) ? list : []).filter(d => isObj(d) && typeof d.id === "string" && ["speaking", "register"].includes(d.mode) && typeof d.user_text === "string").slice(-DRAFTS_MAX);
  } catch { return []; }
}
export function saveDraft(storage, draft, now = Date.now()) {
  const rec = { id: strOf(draft.id, 60) || `d${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, mode: draft.mode === "register" ? "register" : "speaking", created_at: now,
    question_en: strOf(draft.question_en, 400), target_keys: (draft.target_keys || []).map(x => strOf(x, 300)).filter(Boolean).slice(0, 3), target_lemmas: (draft.target_lemmas || []).map(x => strOf(x, 80)).filter(Boolean).slice(0, 3), user_text: strOf(draft.user_text, 2000) };
  if (draft.b1_sentence) rec.b1_sentence = strOf(draft.b1_sentence, 300);
  const list = readDrafts(storage).filter(d => d.id !== rec.id); list.push(rec);
  storage.setItem(DRAFTS_KEY, JSON.stringify(list.slice(-DRAFTS_MAX))); return rec;
}
export function removeDraft(storage, id) { storage.setItem(DRAFTS_KEY, JSON.stringify(readDrafts(storage).filter(d => d.id !== id))); }

/* ---- учёт применённых слов: профиль или событие ---- */
export function reportOutputUsage(app, payload, doc = globalThis.document) {
  const lemmas = [...new Set((payload?.lemmas || []).filter(Boolean))]; if (!lemmas.length) return false;
  const detail = { lemmas, cardKeys: lemmas.map(l => (payload.cardKeys || [])[(payload.lemmas || []).indexOf(l)] || ""), mode: payload.mode || "" };
  if (typeof app?.profile?.recordOutputUsage === "function") { Promise.resolve(app.profile.recordOutputUsage(detail)).catch(() => {}); return true; }
  doc?.dispatchEvent?.(new CustomEvent("ear:outputused", { detail })); return true;
}

/* ---- обратный отсчёт (без DOM) ---- */
export class Countdown {
  constructor({ seconds = SPEAKING_SECONDS, now = () => Date.now(), setInterval: si = globalThis.setInterval.bind(globalThis), clearInterval: ci = globalThis.clearInterval.bind(globalThis), onTick = () => {}, onDone = () => {} } = {}) {
    Object.assign(this, { seconds, now, si, ci, onTick, onDone }); this.state = "idle"; this.activeMs = 0; this.since = 0; this.timer = null;
  }
  get elapsedSec() { return (this.activeMs + (this.state === "running" ? this.now() - this.since : 0)) / 1000; }
  get remainingSec() { return Math.max(0, this.seconds - this.elapsedSec); }
  start() { if (this.state === "running") return; if (this.state === "done") this.reset(); this.since = this.now(); this.state = "running"; this.timer = this.si(() => this.tick(), 250); this.onTick(this); }
  tick() { if (this.state !== "running") return; if (this.remainingSec <= 0) { this.stopTimer(); this.state = "done"; this.activeMs = this.seconds * 1000; this.onTick(this); this.onDone(this); } else this.onTick(this); }
  pause() { if (this.state !== "running") return; this.activeMs += this.now() - this.since; this.state = "paused"; this.stopTimer(); this.onTick(this); }
  reset() { this.stopTimer(); this.state = "idle"; this.activeMs = 0; this.onTick(this); }
  stopTimer() { if (this.timer !== null) { this.ci(this.timer); this.timer = null; } }
  destroy() { this.stopTimer(); this.state = "idle"; }
}

/* ---------------- UI ---------------- */
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const btn = (text, cls, fn) => { const b = h("button", cls, text); b.type = "button"; if (fn) b.addEventListener("click", fn); return b; };

export function installIelts(app) {
  if (app.ielts) return app.ielts;
  let snapshot = { total: 0, collocation_cloze: 0, paraphrase_match: 0, speaking_prompt: 0, register_upgrade: 0 };
  const cache = () => app.aiTutor?.ieltsCache || null;
  const status = async () => {
    const c = cache(); if (!c) return snapshot;
    try { snapshot = countDrills(await c.listDrills()); } catch { /* кэш недоступен */ }
    document.dispatchEvent(new CustomEvent("ear:ieltsstatus", { detail: { ...snapshot } }));
    return snapshot;
  };
  const dlg = h("dialog", "bottom-sheet ielts-dialog"); dlg.id = "dialog-ielts-lab"; dlg.setAttribute("aria-label", "IELTS Lab");
  document.body.append(dlg);
  let session = null, out = null, dict = null, countdown = null, genCtl = null, running = false, genText = "", lastResult = "";
  const disposeOutput = () => { try { dict?.dispose?.(); } catch { /* ok */ } dict = null; countdown?.destroy(); countdown = null; };

  let checkCtl = null, checkSeq = 0;
  const cancelChecks = () => { checkCtl?.abort(); checkSeq++; checkCtl = null; };
  const beginCheck = () => { cancelChecks(); checkCtl = new AbortController(); return { seq: checkSeq, signal: checkCtl.signal }; };
  const alive = seq => seq === checkSeq && dlg.open;
  const stopGen = () => { genCtl?.abort(); genCtl = null; };
  const close = () => { try { dlg.close(); } catch { /* уже закрыт */ } };
  dlg.addEventListener("close", () => { cancelChecks(); stopGen(); disposeOutput(); running = false; session = null; out = null; });
  window.addEventListener("pagehide", () => { cancelChecks(); stopGen(); disposeOutput(); });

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
    for (const [type, title, sub] of [["collocation_cloze", "Academic Collocation Cloze", "Reading / Writing · Ввод → 1 из 4"], ["paraphrase_match", "Paraphrase Match", "Reading T/F/NG & Headings"], ["speaking_prompt", "Speaking 45s", "Part 2 / Part 3 · 2–3 слова дня"], ["register_upgrade", "Register Upgrade", "Writing Task 2 · B1 → C1 + hedging"]]) {
      const t = btn("", "ielts-tile", () => (type === "speaking_prompt" ? startSpeaking() : type === "register_upgrade" ? startRegister() : startType(type)).catch(e => app.notify(e.message)));
      t.append(h("strong", "", title), h("span", "ielts-sub", sub), h("span", "ielts-count", type === "speaking_prompt" ? `Готово: ${snapshot[type]} · офлайн-вопросов: ${OFFLINE_QUESTIONS.length}` : `Готово офлайн: ${snapshot[type]}`));
      tiles.append(t);
    }
    body.append(tiles);
    const prep = h("section", "ielts-prep");
    prep.append(h("h3", "", "Офлайн-запас"));
    const sel = h("select", "ielts-select"); sel.setAttribute("aria-label", "Тип заданий");
    for (const [v, t] of [["collocation_cloze", "Коллокации"], ["paraphrase_match", "Перефраз"], ["speaking_prompt", "Speaking"], ["register_upgrade", "Writing B1→C1"], ["mix", "Микс (по 2)"]]) { const o = h("option", "", t); o.value = v; sel.append(o); }
    const go = btn("⚡ Подготовить пакет (8 заданий)", "ielts-primary"), cancel = btn("Отменить", "ielts-secondary"), st = h("p", "ielts-status", genText || lastResult); st.setAttribute("aria-live", "polite");
    cancel.hidden = !running; go.disabled = running;
    go.addEventListener("click", async () => {
      const type = sel.value; running = true; go.disabled = true; cancel.hidden = false; genCtl = new AbortController();
      try {
        const r = await prepareBatchWith({ pool: app.srs?.getIeltsPool?.() || [], cache: cache(), callJson: o => app.aiTutor.callJson(o), type: type === "mix" ? "mix" : type, count: 8, signal: genCtl.signal, onStatus: t => { genText = t; st.textContent = t; } });
        lastResult = describeBatch(r);
      } catch (e) { lastResult = e?.name === "AbortError" ? "Генерация отменена." : "Не удалось подготовить пакет: " + (e?.message || e); }
      running = false; genText = ""; genCtl = null; await status(); if (dlg.open && !session) render();
    });
    cancel.addEventListener("click", stopGen);
    const row = h("div", "ielts-row"); row.append(sel, go, cancel);
    prep.append(row, st);
    if (!app.aiTutor?.hasKeys?.()) prep.append(h("p", "ielts-note", "Для генерации нужен API-ключ ИИ (Настройки → Система и ИИ)."));
    body.append(prep);
    const drafts = readDrafts(localStorage);
    if (drafts.length) body.append(draftsPanel(drafts));
    if (snapshot.total === 0) {
      const empty = h("section", "ielts-empty");
      empty.append(h("p", "", "Подключите сеть и нажмите «Подготовить пакет», чтобы задания работали в метро офлайн."),
        btn("Быстрый офлайн-режим (без ИИ)", "ielts-secondary", () => startOffline()));
      body.append(empty);
    }
    dlg.replaceChildren(header(""), body);
  }
  /* ---------- v2.5: Output (Speaking 45s / Register Upgrade) ---------- */
  const online = () => globalThis.navigator?.onLine !== false;
  const canAi = () => online() && Boolean(app.aiTutor?.hasKeys?.()) && typeof app.aiTutor?.callJson === "function";
  const poolNow = () => app.srs?.getIeltsPool?.() || [];
  const meaningOf = key => (poolNow().find(c => c.key === key)?.translation) || "";
  function archiveOutputButton(getPayload) {
    const button = btn("★ В Архив фраз", "ielts-archive-phrase", async () => {
      if (!app.zone?.savePhrase) { app.notify("Архив фраз ещё загружается."); return; }
      const payload = getPayload();
      if (!String(payload?.text || "").trim()) { app.notify("Сначала сохраните свой ответ."); return; }
      button.disabled = true;
      try { await app.zone.savePhrase({ sourceType: "ielts", ...payload }); }
      catch (error) { app.notify("Не удалось сохранить фразу: " + error.message); }
      finally { button.disabled = false; }
    });
    return button;
  }
  function draftsPanel(drafts) {
    const box = h("details", "ielts-drafts"); box.append(h("summary", "", `Черновики на проверку: ${drafts.length}`));
    for (const d of drafts) {
      const row = h("div", "ielts-draft"); row.append(h("p", "ielts-muted", `${d.mode === "speaking" ? "Speaking" : "Register"} · ${(d.question_en || d.b1_sentence || "").slice(0, 90)}`));
      const res = h("p", "ielts-status", ""); res.setAttribute("aria-live", "polite");
      const go = btn("✦ Проверить в ИИ", "ielts-secondary", async () => {
        if (!canAi()) { res.textContent = "Нужна сеть и API-ключ ИИ."; return; }
        go.disabled = true; res.textContent = "Проверяю…";
        const { seq, signal } = beginCheck(), submittedText = String(d.user_text || "").trim();
        try {
          if (d.mode === "speaking") {
            const p = buildSpeakingCheckPrompt({ question: d.question_en, part: "", targets: d.target_lemmas, text: submittedText }), r = await app.aiTutor.callJson({ system: p.system, user: p.user, signal, profile: "deep", temperature: OUTPUT_CHECK_TEMPERATURE, timeoutMs: OUTPUT_CHECK_TIMEOUT_MS, maxTokens: OUTPUT_CHECK_MAX_TOKENS });
            if (!alive(seq)) return;
            const c = parseSpeakingCheck(r.data, submittedText, d.target_lemmas); res.textContent = [c.verdict_ru, c.naturalness_ru, c.quote_fix ? `«${c.quote_fix.bad_quote}» → «${c.quote_fix.better}»` : ""].filter(Boolean).join(" · ");
            const good = c.target_usage.filter(u => u.used && u.natural).map(u => u.lemma); if (good.length) reportOutputUsage(app, { lemmas: good, cardKeys: d.target_keys, mode: "speaking" });
          } else {
            const lemma = d.target_lemmas[0] || "", p = buildRegisterCheckPrompt({ b1: d.b1_sentence, target: lemma, text: submittedText, hint: "" }), r = await app.aiTutor.callJson({ system: p.system, user: p.user, signal, profile: "deep", temperature: OUTPUT_CHECK_TEMPERATURE, timeoutMs: OUTPUT_CHECK_TIMEOUT_MS, maxTokens: OUTPUT_CHECK_MAX_TOKENS });
            if (!alive(seq)) return;
            const c = parseRegisterCheck(r.data, submittedText, lemma); res.textContent = [c.verdict_ru, c.good_ru, c.quote_fix ? `«${c.quote_fix.bad_quote}» → «${c.quote_fix.better}»` : ""].filter(Boolean).join(" · ");
            if (c.target_used && c.register_ok) reportOutputUsage(app, { lemmas: [lemma], cardKeys: d.target_keys, mode: "register" });
          }
          if (!alive(seq)) return;
          removeDraft(localStorage, d.id);
        } catch (e) {
          if (e?.name === "AbortError" || !alive(seq)) return;
          res.textContent = "Не удалось проверить (черновик сохранён): " + (e?.message || e); go.disabled = false;
        }
      });
      if (!online()) go.disabled = true;
      row.append(go, btn("Удалить", "ielts-secondary", () => { removeDraft(localStorage, d.id); render(); }), res); box.append(row);
    }
    return box;
  }
  async function startSpeaking() {
    const pool = poolNow(), items = [];
    let cached = []; try { cached = pickSessionDrills(await cache().listDrills(), "speaking_prompt", 3); } catch { /* кэш недоступен */ }
    for (const d of cached) items.push({ id: d.key, drill: d, part: d.payload.part, question_en: d.payload.question_en, cues_ru: d.payload.cues_ru || [], offline: false,
      targets: d.payload.target_lemmas.map((lemma, i) => ({ lemma, cardKey: d.payload.target_keys[i] || "", meaning_ru: meaningOf(d.payload.target_keys[i]) })) });
    if (items.length < 3) {
      const used = new Set(items.flatMap(x => x.targets.map(t => t.cardKey))), left = pool.filter(c => !used.has(c.key));
      for (const q of shuffle(OFFLINE_QUESTIONS).slice(0, 3 - items.length)) {
        const t = pickSpeakingTargets(left.filter(c => !items.some(x => x.targets.some(y => y.cardKey === c.key))), 3); if (!t.length) break;
        items.push({ id: q.id, part: q.part, question_en: q.question_en, cues_ru: q.cues_ru, offline: true, targets: t });
      }
    }
    if (!items.length) { app.notify("Нужно минимум 2 слова в колоде IELTS/книг для Speaking."); return; }
    out = { kind: "speaking", items, index: 0, used: new Set(), keys: new Map() }; render();
  }
  async function startRegister() {
    let list = []; try { list = pickSessionDrills(await cache().listDrills(), "register_upgrade", 5); } catch { /* кэш недоступен */ }
    if (!list.length) { app.notify("Нет заданий Writing B1→C1: подготовьте пакет (нужны сеть и ключ ИИ)."); return; }
    out = { kind: "register", items: list, index: 0, used: new Set(), keys: new Map() }; render();
  }
  function weakChip(cardKey) {
    const b = btn("↺ В повтор SRS", "ielts-chip", async () => { b.disabled = true; try { const ok = await app.srs?.flagOutputWeak?.(cardKey); app.notify(ok ? "Слово вернётся в ближайший повтор" : "Слово уже в очереди повторов"); } catch (e) { app.notify(e.message); } });
    return b;
  }
  function micFor(textarea, continuous) {
    const mic = btn("🎤 Надиктовать (EN)", "ielts-secondary"), SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (app.aiTutor?.attachDictation && SR) { try { dict?.dispose?.(); } catch { /* ok */ } dict = app.aiTutor.attachDictation(mic, textarea, { lang: "en-US", continuous, dialogEl: dlg, maxMs: 120000 }); }
    else { mic.disabled = true; mic.title = "Голосовой ввод недоступен"; }
    return { mic, supported: Boolean(SR && app.aiTutor?.attachDictation) };
  }
  const outputNext = () => { out.index++; render(); };
  function renderSpeaking() {
    const it = out.items[out.index], body = h("div", "ielts-body");
    body.append(h("span", "ielts-badge", it.part)); if (it.offline) body.append(h("span", "ielts-badge", "Офлайн-вопрос"));
    body.append(h("p", "ielts-stem", it.question_en));
    if (it.cues_ru?.length) body.append(h("p", "ielts-muted", it.cues_ru.join(" · ")));
    const chips = h("div", "ielts-chips"), chipEls = new Map();
    for (const t of it.targets) {
      const c = btn(t.lemma, "ielts-chip"), hint = h("span", "ielts-chip-hint", t.meaning_ru || ""); hint.hidden = true;
      c.addEventListener("click", () => { if (t.meaning_ru) hint.hidden = !hint.hidden; });
      const wrap = h("span", "ielts-chipwrap"); wrap.append(c, hint); chips.append(wrap); chipEls.set(t.lemma, c);
    }
    body.append(chips, h("p", "ielts-note", "Постарайся вплести 2–3 слова органично — если какое-то не ложится в мысль, лучше не натягивать его искусственно."));
    const clock = h("span", "ielts-clock", "00:45"), trow = h("div", "ielts-row ielts-timer");
    const ta = h("textarea", "ielts-input ielts-textarea"); ta.rows = 5; ta.maxLength = 1500; ta.placeholder = "Говорите или печатайте ответ (EN)"; ta.setAttribute("autocapitalize", "none"); ta.spellcheck = false;
    const startB = btn("Старт", "ielts-primary"), resetB = btn("Сброс", "ielts-secondary");
    const note = h("p", "ielts-status", ""); note.setAttribute("aria-live", "polite");
    countdown = new Countdown({ seconds: SPEAKING_SECONDS, onTick: c => { clock.textContent = fmt(c.remainingSec); startB.textContent = c.state === "running" ? "Пауза" : c.state === "paused" ? "Дальше" : "Старт"; },
      onDone: () => { try { dict?.stop?.(); } catch { /* ok */ } note.textContent = "Время вышло — текст сохранён, можно дописать или проверить."; } });
    startB.addEventListener("click", () => { if (countdown.state === "running") countdown.pause(); else countdown.start(); });
    resetB.addEventListener("click", () => { countdown.reset(); clock.textContent = "00:45"; });
    trow.append(clock, startB, resetB);
    const { mic, supported } = micFor(ta, true);
    if (!supported) note.textContent = "Голосовой ввод недоступен (офлайн или браузер) — используйте клавиатуру или диктовку Android.";
    const markUsed = () => { const det = detectUsedWords(ta.value, it.targets.map(t => t.lemma)); for (const [l, el] of chipEls) el.classList.toggle("ielts-chip-used", Boolean(det[l])); return det; };
    ta.addEventListener("input", markUsed); ta.addEventListener("focus", () => { try { ta.scrollIntoView({ block: "center", behavior: "smooth" }); } catch { /* ok */ } });
    const actions = h("div", "ielts-row"); body.append(trow, ta, actions, note);
    actions.append(mic);
    const result = h("div", "ielts-feedback"); result.hidden = true; body.append(result);
    const lemmas = it.targets.map(t => t.lemma), keys = it.targets.map(t => t.cardKey);
    let firstAttempt = "";
    const archive = () => archiveOutputButton(() => ({ text: ta.value.trim(), firstAttempt: firstAttempt || ta.value.trim(), source: "IELTS Speaking 45s", note: it.question_en, targetLemmas: lemmas }));
    const showResult = (nodes) => { result.hidden = false; result.replaceChildren(...nodes, h("p", "ielts-muted", "Распознавание речи автокорректирует текст — проверяем выбор слов, сочетаемость и естественность устной речи, а не произношение."), archive(), btn(out.index + 1 >= out.items.length ? "Завершить" : "Дальше", "ielts-primary", outputNext)); result.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); };
    const needText = () => { if (ta.value.trim().length < 8) { note.textContent = "Сначала скажите или напишите ответ."; return false; } return true; };
    const selfCheck = btn("Самопроверка слов", "ielts-secondary", () => {
      if (!needText()) return; try { dict?.stop?.(); } catch { /* ok */ } countdown.pause(); if (!firstAttempt) firstAttempt = ta.value.trim();
      const det = markUsed(), nodes = [h("p", "ielts-verdict", "Какие слова вы применили естественно?")], boxes = [];
      for (const t of it.targets) {
        const row = h("label", "ielts-toggle"), cb = h("input"); cb.type = "checkbox"; cb.disabled = !det[t.lemma]; boxes.push([t, cb]);
        row.append(cb, document.createTextNode(` ${t.lemma} — ${det[t.lemma] ? "найдено в тексте" : "не найдено"}`)); nodes.push(row);
        if (!det[t.lemma]) nodes.push(weakChip(t.cardKey));
      }
      nodes.push(btn("Засчитать выбранные", "ielts-secondary", () => { const ls = boxes.filter(([, c]) => c.checked).map(([t]) => t); if (ls.length) { reportOutputUsage(app, { lemmas: ls.map(t => t.lemma), cardKeys: ls.map(t => t.cardKey), mode: "speaking" }); app.notify("Слова учтены в профиле"); } }));
      showResult(nodes);
    });
    actions.append(selfCheck);
    if (canAi()) {
      const check = btn("✦ Проверить естественность", "ielts-primary", async () => {
        if (!needText()) return; try { dict?.stop?.(); } catch { /* ok */ } countdown.pause(); check.disabled = true; note.textContent = "Проверяю…";
        const submittedText = ta.value.trim(), { seq, signal } = beginCheck(); if (!firstAttempt) firstAttempt = submittedText;
        try {
          const p = buildSpeakingCheckPrompt({ question: it.question_en, part: it.part, targets: lemmas, text: submittedText }), r = await app.aiTutor.callJson({ system: p.system, user: p.user, signal, profile: "deep", temperature: OUTPUT_CHECK_TEMPERATURE, timeoutMs: OUTPUT_CHECK_TIMEOUT_MS, maxTokens: OUTPUT_CHECK_MAX_TOKENS });
          if (!alive(seq)) return;
          const c = parseSpeakingCheck(r.data, submittedText, lemmas), nodes = [];
          if (c.verdict_ru) nodes.push(h("p", "ielts-verdict", c.verdict_ru)); if (c.naturalness_ru) nodes.push(h("p", "ielts-muted", c.naturalness_ru));
          const ul = h("ul", "ielts-why"); const good = [];
          for (const u of c.target_usage) { const li = h("li"), ok = u.used && u.natural; li.append(h("strong", ok ? "ielts-ok" : "", `${ok ? "✓" : "○"} ${u.lemma}`), document.createTextNode(u.note_ru ? " — " + u.note_ru : u.used ? "" : " — не использовано")); if (!ok) li.append(weakChip(it.targets.find(t => t.lemma === u.lemma)?.cardKey || "")); else good.push(u.lemma); ul.append(li); }
          nodes.push(ul);
          if (c.quote_fix) { const q = h("p", "ielts-anchor"); q.append(document.createTextNode("«" + c.quote_fix.bad_quote + "» → "), h("strong", "", "«" + c.quote_fix.better + "»"), document.createTextNode(c.quote_fix.why_ru ? " — " + c.quote_fix.why_ru : "")); nodes.push(q); }
          if (c.stronger_phrase_en) nodes.push(h("p", "ielts-anchor", "Сильнее: " + c.stronger_phrase_en));
          if (good.length) reportOutputUsage(app, { lemmas: good, cardKeys: good.map(l => keys[lemmas.indexOf(l)]), mode: "speaking" });
          note.textContent = ""; showResult(nodes);
        } catch (e) { if (e?.name === "AbortError" || !alive(seq)) return; check.disabled = false; note.textContent = "Не удалось проверить: " + (e?.message || e); }
      });
      actions.append(check);
    } else {
      note.textContent ||= online() ? "Нет API-ключа ИИ — можно сохранить черновик или сделать самопроверку." : "Офлайн: сохраните черновик — проверка в ИИ позже, когда появится сеть.";
      actions.append(btn("💾 Сохранить черновик", "ielts-secondary", () => { if (!needText()) return; saveDraft(localStorage, { mode: "speaking", question_en: it.question_en, target_keys: keys, target_lemmas: lemmas, user_text: ta.value }); note.textContent = "Черновик сохранён."; app.notify("Черновик сохранён"); }));
    }
    actions.append(btn("Пропустить", "ielts-secondary", outputNext));
    return body;
  }
  const fmt = sec => { const s = Math.max(0, Math.ceil(sec)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
  function renderRegister() {
    const d = out.items[out.index], p = d.payload, lemma = p.target_lemma, body = h("div", "ielts-body");
    let attempt = 1, revealed = false, lastFix = null, firstAttempt = "";
    body.append(h("span", "ielts-badge", "Writing Task 2 · B1 → C1"), h("p", "ielts-stem", p.b1_sentence));
    if (p.task_hint_ru) body.append(h("p", "ielts-muted", p.task_hint_ru));
    const chipRow = h("div", "ielts-chips"), chip = btn(lemma, "ielts-chip"), hint = h("span", "ielts-chip-hint", meaningOf(d.card_key)); hint.hidden = true;
    chip.addEventListener("click", () => { if (hint.textContent) hint.hidden = !hint.hidden; }); const wrap = h("span", "ielts-chipwrap"); wrap.append(chip, hint); chipRow.append(wrap); body.append(chipRow);
    const cue = h("p", "ielts-hint", "Hedging: " + p.hedging_cue_en); cue.hidden = true; body.append(btn("Подсказка по hedging", "ielts-secondary", () => { cue.hidden = !cue.hidden; }), cue);
    const lab = h("label", "ielts-label", "Перепиши в точный академический C1 (EN)"), ta = h("textarea", "ielts-input ielts-textarea"); ta.rows = 4; ta.maxLength = 600; ta.spellcheck = false; ta.setAttribute("enterkeyhint", "done"); ta.setAttribute("autocapitalize", "none"); lab.append(ta); body.append(lab);
    ta.addEventListener("focus", () => { try { ta.scrollIntoView({ block: "center", behavior: "smooth" }); } catch { /* ok */ } });
    const note = h("p", "ielts-status", ""); note.setAttribute("aria-live", "polite"); const actions = h("div", "ielts-row"), result = h("div", "ielts-feedback"); result.hidden = true;
    const { mic } = micFor(ta, false); actions.append(mic);
    const reveal = () => { revealed = true; const nodes = [h("p", "ielts-verdict", "Эталон C1"), h("p", "ielts-anchor", p.model_c1)]; const ul = h("ul", "ielts-why"); for (const c of p.checklist_ru) ul.append(h("li", "", c)); nodes.push(ul); return nodes; };
    const finishRow = () => btn(out.index + 1 >= out.items.length ? "Завершить" : "Дальше", "ielts-primary", outputNext);
    const archive = () => archiveOutputButton(() => ({ text: ta.value.trim(), firstAttempt: firstAttempt || ta.value.trim(), source: "IELTS Register Upgrade", note: p.b1_sentence, targetLemmas: [lemma], cardKey: d.card_key }));
    const show = nodes => { result.hidden = false; result.replaceChildren(...nodes, archive()); result.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); };
    const needText = () => { if (ta.value.trim().length < 8) { note.textContent = "Сначала напишите свой вариант."; return false; } return true; };
    const rewrite = () => btn("↻ Переписать с учётом правки (2-я попытка)", "ielts-primary", () => { attempt = 2; result.hidden = true; note.textContent = "Доработайте вариант с учётом правки."; ta.focus(); });
    if (canAi()) {
      const check = btn("✦ Проверить", "ielts-primary", async () => {
        if (!needText()) return; check.disabled = true; note.textContent = "Проверяю…";
        const submittedText = ta.value.trim(), { seq, signal } = beginCheck(); if (!firstAttempt) firstAttempt = submittedText;
        try {
          const pr = buildRegisterCheckPrompt({ b1: p.b1_sentence, target: lemma, text: submittedText, hint: p.hedging_cue_en, attempt }), r = await app.aiTutor.callJson({ system: pr.system, user: pr.user, signal, profile: "deep", temperature: OUTPUT_CHECK_TEMPERATURE, timeoutMs: OUTPUT_CHECK_TIMEOUT_MS, maxTokens: OUTPUT_CHECK_MAX_TOKENS });
          if (!alive(seq)) return;
          const c = parseRegisterCheck(r.data, submittedText, lemma), nodes = [];
          if (c.verdict_ru) nodes.push(h("p", "ielts-verdict", c.verdict_ru));
          nodes.push(h("p", c.target_used ? "ielts-ok" : "ielts-muted", (c.target_used ? "✓ " : "○ ") + `слово ${lemma}`), h("p", c.register_ok ? "ielts-ok" : "ielts-muted", (c.register_ok ? "✓ " : "○ ") + "регистр C1"), h("p", c.hedging_ok ? "ielts-ok" : "ielts-muted", (c.hedging_ok ? "✓ " : "○ ") + "hedging"));
          if (c.good_ru) nodes.push(h("p", "ielts-muted", c.good_ru));
          if (c.target_used && c.register_ok && !out.used.has(d.key)) { out.used.add(d.key); reportOutputUsage(app, { lemmas: [lemma], cardKeys: [d.card_key], mode: "register" }); }
          if (!c.target_used) nodes.push(weakChip(d.card_key));
          lastFix = c.quote_fix;
          if (c.quote_fix) { const q = h("p", "ielts-anchor"); q.append(document.createTextNode("«" + c.quote_fix.bad_quote + "» → "), h("strong", "", "«" + c.quote_fix.better + "»"), document.createTextNode(c.quote_fix.why_ru ? " — " + c.quote_fix.why_ru : "")); nodes.push(q); }
          if (c.quote_fix && attempt === 1) nodes.push(rewrite()); else { nodes.push(...reveal(), finishRow()); }
          note.textContent = ""; check.disabled = false; show(nodes);
        } catch (e) { if (e?.name === "AbortError" || !alive(seq)) return; check.disabled = false; note.textContent = "Не удалось проверить: " + (e?.message || e); }
      });
      actions.append(check);
    } else {
      note.textContent = online() ? "Нет API-ключа ИИ — доступны самопроверка и черновик." : "Офлайн: сохраните черновик или сделайте самопроверку.";
      actions.append(btn("💾 Сохранить черновик", "ielts-secondary", () => { if (!needText()) return; saveDraft(localStorage, { mode: "register", question_en: p.b1_sentence, b1_sentence: p.b1_sentence, target_keys: [d.card_key], target_lemmas: [lemma], user_text: ta.value }); note.textContent = "Черновик сохранён."; app.notify("Черновик сохранён"); }));
    }
    actions.append(btn("Самопроверка", "ielts-secondary", () => {
      if (!needText()) return; if (!firstAttempt) firstAttempt = ta.value.trim(); const nodes = [...reveal()], det = usesLemma(ta.value, lemma);
      const row = h("label", "ielts-toggle"), cb = h("input"); cb.type = "checkbox"; cb.disabled = !det; row.append(cb, document.createTextNode(` ${lemma} — ${det ? "применено; естественно ли?" : "не найдено в тексте"}`)); nodes.push(row);
      if (!det) nodes.push(weakChip(d.card_key));
      nodes.push(btn("Засчитать", "ielts-secondary", () => { if (cb.checked && !out.used.has(d.key)) { out.used.add(d.key); reportOutputUsage(app, { lemmas: [lemma], cardKeys: [d.card_key], mode: "register" }); app.notify("Слово учтено в профиле"); } }), finishRow()); show(nodes);
    }));
    body.append(actions, note, result);
    return body;
  }
  async function finishOutput() {
    const o = out, body = h("div", "ielts-body"); disposeOutput();
    const cached = o.items.filter(x => x.drill || x.payload).map(x => x.drill || x);
    if (cached.length && cache()) await cache().putDrills(cached.map(x => ({ ...x, last_used_at: Date.now() }))).catch(() => {});
    await status();
    document.dispatchEvent(new CustomEvent("ear:ieltscomplete", { detail: { mode: "speaking", used: o.used.size } }));
    body.append(h("h3", "", "Готово"), h("p", "", `Слов применено в ответах: ${o.used.size}`), h("p", "ielts-muted", "Итог по критериям — в разборах; общий балл не выставляется."));
    const endRow = h("div", "ielts-row"); endRow.append(btn("К словам", "ielts-secondary", close)); body.append(endRow);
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
  function begin(list) { out = null; session = new IeltsSession({ drills: list, cache: cache(), srs: app.srs }); render(); }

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
    document.dispatchEvent(new CustomEvent("ear:ieltscomplete", { detail: { mode: "drill", total: sum.total } }));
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
    cancelChecks();
    disposeOutput();
    if (out) {
      if (out.index >= out.items.length) { void finishOutput(); return; }
      dlg.replaceChildren(header(`${out.index + 1} / ${out.items.length}`), out.kind === "speaking" ? renderSpeaking() : renderRegister()); return;
    }
    if (!session) return hub();
    if (session.finished) { void finish(); return; }
    const s = session, body = s.drill.type === "collocation_cloze" ? renderCloze() : renderParaphrase();
    dlg.replaceChildren(header(`${s.index + 1} / ${s.total}`), body);
    dlg.querySelector(".ielts-body")?.scrollTo?.(0, 0);
  }
  const api = {
    async open() { session = null; out = null; await status(); render(); if (!dlg.open) dlg.showModal(); },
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


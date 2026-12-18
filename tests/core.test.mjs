// Автотесты ядра earApp (v3.0). Только node:test и node:assert/strict, без внешних зависимостей.
// Запуск: node --test tests/core.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

const srs = await import("../public/js/srs.js");
const ielts = await import("../public/js/ielts.js");
const { checkMeaningAnswer, scheduleCard, retrievability, pickTransferContext, makeCloze, contrastPair, planMerge, validateBackup, safeCell, normEn, mergeProfileValue } = srs;
const DAY = 86400000;

test("checkMeaningAnswer: for vs four → miss", () => {
  assert.equal(checkMeaningAnswer("for", { lemma: "four" }, { direction: "en" }).status, "miss");
});
test("checkMeaningAnswer: hor vs hour → miss", () => {
  assert.equal(checkMeaningAnswer("hor", { lemma: "hour" }, { direction: "en" }).status, "miss");
});
test("checkMeaningAnswer: colour vs color → exact", () => {
  assert.equal(checkMeaningAnswer("colour", { lemma: "color" }, { direction: "en" }).status, "exact");
});
test("checkMeaningAnswer: to mitigate vs mitigate → exact", () => {
  assert.equal(checkMeaningAnswer("to mitigate", { lemma: "mitigate" }, { direction: "en" }).status, "exact");
});
test("normEn не трогает короткие слова four/hour/rise", () => {
  assert.equal(normEn("four"), "four"); assert.equal(normEn("hour"), "hour"); assert.equal(normEn("rise"), "rise");
});
test("checkMeaningAnswer: other_sense побеждает fuzzy close", () => {
  const card = { lemma: "issue", translation: "издавать", senses: [{ meaning_ru: "сдавать" }, { meaning_ru: "издавать" }] };
  assert.equal(checkMeaningAnswer("сдавать", card).status, "other_sense");
});
test("checkMeaningAnswer: сдавать vs издавать → miss (v2.8.1: общий суффикс не даёт close)", () => {
  const r = checkMeaningAnswer("сдавать", { lemma: "issue", translation: "издавать" });
  assert.equal(r.status, "miss"); assert.notEqual(r.status, "exact");
});
test("checkMeaningAnswer: пустой и короткий ответ → miss", () => {
  assert.equal(checkMeaningAnswer("", { lemma: "issue", translation: "издавать" }).status, "miss");
  assert.equal(checkMeaningAnswer("да", { lemma: "issue", translation: "издавать" }).status, "miss");
});
test("checkMeaningAnswer: нумерация '1) ' игнорируется", () => {
  assert.equal(checkMeaningAnswer("1) издавать", { lemma: "issue", translation: "издавать" }).status, "exact");
});

const base = { lemma: "w", fsrs_state: "review", stability: 2, repetitions: 2, step_index: 0, consecutive_good: 1, active_passes: 0 };
test("scheduleCard: audio не увеличивает active_passes", () => {
  assert.equal(scheduleCard(base, "good", {}, Date.now(), "audio").active_passes, 0);
});
test("scheduleCard: active и l1_to_l2 увеличивают active_passes", () => {
  assert.equal(scheduleCard(base, "good", {}, Date.now(), "active").active_passes, 1);
  assert.equal(scheduleCard(base, "good", {}, Date.now(), "l1_to_l2").active_passes, 1);
});
test("scheduleCard: again в review и mastered обнуляет active_passes", () => {
  assert.equal(scheduleCard({ ...base, active_passes: 1 }, "again", {}, Date.now(), "active").active_passes, 0);
  assert.equal(scheduleCard({ ...base, fsrs_state: "mastered", stability: 100, active_passes: 2 }, "again", {}).active_passes, 0);
});
test("retrievability: правка updated_at без last_review_at не искажает R", () => {
  const now = 1_800_000_000_000;
  const card = { lemma: "w", fsrs_state: "review", stability: 5, interval_days: 5, due_at: now + 2 * DAY, created_at: now - 40 * DAY, updated_at: now - 30 * DAY };
  const edited = { ...card, updated_at: now - 1000 };
  assert.equal(retrievability(card, now), retrievability(edited, now));
  assert.ok(retrievability(card, now) < 1);
});
test("retrievability: last_review_at приоритетнее", () => {
  const now = 1_800_000_000_000, c = { lemma: "w", fsrs_state: "review", stability: 5, last_review_at: now - 5 * DAY, updated_at: now };
  assert.ok(retrievability(c, now) < 0.9);
});
test("migrateCard кэширует результат для того же объекта", () => {
  const raw = { key: "card:x", lemma: "x", due_at: 1000, updated_at: 5 };
  assert.deepEqual(srs.migrateCard(raw), srs.migrateCard(raw));
});

test("pickTransferContext: срабатывает при repetitions >= 2 и ротирует", () => {
  const card = { key: "card:mitigate", lemma: "mitigate", surface: "mitigate", context: "We mitigate risk.", repetitions: 2,
    contexts: [{ context: "They mitigated the damage." }, { context: "To mitigate harm, act." }] };
  const a = pickTransferContext(card), b = pickTransferContext(card);
  assert.ok(a.transfer); assert.notEqual(a.context, b.context);
  assert.equal(pickTransferContext({ ...card, key: "card:other", repetitions: 0, stability: 1 }).transfer, false);
});
test("makeCloze находит словоформы", () => {
  assert.ok(makeCloze({ lemma: "mitigate", context: "They mitigated the damage." }).matched);
  assert.ok(makeCloze({ lemma: "stop", context: "He was stopping." }).matched);
  assert.ok(makeCloze({ lemma: "carry", context: "She carried it." }).matched);
});
test("contrastPair не возвращает сестринскую карточку той же lemma", () => {
  const cards = [{ key: "card:bank", lemma: "bank", pos: "n" }, { key: "card:bank::bereg", lemma: "bank", pos: "n" }, { key: "card:bunk", lemma: "bunk", pos: "n" }];
  assert.equal(contrastPair(cards[0], cards).b.lemma, "bunk");
  assert.equal(contrastPair(cards[0], cards.slice(0, 2)), null);
});

const mk = o => ({ settings: [], progress: [], bookmarks: [], srs_cards: [], ...o });
test("planMerge: старый бэкап не стирает новые реликвии, награды, историю, Output и Fluency", () => {
  const imp = mk({ settings: [
    { key: "profile", value: { unlockedRelics: { a: 500, b: 100 }, comebackAwards: [{ date: "2026-01-01", gapDays: 6 }], outputSessionsDone: 1, outputWordsUsed: [{ lemma: "x", cardKey: "", lastUsedDate: "2026-01-01", count: 1 }], fluencyRuns: [] } },
    { key: "srs", value: { history: { "2026-01-01": 3 }, newHistory: {} } }] });
  const loc = mk({ settings: [
    { key: "profile", value: { unlockedRelics: { a: 300, c: 900 }, comebackAwards: [{ date: "2026-03-01", gapDays: 9 }], outputSessionsDone: 4, outputWordsUsed: [{ lemma: "y", cardKey: "", lastUsedDate: "2026-03-01", count: 2 }],
      fluencyRuns: [{ date: "2026-03-01", bookId: "b", chapterIndex: 0, words: 300, sec: 180, wpm: 100 }] } },
    { key: "srs", value: { history: { "2026-01-01": 10 }, newHistory: {} } }] });
  const w = planMerge(imp, loc).writes, pr = w.settings.find(r => r.key === "profile").value, hs = w.settings.find(r => r.key === "srs").value;
  assert.deepEqual(pr.unlockedRelics, { a: 300, b: 100, c: 900 });
  assert.equal(pr.comebackAwards.length, 2);
  assert.equal(pr.outputSessionsDone, 4); assert.equal(pr.outputWordsUsed.length, 2); assert.equal(pr.fluencyRuns.length, 1);
  assert.equal(hs.history["2026-01-01"], 10);
});
test("planMerge: объединяет senses/contexts и сохраняет transfer_example", () => {
  const imp = mk({ srs_cards: [{ key: "card:a", lemma: "a", updated_at: 1, due_at: 0, senses: [{ id: "s1", meaning_ru: "один" }], contexts: [{ context: "Old" }] }] });
  const loc = mk({ srs_cards: [{ key: "card:a", lemma: "a", updated_at: 5, due_at: 0, transfer_example: "Keep me", senses: [{ id: "s2", meaning_ru: "два" }], contexts: [{ context: "New" }] }] });
  const c = planMerge(imp, loc).writes.srs_cards[0];
  assert.equal(c.senses.length, 2); assert.equal(c.contexts.length, 2); assert.equal(c.transfer_example, "Keep me");
});
test("planMerge: не протаскивает чужое consentAccepted: true", () => {
  const imp = mk({ settings: [{ key: "ai", value: { consentAccepted: true, consentState: "accepted", geminiKey: "k" } }] });
  const loc = mk({ settings: [{ key: "ai", value: { consentState: "unset" } }] });
  const v = planMerge(imp, loc).writes.settings[0].value;
  assert.notEqual(v.consentAccepted, true); assert.equal(v.consentState, "unset"); assert.ok(!("geminiKey" in v));
});
test("validateBackup отвергает сырые ключи API в настройках ИИ", () => {
  assert.throws(() => validateBackup({ type: "ear_full_backup", schema_version: "1.0", exported_at: 1, settings: [{ key: "ai", value: JSON.parse('{"geminiKey":"k"}') }], progress: [], bookmarks: [], srs_cards: [] }));
});
test("mergeProfileValue: lastActiveDate берёт более позднюю", () => {
  assert.equal(mergeProfileValue({ lastActiveDate: "2026-03-05" }, { lastActiveDate: "2026-01-01" }).lastActiveDate, "2026-03-05");
});
test("safeCell нейтрализует формулы", () => {
  assert.equal(safeCell(" =1+1"), "' =1+1"); assert.equal(safeCell("\n+cmd"), "'\n+cmd"); assert.equal(safeCell("=SUM(A1)"), "'=SUM(A1)"); assert.equal(safeCell("hello"), "hello");
});

const card = { key: "card:mitigate", lemma: "mitigate", synonyms_en: ["alleviate"] };
const goodCloze = { cardKey: "card:mitigate", senseId: "", stem: "Governments introduced new subsidies to ____ the economic impact of the pandemic on small businesses.", answer: "mitigate", collocation_anchor: "impact of",
  distractors: [{ word: "abolish", why_wrong_ru: "x" }, { word: "diminish", why_wrong_ru: "y" }, { word: "conduct", why_wrong_ru: "z" }] };
test("validateClozeDrill: принимает валидное и отклоняет 2 пропуска / синоним-дистрактор", () => {
  assert.ok(ielts.validateClozeDrill(goodCloze, card).ok);
  assert.ok(!ielts.validateClozeDrill({ ...goodCloze, stem: goodCloze.stem + " and ____ more" }, card).ok);
  assert.ok(!ielts.validateClozeDrill({ ...goodCloze, distractors: [{ word: "alleviate", why_wrong_ru: "q" }, goodCloze.distractors[1], goodCloze.distractors[2]] }, card).ok);
});
test("validateParaphraseDrill: ровно один is_correct и реальный proof_sentence", () => {
  const passage = "Researchers found that urban green spaces substantially reduce summer temperatures in dense neighbourhoods. However, the effect depends on tree density, and small isolated parks contributed little to overall cooling in the study area.";
  const ok = { cardKey: "card:mitigate", senseId: "", passage, target_word: "reduce", proof_sentence: "the effect depends on tree density", options: [
    { id: "A", text: "Cooling depends on how many trees there are.", is_correct: true, trap_type: "", why_ru: "в" },
    { id: "B", text: "All parks cool cities equally.", is_correct: false, trap_type: "quantifier", why_ru: "в" },
    { id: "C", text: "Tree density is caused by cooler weather.", is_correct: false, trap_type: "reverse_cause", why_ru: "в" }] };
  assert.ok(ielts.validateParaphraseDrill(ok, card).ok);
  assert.ok(!ielts.validateParaphraseDrill({ ...ok, options: ok.options.map(o => ({ ...o, is_correct: true })) }, card).ok);
  assert.ok(!ielts.validateParaphraseDrill({ ...ok, proof_sentence: "Scientists proved that glaciers expand every single winter season" }, card).ok);
});
test("judgeClozeBatch: отбрасывает задание с valid_indices [0, 2]", async () => {
  const d = ielts.validateClozeDrill(goodCloze, card).drill, rng = () => 0.9999;
  const order = ielts.shuffle([0, 1, 2, 3], rng), pos = order.indexOf(0);
  const one = await ielts.judgeClozeBatch([d], async () => ({ data: { results: [{ id: 0, valid_indices: [pos] }] } }), { rng });
  const two = await ielts.judgeClozeBatch([d], async () => ({ data: { results: [{ id: 0, valid_indices: [pos, (pos + 1) % 4] }] } }), { rng });
  assert.equal(one.accepted.length, 1); assert.equal(two.accepted.length, 0);
});
test("judgeClozeBatch: сбой судьи не помечает verified", async () => {
  const d = ielts.validateClozeDrill(goodCloze, card).drill;
  const r = await ielts.judgeClozeBatch([d], async () => { throw new Error("429"); });
  assert.equal(r.judged, false); assert.equal(r.accepted.length, 0);
});
test("hasBandScore ловит Band 7.5", () => {
  assert.ok(ielts.hasBandScore("Your answer is Band 7.5")); assert.ok(!ielts.hasBandScore("Natural collocation choice."));
});

// ===== v2.8: регрессии 3-го аудита =====
const aiTutor = await import("../public/js/ai_tutor.js");
let readingMod = null; try { readingMod = await import("../public/js/reading.js"); } catch { /* модуль зависит от окружения приложения */ }

test("v2.8: parseSpeakingCheck / parseRegisterCheck не принимают пустой {}", () => {
  assert.throws(() => ielts.parseSpeakingCheck({}, "hello world"));
  assert.throws(() => ielts.parseRegisterCheck({}, "hello world"));
  assert.throws(() => ielts.parseSpeakingCheck(null, "hello world"));
  assert.throws(() => ielts.parseRegisterCheck({ verdict_ru: "ок", target_used: true }, "hello world", "x"));
  const s = ielts.parseSpeakingCheck({ verdict_ru: "Хорошо", naturalness_ru: "Естественно", target_usage: [] }, "I mitigate risk", ["mitigate"]);
  assert.equal(s.target_usage[0].used, true);
  const r = ielts.parseRegisterCheck({ verdict_ru: "Хорошо", target_used: true, register_ok: true }, "It may mitigate risk.", "mitigate");
  assert.equal(r.target_used, true);
});
test("v2.8: hasBandScore ловит русские оценки и не срабатывает на «3 слова»", () => {
  assert.equal(ielts.hasBandScore("Оценка: 7,5"), true);
  assert.equal(ielts.hasBandScore("Ваш балл 6 из 9"), true);
  assert.equal(ielts.hasBandScore("Использованы 3 слова"), false);
  assert.equal(ielts.hasBandScore("Осталось 45 секунд"), false);
});
test("v2.8: OUTPUT_CHECK_MAX_TOKENS = 6144", () => { assert.equal(ielts.OUTPUT_CHECK_MAX_TOKENS, 6144); });

const pPassage = "Researchers found that urban green spaces substantially reduce summer temperatures in dense neighbourhoods. However, the effect depends on tree density, and small isolated parks contributed little to overall cooling in the study area.";
const longProof = "the effect depends on tree density, and small isolated parks contributed little";
const mkPara = (proof, a, b, c) => ({ cardKey: "card:mitigate", senseId: "", passage: pPassage, target_word: "reduce", proof_sentence: proof, options: [
  { id: "A", text: a, is_correct: true, trap_type: "", why_ru: "в" }, { id: "B", text: b, is_correct: false, trap_type: "quantifier", why_ru: "в" }, { id: "C", text: c, is_correct: false, trap_type: "false", why_ru: "в" }] });
test("v2.8: validateParaphraseDrill отклоняет дословную копию ≥ 6 слов и length_bias", () => {
  const copy = ielts.validateParaphraseDrill(mkPara(longProof, "The effect depends on tree density, and small parks matter.", "All parks cool cities equally well here.", "Tree density is caused by cooler weather."), card);
  assert.equal(copy.ok, false); assert.equal(copy.reason, "verbatim_copy");
  const bias = ielts.validateParaphraseDrill(mkPara("the effect depends on tree density", "Cooling in a city depends mostly on how many mature trees are growing there overall.", "All parks cool.", "Trees cause cold."), card);
  assert.equal(bias.ok, false); assert.equal(bias.reason, "length_bias");
  const fine = ielts.validateParaphraseDrill(mkPara(longProof, "Cooling relies on how many trees grow nearby and park size.", "All parks cool cities equally well here.", "Tree density is caused by cooler weather."), card);
  assert.equal(fine.ok, true);
});
test("v2.8: selectTargets пропускает шаблонные леммы для collocation_cloze", () => {
  const pool = [{ key: "card:a", lemma: "take sth for granted", translation: "x" }, { key: "card:b", lemma: "blame someone for", translation: "x" }, { key: "card:c", lemma: "play ... role", translation: "x" }, { key: "card:d", lemma: "mitigate", translation: "смягчать" }];
  assert.deepEqual(ielts.selectTargets(pool, "collocation_cloze", 8).map(x => x.cardKey), ["card:d"]);
  assert.equal(ielts.selectTargets(pool, "paraphrase_match", 8).length, 4);
});
test("v2.8: sanitizeDrillRecord принимает валидные и отклоняет битые payload", () => {
  const rec = (type, payload) => ({ key: `drill:${type}:card:x:main:v1`, type, card_key: "card:x", sense_id: "", payload, verified: true, created_at: 1, last_used_at: 0 });
  const good = {
    collocation_cloze: { stem: "A ____ b", answer: "x", distractors: [{ word: "a" }, { word: "b" }, { word: "c" }] },
    paraphrase_match: { passage: "text", options: [{ text: "a", is_correct: true }, { text: "b", is_correct: false }, { text: "c", is_correct: false }] },
    speaking_prompt: { question_en: "Describe a place", target_lemmas: ["mitigate"] },
    register_upgrade: { b1_sentence: "It is bad.", model_c1: "It may be harmful." } };
  for (const [t, p] of Object.entries(good)) assert.ok(aiTutor.sanitizeDrillRecord(rec(t, p)), t);
  assert.equal(aiTutor.sanitizeDrillRecord(rec("collocation_cloze", { stem: "a", answer: "x" })), null);
  assert.equal(aiTutor.sanitizeDrillRecord(rec("paraphrase_match", { passage: "t" })), null);
  assert.equal(aiTutor.sanitizeDrillRecord(rec("paraphrase_match", { passage: "t", options: [{ text: "a" }, { text: "b" }, { text: "c" }] })), null);
  assert.equal(aiTutor.sanitizeDrillRecord(rec("speaking_prompt", { question_en: "q", target_lemmas: [] })), null);
  assert.equal(aiTutor.sanitizeDrillRecord(rec("register_upgrade", { model_c1: "x" })), null);
});
test("v2.8: sanitizeRecapReview вычищает числовые Band-оценки", () => {
  const r = aiTutor.sanitizeRecapReview({ native_version: "Good.", praise: ["Band 7.5 overall", "Хорошая структура", "Оценка: 7,5"], fixes: [{ original: "a b", better: "c d", reason: "Это тянет на Band 6" }] });
  assert.deepEqual(r.praise, ["Хорошая структура"]); assert.equal(r.fixes[0].reason, "");
});
test("v2.8: buildLinks дедуплицирует geminiDeep === geminiMain и даёт отдельный cooldownKey", () => {
  const keys = { geminiKey: "AIzaFakeKey000000000000000000000001" };
  const same = aiTutor.buildLinks(keys, { geminiDeep: "m1", geminiMain: "m1", groqMain: "g", openrouterMain: "o", geminiLite: "l" });
  assert.equal(same.filter(x => x.id === "geminiDeep").length, 0);
  const diff = aiTutor.buildLinks(keys, { geminiDeep: "m2", geminiMain: "m1", groqMain: "g", openrouterMain: "o", geminiLite: "l" });
  const deep = diff.find(x => x.id === "geminiDeep"), main = diff.find(x => x.id === "gemini");
  assert.ok(deep.cooldownKey.startsWith("geminiDeep:")); assert.notEqual(deep.cooldownKey, main.cooldownKey);
});
test("v2.8: migrateCard инвалидирует кэш по полям расписания и защищён от мутации", () => {
  const raw = { key: "card:x", lemma: "x", due_at: 1000, updated_at: 5, active_passes: 0, difficulty: 5, lapses: 0, interval_days: 1 };
  const a = srs.migrateCard(raw); a.lemma = "mutated"; a.active_passes = 99;
  assert.equal(srs.migrateCard(raw).lemma, "x"); assert.equal(srs.migrateCard(raw).active_passes, 0);
  for (const [f, v] of [["active_passes", 2], ["difficulty", 8], ["lapses", 3], ["interval_days", 9]]) {
    const before = srs.migrateCard(raw)[f]; raw[f] = v;
    assert.equal(srs.migrateCard(raw)[f], f === "difficulty" ? 8 : v, f); assert.notEqual(srs.migrateCard(raw)[f], before, f);
  }
});
test("v2.8: FluencyCore — защита < 20 с, WPM, cancel → повторный запуск", { skip: !readingMod?.FluencyCore }, () => {
  const { FluencyCore, calcWpm } = readingMod;
  let t = 0, pos = 0; const chunks = Array.from({ length: 50 }, () => ({ words: new Array(10).fill("w") }));
  const mkCore = () => new FluencyCore({ getChunks: () => chunks, getPosition: () => pos, now: () => t, setInterval: () => 1, clearInterval: () => {} });
  const c = mkCore(); assert.ok(c.start()); t = 10_000; pos = 5;
  assert.equal(c.finish(false), null);
  t = 60_000; pos = 20; const r = c.finish(false);
  assert.equal(r.words, 200); assert.equal(r.sec, 60); assert.equal(r.wpm, 200); assert.equal(calcWpm(200, 60), 200);
  const c2 = mkCore(); t = 0; pos = 0; assert.ok(c2.start()); c2.destroy(); assert.equal(c2.state, "cancelled"); assert.equal(c2.start(), false);
  const c3 = mkCore(); assert.ok(c3.start()); assert.equal(c3.state, "running");
});

// ===== v2.8.1 =====
const aiTutor281 = await import("../public/js/ai_tutor.js");
import { readFileSync } from "node:fs";
test("v2.8.1: selectTargets отсеивает literary/slang по типам", () => {
  const pool = [{ key: "card:a", lemma: "alpha", translation: "а", register_tag: "literary" }, { key: "card:b", lemma: "beta", translation: "б", tags: ["Сленг"] },
    { key: "card:c", lemma: "gamma", translation: "в", register_tag: "spoken" }, { key: "card:d", lemma: "delta", translation: "г", tags: ["register_slang"] }];
  const keys = type => ielts.selectTargets(pool, type, 8).map(x => x.cardKey).sort();
  assert.deepEqual(keys("register_upgrade"), ["card:c"]);
  assert.deepEqual(keys("speaking_prompt"), ["card:b", "card:c", "card:d"]);
});
test("v2.8.1: checkMeaningAnswer RU — длинный суффикс не даёт close, опечатка даёт close", () => {
  const card = { lemma: "underline", translation: "подчёркивать" };
  assert.equal(checkMeaningAnswer("зачёркивать", card).status, "miss");
  assert.equal(checkMeaningAnswer("подчеркивть", card).status, "close");
  assert.equal(checkMeaningAnswer("выходить", { lemma: "exit", translation: "входить" }).status, "miss");
});
test("v2.8.1: ProviderChain повторяет запрос при MAX_TOKENS с пониженным thinking", async () => {
  const budgets = [];
  const fetchImpl = async (url, init) => {
    const cfg = JSON.parse(init.body).generationConfig; budgets.push(cfg.thinkingConfig?.thinkingBudget ?? null);
    const finishReason = budgets.length === 1 ? "MAX_TOKENS" : "STOP";
    return { ok: true, status: 200, json: async () => ({ candidates: [{ finishReason, content: { parts: [{ text: "{\"ok\":true}" }] } }] }) };
  };
  const keys = { geminiKey: "AIzaFakeKey000000000000000000000001" };
  const models = { geminiDeep: "m-deep", geminiMain: "m-main", groqMain: "g", openrouterMain: "o", geminiLite: "l" };
  const chain = new aiTutor281.ProviderChain({ getKeys: () => keys, getModels: () => models, fetchImpl });
  const link = aiTutor281.buildLinks(keys, models).find(l => l.id === "gemini");
  const text = await chain.callLink(link, "s", "u", null, { thinking: "deep", maxOutputTokens: 1000, profile: "deep" });
  assert.equal(text, "{\"ok\":true}");
  assert.equal(budgets.length, 2); assert.equal(budgets[0], 2048); assert.equal(budgets[1], 128);
});
test("v2.8.1: themes.css содержит --ai-ok во всех 5 темах", () => {
  const css = readFileSync(new URL("../public/css/themes.css", import.meta.url), "utf8");
  for (const th of ["rammstein", "rusty-lake", "midnight-glow"]) assert.match(css, new RegExp(`\\[data-theme="${th}"\\] \\{\\s*color-scheme: dark;\\s*--ai-ok: #4fd18b;`));
  for (const th of ["rusty-parchment", "editorial-light"]) assert.match(css, new RegExp(`\\[data-theme="${th}"\\] \\{\\s*color-scheme: light;\\s*--ai-ok: #166534;`));
});

// ===== v2.9: A1–C2, модели, переразбор и прогрузка на дорогу =====
test("v2.9: LEVELS A1–C2 и LEVEL_PROFILES задают все шесть уровней", () => {
  assert.deepEqual([...aiTutor.LEVELS], ["A1", "A2", "B1", "B2", "C1", "C2"]);
  for (const level of aiTutor.LEVELS) {
    assert.equal(typeof aiTutor.LEVEL_PROFILES[level], "string", level);
    assert.ok(aiTutor.LEVEL_PROFILES[level].length > 80, level);
  }
});
test("v2.9: новые типы collocation и punctuation проходят sanitizeNote", () => {
  const base = { chunk_id: "c1", quote: "q", hook: "hook", explanation: "explanation", pattern_tag: "tag", priority: 7 };
  assert.equal(aiTutor.sanitizeNote({ ...base, type: "collocation" })?.type, "collocation");
  assert.equal(aiTutor.sanitizeNote({ ...base, type: "punctuation" })?.type, "punctuation");
  assert.deepEqual([...aiTutor.NOTE_TYPES], ["grammar", "collocation", "idiom", "punctuation", "tone", "culture", "false_friend"]);
});
test("v2.9: санитайзеры блоков, фраз и пересказов принимают A1/A2", () => {
  for (const level of ["A1", "A2"]) {
    const block = aiTutor.sanitizeBlockRecord({ key: `book:ch:b1:${level}`, notes: [] });
    assert.equal(block?.level, level);
    const note = { chunk_id: "c1", type: "grammar", hook: "h", explanation: "e", pattern_tag: "p", priority: 7 };
    const phrase = aiTutor.sanitizePhraseRecord({ key: `book:ch:c1:${level}:ru`, note });
    assert.equal(phrase?.level, level);
    const recap = aiTutor.sanitizeRecapRecord({ key: `book:ch:${level}`, task: { question: "Q?", target_words: ["one"] } });
    assert.equal(recap?.level, level);
  }
});
test("v2.9: одноразовая миграция моделей сохраняет ручной neon после флага", () => {
  const old = aiTutor.normalizeAiSettings({ models: { geminiDeep: "gemini-4-neon", geminiMain: "gemini-4-hydrogen" } });
  assert.equal(old.models.geminiDeep, "gemini-4-hydrogen"); assert.equal(old.models.geminiMain, "gemini-3.8-flash");
  assert.equal(old.modelsMigratedV29, true);
  const manual = aiTutor.normalizeAiSettings({ modelsMigratedV29: true, models: { geminiDeep: "gemini-4-neon", geminiMain: "gemini-4-hydrogen" } });
  assert.equal(manual.models.geminiDeep, "gemini-4-neon"); assert.equal(manual.models.geminiMain, "gemini-4-hydrogen");
  assert.equal(aiTutor.DEFAULT_MODELS.geminiDeep, "gemini-4-hydrogen");
  assert.equal(aiTutor.DEFAULT_MODELS.geminiMain, "gemini-3.8-flash");
});
test("v2.9: prefetch 5/all и computeBufferStatus для всей главы", () => {
  assert.deepEqual([...aiTutor.PREFETCH_AHEAD_VALUES], [1, 2, 3, 5, "all"]);
  assert.equal(aiTutor.normalizeAiSettings({ prefetchAhead: "all" }).prefetchAhead, "all");
  assert.equal(aiTutor.normalizeAiSettings({ prefetchAhead: 5 }).prefetchAhead, 5);
  const five = aiTutor.computeBufferStatus({ total: 10, cached: [2, 3], n: 2, ahead: 5 });
  assert.equal(five.windowTotal, 6);
  const all = aiTutor.computeBufferStatus({ total: 10, cached: [0, 9], n: 5, ahead: "all" });
  assert.equal(all.windowTotal, 10); assert.equal(all.windowDone, 2);
});
test("v2.9: HTTP 503 на geminiDeep даёт короткий overload-cooldown и переход на main", async () => {
  const now = 1_000_000, keys = { geminiKey: "AIzaFakeKey000000000000000000000001" };
  const models = { geminiDeep: "m-deep", geminiMain: "m-main", groqMain: "g", openrouterMain: "o", geminiLite: "l" };
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    if (calls === 1) return { ok: false, status: 503, text: async () => "overloaded", headers: { get: () => null } };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "ok" }] } }] }) };
  };
  const chain = new aiTutor.ProviderChain({ getKeys: () => keys, getModels: () => models, fetchImpl, now: () => now });
  const deep = aiTutor.buildLinks(keys, models).find(l => l.id === "geminiDeep");
  const out = await chain.run({ system: "s", user: "u", profile: "deep" });
  assert.equal(out.link, "gemini"); assert.equal(calls, 2);
  assert.equal(chain.cooldown.get(deep.cooldownKey), now + 180000);
  assert.equal(chain.cooldownKinds.get(deep.cooldownKey), "overload");
  assert.equal([...chain.cooldown.keys()].filter(k => k !== deep.cooldownKey).length, 0);
});
test("v2.9: deleteChapterBlocks изолирует книгу/главу/уровень", async () => {
  const rows = [
    { key: "b1:ch1:b1:B2", level: "B2" }, { key: "b1:ch1:b2:B2", level: "B2" }, { key: "b1:ch1:b3:B1", level: "B1" },
    { key: "b1:ch2:b1:B2", level: "B2" }, { key: "b2:ch1:b1:B2", level: "B2" }
  ];
  const deleted = [];
  const backend = {
    range: async (store, prefix) => store === "blocks" ? rows.filter(r => r.key.startsWith(prefix)) : [],
    del: async (store, key) => { deleted.push(`${store}:${key}`); }
  };
  const cache = new aiTutor.AiCache(backend);
  const count = await cache.deleteChapterBlocks("b1", "ch1", "B2");
  assert.equal(count, 2);
  assert.deepEqual(deleted.sort(), ["blocks:b1:ch1:b1:B2", "blocks:b1:ch1:b2:B2"]);
  assert.ok(!deleted.some(x => x.includes("phrases") || x.includes("recaps") || x.includes("ielts_drills")));
});
test("v2.9: APP_RELEASE offline.js равен APP_VERSION profile.js", () => {
  const offline = readFileSync(new URL("../public/js/offline.js", import.meta.url), "utf8");
  const profile = readFileSync(new URL("../public/js/profile.js", import.meta.url), "utf8");
  const release = offline.match(/APP_RELEASE\s*=\s*"([^"]+)"/)?.[1];
  const version = profile.match(/APP_VERSION\s*=\s*"([^"]+)"/)?.[1];
  assert.equal(release, version); assert.equal(release, "3.3");
});


// ===== v3.0: шестая тема, Зона, артефакты, рост и неразрушающий merge =====
const storage30 = await import("../public/js/storage.js");
const icons30 = await import("../public/js/icons.js");
const art30 = await import("../public/js/art.js");
const zone30 = await import("../public/js/zone.js");
const reader32 = await import("../public/js/reader.js");
const sound30 = await import("../public/js/sound.js");
const profile30 = await import("../public/js/profile.js");

test("v3.0: шестая тема stalker-pda зарегистрирована во всех реестрах", () => {
  assert.equal(storage30.THEME_IDS.length, 6); assert.ok(storage30.THEME_IDS.includes("stalker-pda"));
  assert.equal(icons30.THEMES.length, 6); assert.equal(icons30.THEMES.find(x => x.id === "stalker-pda")?.short, "Зона");
  assert.ok(profile30.THEME_LIST.includes("stalker-pda")); assert.equal(profile30.THEME_LIST.length, 6);
});

test("v3.0: themes.css содержит ZONE-палитру и общие --r-*/--z-* токены", () => {
  const css = readFileSync(new URL("../public/css/themes.css", import.meta.url), "utf8");
  assert.match(css, /\[data-theme="stalker-pda"\]\s*\{[\s\S]*--bg: #0b0f0c;[\s\S]*--accent-fill: #c9a75f;/);
  for (const token of ["--r-ink", "--r-paper", "--r-accent", "--r-cool", "--z-ink", "--z-paper", "--z-glow", "--z-moss"]) assert.match(css, new RegExp(token.replace("-", "\\-")));
  assert.match(css, /:root\[data-theme="rammstein"\],[\s\S]*:root\[data-theme="stalker-pda"\]/);
});

test("v3.0: art.js хранит ровно 68 реликвий и 12 отдельных артефактов", () => {
  assert.equal(art30.RELIC_IDS.length, 68); assert.equal(art30.ARTIFACT_IDS.length, 12);
  assert.deepEqual([...art30.ARTIFACT_IDS], ["medusa", "stone_flower", "flash", "moonlight", "goldfish", "soul", "compass", "fireball", "crystal", "thorn", "night_star", "oasis_heart"]);
  assert.deepEqual(Object.keys(art30.ARTIFACT_SHAPES), [...art30.ARTIFACT_IDS]);
});

test("v3.0: реестр артефактов не смешивается с реликвиями", () => {
  assert.equal(typeof art30.artifactSvg, "function"); assert.equal(art30.ARTIFACT_SHAPES.compass === art30.RELIC_SHAPES.harvey_note, false);
  assert.equal(art30.ARTIFACT_SHAPES["not-an-artifact"], undefined); assert.equal(art30.ARTIFACT_SHAPES.harvey_note, undefined);
});

test("v3.0: pickExpeditionPlan соблюдает порядок walk → SRS → audio → Speaking", () => {
  assert.equal(zone30.pickExpeditionPlan({ walkCount: 2, dueCount: 12 }).kind, "walk");
  assert.equal(zone30.pickExpeditionPlan({ dueCount: 12 }).target, 3);
  assert.equal(zone30.pickExpeditionPlan({ audioAvailable: true, speakingAvailable: true }).kind, "audio");
  assert.equal(zone30.pickExpeditionPlan({ speakingAvailable: true }).seconds, 45);
  assert.equal(zone30.pickExpeditionPlan({}).kind, "rest");
});

test("v3.0: ?expedition=1 распознаётся без чтения чужих параметров", () => {
  assert.equal(zone30.hasExpeditionQuery("?expedition=1"), true);
  assert.equal(zone30.hasExpeditionQuery("?expedition=0"), false);
  assert.equal(zone30.hasExpeditionQuery("?book=x"), false);
});

test("v3.0: компас поднимает текущую книгу первой, не меняя остальные", () => {
  const list = [{ id: 1, book_id: "a" }, { id: 2, book_id: "b" }, { id: 3, book_id: "b" }];
  assert.deepEqual(zone30.prioritizeCurrentBook(list, "b", true).map(x => x.id), [2, 3, 1]);
  assert.deepEqual(zone30.prioritizeCurrentBook(list, "b", false).map(x => x.id), [1, 2, 3]);
});

test("v3.0: горизонт памяти раскладывает due без изменения карточек", () => {
  const now = 10 * DAY, cards = [{ due_at: now + DAY }, { due_at: now + 20 * DAY }, { due_at: now + 60 * DAY }, { due_at: now + 120 * DAY }, { due_at: now + 300 * DAY }];
  const copy = JSON.stringify(cards), buckets = zone30.memoryHorizon(cards, now);
  assert.deepEqual(buckets.map(x => x.count), [1, 1, 1, 1, 1]); assert.equal(JSON.stringify(cards), copy);
});

test("v3.0: growthStats только читает FSRS-поля и считает зрелость", () => {
  const cards = [{ fsrs_state: "new" }, { fsrs_state: "learning", active_passes: 0 }, { fsrs_state: "review", stability: 30, active_passes: 2 }, { fsrs_state: "mastered", stability: 100, active_passes: 3 }];
  const copy = JSON.stringify(cards), stats = zone30.growthStats(cards);
  assert.deepEqual(stats, { total: 4, fresh: 1, learning: 1, review: 1, mastered: 1, mature: 2, activePass2: 2 }); assert.equal(JSON.stringify(cards), copy);
});

test("v3.0: артефакты не меняют расчёт FSRS и дают только UX-перки", () => {
  const card = { key: "card:zone", lemma: "zone", due_at: 0, updated_at: 0, stability: 2, difficulty: 5, active_passes: 1, fsrs_state: "review", lapses: 0, repetitions: 1 };
  const before = srs.scheduleCard(card, "good", {}, DAY);
  const profile = { zoneArtifacts: { compass: 1, crystal: 2 }, listenByDay: { "2026-01-01": 60 } };
  zone30.artifactPerks(profile.zoneArtifacts); zone30.toggleBelt(profile, "compass"); zone30.evaluateArtifacts(profile, { totalCards: 9999, mastered: 9999 }, DAY);
  const after = srs.scheduleCard(card, "good", {}, DAY);
  assert.deepEqual(after, before); assert.equal(zone30.artifactPerks(profile.zoneArtifacts).compassBook, true);
});

test("v3.0: пояс вмещает максимум два разблокированных артефакта", () => {
  const unlocked = { medusa: 1, compass: 1, crystal: 1 };
  assert.deepEqual(zone30.normalizeBelt(["medusa", "compass", "crystal"], unlocked), ["medusa", "compass"]);
  assert.deepEqual(zone30.normalizeBelt(["bogus", "crystal", "crystal"], unlocked), ["crystal"]);
  assert.deepEqual(zone30.toggleBelt({ zoneArtifacts: unlocked, artifactBelt: ["medusa", "compass"] }, "crystal").profile.artifactBelt, ["compass", "crystal"]);
});

test("v3.0: mergeProfileValue не теряет артефакты, пояс, журнал, фразы и срезы", () => {
  const local = { zoneArtifacts: { compass: 500 }, artifactBelt: ["compass"], zoneJournal: [{ id: "j1", date: "2026-03-01", text: "local" }], phraseArchive: [{ id: "p1", text: " local wording " }], monthlySnapshots: [{ month: "2026-03", mastered: 9 }], zoneSurprises: [{ id: "s1", date: "2026-03-01" }], stashesFound: [{ id: "st1" }] };
  const imported = { zoneArtifacts: { medusa: 100, compass: 400 }, artifactBelt: ["medusa"], zoneJournal: [{ id: "j2", date: "2026-02-01", text: "imported" }], phraseArchive: [{ id: "p2", text: "imported" }], monthlySnapshots: [{ month: "2026-02", mastered: 5 }], zoneSurprises: [{ id: "s2", date: "2026-02-01" }], stashesFound: [{ id: "st2" }] };
  const merged = mergeProfileValue(local, imported);
  assert.deepEqual(merged.zoneArtifacts, { compass: 400, medusa: 100 }); assert.deepEqual(merged.artifactBelt, ["compass"]);
  assert.equal(merged.zoneJournal.length, 2); assert.equal(merged.phraseArchive.length, 2); assert.equal(merged.monthlySnapshots.length, 2);
  assert.equal(merged.zoneSurprises.length, 2); assert.equal(merged.stashesFound.length, 2);
});

test("v3.0: planMerge сохраняет новые поля профиля Зоны из обеих сторон", () => {
  const imp = mk({ settings: [{ key: "profile", value: { zoneArtifacts: { medusa: 100 }, artifactBelt: ["medusa"], zoneJournal: [{ id: "j2", date: "2026-02-01", text: "i" }], phraseArchive: [{ id: "p2", text: "i" }], monthlySnapshots: [{ month: "2026-02", mastered: 2 }] } }] });
  const loc = mk({ settings: [{ key: "profile", value: { zoneArtifacts: { compass: 200 }, artifactBelt: ["compass"], zoneJournal: [{ id: "j1", date: "2026-03-01", text: "l" }], phraseArchive: [{ id: "p1", text: "l" }], monthlySnapshots: [{ month: "2026-03", mastered: 4 }] } }] });
  const value = planMerge(imp, loc).writes.settings[0].value;
  assert.equal(Object.keys(value.zoneArtifacts).length, 2); assert.deepEqual(value.artifactBelt, ["compass"]);
  assert.equal(value.zoneJournal.length, 2); assert.equal(value.phraseArchive.length, 2); assert.equal(value.monthlySnapshots.length, 2);
});

test("v3.0: validateBackup принимает новые поля профиля без миграции схемы", () => {
  const backup = { type: "ear_full_backup", schema_version: "1.0", exported_at: 1, settings: [{ key: "profile", value: { zoneArtifacts: { compass: 1 }, phraseArchive: [{ id: "p", text: "keep" }], monthlySnapshots: [{ month: "2026-03" }] } }], progress: [], bookmarks: [], srs_cards: [] };
  assert.doesNotThrow(() => validateBackup(backup));
});

test("v3.0: normalizeProfile сохраняет формулировку фраз и ограничивает архив 150", () => {
  const phrases = Array.from({ length: 155 }, (_, i) => ({ id: `p${i}`, text: `  exact wording ${i}  `, source: "book", date: "2026-01-01" }));
  const value = profile30.normalizeProfile({ phraseArchive: phrases });
  assert.equal(value.phraseArchive.length, 150); assert.equal(value.phraseArchive.at(-1).text, "  exact wording 154  ");
});

test("v3.0: normalizeProfile ограничивает месячные срезы 24 и пояс двумя", () => {
  const snapshots = Array.from({ length: 30 }, (_, i) => ({ month: `2024-${String(i % 12 + 1).padStart(2, "0")}` }));
  const value = profile30.normalizeProfile({ monthlySnapshots: snapshots, zoneArtifacts: { compass: 1, medusa: 2 }, artifactBelt: ["compass", "medusa", "flash"] });
  assert.equal(value.monthlySnapshots.length, 24); assert.deepEqual(value.artifactBelt, ["compass", "medusa"]);
});

test("v3.0: тайник главы создаётся детерминированно и только после сессии", () => {
  const a = zone30.makeStash({ id: "book::ch1", bookId: "book" }, { zoneArtifacts: {} }, 10 * DAY, { day: "1970-01-11" });
  const b = zone30.makeStash({ id: "book::ch1", bookId: "book" }, { zoneArtifacts: {} }, 10 * DAY, { day: "1970-01-11" });
  assert.deepEqual(a, b); assert.ok(a.rare.length === 1); assert.equal(a.bookId, "book");
});

test("v3.0: сюрприз детерминирован, ждёт активные дни и не повторяет день", () => {
  const active = Array.from({ length: 12 }, (_, i) => `2026-03-${String(i + 1).padStart(2, "0")}`);
  const profile = { zoneLastSurpriseDate: "", zoneSurpriseBag: zone30.surpriseBag("seed") };
  const early = zone30.surpriseForDay(profile, "2026-03-05", active.slice(0, 5));
  const first = zone30.surpriseForDay(profile, "2026-03-12", active), again = zone30.surpriseForDay(profile, "2026-03-12", active);
  assert.equal(early, null); assert.deepEqual(first, again); assert.equal(first.date, "2026-03-12");
  assert.equal(zone30.surpriseForDay({ ...profile, zoneLastSurpriseDate: "2026-03-12" }, "2026-03-12", active), null);
});

test("v3.0: месячный срез считает WPM и не выдумывает Band", () => {
  const snapshot = zone30.buildMonthlySnapshot({ fluencyRuns: [{ date: "2026-03-01", wpm: 100 }, { date: "2026-03-02", wpm: 120 }], outputWordsUsed: [{ lemma: "a" }], phraseArchive: [] }, [], Date.UTC(2026, 2, 12));
  assert.equal(snapshot.month, "2026-03"); assert.equal(snapshot.medianWpm, 110); assert.ok(!("band" in snapshot));
});

test("v3.0: sound.js знает пятую погоду zone и UI stash/expedition", () => {
  assert.deepEqual([...sound30.WEATHERS], ["theme", "rain", "fireplace", "train", "station", "zone"]);
  assert.ok(sound30.SOUND_THEMES.includes("stalker-pda"));
  assert.ok(sound30.UI_TYPES.includes("stash")); assert.ok(sound30.UI_TYPES.includes("expedition"));
  assert.equal(sound30.normalizeSound({ weather: "zone" }).weather, "zone");
  assert.equal(sound30.normalizeSound({ weather: "broken" }).weather, "theme");
});

test("v3.0: profile APP_VERSION и THEME_LIST синхронны релизу", () => {
  assert.equal(profile30.APP_VERSION, "3.3"); assert.equal(profile30.PROFILE_META.version, "3.3");
  assert.deepEqual([...profile30.THEME_LIST], ["rammstein", "rusty-parchment", "rusty-lake", "midnight-glow", "editorial-light", "stalker-pda"]);
});

// ===== v3.1: контракт фраз, сюрпризов, бэкапов и настроек =====
test("v3.1: inflectionOk принимает неправильные, регулярные и formsMap формы", () => {
  assert.equal(ielts.inflectionOk("went", { lemma: "go" }), true);
  assert.equal(ielts.inflectionOk("studies", { lemma: "study" }), true);
  assert.equal(ielts.inflectionOk("studied", { lemma: "study" }), true);
  assert.equal(ielts.inflectionOk("wolves", { lemma: "wolf" }), true);
  assert.equal(ielts.inflectionOk("running", { lemma: "run" }), true);
  assert.equal(ielts.inflectionOk("customform", { lemma: "custom" }, { custom: ["customform"] }), true);
  assert.equal(ielts.inflectionOk("unknown", { lemma: "go" }), false);
});

test("v3.1: appendPhraseToArchive сохраняет формулировку, источник и первую попытку", () => {
  const first = zone30.appendPhraseToArchive([], {
    text: "  I was   absolutely furious.  ", source: "Book", sourceType: "book",
    bookTitle: "Book", chapterTitle: "Chapter", firstAttempt: "I was furious.",
    targetLemmas: ["furious", "furious", ""], note: "my wording"
  }, 1000);
  assert.equal(first.added, true);
  assert.equal(first.record.text, "I was   absolutely furious.");
  assert.equal(first.record.firstAttempt, "I was furious.");
  assert.deepEqual(first.record.targetLemmas, ["furious"]);
  assert.equal(first.record.sourceType, "book");
  const duplicate = zone30.appendPhraseToArchive(first.list, { text: "i was absolutely furious.", sourceType: "manual" }, 2000);
  assert.equal(duplicate.added, false); assert.equal(duplicate.list.length, 1);
  assert.throws(() => zone30.appendPhraseToArchive([], { text: "x", sourceType: "other" }), /sourceType/);
});

test("v3.1: appendPhraseToArchive ограничивает архив 150 записями", () => {
  let list = [];
  for (let i = 0; i < 155; i++) list = zone30.appendPhraseToArchive(list, { text: `phrase ${i}`, sourceType: "manual" }, i + 1).list;
  assert.equal(list.length, 150); assert.equal(list.at(-1).text, "phrase 154");
});

test("v3.1: checkDailySurprise ждёт активные дни, не повторяет день и учитывает SRS/listen/fluency", () => {
  const profile = { listenByDay: { "2026-01-01": 60 }, fluencyRuns: [{ date: "2026-01-02" }], zoneLastSurpriseDate: "", zoneSurpriseBag: zone30.surpriseBag("seed") };
  const active = zone30.activeDatesFor(profile, ["2026-01-03"], { "2026-01-04": 2 });
  assert.deepEqual(active, ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04"]);
  assert.equal(zone30.checkDailySurprise(profile, { today: "2026-01-02", activeDates: active.slice(0, 2) }), null);
  const first = zone30.checkDailySurprise(profile, { today: "2026-01-10", activeDates: Array.from({ length: 10 }, (_, i) => `2026-01-${String(i + 1).padStart(2, "0")}`) });
  assert.ok(first?.id); assert.equal(zone30.checkDailySurprise(profile, { today: "2026-01-10", activeDates: active }), null);
});

test("v3.1: validateBackup проверяет канонические поля Зоны и отклоняет мусор", () => {
  const backup = value => ({ type: "ear_full_backup", schema_version: "1.0", exported_at: 1, settings: [{ key: "profile", value }], progress: [], bookmarks: [], srs_cards: [] });
  assert.doesNotThrow(() => validateBackup(backup({ phraseArchive: [{ id: "p", text: "keep", sourceType: "ielts" }], zoneJournal: [{ id: "j", date: "2026-01-01", text: "ok" }], stashesFound: [{ id: "s" }], monthlySnapshots: [{ month: "2026-01" }], artifactBelt: ["compass"] })));
  assert.throws(() => validateBackup(backup({ phraseArchive: [{ id: "p", text: "bad", sourceType: "other" }] })), /sourceType/);
  assert.throws(() => validateBackup(backup({ phraseArchive: [{ id: "p", text: 42 }] })), /phraseArchive/);
  assert.throws(() => validateBackup(backup({ artifactBelt: ["compass", "medusa", "crystal"] })), /artifactBelt|пояс/);
  assert.throws(() => validateBackup(backup(JSON.parse('{"__proto__":{"polluted":true}}'))), /Недопустимый ключ/);
});

test("v3.1: storage fallback переживает битый localStorage JSON", () => {
  const original = globalThis.localStorage;
  try {
    globalThis.localStorage = { getItem: () => "{" };
    storage30.storage.backend = "localStorage";
    assert.deepEqual([...storage30.storage.fallbackMap("settings")], []);
  } finally {
    if (original === undefined) delete globalThis.localStorage; else globalThis.localStorage = original;
    storage30.storage.backend = "memory";
  }
});

test("v3.1: normalizeSettings принимает appIcon zone", () => {
  assert.equal(storage30.normalizeSettings({ appIcon: "zone" }).appIcon, "zone");
  assert.equal(storage30.normalizeSettings({ appIcon: "unknown" }).appIcon, "default");
});


// ===== v3.2: AWL, order, reading surface, diff and 4-3-2 contract =====
test("v3.2: AWL содержит 570 headwords и распознаёт академическое слово", () => {
  assert.equal(srs.AWL_SIZE, 570);
  assert.equal(srs.isAcademicWord("Analyse"), true);
  assert.equal(srs.isAcademicWord("apple"), false);
  assert.equal(srs.academicScore({ lemma: "analyse", tags: ["IELTS"] }), 3.7);
});
test("v3.2: buildQueue ставит AWL/IELTS выше при равном Zipf", () => {
  const now = Date.UTC(2026, 0, 10, 12);
  const opts = srs.normalizeSRSSettings({ newCardsPerDay: 5 });
  const cards = [
    { key: "plain", lemma: "apple", fsrs_state: "new", zipf: 4, created_at: 1, status: "learning", due_at: now },
    { key: "academic", lemma: "analyse", tags: ["IELTS"], fsrs_state: "new", zipf: 4, created_at: 2, status: "learning", due_at: now }
  ];
  const q = srs.buildQueue(cards, opts, "Все слова", now, "day");
  assert.equal(q[0].key, "academic");
});
test("v3.2: filterHandsFreeQueue ночью оставляет только повторы", () => {
  const cards = [{ key: "new", fsrs_state: "new" }, { key: "review", fsrs_state: "review" }];
  const night = new Date(2026, 0, 10, 23, 0).getTime();
  assert.deepEqual(srs.filterHandsFreeQueue(cards, { handsFreeNightReviewOnly: true }, night).map(x => x.key), ["review"]);
  assert.equal(srs.filterHandsFreeQueue(cards, { handsFreeNightReviewOnly: false }, night).length, 2);
});
test("v3.2: highlightTime ограничивает Bluetooth-сдвиг ±600 мс", () => {
  assert.equal(reader32.highlightTime(1000, 600), 1600);
  assert.equal(reader32.highlightTime(1000, -600), 400);
  assert.equal(reader32.highlightTime(100, -600), 0);
});
test("v3.2: wordDiff возвращает LCS same/del/add", () => {
  assert.deepEqual(ielts.wordDiff("I was very angry", "I was furious"), [
    { kind: "same", text: "I" }, { kind: "same", text: "was" },
    { kind: "del", text: "very" }, { kind: "del", text: "angry" },
    { kind: "add", text: "furious" }
  ]);
});
test("v3.2: Speaking 4-3-2 пресеты и раунды", () => {
  assert.deepEqual(ielts.speaking432Rounds("quick"), [120, 90, 60]);
  assert.deepEqual(ielts.speaking432Rounds("classic"), [240, 180, 120]);
  assert.deepEqual(ielts.speaking432Rounds("unknown"), [120, 90, 60]);
});
test("v3.2: normalizeSettings знает Paper/Night, phrase и short resume", () => {
  const v = storage30.normalizeSettings({ readingSurface: "paper", highlightUnit: "phrase", smartResumeDepth: "short" });
  assert.equal(v.readingSurface, "paper"); assert.equal(v.highlightUnit, "phrase"); assert.equal(v.smartResumeDepth, "short");
  assert.equal(storage30.normalizeSettings({ readingSurface: "bad", highlightUnit: "bad", smartResumeDepth: "bad" }).readingSurface, "theme");
});
test("v3.2: buildMonthlySnapshot остаётся без выдуманного Band", () => {
  const snap = zone30.buildMonthlySnapshot({ fluencyRuns: [{ date: "2026-01-01", wpm: 100 }] }, [], Date.UTC(2026, 0, 10));
  assert.equal(Object.hasOwn(snap, "band"), false);
  assert.equal(snap.medianWpm, 100);
});
test("v3.2: AWL без IELTS тега даёт только академический бонус", () => {
  assert.equal(srs.academicScore({ lemma: "analyse" }), 2.2);
  assert.equal(srs.academicScore({ lemma: "apple", tags: ["IELTS"] }), 1.5);
  assert.equal(srs.academicScore({ lemma: "apple" }), 0);
});
test("v3.2: ночной фильтр не трогает очередь днём", () => {
  const cards = [{ key: "new", fsrs_state: "new" }, { key: "review", fsrs_state: "review" }];
  const day = new Date(2026, 0, 10, 12, 0).getTime();
  assert.equal(srs.filterHandsFreeQueue(cards, { handsFreeNightReviewOnly: true }, day).length, 2);
});
test("v3.2: wordDiff пустых строк не выдумывает токены", () => {
  assert.deepEqual(ielts.wordDiff("", ""), []);
  assert.deepEqual(ielts.wordDiff("hello", ""), [{ kind: "del", text: "hello" }]);
  assert.deepEqual(ielts.wordDiff("", "hello"), [{ kind: "add", text: "hello" }]);
});
test("v3.2: session debrief не уходит в отрицательные значения", () => {
  const d = zone30.buildSessionDebrief({ recalled: -3, hinted: 2.9, weakCount: -1, memoryDelta: -9 });
  assert.equal(d.recalled, 0); assert.equal(d.hinted, 2); assert.equal(d.weakCount, 0); assert.equal(d.memoryDelta, 0);
  assert.match(d.line, /Вспомнено: 0/);
});
test("v3.2: monthly narrative короткий и без Band", () => {
  const text = zone30.monthlyNarrative({ activeWords: 12, strongWords: 3 });
  assert.match(text, /12 слов/); assert.match(text, /3 слов/); assert.doesNotMatch(text, /Band/i);
});
test("v3.2: reading surface defaults остаются theme/word/scene", () => {
  const v = storage30.normalizeSettings({});
  assert.equal(v.readingSurface, "theme"); assert.equal(v.highlightUnit, "word"); assert.equal(v.smartResumeDepth, "scene");
});
test("v3.2: Bluetooth offset округляется до шага 25 и ограничен ±600", () => {
  assert.equal(storage30.normalizeSettings({ bluetoothOffsetMs: 612 }).bluetoothOffsetMs, 600);
  assert.equal(storage30.normalizeSettings({ bluetoothOffsetMs: -612 }).bluetoothOffsetMs, -600);
  assert.equal(storage30.normalizeSettings({ bluetoothOffsetMs: 37 }).bluetoothOffsetMs, 25);
});
test("v3.2: Speaking 4-3-2 пресеты не содержат Band-полей", () => {
  assert.equal(Object.hasOwn(ielts.SPEAKING_432_PRESETS.quick, "band"), false);
  assert.equal(ielts.SPEAKING_432_PRESET_LIST.length, 2);
});


// ===== v3.2.1: лаконичный Профиль, подвал и синхронизация релиза =====
test("v3.2.1: кэш оболочки и релиз синхронны", () => {
  const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  const offline = readFileSync(new URL("../public/js/offline.js", import.meta.url), "utf8");
  const profile = readFileSync(new URL("../public/js/profile.js", import.meta.url), "utf8");
  assert.match(sw, /SHELL_CACHE\s*=\s*"ear-shell-v33-1"/);
  assert.match(offline, /SHELL_CACHE\s*=\s*"ear-shell-v33-1"/);
  assert.match(offline, /APP_RELEASE\s*=\s*"3\.3"/);
  assert.match(profile, /APP_VERSION\s*=\s*"3\.3"/);
  assert.match(offline, /DATA_CACHE\s*=\s*"ear-data-v7b-1"/);
  assert.match(offline, /EXT_CACHE\s*=\s*"ear-dict-ext-v7b-1"/);
});
test("v3.2.1: 66 путей, guide.js и library.json последним", () => {
  const text = readFileSync(new URL("../public/js/offline.js", import.meta.url), "utf8");
  const block = text.match(/SHELL_PATHS\s*=\s*\[(.*?)\]\s*;/s)?.[1] || "";
  const paths = [...block.matchAll(/"([^"]+)"/g)].map(m => m[1]);
  assert.equal(paths.length, 66);
  assert.equal(paths.filter(path => path === "./js/guide.js").length, 1);
  assert.equal(paths.at(-1), "./data/library.json");
});
test("v3.2.1: руководство содержит шесть разделов и безопасный ленивый модуль", async () => {
  const guide = await import("../public/js/guide.js");
  assert.deepEqual(guide.GUIDE_SECTIONS.map(section => section.label), ["Старт", "Карта", "Режимы", "Наука", "Сценарии", "Шпаргалка"]);
  assert.equal(guide.GUIDE_SECTIONS.length, 6);
  assert.ok(guide.GUIDE_SECTIONS.every(section => section.markdown.length > 100));
  const source = readFileSync(new URL("../public/js/guide.js", import.meta.url), "utf8");
  assert.match(source, /export function openGuide/);
  assert.doesNotMatch(source, /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b/);
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /id="btn-open-guide"/);
  assert.doesNotMatch(html, /<script[^>]+guide\.js/);
});
test("v3.2.1: Профиль содержит три вкладки и подвал последним", () => {
  const profile = readFileSync(new URL("../public/js/profile.js", import.meta.url), "utf8");
  const zone = readFileSync(new URL("../public/js/zone.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../public/css/profile.css", import.meta.url), "utf8");
  for (const label of ["Обзор", "Коллекция", "Фразы"]) assert.match(profile, new RegExp(`"${label}"`));
  assert.match(profile, /view\.append\(footer\)/);
  assert.doesNotMatch(zone, /zone-tabs|host\.insertBefore\(panel, footer\)/);
  assert.match(css, /padding-bottom:\s*calc\(96px \+ env\(safe-area-inset-bottom\)\)/);
});

// ===== v3.2.2: чтение, конец главы, карточка слова, тост открытий =====
test("v3.2.2: статические контракты патча", () => {
  const rd = p => readFileSync(new URL("../public/" + p, import.meta.url), "utf8");
  const dict = rd("js/dictionary.js"), reader = rd("js/reader.js"), audio = rd("js/audio.js"), app = rd("js/app.js"), html = rd("index.html"), profile = rd("js/profile.js"), zone = rd("js/zone.js");
  assert.doesNotMatch(dict, /element\("div",\s*"dict-save-row"\)/);
  assert.match(dict, /dict-def-word/); assert.match(dict, /dict-mini-tr/); assert.match(dict, /start_ms[\s\S]{0,80}manual: false/);
  assert.match(reader, /seekChunk\(Number\(seek\.dataset\.seekChunk\), \{ play: true \}\)/);
  assert.match(reader, /stepChunk\(delta\)/); assert.match(reader, /rect\.bottom < topOffset \|\| rect\.top > bottomOffset/);
  assert.match(audio, /"chapterend"/);
  assert.match(app, /openChapter/); assert.match(app, /btn-next-chapter/);
  assert.match(html, /aria-label="Предыдущая фраза"/); assert.match(html, /aria-label="Следующая фраза"/);
  assert.match(profile, /ear-unlock-toast/); assert.match(zone, /showUnlock/);
  for (const src of [dict, reader, audio, app, profile, zone]) assert.doesNotMatch(src, /\b(?:innerHTML|outerHTML|insertAdjacentHTML)\b|\beval\(|new Function/);
});


// ===== v3.2.3 =====
test("v3.2.3: Профиль — одна панель вкладок, нет дубля зоны, подвал последним", () => {
  const rd = p => readFileSync(new URL("../public/" + p, import.meta.url), "utf8");
  const profile = rd("js/profile.js"), zone = rd("js/zone.js"), css = rd("css/profile.css");
  assert.doesNotMatch(zone, /"Артефакты"\], \["path"/); assert.doesNotMatch(zone, /ensurePanel/);
  assert.equal((profile.match(/role", "tablist"/g) || []).length, 1);
  assert.match(profile, /keepFooterLast/); assert.match(css, /calc\(112px \+ env\(safe-area-inset-bottom/);
  for (const label of ["Реликвии Кабинета", "Дела Дейла", "Артефакты Зоны", "Пояс Зоны (2 слота)", "Аудио-повтор слов (вслепую)", "Рост и путь"]) assert.ok(profile.includes(label), label);
});
test("v3.2.3: ИИ-точка по фразе и повтор с начала", async () => {
  const ai = await import("../public/js/ai_tutor.js");
  assert.deepEqual(ai.locateQuote("He kept his word, true to form, and left", "True to form"), { start: 18, end: 30, exact: true });
  assert.equal(ai.locateQuote("abc", "zzz").exact, false);
  assert.equal(ai.dotTop({ markTop: 300, markHeight: 20, parentTop: 100, parentHeight: 400 }), 199);
  assert.equal(ai.dotTop({ markTop: 90, markHeight: 20, parentTop: 100, parentHeight: 400 }), 0);
  assert.equal(ai.dotTop({ markTop: 900, markHeight: 20, parentTop: 100, parentHeight: 400, dotSize: 22 }), 378);
  const src = readFileSync(new URL("../public/js/ai_tutor.js", import.meta.url), "utf8");
  assert.match(src, /new ResizeObserver/); assert.match(src, /dotObserver\?\.disconnect\(\)/); assert.match(src, /seekMs\(s\.startMs/);
});
test("v3.2.3: «Тогда и сейчас»", async () => {
  const { thenNowNarrative } = await import("../public/js/zone.js");
  assert.match(thenNowNarrative([]), /Первый срез/);
  assert.match(thenNowNarrative([{ month: "2026-10", totalWords: 10, mastered: 1 }, { month: "2026-11", totalWords: 18, mastered: 4 }]), /\+8 в горизонте.*\+3 освоено/);
});
test("v3.2.3: SRS и конец главы", () => {
  const rd = p => readFileSync(new URL("../public/" + p, import.meta.url), "utf8");
  assert.match(rd("js/srs.js"), /Свой перевод \(необязательно\)/); assert.match(rd("css/srs.css"), /font: 400 1\.05rem\/1\.5/);
  assert.match(rd("css/learning.css"), /min-height: 46px/);
});


// ===== v3.3 =====
const dict33 = await import("../public/js/dictionary.js");
const audio33 = await import("../public/js/audio.js");
const storage33 = await import("../public/js/storage.js");
const { buildVisualQuizQuestions } = srs;
const seqRng = () => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

test("v3.3: lookupColorHex — ≥150 цветов и точные значения", () => {
  assert.ok(Object.keys(dict33.COLOR_SWATCHES).length >= 150);
  for (const w of ["mauve", "lavender", "ochre", "teal"]) assert.match(dict33.lookupColorHex(w), /^#[0-9a-f]{6}$/i);
  assert.equal(dict33.lookupColorHex("Mauve"), dict33.COLOR_SWATCHES.mauve);
  assert.equal(dict33.lookupColorHex("a teal"), dict33.COLOR_SWATCHES.teal);
});
test("v3.3: lookupColorHex — не-цвет возвращает null", () => {
  for (const w of ["table", "", null, undefined, "constructor", "__proto__"]) assert.equal(dict33.lookupColorHex(w), null);
});
test("v3.3: classifyWordValue — Zipf < 2.5 → редкое с авто-RU", () => {
  const r = dict33.classifyWordValue({ zipf: 2.1, threshold: 2.5 });
  assert.equal(r.kind, "rare"); assert.equal(r.autoRu, true); assert.equal(r.label, "Редкое (Zipf 2.1) · для сюжета, учить не обязательно");
});
test("v3.3: classifyWordValue — порог 0 выключает, 2.8 расширяет", () => {
  assert.equal(dict33.classifyWordValue({ zipf: 2.1, threshold: 0 }).kind, "selective");
  assert.equal(dict33.classifyWordValue({ zipf: 2.7, threshold: 2.5 }).kind, "selective");
  assert.equal(dict33.classifyWordValue({ zipf: 2.7, threshold: 2.8 }).kind, "rare");
  assert.equal(dict33.classifyWordValue({ zipf: 0, threshold: 2.5 }).kind, "none");
});
test("v3.3: classifyWordValue — AWL / Частое B2–C1 / Выборочно", () => {
  assert.equal(dict33.classifyWordValue({ zipf: 3.0, awl: true }).label, "Важное · AWL");
  assert.equal(dict33.classifyWordValue({ zipf: 3.4 }).label, "Частое B2–C1");
  assert.equal(dict33.classifyWordValue({ zipf: 3.0 }).label, "Выборочно");
});
test("v3.3: limitDefinitions — до 3 и остаток (EN и RU)", () => {
  const en = dict33.limitDefinitions(["a", "b", "c", "d", "e"], 3);
  assert.deepEqual(en.shown, ["a", "b", "c"]); assert.equal(en.hiddenCount, 2); assert.deepEqual(en.hidden, ["d", "e"]);
  const ru = dict33.limitDefinitions(["один", "два"], 3);
  assert.equal(ru.shown.length, 2); assert.equal(ru.hiddenCount, 0);
  assert.equal(dict33.limitDefinitions(null).hiddenCount, 0);
});
test("v3.3: countAddedToday считает только сегодняшние карточки", () => {
  const now = new Date(2026, 11, 18, 12).getTime();
  const cards = [{ created_at: now - 1000 }, { created_at: now - 2 * 86400000 }, { created_at: now - 3600000 }, {}];
  assert.equal(dict33.countAddedToday(cards, now), 2);
});
test("v3.3: photoCandidates — связка раньше леммы", () => {
  const words = [["The", 0, 1], ["manila", 1, 2], ["folder", 2, 3], ["was", 3, 4]];
  assert.deepEqual(dict33.photoCandidates(words, 2, "folder"), ["manila folder", "folder"]);
  assert.deepEqual(dict33.photoCandidates(words, 0, "the"), ["the"].filter(x => x));
});
test("v3.3: fetchWikiThumbnail игнорирует disambiguation и ответы без thumbnail", async () => {
  const mk = body => async () => ({ ok: true, status: 200, clone() { return this; }, json: async () => body });
  assert.equal(await dict33.fetchWikiThumbnail("Mercury", { fetchFn: mk({ type: "disambiguation", thumbnail: { source: "https://x/y.jpg" } }) }), null);
  assert.equal(await dict33.fetchWikiThumbnail("Folder", { fetchFn: mk({ type: "standard", title: "Folder" }) }), null);
  const ok = await dict33.fetchWikiThumbnail("Manila folder", { fetchFn: mk({ type: "standard", title: "Manila folder", thumbnail: { source: "https://upload.wikimedia.org/a.jpg" } }), needle: "folder" });
  assert.equal(ok.url, "https://upload.wikimedia.org/a.jpg");
});

const W = [["There", 1000, 1200], ["had", 1200, 1400], ["been", 1400, 1600], ["a", 1600, 1700], ["front", 1700, 2000], ["row", 2000, 2300], ["and", 2300, 2400], ["she", 2400, 2600], ["turned", 2600, 2900], ["up", 2900, 3100]];
test("v3.3: findPhraseAudioSlice — turned up и front row с запасом ±80 мс", () => {
  const chunk = { start_ms: 900, end_ms: 3300, words: W };
  assert.deepEqual(audio33.findPhraseAudioSlice("turned up", W, chunk), { startMs: 2520, endMs: 3180, wordStart: 8, wordEnd: 9 });
  const fr = audio33.findPhraseAudioSlice("front row", W, chunk);
  assert.equal(fr.startMs, 1620); assert.equal(fr.endMs, 2380);
});
test("v3.3: findPhraseAudioSlice — регистр, пунктуация, клампинг и отсутствие", () => {
  const chunk = { start_ms: 1000, end_ms: 3100, words: W };
  const t = audio33.findPhraseAudioSlice("There had,", W, chunk);
  assert.equal(t.startMs, 1000); assert.equal(t.endMs, 1480);
  assert.equal(audio33.findPhraseAudioSlice("charge again", W, chunk), null);
  assert.equal(audio33.findPhraseAudioSlice("", W, chunk), null);
});

const vc = (key, lemma, extra) => ({ key: "card:" + key, lemma, status: "active", translation: "т-" + key, ...extra });
const cards33 = [vc("mauve", "mauve", { colorHex: "#e0b0ff" }), vc("teal", "teal", { colorHex: "#008080" }), vc("ochre", "ochre", { colorHex: "#cc7722" }), vc("lavender", "lavender", { colorHex: "#b497d6" }),
  vc("folder", "folder", { imageUrl: "https://upload.wikimedia.org/f.jpg" }), vc("pie", "pie", { imageUrl: "https://upload.wikimedia.org/p.jpg" }), vc("plain", "plain"), vc("hid", "hid", { imageUrl: "https://x/h.jpg", imageHidden: true })];
test("v3.3: buildVisualQuizQuestions — < 4 карточек → []", () => {
  assert.deepEqual(buildVisualQuizQuestions(cards33.slice(0, 3)), []);
  assert.deepEqual(buildVisualQuizQuestions([cards33[0], cards33[1], cards33[2], cards33[6], cards33[7]]), []);
  assert.deepEqual(buildVisualQuizQuestions(null), []);
});
test("v3.3: buildVisualQuizQuestions — оба формата, 4 уникальных варианта, правильный среди них", () => {
  const qs = buildVisualQuizQuestions(cards33, 8, seqRng());
  assert.ok(qs.length >= 4);
  assert.deepEqual(new Set(qs.map(q => q.type)), new Set(["img_to_word", "word_to_img"]));
  for (const q of qs) {
    assert.equal(q.options.length, 4); assert.equal(new Set(q.options.map(o => o.key)).size, 4); assert.equal(new Set(q.options.map(o => o.lemma)).size, 4);
    assert.equal(q.options[q.correctIndex].key, q.cardKey); assert.ok(!q.options.some(o => o.key === "card:plain" || o.key === "card:hid"));
  }
});
test("v3.3: buildVisualQuizQuestions — не дублирует синонимы и цвета к цветам при ≥ 4", () => {
  const set = [...cards33.slice(0, 4), vc("mauve2", "violet-ish", { colorHex: "#e0b0ff", synonyms_en: ["mauve"] }), cards33[4]];
  const qs = buildVisualQuizQuestions(set, 8, seqRng());
  for (const q of qs) assert.ok(!(q.options.some(o => o.key === "card:mauve") && q.options.some(o => o.key === "card:mauve2")));
  const colorQ = buildVisualQuizQuestions(cards33, 8, seqRng()).find(q => q.prompt.kind === "color");
  assert.ok(colorQ.options.every(o => o.kind === "color"));
});
test("v3.3: normalizeSettings — подсветка и порог Zipf", () => {
  const d = storage33.normalizeSettings({});
  assert.equal(d.ambientGlowIntensity, 85); assert.equal(d.ambientGlowSize, 115); assert.equal(d.rareZipfThreshold, 2.5);
  const x = storage33.normalizeSettings({ ambientGlowIntensity: 999, ambientGlowSize: 3, rareZipfThreshold: 2.8 });
  assert.equal(x.ambientGlowIntensity, 100); assert.equal(x.ambientGlowSize, 50); assert.equal(x.rareZipfThreshold, 2.8);
  assert.equal(storage33.normalizeSettings({ ambientGlowIntensity: 0 }).ambientGlowIntensity, 0);
  assert.equal(storage33.normalizeSettings({ ambientGlowIntensity: 47 }).ambientGlowIntensity, 45);
  assert.equal(storage33.normalizeSettings({ rareZipfThreshold: 0 }).rareZipfThreshold, 0);
  assert.equal(storage33.normalizeSettings({ rareZipfThreshold: 9 }).rareZipfThreshold, 2.5);
});
test("v3.3: validateBackup — настройки app и colorHex/imageUrl карточек", () => {
  const base = { type: "ear_full_backup", schema_version: "1.0", exported_at: 1, progress: [], bookmarks: [] };
  const ok = validateBackup({ ...base, settings: [{ key: "app", value: { ambientGlowIntensity: 120, rareZipfThreshold: 7 } }], srs_cards: [{ key: "card:mauve", lemma: "mauve", due_at: 0, updated_at: 1, colorHex: "#E0B0FF", imageUrl: "https://upload.wikimedia.org/x.jpg" }] });
  assert.equal(ok.settings[0].value.ambientGlowIntensity, 100); assert.equal(ok.settings[0].value.rareZipfThreshold, 2.5);
  assert.throws(() => validateBackup({ ...base, settings: [], srs_cards: [{ key: "card:a", lemma: "a", due_at: 0, updated_at: 1, colorHex: "red" }] }));
  assert.throws(() => validateBackup({ ...base, settings: [], srs_cards: [{ key: "card:a", lemma: "a", due_at: 0, updated_at: 1, imageUrl: "javascript:alert(1)" }] }));
});
test("v3.3: SRS-настройки — dailyNewWordTarget по умолчанию 10", () => {
  assert.equal(srs.normalizeSRSSettings({}).dailyNewWordTarget, 10);
  assert.throws(() => srs.normalizeSRSSettings({ dailyNewWordTarget: 0 }));
});
test("v3.3: speedLinkOrder — быстро начинается с Groq/Lite, качественно с Deep", () => {
  assert.deepEqual(aiTutor.speedLinkOrder("fast").slice(0, 2), ["groq", "geminiLite"]);
  assert.equal(aiTutor.speedLinkOrder("quality")[0], "geminiDeep");
});

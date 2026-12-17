// Автотесты ядра earApp (v2.7). Только node:test и node:assert/strict, без внешних зависимостей.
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
test("checkMeaningAnswer: сдавать vs издавать → close, не exact", () => {
  const r = checkMeaningAnswer("сдавать", { lemma: "issue", translation: "издавать" });
  assert.equal(r.status, "close"); assert.notEqual(r.status, "exact");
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
  assert.equal(srs.migrateCard(raw), srs.migrateCard(raw));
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

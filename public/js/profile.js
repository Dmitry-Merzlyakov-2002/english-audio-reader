// Block 9B: Memory Cabinet, daily dossier, ranks, ice cubes and honest listening tracker.
// All dynamic text is inserted with textContent; SVG art comes from art.js (createElementNS only).
import { relicSvg, iceCubeSvg, tvSvg, setTvText, RELIC_IDS, ARTIFACT_IDS } from "./art.js";
import { SoundEngine, normalizeSound, DEFAULT_SOUND, WEATHERS } from "./sound.js";
import { icon } from "./icons.js";

export const APP_VERSION = "3.2.2";
export const APP_AUTHOR = "Дмитрий Мерзляков";
export const APP_AUTHOR_CREDIT = "Дмитрием Мерзляковым";
export const APP_COPYRIGHT = "© 2026 Дмитрий Мерзляков. Все права защищены.";
export const PROFILE_META = Object.freeze({ version: APP_VERSION, author: APP_AUTHOR, copyright: APP_COPYRIGHT });
export function createAppFooter(doc = document) {
  const footer = doc.createElement("footer"); footer.className = "ear-app-footer";
  const line1 = doc.createElement("p"); line1.className = "ear-app-footer-line"; line1.textContent = `Версия ${APP_VERSION} · Разработано ${APP_AUTHOR_CREDIT}`;
  const line2 = doc.createElement("p"); line2.className = "ear-app-footer-line"; line2.textContent = APP_COPYRIGHT;
  footer.append(line1, line2); return footer;
}
export const PROFILE_KEY = "profile";
export const THEME_LIST = Object.freeze(["rammstein", "rusty-parchment", "rusty-lake", "midnight-glow", "editorial-light", "stalker-pda"]);
export const RANKS = Object.freeze([
  { min: 0, name: "Незнакомец в комнате" }, { min: 5, name: "Гость Отеля" }, { min: 25, name: "Детектив" },
  { min: 75, name: "Собиратель кубов" }, { min: 200, name: "Смотритель Мельницы" }, { min: 500, name: "Путник Подземного Цветения" },
  { min: 1000, name: "Знаток Корней" }, { min: 2500, name: "Мастер Парадокса" }, { min: 5000, name: "Алхимик Эликсира" },
  { min: 10000, name: "Хранитель Озера" }
]);
export const DAY_LISTEN_SEC = 600, DAY_SRS_COUNT = 5, MAX_JUMP_SEC = 5, KEEP_DAYS = 180, FLUSH_MS = 15000;

/* ---------- pure helpers ---------- */
export const dayKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const shiftDay = (date, days) => { const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12); d.setDate(d.getDate() + days); return d; };
export function periodOf(date) {
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes >= 300 && minutes < 720) return "morning";
  if (minutes >= 720 && minutes < 1140) return "day";
  if (minutes >= 1140 && minutes < 1410) return "evening";
  return "night";
}
export function rankFor(mastered) {
  const n = Math.max(0, Math.floor(Number(mastered) || 0));
  let index = 0; RANKS.forEach((rank, i) => { if (n >= rank.min) index = i; });
  const next = RANKS[index + 1] || null;
  return { index, rank: RANKS[index], next, mastered: n, toNext: next ? next.min - n : 0, progress: next ? Math.min(1, (n - RANKS[index].min) / (next.min - RANKS[index].min)) : 1 };
}
export const formatDuration = seconds => {
  const total = Math.max(0, Math.floor(seconds)), h = Math.floor(total / 3600), m = Math.floor(total % 3600 / 60);
  return h ? `${h} ч ${String(m).padStart(2, "0")} мин` : `${m} мин`;
};
export class ListenTracker {
  constructor(maxJump = MAX_JUMP_SEC) { this.maxJump = maxJump; this.last = null; this.fraction = 0; }
  reset() { this.last = null; }
  /* Returns whole seconds to credit. Gaps longer than maxJump seconds (tab sleep, seek stalls) are ignored. */
  advance(nowMs) {
    const previous = this.last; this.last = nowMs;
    if (previous === null) return 0;
    const delta = (nowMs - previous) / 1000;
    if (!(delta > 0) || delta > this.maxJump) return 0;
    this.fraction += delta;
    const whole = Math.floor(this.fraction); this.fraction -= whole;
    return whole;
  }
}
export function defaultProfile() {
  return { schema_version: 1, listenSecTotal: 0, listenByDay: {}, listenByBook: {}, listenByPeriod: { morning: 0, day: 0, evening: 0, night: 0 }, handsFreeSecTotal: 0,
    chaptersCompleted: [], booksCompleted: [], blurParagraphsRevealed: 0, loopOrShadowUses: 0, quickWarmupsDone: 0, leechesTamed: 0, nightListenSessions: 0,
    whiteDoorTriggered: false, themesTried: [], dailyDossier: { date: "", listenDone: false, srsDone: false, detailDone: false, detailKey: "" }, goldenDays: [],
    iceCubes: 0, iceCubeAwardedAtStreak: 0, frozenDates: [], unlockedRelics: {}, backfilled: false, leechKeys: [], pendingReveals: [], casesOpened: {}, shelfEffects: true, sound: { ...DEFAULT_SOUND },
    lastActiveDate: "", comebackAwards: [], pendingComeback: null, outputWordsUsed: [], outputSessionsDone: 0, fluencyRuns: [],
    zoneArtifacts: {}, artifactBelt: [], zoneJournal: [], phraseArchive: [], monthlySnapshots: [], zoneSurprises: [], zoneSurpriseBag: [], zoneLastSurpriseDate: "", stashesFound: [] };
}
const count = (v, max = 1e9) => Number.isFinite(Number(v)) ? Math.min(max, Math.max(0, Math.floor(Number(v)))) : 0;
const uniqueStrings = (list, max, pattern) => [...new Set((Array.isArray(list) ? list : []).filter(x => typeof x === "string" && x && x.length < 200 && (!pattern || pattern.test(x))))].slice(-max);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
function numberMap(raw, keyTest, keep, max = 1e8) {
  const entries = Object.entries(raw && typeof raw === "object" ? raw : {}).filter(([k, v]) => keyTest.test(k) && Number.isFinite(Number(v)) && Number(v) > 0).map(([k, v]) => [k, count(v, max)]);
  entries.sort((a, b) => a[0] < b[0] ? -1 : 1);
  return Object.fromEntries(keep ? entries.slice(-keep) : entries.slice(-500));
}
/* v2.5: Output (Speaking/Writing) и Fluency. Обратно совместимые необязательные поля. */
export function normalizeOutputWords(list) {
  const map = new Map();
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || typeof x !== "object" || typeof x.lemma !== "string") continue;
    const lemma = x.lemma.trim().toLocaleLowerCase("en").slice(0, 80); if (!lemma) continue;
    const e = { lemma, cardKey: typeof x.cardKey === "string" ? x.cardKey.slice(0, 300) : "", lastUsedDate: DATE.test(x.lastUsedDate) ? x.lastUsedDate : "", count: Math.max(1, count(x.count, 1e6)) };
    const ex = map.get(lemma);
    if (!ex) map.set(lemma, e); else map.set(lemma, { lemma, cardKey: ex.cardKey || e.cardKey, lastUsedDate: ex.lastUsedDate > e.lastUsedDate ? ex.lastUsedDate : e.lastUsedDate, count: Math.max(ex.count, e.count) });
  }
  return [...map.values()].sort((a, b) => (a.lastUsedDate < b.lastUsedDate ? -1 : a.lastUsedDate > b.lastUsedDate ? 1 : 0)).slice(-500);
}
export function normalizeFluencyRuns(list) {
  const seen = new Set(), out = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || typeof x !== "object" || !DATE.test(x.date)) continue;
    const run = { date: x.date, bookId: typeof x.bookId === "string" ? x.bookId.slice(0, 120) : "", chapterIndex: count(x.chapterIndex, 1e5), words: count(x.words, 1e6), sec: count(x.sec, 86400), wpm: count(x.wpm, 5000) };
    if (!run.words || !run.sec) continue;
    const k = `${run.date}|${run.bookId}|${run.chapterIndex}|${run.wpm}`; if (seen.has(k)) continue; seen.add(k); out.push(run);
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).slice(-30);
}
/* Мутирует draft: учитывает слова, реально применённые в собственной речи/письме. */
export function applyOutputUsage(draft, { lemmas = [], cardKeys = [] } = {}, today) {
  const words = normalizeOutputWords(draft.outputWordsUsed), byLemma = new Map(words.map(w => [w.lemma, w]));
  const uniq = [...new Set((lemmas || []).map(l => String(l || "").trim().toLocaleLowerCase("en")).filter(Boolean))];
  uniq.forEach(lemma => {
    const idx = (lemmas || []).findIndex(l => String(l || "").trim().toLocaleLowerCase("en") === lemma), ex = byLemma.get(lemma);
    if (ex) { ex.count += 1; ex.lastUsedDate = today; if (!ex.cardKey) ex.cardKey = cardKeys[idx] || ""; }
    else { const e = { lemma, cardKey: String(cardKeys[idx] || ""), lastUsedDate: today, count: 1 }; byLemma.set(lemma, e); words.push(e); }
  });
  draft.outputWordsUsed = normalizeOutputWords([...byLemma.values()]);
  if (uniq.length) draft.outputSessionsDone = count(draft.outputSessionsDone, 1e9) + 1;
  return draft;
}
export function applyFluencyRun(draft, run, today) {
  draft.fluencyRuns = normalizeFluencyRuns([...(draft.fluencyRuns || []), { ...run, date: today }]);
  return draft;
}
export const bestWpm = runs => (Array.isArray(runs) ? runs.reduce((m, r) => Math.max(m, Number(r?.wpm) || 0), 0) : 0);
export const COMEBACK_GAP_DAYS = 5;
function normalizeComeback(x) {
  if (!x || typeof x !== "object" || !DATE.test(x.date)) return null;
  const gap = Math.floor(Number(x.gapDays));
  return Number.isFinite(gap) && gap >= 1 && gap <= 36500 ? { date: x.date, gapDays: gap } : null;
}
function normalizeComebacks(list) { return (Array.isArray(list) ? list : []).map(normalizeComeback).filter(Boolean).slice(-50); }
export function dayDiff(a, b) {
  const pa = String(a).split("-").map(Number), pb = String(b).split("-").map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}
/* Мутирует draft. Возвращает { date, gapDays } при награде за возвращение, иначе null. Без штрафов за паузу. */
export function registerActiveDay(draft, today) {
  let award = null;
  const last = DATE.test(draft.lastActiveDate) ? draft.lastActiveDate : "";
  if (last && last < today) {
    const gap = dayDiff(last, today);
    if (gap >= COMEBACK_GAP_DAYS) { award = { date: today, gapDays: gap }; draft.comebackAwards = [...(draft.comebackAwards || []), award].slice(-50); draft.pendingComeback = award; }
  }
  if (!last || last < today) draft.lastActiveDate = today;
  return award;
}
export function normalizeProfile(raw) {
  const base = defaultProfile(), v = raw && typeof raw === "object" ? raw : {};
  const dd = v.dailyDossier && typeof v.dailyDossier === "object" ? v.dailyDossier : {};
  const relics = {};
  for (const [id, stamp] of Object.entries(v.unlockedRelics && typeof v.unlockedRelics === "object" ? v.unlockedRelics : {})) if (RELIC_IDS.includes(id) && Number.isFinite(Number(stamp)) && Number(stamp) > 0) relics[id] = Number(stamp);
  const period = v.listenByPeriod && typeof v.listenByPeriod === "object" ? v.listenByPeriod : {};
  const artifacts = {};
  for (const [id, stamp] of Object.entries(v.zoneArtifacts && typeof v.zoneArtifacts === "object" ? v.zoneArtifacts : {})) if (ARTIFACT_IDS.includes(id) && Number.isFinite(Number(stamp)) && Number(stamp) > 0) artifacts[id] = Number(stamp);
  const belt = uniqueStrings(v.artifactBelt ?? v.zoneBelt, 50).filter(id => ARTIFACT_IDS.includes(id) && artifacts[id]).slice(0, 2);
  const journal = (Array.isArray(v.zoneJournal) ? v.zoneJournal : []).filter(x => x && typeof x === "object" && typeof x.text === "string").map(x => ({ id: typeof x.id === "string" ? x.id.slice(0, 120) : "", date: DATE.test(x.date) ? x.date : "", kind: typeof x.kind === "string" ? x.kind.slice(0, 40) : "zone", text: x.text.slice(0, 300), artifactId: ARTIFACT_IDS.includes(x.artifactId) ? x.artifactId : "" })).filter(x => x.id && x.date).slice(-120);
  const SOURCE_TYPES = ["book", "ai", "ielts", "manual"];
  const phrases = (Array.isArray(v.phraseArchive ?? v.zonePhrases) ? (v.phraseArchive ?? v.zonePhrases) : []).filter(x => x && typeof x === "object" && typeof x.text === "string" && x.text.trim()).map(x => ({ id: typeof x.id === "string" ? x.id.slice(0, 160) : "", text: x.text.slice(0, 1000), source: typeof x.source === "string" ? x.source.slice(0, 160) : "", sourceType: SOURCE_TYPES.includes(x.sourceType) ? x.sourceType : "manual", bookTitle: typeof x.bookTitle === "string" ? x.bookTitle.slice(0, 180) : "", chapterTitle: typeof x.chapterTitle === "string" ? x.chapterTitle.slice(0, 180) : "", firstAttempt: typeof x.firstAttempt === "string" ? x.firstAttempt.slice(0, 1500) : "", targetLemmas: uniqueStrings(x.targetLemmas, 20), note: typeof x.note === "string" ? x.note.slice(0, 500) : "", date: DATE.test(x.date) ? x.date : "", cardKey: typeof x.cardKey === "string" ? x.cardKey.slice(0, 300) : "" })).filter(x => x.id).slice(-150);
  const snapshots = (Array.isArray(v.monthlySnapshots) ? v.monthlySnapshots : []).filter(x => x && typeof x === "object" && typeof x.month === "string" && x.month.length === 7).map(x => ({ month: x.month, activeWords: count(x.activeWords), strongWords: count(x.strongWords), activePasses2: count(x.activePasses2), mastered: count(x.mastered), outputWords: count(x.outputWords), medianWpm: count(x.medianWpm, 5000), samples: count(x.samples, 1e6), samplePhraseId: typeof x.samplePhraseId === "string" ? x.samplePhraseId.slice(0, 160) : "" })).slice(-24);
  const surprises = (Array.isArray(v.zoneSurprises) ? v.zoneSurprises : []).filter(x => x && typeof x === "object" && typeof x.id === "string" && DATE.test(x.date)).map(x => ({ id: x.id.slice(0, 80), date: x.date, text: typeof x.text === "string" ? x.text.slice(0, 300) : "" })).slice(-80);
  const stashes = (Array.isArray(v.stashesFound ?? v.zoneStashes) ? (v.stashesFound ?? v.zoneStashes) : []).filter(x => x && typeof x === "object" && typeof x.id === "string").map(x => ({ id: x.id.slice(0, 180), date: DATE.test(x.date) ? x.date : "", bookId: typeof x.bookId === "string" ? x.bookId.slice(0, 120) : "", chapterId: typeof x.chapterId === "string" ? x.chapterId.slice(0, 160) : "", rare: Array.isArray(x.rare) ? uniqueStrings(x.rare, 6) : [], oldFriends: Array.isArray(x.oldFriends) ? uniqueStrings(x.oldFriends, 6) : [] })).slice(-120);
  return {
    schema_version: 1, listenSecTotal: count(v.listenSecTotal), listenByDay: numberMap(v.listenByDay, DATE, KEEP_DAYS, 86400), listenByBook: numberMap(v.listenByBook, /^.{1,120}$/, 200),
    listenByPeriod: { morning: count(period.morning), day: count(period.day), evening: count(period.evening), night: count(period.night) },
    handsFreeSecTotal: count(v.handsFreeSecTotal), chaptersCompleted: uniqueStrings(v.chaptersCompleted, 2000, /::/), booksCompleted: uniqueStrings(v.booksCompleted, 500),
    blurParagraphsRevealed: count(v.blurParagraphsRevealed), loopOrShadowUses: count(v.loopOrShadowUses), quickWarmupsDone: count(v.quickWarmupsDone), leechesTamed: count(v.leechesTamed),
    nightListenSessions: count(v.nightListenSessions), whiteDoorTriggered: v.whiteDoorTriggered === true, themesTried: uniqueStrings(v.themesTried, 6).filter(t => THEME_LIST.includes(t)),
    dailyDossier: { date: DATE.test(dd.date) ? dd.date : "", listenDone: dd.listenDone === true, srsDone: dd.srsDone === true, detailDone: dd.detailDone === true, detailKey: typeof dd.detailKey === "string" ? dd.detailKey.slice(0, 20) : "" },
    goldenDays: uniqueStrings(v.goldenDays, KEEP_DAYS, DATE), iceCubes: Math.min(2, count(v.iceCubes)), iceCubeAwardedAtStreak: count(v.iceCubeAwardedAtStreak, 100000),
    frozenDates: uniqueStrings(v.frozenDates, KEEP_DAYS, DATE), unlockedRelics: relics, backfilled: v.backfilled === true, leechKeys: uniqueStrings(v.leechKeys, 300),
    pendingReveals: uniqueStrings(v.pendingReveals, 60).filter(x => RELIC_IDS.includes(x) || /^case:case_[a-z]+$/.test(x)),
    casesOpened: Object.fromEntries(Object.entries(v.casesOpened && typeof v.casesOpened === "object" ? v.casesOpened : {}).filter(([k, t]) => /^case_[a-z]+$/.test(k) && Number.isFinite(Number(t)) && Number(t) > 0).map(([k, t]) => [k, Number(t)])),
    shelfEffects: v.shelfEffects !== false, sound: normalizeSound(v.sound),
    lastActiveDate: DATE.test(v.lastActiveDate) ? v.lastActiveDate : "", comebackAwards: normalizeComebacks(v.comebackAwards), pendingComeback: normalizeComeback(v.pendingComeback),
    outputWordsUsed: normalizeOutputWords(v.outputWordsUsed), outputSessionsDone: count(v.outputSessionsDone, 1e9), fluencyRuns: normalizeFluencyRuns(v.fluencyRuns),
    zoneArtifacts: artifacts, artifactBelt: belt, zoneJournal: journal, phraseArchive: phrases, monthlySnapshots: snapshots,
    zoneSurprises: surprises, zoneSurpriseBag: uniqueStrings(v.zoneSurpriseBag, 48), zoneLastSurpriseDate: DATE.test(v.zoneLastSurpriseDate) ? v.zoneLastSurpriseDate : "", stashesFound: stashes
  };
}
export function applyDelta(profile, delta) {
  const next = structuredClone(profile);
  next.listenSecTotal += delta.listenSec || 0; next.handsFreeSecTotal += delta.handsFree || 0;
  for (const [k, n] of Object.entries(delta.day || {})) next.listenByDay[k] = (next.listenByDay[k] || 0) + n;
  for (const [k, n] of Object.entries(delta.book || {})) next.listenByBook[k] = (next.listenByBook[k] || 0) + n;
  for (const [k, n] of Object.entries(delta.period || {})) next.listenByPeriod[k] = (next.listenByPeriod[k] || 0) + n;
  return next;
}
export const emptyDelta = () => ({ listenSec: 0, handsFree: 0, day: {}, book: {}, period: {} });
export const deltaIsEmpty = d => !d.listenSec && !d.handsFree;

export function isDayActive(key, ctx) {
  return (ctx.srsHistory?.[key] || 0) >= DAY_SRS_COUNT || (ctx.listenByDay?.[key] || 0) >= DAY_LISTEN_SEC || (ctx.frozenDates || []).includes(key);
}
export function computeStreak(now, ctx) {
  let date = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  if (!isDayActive(dayKey(date), ctx)) date = shiftDay(date, -1);
  let streak = 0;
  while (streak < 3660 && isDayActive(dayKey(date), ctx)) { streak++; date = shiftDay(date, -1); }
  return streak;
}
export const DETAILS = Object.freeze({
  bookmark: "Отметить 1 момент закладкой", dictionary: "Открыть 1 слово в словаре или сохранить новую связку",
  ear: "Поработать со слухом: петля, Shadowing или размытый текст", newword: "Добавить 1 новое слово из книги или IELTS"
});
export function dossierDetail(dayOfWeek) {
  const id = [1, 4].includes(dayOfWeek) ? "bookmark" : [2, 5].includes(dayOfWeek) ? "dictionary" : [3, 6].includes(dayOfWeek) ? "ear" : "newword";
  return { id, text: DETAILS[id] };
}
export function buildMetrics({ cards = [], bookmarks = [], profile, streak = 0 }) {
  const tags = c => Array.isArray(c.tags) ? c.tags : [];
  return {
    totalCards: cards.length, mastered: cards.filter(c => c.fsrs_state === "mastered").length, streak,
    listenSecTotal: profile.listenSecTotal, blurParagraphsRevealed: profile.blurParagraphsRevealed, leechesTamed: profile.leechesTamed,
    loopOrShadowUses: profile.loopOrShadowUses, quickWarmupsDone: profile.quickWarmupsDone, cardsWithActivePasses: cards.filter(c => Number(c.active_passes) >= 1).length,
    ieltsCards: cards.filter(c => tags(c).includes("IELTS")).length, c2Cards: cards.filter(c => tags(c).includes("C2 Оригинал")).length,
    whiteDoorTriggered: profile.whiteDoorTriggered, nightListenSessions: profile.nightListenSessions, bookmarksCount: bookmarks.length,
    handsFreeSecTotal: profile.handsFreeSecTotal, chaptersCompleted: profile.chaptersCompleted.length, themesTried: profile.themesTried.length
  };
}

/* ---------- relic catalogue ---------- */
const relic = (id, branch, name, riddle, reveal, quote, key, target, tier = "major") => ({ id, branch, name, riddle, reveal, quote, key, target, tier, secret: branch === 4 });
const minor = (id, branch, name, riddle, reveal, quote, key, target) => relic(id, branch, name, riddle, reveal, quote, key, target, "minor");
export const BRANCHES = Object.freeze({ 1: "Кубы памяти", 2: "Времена года и Часы", 3: "Постояльцы Отеля", 4: "Секретные реликвии" });
export const RELICS = Object.freeze([
  relic("harvey_note", 1, "Записка Харви", "Первое перо касается бумаги. Прошлое ещё не мертво.", "Сохранить в словарь первое слово.", "Чернила ещё влажные. Значит, кто-то был здесь минуту назад.", "totalCards", 1),
  relic("white_cube", 1, "Белый куб", "Пять светлых граней складываются в тишине комнаты.", "Собрать 5 слов в словаре.", "Белое не значит чистое. Белое значит — ещё не записанное.", "totalCards", 5),
  relic("black_cube", 1, "Чёрный куб", "Когда мыслей становится слишком много, стекло темнеет.", "Собрать 15 слов в словаре.", "Когда слишком много света, комната учится прятать тени.", "totalCards", 15),
  relic("blue_cube", 1, "Синий куб", "В глубине Мельницы время течёт в обратную сторону.", "Собрать 35 слов в словаре.", "Вода внутри куба течёт против часовой стрелки. Я проверил дважды.", "totalCards", 35),
  relic("memory_jar", 1, "Баночка с воспоминанием", "Сотни голосов не уместить в ладони — понадобится стекло.", "Собрать 75 слов в словаре.", "Я не открываю банки с чужими воспоминаниями. Я только считаю их.", "totalCards", 75),
  relic("golden_cube", 1, "Золотой куб", "Два отражения в зеркале, одна редкая награда.", "Собрать 150 слов в словаре.", "Золото редко лжёт. Лжёт тот, кто его отражает.", "totalCards", 150),
  relic("elixir", 1, "Эликсир жизни и смерти", "Две капли — одна дарит память, другая пробуждает тень.", "Собрать 350 слов в словаре.", "Две склянки — один стол. Выбор всегда делается раньше, чем думаешь.", "totalCards", 350),
  relic("samsara_wheel", 1, "Колесо Самсары", "То, что прошло через все круги, уже не уходит.", "Идеально освоить 25 слов.", "Круг замкнулся и стал дорогой. Странно, как просто это выглядит издалека.", "mastered", 25),
  relic("paradox_tape", 1, "Кассета из Парадокса", "Плёнка помнит голос, даже когда комната пуста.", "Идеально освоить 100 слов.", "Лента шипела тринадцать секунд, а потом заговорила моим голосом.", "mastered", 100),
  relic("lake_heart", 1, "Сердце Озера", "Вода становится зеркалом лишь для того, кто слышал её годами.", "Идеально освоить 500 слов.", "Озеро ничего не забывает. Оно лишь ждёт, пока вы научитесь слушать.", "mastered", 500),
  relic("seasons_spring", 2, "Весна 1964", "Трижды прозвенел будильник, прежде чем распустился цветок.", "Серия из 3 дней подряд.", "Весна пришла без стука. Календарь был уверен, что сейчас иная пора.", "streak", 3),
  relic("seasons_summer", 2, "Лето 1971", "Седьмой закат над водой приносит холодную защиту.", "Серия из 7 дней подряд.", "На закате вода пахла монетами. Холод пришёл позже.", "streak", 7),
  relic("seasons_autumn", 2, "Осень 1971", "Две луны сменились, а свет в окне так и не погас.", "Серия из 14 дней подряд.", "Листья падали точно по расписанию. Расписание я не нашёл.", "streak", 14),
  relic("seasons_winter", 2, "Зима 1981", "Тридцать шагов по льду без единого провала.", "Серия из 30 дней подряд.", "Лёд выдержал. Мне кажется, он просто решил подождать.", "streak", 30),
  relic("pocket_watch", 2, "Карманные часы", "Стрелка совершила первый полный круг в темноте.", "Прослушать 1 час аудиокниги.", "Крышка щёлкнула — и в комнате стало на одну минуту больше.", "listenSecTotal", 3600),
  relic("cuckoo_clock", 2, "Часы с кукушкой", "Пять раз птица выглянула из дерева, считая чужие голоса.", "Прослушать 5 часов.", "Птица кричала по числу гостей. Гостей было пять.", "listenSecTotal", 18000),
  relic("mill_pendulum", 2, "Маятник Мельницы", "Жернова вращаются ровно, пока звучит речь.", "Прослушать 15 часов.", "Колесо мелет не зерно. Оно перемалывает «потом» в «уже было».", "listenSecTotal", 54000),
  relic("blossom_ticket", 2, "Билет на станцию «Blossom»", "Поезд уходит под землю, но слышно каждую остановку.", "Прослушать 40 часов.", "Станции названы цветами. Выхода ни на одной нет.", "listenSecTotal", 144000),
  relic("mr_deer", 3, "Маска Мистера Оленя", "Он смотрит сквозь туман и различает слова без глаз.", "10 раз открыть абзац в режиме «Размытый текст».", "Он смотрел на меня сквозь рога — вежливо, как смотрят на гостей, которые остались.", "blurParagraphsRevealed", 10),
  relic("mr_boar", 3, "Тарелка Мистера Кабана", "Самый упрямый гость Отеля однажды сдаётся.", "Вернуть в строй слово, на котором было 4 и больше ошибок.", "Тарелка осталась полной. Это упрямство — или голод, который ест сам себя.", "leechesTamed", 1),
  relic("ms_pheasant", 3, "Перо Мисс Фазан", "Сцена повторяется снова и снова, пока жест не станет точным.", "10 раз включить петлю фразы или Shadowing-паузу.", "Одно и то же па, пока перо не запомнит движение за танцора.", "loopOrShadowUses", 10),
  relic("mr_rabbit", 3, "Цилиндр Мистера Кролика", "Даже в самый усталый вечер фокус занимает лишь минуту.", "Пройти 5 быстрых разминок.", "Фокус не в шляпе. Фокус в том, что вы всё ещё смотрите.", "quickWarmupsDone", 5),
  relic("mrs_pigeon", 3, "Крыло Миссис Голубь", "Она узнаёт послание по одному лишь звуку в воздухе.", "15 слов, прошедших хотя бы один активный повтор.", "Она слышит письмо раньше, чем его откроют.", "cardsWithActivePasses", 15),
  relic("mr_owl", 3, "Письмо Мистера Совы", "Редкие слова прилетают из-за пределов этого Отеля.", "25 слов IELTS или 25 C2-оригиналов в словаре.", "Редкие слова приходят ночью и подписываются чужими именами.", "rare", 25),
  relic("white_door", 4, "Белая Дверь", "То, что спрятано перед сном, отпирается на рассвете.", "Утром (05:00–12:00) успешно повторить слово, добавленное вчера вечером (после 19:00).", "Сначала я решил, что дверь белая. Потом понял — она просто ещё не закрашена.", "whiteDoorTriggered", 1),
  relic("midnight_ferry", 4, "Полуночный паром", "Перевозчик отплывает лишь тогда, когда город уже спит.", "Слушать аудиокнигу после 23:30 не меньше минуты.", "Перевозчик взял плату тишиной и не сдал сдачу.", "nightListenSessions", 1),
  relic("lake_shrimp", 4, "Креветка из Озера", "Десять раз леска дрогнула в нужный миг.", "Поставить 10 закладок.", "Леска дрогнула десять раз. Каждый раз — на другом конце был я.", "bookmarksCount", 10),
  relic("harvey_parrot", 4, "Попугай Харви", "Он повторяет чужие речи, даже когда ты не смотришь.", "15 минут аудиоповтора без экрана (Hands-free).", "Он повторил мою фразу слово в слово. Я так и не вспомнил, когда её сказал.", "handsFreeSecTotal", 900),
  relic("vanderboom_tree", 4, "Древо Вандербумов", "Корни уходят вглубь страница за страницей.", "Дослушать 25 глав.", "Корни ушли глубже страниц. Видимо, там тоже читают.", "chaptersCompleted", 25),
  relic("five_mirrors", 4, "Пять зеркал", "Комната одна, но в каждом зеркале у неё свой свет.", "Примерить все 5 тем оформления.", "Пять зеркал, одна комната. В каждом я — другой, но всегда в шляпе.", "themesTried", 5),
  // ---- intermediate relics (tier "minor"): 25% / 50% / 75% inside the big intervals ----
  minor("rusty_match", 1, "Спичка из комнаты", "Чирк — и тьма на мгновение вспомнила, что у неё есть цвет.", "Собрать 10 слов в словаре.", "Спичка догорела до пальцев. Значит, комната была занята ровно столько, сколько нужно, чтобы её запомнить.", "totalCards", 10),
  minor("rusty_key", 1, "Ржавый ключ", "Замок давно сменили, но ключ продолжает искать свою дверь.", "Собрать 20 слов в словаре.", "Бородка сточена чужими руками. Я не спросил, чьими.", "totalCards", 20),
  minor("mirror_shard", 1, "Осколок зеркала", "В осколке тот же человек, только смотрит он иначе.", "Собрать 25 слов в словаре.", "Осколок помнит всё, что в нём отражалось. Он просто не умеет об этом молчать.", "totalCards", 25),
  minor("magnifier", 1, "Лупа детектива", "Чем ближе смотришь, тем меньше остаётся случайностей.", "Собрать 30 слов в словаре.", "Лупа не показывает правду. Она лишь не даёт отвернуться.", "totalCards", 30),
  minor("moth_wing", 1, "Ночной мотылёк", "Мотылёк летит к свету, который сам же и придумал.", "Собрать 45 слов в словаре.", "На его крыльях два глаза, и оба смотрят на меня. Вежливо, как смотрят на гостей.", "totalCards", 45),
  minor("red_vial", 1, "Алый флакон", "Узкое стекло хранит то, что нельзя расплескать.", "Собрать 55 слов в словаре.", "Пробка сидит туго. Значит, содержимое не раз пыталось выйти.", "totalCards", 55),
  minor("old_photograph", 1, "Выцветший снимок", "На снимке дом, дерево и тот, кого в кадре нет.", "Собрать 65 слов в словаре.", "Дерево на снимке выросло, а дом исчез. Фотограф утверждает, что ничего не менял.", "totalCards", 65),
  minor("inkwell_quill", 1, "Чернильница и перо", "Чёрная капля ждёт, когда рука вспомнит, зачем она пишет.", "Собрать 95 слов в словаре.", "Чернила не высыхают в этой комнате. Видимо, здесь всё ещё не дописано.", "totalCards", 95),
  minor("compass_rose", 1, "Компас Озера", "Стрелка знает, где озеро, даже когда карта лжёт.", "Собрать 115 слов в словаре.", "Север здесь не там, где его рисуют. Зато вода всегда там, где стрелка.", "totalCards", 115),
  minor("chess_knight", 1, "Шахматный конь", "Конь ходит углом — как всякая мысль, идущая кружным путём.", "Собрать 130 слов в словаре.", "Партия не закончена. Белые давно ушли, а чёрные продолжают ждать хода.", "totalCards", 130),
  minor("antique_phone", 1, "Старый телефон", "Трубку никто не поднимал, а на другом конце уже ответили.", "Собрать 200 слов в словаре.", "Диск вращается сам по себе. Я решил не выяснять, кого он набирает.", "totalCards", 200),
  minor("brain_jar", 1, "Колба с разумом", "В стекле светится то, что вы когда-то решили не терять.", "Собрать 250 слов в словаре.", "Оно светится ровно, как лампа в окне, которое забыли погасить.", "totalCards", 250),
  minor("black_diamond", 1, "Чёрный алмаз", "Тьма, огранённая терпением, начинает отражать свет.", "Собрать 300 слов в словаре.", "Самый тёмный камень в Отеле. И единственный, в котором видно моё лицо без шляпы.", "totalCards", 300),
  minor("wax_seal", 1, "Сургучная печать", "Ворон ставит печать только на то, что не собирается отпускать.", "Идеально освоить 5 слов.", "Печать цела. Письмо внутри давно переписано, а воск всё помнит старый текст.", "mastered", 5),
  minor("blue_vial", 1, "Синий флакон", "Холодная синева выдаёт тех, кто уже прошёл через круг.", "Идеально освоить 12 слов.", "Холодное стекло. Содержимое тёплое. Так бывает только с хорошими воспоминаниями.", "mastered", 12),
  minor("candle_flame", 1, "Свеча в подсвечнике", "Пламя не гаснет, пока кто-то помнит, зачем его зажгли.", "Идеально освоить 18 слов.", "Воск стекает, а свеча не становится короче. Я перестал это замечать к полуночи.", "mastered", 18),
  minor("scarab_beetle", 1, "Жук-скарабей", "Жук катит солнце по песку — и песок становится дорогой.", "Идеально освоить 45 слов.", "Он тащит солнце уже много веков. Усталости в его походке не заметно.", "mastered", 45),
  minor("all_seeing_eye", 1, "Око в треугольнике", "Глаз в треугольнике не моргает, пока ты не отведёшь взгляд.", "Идеально освоить 65 слов.", "Я отвёл взгляд первым. Глаз вежливо сделал вид, что не заметил.", "mastered", 65),
  minor("crow_mask", 1, "Маска Ворона", "Под клювом скрыт тот, кто давно всё знает и всё равно слушает.", "Идеально освоить 80 слов.", "Маска сидит как влитая. Настолько, что я проверил, нет ли под ней лица.", "mastered", 80),
  minor("gramophone", 1, "Граммофон Отеля", "Игла идёт по борозде так долго, что борозда становится памятью.", "Идеально освоить 200 слов.", "Пластинка закончилась давно. Музыка — нет. Гости продолжают кивать в такт.", "mastered", 200),
  minor("film_reel", 1, "Киноплёнка Парадокса", "Кадр за кадром комната учится не повторять себя.", "Идеально освоить 300 слов.", "На последнем кадре я сижу в этом самом кресле. Плёнка вышла раньше, чем я пришёл.", "mastered", 300),
  minor("stag_skull", 1, "Череп Оленя", "Рога ветвятся, как годы, прожитые без единого забытого слова.", "Идеально освоить 400 слов.", "Каждый отросток — год. Считать я не стал: слишком похоже на приговор.", "mastered", 400),
  minor("snowdrop_bud", 2, "Росток у окна", "Росток тянется к стеклу, не зная, что за ним ещё зима.", "Серия из 5 дней подряд.", "Подснежник расцвёл в горшке на подоконнике. Снаружи ни одного цветка.", "streak", 5),
  minor("copper_coin", 2, "Монета для Харона", "Монета тёплая от чужой ладони — плата за тихий переход.", "Серия из 9 дней подряд.", "Профиль стёрт до гладкости. Перевозчики не любят, когда их узнают.", "streak", 9),
  minor("tea_cup", 2, "Фарфоровая чашка", "Пар поднимается ровно столько, сколько вы остаётесь за столом.", "Серия из 11 дней подряд.", "Чай не остывает, пока кто-то сидит напротив. Сегодня напротив никого, а он горячий.", "streak", 11),
  minor("lantern_lake", 2, "Фонарь лодочника", "Фонарь не боится воды: он знает, где на ней берег.", "Серия из 13 дней подряд.", "Огонёк дрожит над водой, но не гаснет. Лодочник говорит — привычка.", "streak", 13),
  minor("hourglass_sand", 2, "Песочные часы", "Песок падает, но верх никогда не становится пустым.", "Серия из 18 дней подряд.", "Я перевернул их несколько раз. Песка в верхней половине меньше не стало.", "streak", 18),
  minor("silver_bell", 2, "Колокольчик портье", "Колокольчик звенит для тех, кто возвращается снова и снова.", "Серия из 22 дней подряд.", "Портье не появился. Зато номер уже приготовлен — на имя, которое я не называл.", "streak", 22),
  minor("birdcage_open", 2, "Открытая клетка", "Дверца открыта, а птица всё равно остаётся рядом.", "Серия из 26 дней подряд.", "Клетка пуста, но жердочка тёплая. Свобода, как выяснилось, тоже привычка.", "streak", 26),
  minor("clock_hand", 2, "Стрелка часов", "Стрелка отстала, её сестра торопится — вместе они лгут красиво.", "Прослушать 2 часа аудиокниги.", "Часы показывают время, которого ещё не было. Спорить я не стал.", "listenSecTotal", 7200),
  minor("old_radio", 2, "Ламповое радио", "Между станциями живёт голос, который ждёт терпеливых.", "Прослушать 3 часа аудиокниги.", "Шкала застряла между двумя станциями. Именно там и говорят по-настоящему.", "listenSecTotal", 10800),
  minor("seashell_echo", 2, "Раковина с эхом", "Приложите ухо — и море расскажет то, что вы ему не говорили.", "Прослушать 4 часа аудиокниги.", "Море в раковине шумит по-русски. Я решил, что это не к добру, и слушал дальше.", "listenSecTotal", 14400),
  minor("typewriter_key", 2, "Пишущая машинка", "Лист в каретке всё ещё белый, но буквы уже стоят в очереди.", "Прослушать 7,5 часа аудиокниги.", "Клавиши нажимаются сами. Печатается моё имя — с ошибкой, которую я допускаю в письмах.", "listenSecTotal", 27000),
  minor("windmill_blade", 2, "Крыло Мельницы", "Крылья мелют ветер, а он оставляет в муке слова.", "Прослушать 10 часов аудиокниги.", "Мука на подоконнике сложилась в слово. Я его прочитал — и теперь не уверен, что хотел.", "listenSecTotal", 36000),
  minor("music_box", 2, "Музыкальная шкатулка", "Валик вращается, и мелодия вспоминает себя без спросу.", "Прослушать 12,5 часа аудиокниги.", "Мелодия не заканчивается — она просто делает паузу, чтобы вы успели вдохнуть.", "listenSecTotal", 45000),
  minor("ticket_punch", 2, "Компостер кондуктора", "Дырочка в билете — единственное доказательство, что поезд был.", "Прослушать 21 час аудиокниги.", "Кондуктор пробил билет и исчез вместе с вагоном. Дырочка осталась.", "listenSecTotal", 75600),
  minor("submarine_porthole", 2, "Иллюминатор глубины", "Стекло толщиной в ладонь, а за ним слышен каждый шорох глубины.", "Прослушать 27,5 часа аудиокниги.", "За стеклом проплыло что-то большое. Оно не торопилось. Я тоже.", "listenSecTotal", 99000),
  minor("black_rose", 2, "Тёмная роза", "Шипы острее лепестков, но срезают лишь тех, кто спешит.", "Прослушать 34 часа аудиокниги.", "Роза распустилась ночью. Утром на ладони остался один шип — на память о терпении.", "listenSecTotal", 122400)
]);
const TRACK = { totalCards: 0, mastered: 1, streak: 2, listenSecTotal: 3 };
export const TIERS = Object.freeze({ major: "веха", minor: "фрагмент пути" });
export function branchRelics(branch) {
  return RELICS.map((r, i) => ({ r, i })).filter(x => x.r.branch === branch)
    .sort((a, b) => (TRACK[a.r.key] ?? 9) - (TRACK[b.r.key] ?? 9) || ((TRACK[a.r.key] ?? 9) < 9 ? a.r.target - b.r.target : a.i - b.i)).map(x => x.r);
}
export const FILTERS = Object.freeze([["all", "Все"], [1, "Кубы"], [2, "Время"], [3, "Отель"], [4, "Тайны"], ["cases", "Дела"]]);
export const relicValue = (r, m) => r.key === "rare" ? Math.max(m.ieltsCards, m.c2Cards) : r.key === "whiteDoorTriggered" ? (m.whiteDoorTriggered ? 1 : 0) : Number(m[r.key]) || 0;
export const relicUnlocked = (r, m) => relicValue(r, m) >= r.target;
export function evaluateRelics(metrics, unlocked = {}) { return RELICS.filter(r => !unlocked[r.id] && relicUnlocked(r, metrics)).map(r => r.id); }
export function relicRatio(r, m) { return Math.min(1, relicValue(r, m) / r.target); }
export function almostOpen(metrics, unlocked = {}, n = 2) {
  return RELICS.filter(r => !r.secret && !unlocked[r.id]).map(r => ({ relic: r, ratio: relicRatio(r, metrics) })).sort((a, b) => b.ratio - a.ratio || RELICS.indexOf(a.relic) - RELICS.indexOf(b.relic)).slice(0, n);
}
export const RHYTHMS = Object.freeze({ morning: "Утренний ум", day: "Дневной ритм", evening: "Вечерний читатель", night: "Полуночный детектив" });
export function naturalRhythm(byPeriod = {}, cards = []) {
  const totals = { morning: 0, day: 0, evening: 0, night: 0 };
  for (const k of Object.keys(totals)) totals[k] += Number(byPeriod[k]) || 0;
  for (const c of cards) if (c.last_review_at > 0) totals[periodOf(new Date(c.last_review_at))] += 60;
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  if (sum < 600) return { key: null, label: "Ритм ещё складывается", totals };
  const key = Object.entries(totals).sort((a, b) => b[1] - a[1])[0][0];
  return { key, label: RHYTHMS[key], totals };
}

/* ---------- reconciliation (runs inside the serialized store update) ---------- */
export function reconcile(draft, facts, now = new Date()) {
  const today = dayKey(now), events = { melted: false, awarded: 0, newRelics: [], golden: false, backfillCount: 0, streak: 0, metrics: null };
  const detail = dossierDetail(now.getDay()), flags = facts.flags || {};
  if (draft.dailyDossier.date !== today) draft.dailyDossier = { date: today, listenDone: false, srsDone: false, detailDone: false, detailKey: detail.id };
  const d = draft.dailyDossier; d.detailKey = detail.id;
  if (!d.listenDone && ((draft.listenByDay[today] || 0) >= DAY_LISTEN_SEC || flags.listen)) d.listenDone = true;
  if (!d.srsDone && (facts.srsHistory?.[today] || 0) >= DAY_SRS_COUNT) d.srsDone = true;
  if (!d.detailDone && flags.detail) d.detailDone = true;
  const ctx = () => ({ srsHistory: facts.srsHistory || {}, listenByDay: draft.listenByDay, frozenDates: draft.frozenDates });
  const yesterday = dayKey(shiftDay(now, -1)), before = dayKey(shiftDay(now, -2));
  if (draft.backfilled && draft.iceCubes > 0 && !isDayActive(yesterday, ctx()) && isDayActive(before, ctx())) {
    draft.iceCubes -= 1; draft.frozenDates = [...draft.frozenDates, yesterday].slice(-KEEP_DAYS); events.melted = true;
  }
  const streak = computeStreak(now, ctx()); events.streak = streak;
  const threshold = Math.floor(streak / 7) * 7;
  if (!draft.backfilled) draft.iceCubeAwardedAtStreak = threshold;
  else if (streak < draft.iceCubeAwardedAtStreak) draft.iceCubeAwardedAtStreak = threshold;
  else if (threshold > draft.iceCubeAwardedAtStreak) {
    const earned = (threshold - draft.iceCubeAwardedAtStreak) / 7, had = draft.iceCubes;
    draft.iceCubes = Math.min(2, draft.iceCubes + earned); events.awarded = draft.iceCubes - had; draft.iceCubeAwardedAtStreak = threshold;
  }
  if (d.listenDone && d.srsDone && d.detailDone && !draft.goldenDays.includes(today)) { draft.goldenDays = [...draft.goldenDays, today].slice(-KEEP_DAYS); events.golden = true; }
  const first = !draft.backfilled;
  if (first) {
    draft.backfilled = true;
    if (facts.currentTheme && THEME_LIST.includes(facts.currentTheme) && !draft.themesTried.includes(facts.currentTheme)) draft.themesTried.push(facts.currentTheme);
    for (const id of facts.backfillChapters || []) if (!draft.chaptersCompleted.includes(id)) draft.chaptersCompleted.push(id);
    draft.chaptersCompleted = draft.chaptersCompleted.slice(-2000);
  }
  const metrics = buildMetrics({ cards: facts.cards, bookmarks: facts.bookmarks, profile: draft, streak }); events.metrics = metrics;
  const fresh = evaluateRelics(metrics, draft.unlockedRelics);
  for (const id of fresh) draft.unlockedRelics[id] = now.getTime();
  if (first) events.backfillCount = Object.keys(draft.unlockedRelics).length;
  else { events.newRelics = fresh; for (const id of fresh) if (!draft.pendingReveals.includes(id)) draft.pendingReveals.push(id); }
  events.newCases = [];
  for (const c of CASES) {
    if (draft.casesOpened[c.id] || !c.relics.every(id => draft.unlockedRelics[id])) continue;
    draft.casesOpened[c.id] = now.getTime();
    if (!first) { events.newCases.push(c.id); draft.pendingReveals.push("case:" + c.id); }
  }
  draft.pendingReveals = draft.pendingReveals.slice(-60);
  return events;
}


/* ---------- Block 10: recent relics, cases, path map, reveal, pocket screen, shelf effects ---------- */
export function recentRelics(unlocked, n = 3) {
  return Object.entries(unlocked || {}).filter(([id]) => RELICS.some(r => r.id === id))
    .sort((a, b) => b[1] - a[1] || RELICS.findIndex(r => r.id === b[0]) - RELICS.findIndex(r => r.id === a[0])).slice(0, n).map(([id]) => RELICS.find(r => r.id === id));
}
export const CASES = Object.freeze([
  { id: "case_spectrum", no: 1, name: "Спектр Памяти", relics: ["white_cube", "black_cube", "blue_cube", "golden_cube"], text: "Четыре куба легли в ряд — белый, чёрный, синий и золотой, — и комната вдруг заговорила спектром. Каждый хранил своё слово, но вместе они сложились в фразу, которую я не решусь произнести вслух. Дело закрыто: память оказалась не комнатой, а светом, проходящим сквозь грани." },
  { id: "case_circle", no: 2, name: "Круг Времён", relics: ["seasons_spring", "seasons_summer", "seasons_autumn", "seasons_winter"], text: "Весна, лето, осень, зима — календарь замкнулся и перестал спорить сам с собой. Теперь я знаю, почему часы в этом доме не идут, а возвращаются. Время здесь не течёт, оно ходит по кругу, как лодочник вдоль одного и того же берега." },
  { id: "case_paradox", no: 3, name: "Комната Парадокса", relics: ["magnifier", "antique_phone", "paradox_tape", "brain_jar"], text: "Лупа, телефон, кассета и колба — вещи из разных ящиков, но почерк на них один. Кто-то оставлял мне улики раньше, чем я начал расследование. Дело закрыто, а вот вопрос, кто из нас детектив, остался лежать на столе." },
  { id: "case_guests", no: 4, name: "Постояльцы Отеля", relics: ["mr_deer", "mr_boar", "ms_pheasant", "mr_rabbit", "mrs_pigeon"], text: "Олень, кабан, фазан, кролик и голубка прошли через мой кабинет, не оставив ни строчки в книге гостей. Зато у каждого нашлась привычка, а привычка — лучший свидетель. Дело закрыто: гости остались, а Отель, как всегда, притворился пустым." },
  { id: "case_ferry", no: 5, name: "Ночной Перевозчик", relics: ["midnight_ferry", "lantern_lake", "copper_coin"], text: "Паром отплывает после полуночи, фонарь горит ровно, а монета в ладони уже тёплая. Перевозчик не берёт лишних вопросов — только плату и тишину. Дело закрыто, но берег на той стороне я так и не увидел." },
  { id: "case_voice", no: 6, name: "Голос без Экрана", relics: ["harvey_parrot", "white_door", "pocket_watch"], text: "Попугай повторил то, чего я не говорил, а за белой дверью тикали карманные часы. Голос шёл не из комнаты и не из экрана — он шёл изнутри привычки слушать. Дело закрыто: слово, сказанное в темноте, звучит громче." }
]);
export const caseProgress = (c, unlocked) => { const have = c.relics.filter(id => unlocked?.[id]).length; return { have, total: c.relics.length, done: have === c.relics.length }; };
export const solvedCases = (unlocked) => CASES.filter(c => caseProgress(c, unlocked).done);
export const REVEAL_ITEM = /^case:case_[a-z]+$/;
export const revealTarget = id => REVEAL_ITEM.test(id) ? { kind: "case", case: CASES.find(c => "case:" + c.id === id) } : { kind: "relic", relic: RELICS.find(r => r.id === id) };
/* Reveal scenes never interrupt reading or a study session: only the Profile tab with no other dialog open. */
export const canReveal = ({ screen, dialogOpen = false, pocketOpen = false, pending = 0 }) => screen === "profile" && !dialogOpen && !pocketOpen && pending > 0;

export const PATH_TRACKS = Object.freeze([["totalCards", "Слова"], ["mastered", "Освоено"], ["streak", "Серия"], ["listenSecTotal", "Часы"]]);
export const pathNodes = key => RELICS.filter(r => r.key === key).sort((a, b) => a.target - b.target);
export function pathPosition(key, value) {
  const nodes = pathNodes(key), v = Math.max(0, Number(value) || 0); let prev = 0, spark = null;
  const segments = nodes.map((r, i) => {
    const fill = Math.max(0, Math.min(1, (v - prev) / (r.target - prev)));
    if (spark === null && fill < 1) spark = { segment: i, fraction: fill };
    prev = r.target; return { id: r.id, tier: r.tier, target: r.target, fill };
  });
  if (spark === null) spark = { segment: nodes.length - 1, fraction: 1 };
  return { nodes, segments, spark, passed: segments.filter(s => s.fill >= 1).length, complete: segments.every(s => s.fill >= 1) };
}
export function pathCaption(key, value) {
  const v = Math.floor(value || 0);
  if (key === "totalCards") return `${v} ${plural(v, "слово", "слова", "слов")} в словаре`;
  if (key === "mastered") return `${v} ${plural(v, "слово", "слова", "слов")} освоено`;
  if (key === "streak") return `${v} ${plural(v, "день", "дня", "дней")} подряд`;
  return `${formatDuration(v)} наслушано`;
}

export function animateDraw(svg, { win = globalThis, ms = 1400 } = {}) {
  const raf = win.requestAnimationFrame ? fn => win.requestAnimationFrame(fn) : fn => setTimeout(fn, 16);
  const reduced = Boolean(win.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
  const items = [];
  if (!reduced) for (const el of [...(svg.querySelectorAll?.("path,circle,ellipse,rect,line,polygon") || [])]) { try { const len = el.getTotalLength(); if (Number.isFinite(len) && len > 0) items.push([el, len]); } catch { /* shape cannot be measured */ } }
  if (reduced || !items.length) {
    svg.style.transition = "none"; svg.style.opacity = "0";
    raf(() => raf(() => { svg.style.transition = "opacity .8s ease"; svg.style.opacity = "1"; }));
    return "fade";
  }
  for (const [el, len] of items) { el.style.transition = "none"; el.style.strokeDasharray = String(len); el.style.strokeDashoffset = String(len); el.style.fillOpacity = "0"; }
  raf(() => raf(() => { for (const [el] of items) { el.style.transition = `stroke-dashoffset ${ms}ms ease-in-out, fill-opacity ${Math.round(ms * 0.45)}ms ease ${Math.round(ms * 0.55)}ms`; el.style.strokeDashoffset = "0"; el.style.fillOpacity = "1"; } }));
  const done = setTimeout(() => { for (const [el] of items) { el.style.transition = ""; el.style.strokeDasharray = ""; el.style.strokeDashoffset = ""; el.style.fillOpacity = ""; } }, ms + 300); done?.unref?.();
  return "draw";
}

export const formatClock = sec => { const s = Math.max(0, Math.floor(sec)); return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
export const pocketLabel = snap => !snap?.running ? "Готово" : snap.paused ? "На паузе" : (snap.phase || "Слушаем слово…");
/* Logic of the pocket OLED screen; talks only to the public app.srs API (startHandsFree / stopHandsFree / handsFree). */
export class PocketSession {
  constructor(app, { deck = "Все слова", start = true, timers = globalThis, now = () => Date.now(), onChange = () => {}, vibrate = () => {} } = {}) {
    this.app = app; this.deck = deck; this.startRequested = start; this.timers = timers; this.now = now; this.onChange = onChange; this.vibrate = vibrate;
    this.active = false; this.owned = false; this.timer = null; this.unsub = null; this.startedAt = 0;
  }
  get hf() { return this.app.srs?.handsFree || null; }
  async begin() {
    if (this.active) return; this.active = true; this.startedAt = this.now();
    if (this.startRequested) { await this.app.srs.startHandsFree({ deck: this.deck }); this.owned = true; }
    if (!this.active) return;
    this.unsub = this.hf?.subscribe?.(() => this.onChange(this.state())) || null;
    this.timer = this.timers.setInterval(() => this.onChange(this.state()), 1000); this.timer?.unref?.();
    this.onChange(this.state());
  }
  state() {
    const snap = this.hf?.snapshot?.() || { running: false, paused: false, phase: "", index: 0, total: 0, card: null };
    const elapsed = Math.max(0, Math.floor((this.now() - this.startedAt) / 1000));
    return { ...snap, elapsed, clock: formatClock(elapsed), label: pocketLabel(snap), progress: `${Math.min(snap.index + 1, snap.total)} / ${snap.total}`.replace(/^1 \/ 0$/, "0 / 0") };
  }
  async toggle() {
    this.vibrate("pocket"); const snap = this.hf?.snapshot?.();
    if (!snap || !snap.running) { await this.app.srs.startHandsFree({ deck: this.deck }); this.owned = true; if (!this.unsub) this.unsub = this.hf?.subscribe?.(() => this.onChange(this.state())) || null; }
    else if (snap.paused) this.hf.resume(); else this.hf.pause();
    this.onChange(this.state());
  }
  repeat() { this.vibrate("pocket"); this.hf?.repeat?.(); }
  async hard() { this.vibrate("pocket"); await this.hf?.markHard?.(); }
  next() { this.vibrate("pocket"); this.hf?.skip?.(); }
  close() {
    if (!this.active) return; this.active = false;
    if (this.timer) { this.timers.clearInterval(this.timer); this.timer = null; }
    this.unsub?.(); this.unsub = null;
    if (this.owned && this.hf?.snapshot?.().running) this.app.srs.stopHandsFree?.();
    this.owned = false;
  }
}

/* Seasonal glass effects: mounted only inside #view-library. */
export function shelfFxPlan({ enabled = true, screen, theme, month, hidden = false, reduced = false }) {
  if (!enabled || hidden || reduced || screen !== "library") return null;
  if (theme === "rusty-lake") return "rain";
  if (theme === "rusty-parchment") return "candle";
  if (theme === "rammstein") return "embers";
  if ((theme === "midnight-glow" || theme === "editorial-light") && [11, 0, 1].includes(month)) return "snow";
  return null;
}
export class ShelfFx {
  constructor({ doc, getState }) { this.doc = doc; this.getState = getState; this.layer = null; this.variant = null; }
  sync() {
    const variant = shelfFxPlan(this.getState()), host = this.doc.getElementById?.("view-library");
    if (!variant || !host) { this.remove(); return null; }
    if (this.layer && this.variant === variant && this.layer.parentNode === host) return variant;
    this.remove();
    const layer = this.doc.createElement("div"); layer.className = "shelf-fx"; layer.dataset.fx = variant; layer.setAttribute("aria-hidden", "true");
    const count = variant === "rain" ? 14 : variant === "snow" ? 12 : variant === "embers" ? 9 : 3;
    for (let i = 0; i < count; i++) { const dot = this.doc.createElement("span"); dot.style.setProperty("--i", String(i)); layer.append(dot); }
    host.prepend(layer); this.layer = layer; this.variant = variant; return variant;
  }
  remove() { this.layer?.remove?.(); this.layer = null; this.variant = null; }
}

/* ---------- store: serialized read-merge-write of settings/profile ---------- */
export class ProfileStore {
  constructor(storage, { timers = { setTimeout: (...a) => setTimeout(...a), clearTimeout: id => clearTimeout(id) } } = {}) {
    this.storage = storage; this.timers = timers; this.value = defaultProfile(); this.chain = Promise.resolve(); this.pending = emptyDelta(); this.timer = null; this.listeners = new Set();
  }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  async load() { const record = await this.storage.get("settings", PROFILE_KEY); this.value = normalizeProfile(record?.value); return this.value; }
  snapshot() { return deltaIsEmpty(this.pending) ? this.value : applyDelta(this.value, this.pending); }
  update(mutator) {
    const task = this.chain.then(async () => {
      const record = await this.storage.get("settings", PROFILE_KEY), draft = normalizeProfile(record?.value), before = JSON.stringify(draft);
      const result = await mutator(draft), next = normalizeProfile(draft), changed = JSON.stringify(next) !== before || !record;
      if (changed) await this.storage.put("settings", { key: PROFILE_KEY, value: next });
      this.value = next; for (const fn of this.listeners) try { fn(next); } catch { /* listeners are best-effort */ }
      return { value: next, result, changed };
    });
    this.chain = task.catch(() => {});
    return task;
  }
  addDelta(delta) {
    const p = this.pending; p.listenSec += delta.listenSec || 0; p.handsFree += delta.handsFree || 0;
    for (const group of ["day", "book", "period"]) for (const [k, n] of Object.entries(delta[group] || {})) p[group][k] = (p[group][k] || 0) + n;
    this.schedule();
  }
  schedule() { if (this.timer) return; this.timer = this.timers.setTimeout(() => { this.timer = null; this.flush().catch(() => {}); }, FLUSH_MS); this.timer?.unref?.(); }
  async flush() {
    if (this.timer) { this.timers.clearTimeout(this.timer); this.timer = null; }
    if (deltaIsEmpty(this.pending)) return this.value;
    const delta = this.pending; this.pending = emptyDelta();
    try { return (await this.update(draft => { Object.assign(draft, applyDelta(draft, delta)); const keep = Object.keys(draft.listenByDay).sort().slice(-KEEP_DAYS); draft.listenByDay = Object.fromEntries(keep.map(k => [k, draft.listenByDay[k]])); })).value; }
    catch (error) { this.addDelta(delta); throw error; }
  }
}

export function classifyRating(prev, card) {
  const lapsed = Boolean(prev) && card.lapses > prev.lapses;
  const success = prev ? card.repetitions > prev.repetitions : card.repetitions > 0 && card.consecutive_good > 0;
  if (lapsed) return { type: "again", success: false, lapsed };
  if (success) return { type: card.fsrs_state === "mastered" ? "easy" : "good", success, lapsed };
  const struggling = ["learning", "relearning"].includes(card.fsrs_state) && !card.consecutive_good;
  return { type: struggling ? "again" : "tap", success: false, lapsed };
}
export function whiteDoorHit(card, now = new Date()) {
  const hour = now.getHours(); if (hour < 5 || hour >= 12) return false;
  const created = Number(card.created_at); if (!Number.isFinite(created)) return false;
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 19).getTime(), to = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 5).getTime();
  return created >= from && created < to;
}
const plural = (n, one, few, many) => { const a = n % 10, b = n % 100; return b >= 11 && b <= 14 ? many : a === 1 ? one : a >= 2 && a <= 4 ? few : many; };
const TV_HINTS = Object.freeze({
  white_door: ["…ДВЕРЬ НЕ ЗАПЕРТА…", "со вчерашнего вечера", "до первого света"],
  midnight_ferry: ["…ПЕРЕВОЗЧИК…", "ждёт, пока город", "закроет глаза"],
  lake_shrimp: ["…ЛЕСКА…", "дрожит десять раз", "в нужный миг"],
  harvey_parrot: ["…ЭХО…", "говорит, когда ты", "не смотришь"],
  vanderboom_tree: ["…К О Р Н И…", "страница за страницей", "всё глубже"],
  five_mirrors: ["…ПЯТЬ ОКОН…", "одна комната", "разный свет"]
});
export const TV_CHANNELS = 5;
export function tvLines(channel, unlocked = {}) {
  const locked = RELICS.filter(r => r.secret && !unlocked[r.id]);
  if (!locked.length) return ["МИСТЕР ВОРОН", "благодарит вас", "за каждую найденную тайну"];
  return TV_HINTS[locked[(channel - 1) % locked.length].id];
}

/* The riddle is drawn as clipped HTML over the TV glass so long lines wrap inside the screen. */
export function setTvScreen(container, lines) {
  container.replaceChildren();
  for (const line of (lines || []).slice(0, 3)) { const p = document.createElement("p"); p.textContent = String(line); container.append(p); }
}

/* ---------- DOM helpers ---------- */
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = String(text); return e; };
const btn = (text, cls, onClick) => { const b = h("button", cls, text); b.type = "button"; if (onClick) b.addEventListener("click", onClick); return b; };
const iconBtn = (name, label, cls, onClick) => { const b = btn("", cls, onClick); b.append(icon(name, { size: 20 })); b.setAttribute("aria-label", label); return b; };

export const FONT_GRID_COLUMNS = "repeat(3, minmax(0, 1fr))";
export function applyFontGrid(root) {
  for (const grid of root?.querySelectorAll?.(".font-picker") || []) grid.style.gridTemplateColumns = FONT_GRID_COLUMNS;
}

export class ProfileController {
  constructor(app, { sound, now = () => new Date(), win = globalThis, doc = globalThis.document, perf = () => performance.now() } = {}) {
    this.app = app; this.sound = sound; this.now = now; this.win = win; this.doc = doc; this.perf = perf;
    this.store = new ProfileStore(app.storage); this.tracker = new ListenTracker();
    this.chapterListen = new Map(); this.nightRun = 0; this.nightCounted = false; this.prevCards = new Map();
    this.flags = { date: "", listen: false, detail: false }; this.warmup = { armed: 0, ratings: 0 }; this.shadowActive = false; this.hfTimer = null;
    this.evalChain = Promise.resolve(); this.evalTimer = null; this.renderTimer = null; this.tvChannel = 0; this.filter = "all"; this.pathTrack = "totalCards"; this.revealing = false; this.revealState = null; this.pocket = null; this.shelfFx = null; this.revealTimer = null; this.ready = null; this.lastEvents = null; this.metrics = null; this.streak = 0; this.view = "library"; this.folds = new Map();
    this.profileTab = "overview"; this.phraseFilter = "all";
    this.currentBookId = () => app.reader?.book?.book_id || app.library?.books?.[0]?.book_id || "unknown";
  }
  /* ----- tracker ----- */
  todayFlags() { const key = dayKey(this.now()); if (this.flags.date !== key) this.flags = { date: key, listen: false, detail: false }; return this.flags; }
  markListen() { this.todayFlags().listen = true; this.scheduleEvaluate(); }
  markDetail(kind) { const f = this.todayFlags(); if (dossierDetail(this.now().getDay()).id === kind) { f.detail = true; this.scheduleEvaluate(); } }
  onState() {
    const playing = Boolean(this.app.audio?.playing); this.tracker.reset();
    if (!playing) { this.nightRun = 0; this.nightCounted = false; this.store.flush().catch(() => {}); }
  }
  onTick(timeMs) {
    const audio = this.app.audio; if (!audio?.playing) return 0;
    const whole = this.tracker.advance(this.perf()); if (!whole) return 0;
    this.credit(whole, this.now(), audio.chapter, timeMs); return whole;
  }
  markActive() {
    const key = dayKey(this.now());
    if (this.activeMarked === key) return;
    this.activeMarked = key;
    this.store.update(draft => registerActiveDay(draft, key)).then(({ result }) => {
      if (!result) return;
      this.app.notify?.(`С возвращением! Пауза ${result.gapDays} дн. — и вы снова в книге`);
      this.store.update(draft => { draft.pendingComeback = null; }).catch(() => {});
      this.requestRender?.();
    }).catch(() => { this.activeMarked = ""; });
  }
  recordOutputUsage(payload = {}) {
    const lemmas = Array.isArray(payload.lemmas) ? payload.lemmas : [], cardKeys = Array.isArray(payload.cardKeys) ? payload.cardKeys : [];
    if (!lemmas.length) return Promise.resolve(null);
    const key = dayKey(this.now());
    return this.store.update(draft => { const award = registerActiveDay(draft, key); applyOutputUsage(draft, { lemmas, cardKeys }, key); return award; }).then(({ result }) => {
      if (result) { this.app.notify?.(`С возвращением! Пауза ${result.gapDays} дн. — и вы снова в деле`); this.store.update(draft => { draft.pendingComeback = null; }).catch(() => {}); }
      this.activeMarked = key; this.scheduleEvaluate(); if (this.view === "profile") this.render();
      return this.store.value;
    });
  }
  recordFluencyRun(run = {}) {
    const key = dayKey(this.now());
    return this.store.update(draft => { const award = registerActiveDay(draft, key); applyFluencyRun(draft, run, key); return award; }).then(({ result }) => {
      if (result) this.app.notify?.(`С возвращением! Пауза ${result.gapDays} дн.`);
      this.activeMarked = key; if (this.view === "profile") this.render();
      this.doc?.dispatchEvent?.(new CustomEvent("ear:fluencycomplete", { detail: { ...run } }));
      return this.store.value;
    });
  }
  outputCard(p) {
    const box = h("div", "output-card"); box.setAttribute("role", "group"); box.setAttribute("aria-label", "Слова в речи и письме");
    const text = h("div", "output-text"); text.append(h("b", "", "Слова в речи и письме"));
    const n = p.outputWordsUsed.length, m = p.outputSessionsDone;
    if (n || m) text.append(h("span", "", `${n} ${plural(n, "слово", "слова", "слов")} · ${m} ${plural(m, "сессия", "сессии", "сессий")}`));
    const best = bestWpm(p.fluencyRuns); if (best) text.append(h("small", "muted", `Лучший темп: ${best} слов/мин`));
    box.append(text); return box;
  }
  comebackBadge(p) {
    const n = p.comebackAwards.length, last = p.comebackAwards.slice(-3).reverse();
    const box = h("div", "comeback-badge"); box.setAttribute("role", "group"); box.setAttribute("aria-label", "Тропа не остыла");
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 48 48"); svg.setAttribute("width", "44"); svg.setAttribute("height", "44"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("class", "comeback-lantern");
    for (const [tag, attrs] of [["path", { d: "M18 12h12M20 8h8v4h-8z" }], ["path", { d: "M16 14h16l2 20H14z", class: "lantern-body" }], ["path", { d: "M14 34h20v4H14z" }], ["path", { d: "M24 20c3 3 4 6 0 10c-4-4-3-7 0-10z", class: "lantern-flame" }], ["path", { d: "M10 42h28", class: "lantern-trail" }]]) {
      const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); svg.append(e);
    }
    const text = h("div", "comeback-text");
    text.append(h("b", "", "Тропа не остыла"), h("span", "", `${n} ${plural(n, "возвращение", "возвращения", "возвращений")}`),
      h("small", "muted", last.map(a => `${a.date} (пауза ${a.gapDays} дн.)`).join(" · ")));
    box.append(svg, text); return box;
  }
  credit(seconds, date, chapter, timeMs) {
    const key = dayKey(date), book = this.currentBookId(), period = periodOf(date);
    this.store.addDelta({ listenSec: seconds, day: { [key]: seconds }, book: { [book]: seconds }, period: { [period]: seconds } });
    if (period === "night") {
      this.nightRun += seconds;
      if (this.nightRun >= 60 && !this.nightCounted) { this.nightCounted = true; this.bump("nightListenSessions"); }
    }
    const today = (this.store.value.listenByDay[key] || 0) + (this.store.pending.day[key] || 0);
    if (today >= 60) this.markActive();
    if (today >= DAY_LISTEN_SEC && !this.todayFlags().listen) this.markListen();
    if (chapter?.chapter_id) {
      const id = `${book}::${chapter.chapter_id}`, total = (this.chapterListen.get(id) || 0) + seconds; this.chapterListen.set(id, total);
      const duration = Math.max(1, (chapter.end_ms - chapter.start_ms) / 1000);
      if (Number.isFinite(timeMs) && timeMs >= chapter.end_ms - 3000 && total >= duration * 0.5) this.completeChapter(id, book);
    }
  }
  completeChapter(id, bookId) {
    this.chapterListen.set(id, -1e9);
    this.markListen();
    return this.store.update(draft => {
      if (!draft.chaptersCompleted.includes(id)) draft.chaptersCompleted.push(id);
      const total = this.app.reader?.meta?.chapters?.length;
      if (total && this.app.reader.book?.book_id === bookId && draft.chaptersCompleted.filter(x => x.startsWith(bookId + "::")).length >= total && !draft.booksCompleted.includes(bookId)) draft.booksCompleted.push(bookId);
    }).then(() => { this.doc?.dispatchEvent?.(new CustomEvent("ear:chaptercomplete", { detail: { id, bookId } })); return this.scheduleEvaluate(); }).catch(() => {});
  }
  bump(field, n = 1) { return this.store.update(draft => { draft[field] += n; }).then(() => this.scheduleEvaluate()).catch(() => {}); }
  /* ----- srs events ----- */
  snapshotCards() { this.prevCards = new Map((this.app.srs?.cards || []).map(c => [c.key, { lapses: c.lapses || 0, repetitions: c.repetitions || 0, fsrs_state: c.fsrs_state }])); }
  onSrsChange(detail) {
    if (detail?.action === "import") {
      /* v2.3: импорт — это активность; старый lastActiveDate из файла не должен давать ложное «С возвращением». */
      this.store.load().then(() => this.store.update(draft => { const today = dayKey(this.now()); if (!DATE.test(draft.lastActiveDate) || draft.lastActiveDate < today) draft.lastActiveDate = today; draft.pendingComeback = null; })).then(() => this.evaluate()).catch(() => {}); this.snapshotCards(); return;
    }
    if (detail?.action === "save") { this.markDetail("dictionary"); this.markDetail("newword"); }
    if (detail?.action !== "rate" || !detail.card) { this.snapshotCards(); this.scheduleEvaluate(); return; }
    const card = detail.card, prev = this.prevCards.get(card.key), verdict = classifyRating(prev, card);
    this.markActive();
    this.sound?.playUi(verdict.type);
    if (this.warmup.armed && Date.now() - this.warmup.armed < 1800000 && ++this.warmup.ratings >= 3) { this.warmup = { armed: 0, ratings: 0 }; this.bump("quickWarmupsDone"); }
    const now = this.now();
    if (verdict.success && prev && (card.lapses || 0) >= 4 && ["learning", "relearning"].includes(prev.fsrs_state) && ["review", "mastered"].includes(card.fsrs_state)) {
      this.store.update(draft => { if (!draft.leechKeys.includes(card.key)) { draft.leechKeys.push(card.key); draft.leechesTamed += 1; } }).catch(() => {});
    }
    if (verdict.success && whiteDoorHit(card, now)) this.store.update(draft => { draft.whiteDoorTriggered = true; }).catch(() => {});
    this.prevCards.set(card.key, { lapses: card.lapses || 0, repetitions: card.repetitions || 0, fsrs_state: card.fsrs_state });
    this.scheduleEvaluate();
  }
  /* ----- reconcile ----- */
  scheduleEvaluate() { if (this.evalTimer) return; this.evalTimer = setTimeout(() => { this.evalTimer = null; this.evaluate().catch(() => {}); }, 350); this.evalTimer?.unref?.(); }
  async backfillChapters() {
    const ids = [];
    try {
      for (const record of await this.app.storage.all("progress")) {
        const book = this.app.library?.find?.(record.book_id); if (!book) continue;
        const meta = await this.app.library.meta(book).catch(() => null); if (!meta) continue;
        for (let i = 0; i < Math.min(record.chapter_index, meta.chapters.length); i++) ids.push(`${record.book_id}::${meta.chapters[i].chapter_id}`);
      }
    } catch { /* progress backfill is best-effort */ }
    return ids;
  }
  evaluate() {
    const run = async () => {
      await this.store.flush().catch(() => {});
      const now = this.now(), today = dayKey(now), srs = this.app.srs, flags = { ...this.todayFlags() };
      const cards = srs?.cards || [], bookmarks = await this.app.storage.all("bookmarks").catch(() => []);
      const sameDay = ms => Number.isFinite(ms) && dayKey(new Date(ms)) === today, detail = dossierDetail(now.getDay()).id;
      if (detail === "bookmark" && bookmarks.some(b => sameDay(b.created_at))) flags.detail = true;
      if (detail === "newword" && cards.some(c => sameDay(c.created_at))) flags.detail = true;
      const facts = { cards, bookmarks, srsHistory: srs?.options?.history || {}, flags, currentTheme: this.doc?.documentElement?.dataset?.theme, backfillChapters: this.store.value.backfilled ? [] : await this.backfillChapters() };
      const { result } = await this.store.update(draft => reconcile(draft, facts, now));
      this.metrics = result.metrics; this.streak = result.streak; this.lastEvents = result;
      this.announce(result); this.requestRender(); if (this.store.value.pendingReveals.length) this.scheduleReveal();
      return result;
    };
    this.evalChain = this.evalChain.then(run, run); return this.evalChain;
  }
  announce(e) {
    const app = this.app;
    if (e.backfillCount > 0) app.notify(`В Кабинете памяти уже открыто ${e.backfillCount} ${plural(e.backfillCount, "реликвия", "реликвии", "реликвий")}`);
    if (e.melted) app.notify("Ледяной куб растаял и сохранил вашу серию");
    if (e.awarded > 0) app.notify("Серия растёт: получен Ледяной куб");
    if (e.golden) { app.notify("Дело дня закрыто"); this.sound?.playUi("complete"); this.sound?.vibrate?.("dossier"); }
    for (const id of e.newRelics) {
      const r = RELICS.find(x => x.id === id); app.notify(`Открыта реликвия: ${r.name}`);
      this.doc?.dispatchEvent(new CustomEvent("ear:relicunlocked", { detail: { id, relic: r } }));
      try { this.showUnlock({ svg: relicSvg(id, { size: 40 }), title: r.name, subtitle: "Новая реликвия в Кабинете памяти", kind: "relic" }); } catch { /* тост не критичен */ }
    }
    for (const id of e.newCases || []) { const c = CASES.find(x => x.id === id); app.notify(`Дело №${c.no} закрыто: «${c.name}»`); }
    if (e.newRelics.length || (e.newCases || []).length) this.scheduleReveal();
  }
  /* ----- reveal scene (never over reading or a study session) ----- */
  currentScreen() { return this.doc?.getElementById?.("app")?.dataset?.screen || this.view; }
  scheduleReveal(delay = 250) { if (this.revealTimer) return; this.revealTimer = setTimeout(() => { this.revealTimer = null; this.maybeReveal(); }, delay); this.revealTimer?.unref?.(); }
  maybeReveal() {
    if (this.revealing) return false;
    const pending = this.store.snapshot().pendingReveals;
    if (!canReveal({ screen: this.currentScreen(), dialogOpen: Boolean(this.doc?.querySelector?.("dialog[open]")), pocketOpen: Boolean(this.pocket?.active), pending: pending.length })) return false;
    this.revealing = true; this.revealState = { items: [...pending], i: 0 }; this.showReveal();
    return true;
  }
  async consumeReveal(item) { await this.store.update(draft => { draft.pendingReveals = draft.pendingReveals.filter(x => x !== item); }).catch(() => {}); }
  async clearReveals() { await this.store.update(draft => { draft.pendingReveals = []; }).catch(() => {}); }
  async setShelfEffects(on) { await this.store.update(draft => { draft.shelfEffects = Boolean(on); }).catch(() => {}); this.syncShelfFx(); if (this.shelfInput) this.shelfInput.checked = Boolean(on); }
  syncShelfFx() { this.shelfFx?.sync(); }
  /* ----- derived view model ----- */
  model() {
    const profile = this.store.snapshot(), cards = this.app.srs?.cards || [], metrics = this.metrics || buildMetrics({ cards, bookmarks: [], profile, streak: this.streak });
    const week = [...Array(7)].reduce((sum, _, i) => sum + (profile.listenByDay[dayKey(shiftDay(this.now(), -i))] || 0), 0);
    return { profile, metrics, rank: rankFor(metrics.mastered), streak: this.streak, week, rhythm: naturalRhythm(profile.listenByPeriod, cards),
      active: cards.filter(c => c.status !== "known").length, total: cards.length, almost: almostOpen(metrics, profile.unlockedRelics) };
  }
  requestRender() { if (this.renderTimer) return; this.renderTimer = setTimeout(() => { this.renderTimer = null; const screen = this.doc?.getElementById?.("app")?.dataset?.screen || this.view; if (screen === "profile" || this.forceRender) this.render(); }, 120); this.renderTimer?.unref?.(); }
}

/* ---------- UI ---------- */
const BRANCH_ORDER = [1, 2, 3, 4];
Object.assign(ProfileController.prototype, {
  buildUi() {
    const doc = this.doc, host = doc.getElementById("profile-cabinet"); this.host = host;
    host?.replaceChildren(); host?.classList.add("cabinet"); this.body = h("div", "cabinet-body"); host?.append(this.body);
    this.dialogs = {};
    for (const [key, id, title] of [["relic", "dialog-profile-relic", "Записка детектива Дейла"], ["stats", "dialog-profile-stats", "Спокойная статистика"], ["tv", "dialog-profile-tv", "Старый телевизор"], ["reveal", "dialog-profile-reveal", "Новая реликвия"], ["sound", "dialog-profile-sound", "Звук и погода"]]) {
      const dialog = h("dialog", "bottom-sheet profile-dialog"); dialog.id = id; dialog.setAttribute("aria-label", title);
      const head = h("div", "sheet-heading"), close = btn("Закрыть", "", () => dialog.close()); head.append(h("h2", "", title), close);
      const content = h("div", "profile-dialog-body"); dialog.append(head, content); dialog.content = content; dialog.titleNode = head.firstChild;
      dialog.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
      if (key === "reveal") { dialog.classList.add("reveal-dialog"); dialog.addEventListener("close", () => { const st = this.revealState; this.revealing = false; this.revealState = null; if (st && st.items.length > st.i) void this.clearReveals(); }); }
      doc.body.append(dialog); this.dialogs[key] = dialog;
    }
    this.buildPocketDialog(); this.buildSoundControls(); this.mountFooters();
  },
  mountFooters() {
    const doc = this.doc;
    const view = doc.getElementById("view-profile");
    if (view && !view.querySelector(":scope > .ear-app-footer")) {
      const footer = createAppFooter(doc); footer.classList.add("profile-app-footer"); view.append(footer);
    }
    const settings = doc.getElementById("bottom-sheet-settings") || doc.getElementById("settings-grid")?.closest?.(".bottom-sheet, dialog");
    if (settings && !settings.querySelector(".ear-app-footer")) settings.append(createAppFooter(doc));
  },
  buildSoundControls() {
    const doc = this.doc, actions = doc.getElementById("topbar-actions"), settings = doc.getElementById("settings-open");
    this.soundButton = iconBtn("speaker", "Фоновая музыка", "tb-button tb-profile profile-sound-button", () => this.toggleAmbient());
    this.soundButton.id = "profile-sound-button"; actions?.insertBefore(this.soundButton, settings || null);
    const group = doc.querySelector("#settings-group-audio .settings-body"); if (!group) return;
    const section = h("section", "sound-settings"); section.id = "sound-settings"; section.append(h("h3", "", "Звук и атмосфера"));
    const check = (id, label, key) => { const l = h("label", "check"), i = h("input"); i.type = "checkbox"; i.id = id; i.addEventListener("change", () => this.setSound({ [key]: i.checked })); l.append(i, doc.createTextNode(label)); section.append(l); return i; };
    const range = (id, label, key) => { const l = h("label", "comfort-range"), i = h("input"); i.type = "range"; i.min = "0"; i.max = "1"; i.step = "0.01"; i.id = id; i.addEventListener("input", () => this.setSound({ [key]: Number(i.value) })); l.append(h("span", "", label), i); section.append(l); return i; };
    this.soundInputs = { ui: check("setting-sound-ui", "Звуки интерфейса", "uiEnabled"), uiVolume: range("setting-sound-ui-volume", "Громкость звуков", "uiVolume"), ambient: check("setting-sound-ambient", "Фоновая музыка темы", "ambientEnabled"), ambientVolume: range("setting-sound-ambient-volume", "Громкость фона", "ambientVolume"), duck: check("setting-sound-duck", "Приостанавливать фон при чтении книги", "duckDuringBook"), haptics: check("setting-sound-haptics", "Тактильный отклик (вибрация)", "hapticsEnabled") };
    section.append(h("p", "muted small", "Погода для чтения"), this.weatherChips("setting-sound-weather"));
    const shelfLabel = h("label", "check"), shelfInput = h("input"); shelfInput.type = "checkbox"; shelfInput.id = "setting-shelf-effects"; shelfInput.checked = this.store.value.shelfEffects; shelfInput.addEventListener("change", () => this.setShelfEffects(shelfInput.checked)); shelfLabel.append(shelfInput, doc.createTextNode("Эффекты атмосферы на Полке")); section.append(shelfLabel); this.shelfInput = shelfInput;
    section.append(h("p", "muted small", "Звуки синтезируются на устройстве, файлов нет. Во время аудиокниги и озвучки слов они молчат."));
    group.append(section); this.syncSoundUi();
  },
  syncSoundUi() {
    const o = this.sound?.options || DEFAULT_SOUND, i = this.soundInputs;
    if (i) { i.ui.checked = o.uiEnabled; i.uiVolume.value = o.uiVolume; i.ambient.checked = o.ambientEnabled; i.ambientVolume.value = o.ambientVolume; i.duck.checked = o.duckDuringBook; i.haptics.checked = o.hapticsEnabled; }
    for (const set of this.weatherSets || []) for (const chip of set.children) chip.setAttribute("aria-checked", String(chip.dataset.weather === o.weather));
    if (this.soundButton) { this.soundButton.setAttribute("aria-pressed", String(o.ambientEnabled)); this.soundButton.title = o.ambientEnabled ? "Фоновая музыка включена" : "Включить фоновую музыку"; }
  },
  async setSound(patch) {
    const next = this.sound.setOptions(patch); this.syncSoundUi();
    await this.store.update(draft => { draft.sound = normalizeSound({ ...draft.sound, ...next }); }).catch(() => {});
    return next;
  },
  async toggleAmbient() { this.sound.unlock(); return this.setSound({ ambientEnabled: !this.sound.options.ambientEnabled }); },
  render() {
    if (!this.body) return; const m = this.model(), p = m.profile, body = this.body, d = p.dailyDossier;
    const rank = h("section", "cabinet-card rank-card");
    const top = h("div", "rank-top"), flame = h("span", "rank-streak"); flame.append(icon("flame", { size: 20 }), h("b", "", ` ${m.streak}`), document.createTextNode(` ${plural(m.streak, "день", "дня", "дней")} подряд`));
    const cubes = h("span", "ice-cubes"); cubes.setAttribute("aria-label", `Ледяные кубы: ${p.iceCubes} из 2`); for (let i = 0; i < 2; i++) cubes.append(iceCubeSvg({ filled: i < p.iceCubes, size: 30 }));
    top.append(flame, cubes);
    const bar = h("progress", "rank-progress"); bar.max = 100; bar.value = Math.round(m.rank.progress * 100);
    rank.append(h("p", "cabinet-eyebrow", "Ранг"), this.rankHead(m), top, bar,
      h("p", "muted small", m.rank.next ? `Освоено: ${m.rank.mastered} / ${m.rank.next.min} — ${m.rank.next.name}` : `Освоено: ${m.rank.mastered} — вершина пройдена`),
      h("p", "muted small", "Освоено = интервал ≥ 90 дн. и ≥ 2 активных повтора (Cloze или На слух)."),
      h("p", "keeper-badge", `До Хранителя Озера: ${Math.min(m.rank.mastered, 10000)} / 10 000`));
    if (p.comebackAwards?.length) rank.append(this.comebackBadge(p));
    if (p.outputWordsUsed?.length || p.fluencyRuns?.length) rank.append(this.outputCard(p));
    const dossier = h("section", "cabinet-card dossier-card"); dossier.append(h("p", "cabinet-eyebrow", "Досье дня"));
    const tasks = [[d.listenDone, "Слушание", "Прослушать 10 минут или дослушать главу"], [d.srsDone, "Память", "Пройти 5 карточек в тренажёре"], [d.detailDone, "Деталь дня", DETAILS[d.detailKey] || dossierDetail(this.now().getDay()).text]];
    const list = h("ul", "dossier-list");
    for (const [done, title, text] of tasks) { const li = h("li", done ? "done" : ""); const mark = h("span", "dossier-mark"); if (done) mark.append(icon("check", { size: 16 })); li.append(mark, h("b", "", title), h("span", "", text)); list.append(li); }
    dossier.append(list);
    if (tasks.every(t => t[0])) { const seal = h("div", "wax-seal", "Дело дня закрыто"); seal.setAttribute("role", "img"); dossier.append(seal); }
    const stats = h("section", "cabinet-card stats-card"); stats.append(h("p", "cabinet-eyebrow", "Спокойная статистика"));
    const facts = h("dl", "stats-facts");
    for (const [k, v] of [["Всего наслушано", formatDuration(p.listenSecTotal)], ["За последние 7 дней", formatDuration(m.week)], ["Слов в словаре", `${m.total} / в изучении ${m.active} / освоено ${m.metrics.mastered}`], ["Пройдено глав", p.chaptersCompleted.length], ["Твой ритм", m.rhythm.label]]) facts.append(h("dt", "", k), h("dd", "", v));
    stats.append(facts, btn("Подробнее", "link-button", () => this.openStats()));
    const almost = h("section", "cabinet-card almost-card"); /* v1.8: радиус --radius-card, не пилюля */ almost.append(h("p", "cabinet-eyebrow", "Почти открыто"));
    if (m.almost.length) for (const { relic: r, ratio } of m.almost) { const row = h("button", "almost-row"); row.type = "button"; const bar2 = h("progress"); bar2.max = 100; bar2.value = Math.round(ratio * 100); bar2.setAttribute("aria-label", "Приближение к реликвии"); row.append(relicSvg(r.id, { silhouette: true, size: 34 }), h("span", "", ratio > 0 ? "Ещё одна загадка рядом" : "Тишина… пока ничего"), bar2); row.addEventListener("click", () => this.openRelic(r.id)); almost.append(row); }
    else almost.append(h("p", "muted small", "Все открытые реликвии собраны. Остались только тайны."));
    const vitrine = h("section", "vitrine"); vitrine.id = "cabinet-vitrine";
    const opened = Object.keys(p.unlockedRelics).length;
    vitrine.append(h("h2", "vitrine-title", `Кабинет памяти · ${opened} / ${RELICS.length}`));
    const tabs = h("div", "cab-tabs"); tabs.setAttribute("role", "tablist"); tabs.setAttribute("aria-label", "Разделы витрины");
    for (const [value, label] of FILTERS) {
      const tab = h("button", "cab-tab", value === "all" ? `${label} (${opened}/${RELICS.length})` : value === "cases" ? `${label} (${solvedCases(p.unlockedRelics).length}/${CASES.length})` : label); tab.type = "button"; tab.setAttribute("role", "tab"); tab.dataset.filter = String(value);
      tab.setAttribute("aria-selected", String(this.filter === value)); tab.addEventListener("click", () => { this.filter = value; this.render(); const active = this.body.querySelector('.cab-tab[aria-selected="true"]'); active?.focus?.({ preventScroll: true }); active?.scrollIntoView?.({ block: "nearest" }); }); tabs.append(tab);
    }
    vitrine.append(tabs);
    if (this.filter === "cases") vitrine.append(this.fold("cases", `Дела Дейла (${solvedCases(p.unlockedRelics).length}/${CASES.length})`, [this.casesView(p)], { cls: "cases-fold" }));
    for (const branch of BRANCH_ORDER) {
      if (this.filter !== "all" && this.filter !== branch) continue;
      const list = branchRelics(branch), shelf = h("div", "shelf"); shelf.dataset.branch = String(branch);
      const head = h("h3", "", BRANCHES[branch]); head.append(h("span", "shelf-count", ` ${list.filter(r => p.unlockedRelics[r.id]).length}/${list.length}`));
      const cellFor = r => {
        const open = Boolean(p.unlockedRelics[r.id]), cell = h("button", `relic-cell ${open ? "is-open" : "is-closed"}${r.secret ? " is-secret" : ""} tier-${r.tier}`); cell.type = "button"; cell.dataset.relic = r.id; cell.dataset.state = open ? "open" : "closed"; cell.dataset.tier = r.tier;
        cell.append(relicSvg(r.id, { silhouette: !open, size: 56 }), h("span", "relic-name", open ? r.name : r.secret ? "???" : "Закрыто"));
        cell.setAttribute("aria-label", open ? `${r.name} (${TIERS[r.tier]})` : "Закрытая реликвия"); cell.addEventListener("click", () => this.openRelic(r.id)); return cell;
      };
      const row = h("div", "shelf-row"), secrets = list.filter(r => r.secret), plain = list.filter(r => !r.secret);
      row.append(...plain.map(cellFor));
      const inner = plain.length ? [row] : [];
      if (secrets.length && !plain.length) {
        const secRow = h("div", "shelf-row secret-row"); secRow.append(...secrets.map(cellFor)); inner.push(secRow);
      } else if (secrets.length) {
        const secOpen = secrets.filter(r => p.unlockedRelics[r.id]).length, secRow = h("div", "shelf-row secret-row"); secRow.append(...secrets.map(cellFor));
        inner.push(this.fold(`secret-${branch}`, `Секретные реликвии ${secOpen}/${secrets.length}`, [secRow], { cls: "secret-fold", fallback: false }));
      }
      if (branch === 4) { const tv = btn("Старый телевизор", "tv-hidden-button", () => this.openTV()); tv.id = "profile-tv-open"; inner.push(tv); }
      shelf.append(this.fold(`branch-${branch}`, "", inner, { cls: "branch-fold" }));
      const sum = shelf.querySelector(":scope > details > summary"); sum.replaceChildren(head);
      vitrine.append(shelf);
    }
    this.foldAllButton = btn("Свернуть все", "link-button cab-fold-all", () => this.toggleAllFolds());
    const toolbar = h("div", "cab-toolbar"); toolbar.append(this.foldAllButton);
    const profileRootNode = this.profileRootNode || (this.profileRootNode = this.doc.getElementById("profile-root"));
    const path = this.pathCard(m), clean = h("section", "profile-clean"), head = h("header", "profile-clean-head");
    const headRow = h("div", "profile-clean-head-row");
    const headCopy = h("div", "profile-clean-head-copy"); headCopy.append(h("p", "cabinet-eyebrow", "Тихий кабинет"), h("p", "profile-clean-lead", "Досье, коллекция и фразы — в одном спокойном месте."));
    headRow.append(headCopy, btn("⚡ Вылазка · 60 сек", "profile-expedition", () => this.app.zone?.openExpedition?.()));
    head.append(headRow, dossier);
    const surprise = [...(p.zoneSurprises || [])].slice(-1)[0];
    if (surprise?.text) head.append(h("p", "profile-surprise", surprise.text));
    const nav = this.profileTabs(), overview = h("section", "profile-clean-panel"), collection = h("section", "profile-clean-panel"), phrases = h("section", "profile-clean-panel");
    overview.dataset.profilePanel = "overview"; collection.dataset.profilePanel = "collection"; phrases.dataset.profilePanel = "phrases";
    overview.append(...[stats, path, this.profileJournal(p), rank, profileRootNode, this.pocketEntry()].filter(Boolean));
    collection.append(...[almost, ...this.profileCollectionExtras(p), toolbar, vitrine].filter(Boolean));
    phrases.append(this.profilePhrases(p));
    for (const [key, panel] of [["overview", overview], ["collection", collection], ["phrases", phrases]]) panel.hidden = this.profileTab !== key;
    clean.append(head, nav, overview, collection, phrases);
    body.replaceChildren(clean);
    this.syncFoldAll(); applyFontGrid(body);
    const trackScroller = body.querySelector(".path-scroll"), sparkEl = body.querySelector(".path-spark"); if (trackScroller && sparkEl) trackScroller.scrollLeft = Math.max(0, sparkEl.getBoundingClientRect().left - trackScroller.getBoundingClientRect().left + trackScroller.scrollLeft - trackScroller.clientWidth / 2);
  },
  profileTabs() {
    const nav = h("div", "profile-tabs"); nav.setAttribute("role", "tablist"); nav.setAttribute("aria-label", "Разделы профиля");
    for (const [key, label] of [["overview", "Обзор"], ["collection", "Коллекция"], ["phrases", "Фразы"]]) {
      const tab = btn(label, "profile-tab", () => { this.profileTab = key; this.render(); const active = this.body?.querySelector('.profile-tab[aria-selected="true"]'); active?.focus?.({ preventScroll: true }); });
      tab.setAttribute("role", "tab"); tab.dataset.profileTab = key; tab.setAttribute("aria-selected", String(this.profileTab === key));
      nav.append(tab);
    }
    return nav;
  },
  profileJournal(p) {
    const entries = [...(p.zoneJournal || [])].reverse().slice(0, 8), body = [];
    if (!entries.length) body.push(h("p", "muted small", "Ходок пока нет. Журнал молчит во время чтения."));
    for (const entry of entries) {
      const row = h("article", "profile-journal-row");
      row.append(h("span", "profile-journal-date", entry.date || ""), h("p", "", entry.text || ""));
      body.push(row);
    }
    return this.fold("profile-journal", `КПК-журнал · Ходки (${(p.zoneJournal || []).length})`, body, { cls: "profile-journal-fold", fallback: false });
  },
  profileCollectionExtras(p) {
    const unlocked = Object.keys(p.zoneArtifacts || {}).length, belt = Array.isArray(p.artifactBelt) ? p.artifactBelt.filter(Boolean) : [];
    const beltText = belt.length ? `На поясе: ${belt.join(" · ")} (${belt.length}/2)` : "Пояс пуст. Артефакты дают только вид, навигацию и атмосферу.";
    const artifactText = `Открыто ${unlocked} из ${ARTIFACT_IDS.length}. Артефакты появляются между сессиями, без давления.`;
    return [this.fold("profile-belt", "Пояс", [h("p", "muted small", beltText)], { cls: "profile-collection-fold", fallback: false }),
      this.fold("profile-artifacts", `Артефакты Зоны (${unlocked}/${ARTIFACT_IDS.length})`, [h("p", "muted small", artifactText)], { cls: "profile-collection-fold", fallback: false })];
  },
  profilePhrases(p) {
    const wrap = h("section", "profile-phrases"), filters = h("div", "profile-phrase-filters");
    filters.setAttribute("role", "group"); filters.setAttribute("aria-label", "Фильтр Архива фраз");
    for (const [key, label] of [["all", "Все"], ["book", "Книги"], ["ielts", "IELTS"], ["ai", "ИИ"], ["manual", "Вручную"]]) {
      const filter = btn(label, "profile-phrase-filter", () => { this.phraseFilter = key; this.render(); });
      filter.setAttribute("aria-pressed", String(this.phraseFilter === key)); filters.append(filter);
    }
    wrap.append(filters);
    const manual = h("details", "profile-manual-add"); manual.append(h("summary", "", "Добавить фразу вручную"));
    const input = h("textarea", "profile-phrase-input"); input.maxLength = 1000; input.rows = 3; input.placeholder = "Фраза, которая осталась с вами"; input.setAttribute("aria-label", "Фраза вручную");
    const save = btn("Сохранить фразу", "profile-primary", async () => {
      const text = input.value; if (!text.trim()) return;
      try { const saved = await this.app.zone?.savePhrase?.({ text, source: "Профиль", sourceType: "manual" }); if (saved) { input.value = ""; this.render(); } }
      catch (error) { this.app.notify?.(error.message); }
    });
    const addBox = h("div", "profile-phrase-add"); addBox.append(input, save); manual.append(addBox); wrap.append(manual);
    const labels = { book: "Книга", ielts: "IELTS", ai: "ИИ", manual: "Вручную" };
    const list = [...(p.phraseArchive || [])].reverse().filter(phrase => this.phraseFilter === "all" || (phrase.sourceType || "manual") === this.phraseFilter).slice(0, 30);
    if (!list.length) wrap.append(h("p", "muted small", "Архив пока пуст."));
    for (const phrase of list) {
      const row = h("article", "profile-phrase"), meta = h("div", "profile-phrase-meta"), type = labels[phrase.sourceType] ? phrase.sourceType : "manual";
      meta.append(h("span", "profile-phrase-source", labels[type])); if (phrase.source) meta.append(h("span", "muted small", phrase.source));
      row.append(h("p", "", phrase.text), meta);
      if (phrase.bookTitle || phrase.chapterTitle) row.append(h("p", "muted small", [phrase.bookTitle, phrase.chapterTitle].filter(Boolean).join(" · ")));
      wrap.append(row);
    }
    return wrap;
  },
  openRelic(id) {
    const r = RELICS.find(x => x.id === id), p = this.store.snapshot(), stamp = p.unlockedRelics[id], dialog = this.dialogs.relic, c = dialog.content, metrics = this.metrics || this.model().metrics;
    dialog.dataset.state = stamp ? "open" : "closed"; dialog.titleNode.textContent = stamp ? "Записка детектива Дейла" : "Закрытая реликвия";
    const art = h("div", "relic-hero"); art.append(relicSvg(id, { silhouette: !stamp, size: 150, title: stamp ? r.name : "" }));
    if (stamp) {
      const replay = btn("Повторить проявление", "relic-replay", () => { animateDraw(art.firstChild, { win: this.win }); this.sound?.playRelic(); this.sound?.vibrate?.("relic"); });
      const echo = btn("Сыграть эхо реликвии", "relic-echo", () => this.sound?.playRelic()); echo.prepend(icon("speaker", { size: 18 }), document.createTextNode(" "));
      c.replaceChildren(art, h("h3", "relic-title", r.name), h("p", "relic-branch", `${BRANCHES[r.branch]} · ${TIERS[r.tier]}`), h("p", "relic-date", `Получено: ${new Date(stamp).toLocaleDateString("ru-RU")}`), h("blockquote", "relic-quote", `«${r.quote}»`), h("p", "relic-condition", `Условие: ${r.reveal}`), echo, replay);
      this.sound?.playRelic();
    } else {
      const parts = [art, h("p", "relic-riddle", r.riddle)];
      if (!r.secret && relicRatio(r, metrics) > 0) { const b = h("progress", "relic-quiet"); b.max = 100; b.value = Math.max(4, Math.round(relicRatio(r, metrics) * 100)); b.setAttribute("aria-label", "Тихий прогресс"); parts.push(b); }
      c.replaceChildren(...parts);
    }
    dialog.showModal();
  },
  openStats() {
    const m = this.model(), p = m.profile, c = this.dialogs.stats.content, rows = [];
    const add = (k, v) => rows.push(h("dt", "", k), h("dd", "", v));
    add("Всего наслушано", formatDuration(p.listenSecTotal)); add("За последние 7 дней", formatDuration(m.week)); add("Утро / день / вечер / ночь", `${formatDuration(m.rhythm.totals.morning)} · ${formatDuration(m.rhythm.totals.day)} · ${formatDuration(m.rhythm.totals.evening)} · ${formatDuration(m.rhythm.totals.night)}`);
    add("Слов в словаре", m.total); add("В активном изучении", m.active); add("Идеально освоено", m.metrics.mastered); add("Пройдено глав", p.chaptersCompleted.length); add("Дочитанных книг", p.booksCompleted.length);
    add("Аудиоповтор без экрана", formatDuration(p.handsFreeSecTotal)); add("Закрытых дел дня", p.goldenDays.length); add("Твой естественный ритм", m.rhythm.label);
    const dl = h("dl", "stats-facts"); dl.append(...rows); c.replaceChildren(dl, h("p", "muted small", "Здесь только факты о вас — без сравнений с прошлым."));
    this.dialogs.stats.showModal();
  },
  openTV() {
    const dialog = this.dialogs.tv, c = dialog.content, tv = tvSvg({ size: 220 }); this.tvChannel = 0; this.tvArt = tv;
    const screen = h("div", "tv-screen-text"); screen.setAttribute("aria-live", "polite"); this.tvScreen = screen;
    setTvScreen(screen, ["КАНАЛ —", "нажмите, чтобы", "переключить"]);
    const label = h("p", "tv-channel", "Канал: —"), wrap = h("div", "tv-wrap"); wrap.append(tv, screen);
    const next = btn("Переключить канал (1–5)", "tv-switch", () => {
      this.tvChannel = this.tvChannel % TV_CHANNELS + 1; label.textContent = `Канал: ${this.tvChannel}`;
      this.sound?.playTvStatic(); setTvScreen(this.tvScreen, tvLines(this.tvChannel, this.store.snapshot().unlockedRelics));
    });
    c.replaceChildren(wrap, label, next); dialog.showModal();
  }
});


/* ---------- Block 10 UI ---------- */
Object.assign(ProfileController.prototype, {
  isFoldOpen(key, fallback = false) { return this.folds.has(key) ? this.folds.get(key) : fallback; },
  fold(key, title, children, { cls = "", fallback = false, tag = "details", eyebrow = false } = {}) {
    const d = h(tag, `cab-fold ${cls}`.trim()); d.dataset.fold = key; d.open = this.isFoldOpen(key, fallback);
    const sum = h("summary", "cab-fold-summary"); sum.append(eyebrow ? h("span", "cabinet-eyebrow", title) : h("span", "cab-fold-title", title));
    const body = h("div", "cab-fold-body"); body.append(...children); d.append(sum, body);
    d.addEventListener("toggle", () => { this.folds.set(key, d.open); this.syncFoldAll(); });
    return d;
  },
  syncFoldAll() {
    const b = this.foldAllButton, root = this.body; if (!b || !root) return;
    b.textContent = root.querySelector("details.cab-fold[open]") ? "Свернуть все" : "Развернуть все";
  },
  toggleAllFolds() {
    const root = this.body; if (!root) return;
    const all = [...root.querySelectorAll("details.cab-fold")], open = !all.some(d => d.open);
    for (const d of all) { this.folds.set(d.dataset.fold, open); d.open = open; }
    this.syncFoldAll();
  },
  rankHead(m) {
    const head = h("div", "rank-head"), recent = recentRelics(m.profile.unlockedRelics, 3), medals = h("div", "rank-recent"); medals.setAttribute("aria-label", "Последние реликвии");
    for (let i = 0; i < 3; i++) {
      const r = recent[i];
      if (!r) { const slot = h("span", "recent-medal is-empty"); slot.setAttribute("aria-hidden", "true"); medals.append(slot); continue; }
      const b = h("button", "recent-medal"); b.type = "button"; b.dataset.relic = r.id; b.setAttribute("aria-label", r.name); b.append(relicSvg(r.id, { size: 38 })); b.addEventListener("click", () => this.openRelic(r.id)); medals.append(b);
    }
    head.append(h("h2", "rank-name", m.rank.rank.name), medals); return head;
  },
  weatherChips(id) {
    const row = h("div", "weather-chips"); row.id = id; row.setAttribute("role", "radiogroup"); row.setAttribute("aria-label", "Погода для чтения");
    for (const [value, label] of [["theme", "Тема"], ["rain", "Дождь"], ["fireplace", "Камин"], ["train", "Поезд"], ["station", "Вокзал"], ["zone", "Привал в Зоне"]]) {
      const chip = btn(label, "weather-chip", async () => { this.sound?.unlock(); await this.setSound({ weather: value }); }); chip.dataset.weather = value; chip.setAttribute("role", "radio"); chip.setAttribute("aria-checked", String((this.sound?.options || DEFAULT_SOUND).weather === value)); row.append(chip);
    }
    (this.weatherSets ||= []).push(row); return row;
  },
  openSoundPopup() {
    const d = this.dialogs.sound, c = d.content, o = this.sound.options;
    const toggle = btn(o.ambientEnabled ? "Выключить фон" : "Включить фон", "relic-echo", async () => { await this.toggleAmbient(); toggle.textContent = this.sound.options.ambientEnabled ? "Выключить фон" : "Включить фон"; });
    c.replaceChildren(h("p", "muted small", "Погода для чтения"), this.weatherChips("popup-sound-weather"), toggle); d.showModal();
  },
  pocketEntry() {
    const card = h("section", "cabinet-card pocket-card"); card.append(h("p", "cabinet-eyebrow", "Слух без экрана"));
    const deck = h("select", "pocket-deck"); deck.id = "pocket-deck"; deck.setAttribute("aria-label", "Колода аудиоповтора");
    for (const name of ["Все слова", "Книга", "IELTS"]) { const o = h("option", "", name); o.value = name; deck.append(o); }
    const go = btn("Карманный OLED-экран (вслепую)", "relic-echo", () => this.openPocket({ deck: deck.value, start: true }));
    const sound = btn("Звук и погода", "link-button", () => this.openSoundPopup());
    card.append(h("p", "muted small", "Чистый чёрный экран с большой кнопкой паузы — для прогулки и сна."), deck, go, sound); return card;
  },
  pathCard(m) {
    const card = h("section", "cabinet-card path-card");
    const chips = h("div", "path-tracks"); chips.setAttribute("role", "tablist");
    for (const [key, label] of PATH_TRACKS) { const b = btn(label, "path-track", () => { this.pathTrack = key; this.render(); }); b.setAttribute("role", "tab"); b.dataset.track = key; b.setAttribute("aria-selected", String(this.pathTrack === key)); chips.append(b); }
    const value = this.pathTrack === "listenSecTotal" ? m.profile.listenSecTotal : m.metrics[this.pathTrack], pos = pathPosition(this.pathTrack, value);
    const scroller = h("div", "path-scroll"), line = h("div", "path-line"); line.append(h("span", "path-start"));
    pos.nodes.forEach((r, i) => {
      const seg = h("span", "path-seg"), fill = h("span", "path-fill"); fill.style.width = `${Math.round(pos.segments[i].fill * 100)}%`; seg.append(fill);
      if (pos.spark.segment === i) { const spark = h("span", "path-spark"); spark.style.left = `${Math.round(pos.spark.fraction * 100)}%`; seg.append(spark); }
      line.append(seg);
      const open = Boolean(m.profile.unlockedRelics[r.id]), node = h("button", `path-node tier-${r.tier} ${open ? "is-open" : "is-closed"}`); node.type = "button"; node.dataset.relic = r.id; node.setAttribute("aria-label", open ? r.name : "Закрытая реликвия");
      node.append(relicSvg(r.id, { silhouette: !open, size: r.tier === "major" ? 30 : 20 })); node.addEventListener("click", () => this.openRelic(r.id)); line.append(node);
    });
    scroller.append(line); card.append(this.fold("path", "Карта пути", [chips, scroller, h("p", "path-caption", pathCaption(this.pathTrack, value))], { eyebrow: true })); return card;
  },
  casesView(p) {
    const wrap = h("div", "cases");
    for (const c of CASES) {
      const prog = caseProgress(c, p.unlockedRelics), card = h("article", `case-card${prog.done ? " is-solved" : ""}`); card.dataset.case = c.id;
      card.append(h("h3", "case-title", `Дело №${c.no} · «${c.name}»`));
      const slots = h("div", "case-slots");
      for (const id of c.relics) { const open = Boolean(p.unlockedRelics[id]), b = h("button", `case-slot ${open ? "is-open" : "is-closed"}`); b.type = "button"; b.dataset.relic = id; b.setAttribute("aria-label", open ? RELICS.find(r => r.id === id).name : "Тёмный силуэт"); b.append(relicSvg(id, { silhouette: !open, size: 40 })); b.addEventListener("click", () => this.openRelic(id)); slots.append(b); }
      card.append(slots, h("p", "case-count", `${prog.have} / ${prog.total}`));
      if (prog.done) { card.append(h("p", "case-text", c.text), h("p", "relic-date", `Дело закрыто: ${new Date(p.casesOpened[c.id] || Date.now()).toLocaleDateString("ru-RU")}`)); }
      else card.append(h("p", "muted small", "Дело ещё не раскрыто."));
      wrap.append(card);
    }
    return wrap;
  },
  showReveal() {
    const st = this.revealState, d = this.dialogs.reveal, c = d.content, item = st.items[st.i], target = revealTarget(item), n = st.items.length;
    d.dataset.kind = target.kind; const art = h("div", "relic-hero reveal-art"); let title, quote, svgs = [];
    if (target.kind === "case") {
      const cs = target.case; title = `Дело №${cs.no} · «${cs.name}»`; quote = cs.text; d.titleNode.textContent = "Закрытое дело Дейла Вандермера";
      for (const id of cs.relics) { const svg = relicSvg(id, { size: cs.relics.length > 3 ? 56 : 70 }); svgs.push(svg); art.append(svg); } art.classList.add("is-case");
    } else { const r = target.relic; title = r.name; quote = `«${r.quote}»`; d.titleNode.textContent = "Новая реликвия"; const svg = relicSvg(r.id, { size: 160, title: r.name }); svgs.push(svg); art.append(svg); }
    const last = st.i === n - 1;
    const accept = btn(last ? "Принять в Кабинет" : `Далее (${st.i + 1}/${n})`, "relic-echo", async () => { await this.consumeReveal(item); st.i++; if (st.i >= n) { d.close(); } else this.showReveal(); });
    const skip = btn("Пропустить все", "link-button", async () => { st.i = n; await this.clearReveals(); d.close(); });
    const parts = [art, h("h3", "relic-title", title), h("blockquote", "relic-quote", quote), accept]; if (n > 1) parts.push(skip);
    c.replaceChildren(...parts); if (!d.open) d.showModal();
    for (const svg of svgs) animateDraw(svg, { win: this.win });
    this.sound?.playUi("relic"); this.sound?.vibrate?.("relic");
  },
  buildPocketDialog() {
    const d = h("dialog", "pocket-dialog"); d.id = "dialog-profile-pocket"; d.setAttribute("aria-label", "Карманный экран");
    d.addEventListener("close", () => { this.pocket?.close(); this.pocket = null; });
    this.dialogs.pocket = d; this.doc.body.append(d);
  },
  async openPocket({ deck = "Все слова", start = true } = {}) {
    const d = this.dialogs.pocket; this.pocket?.close();
    const ui = { top: h("div", "pocket-top"), progress: h("span", "pocket-progress", "0 / 0"), clock: h("span", "pocket-clock", "00:00"), status: h("p", "pocket-status", "Слушаем слово…") };
    const closeBtn = btn("Закрыть", "pocket-close", () => d.close()); ui.top.append(ui.progress, ui.clock, closeBtn);
    const session = new PocketSession(this.app, { deck, start, vibrate: kind => this.sound?.vibrate?.(kind), onChange: s => { ui.progress.textContent = s.progress; ui.clock.textContent = s.clock; ui.status.textContent = s.label; zone.textContent = s.running ? (s.paused ? "Продолжить" : "Пауза") : "Заново"; ui.status.hidden = false; } });
    const zone = btn("Пауза", "pocket-zone", () => void session.toggle().catch(error => this.app.notify?.("Hands-free: " + error.message)));
    const row = h("div", "pocket-row"); row.append(btn("Повторить", "pocket-btn", () => session.repeat()), btn("Трудно", "pocket-btn", () => void session.hard()), btn("Дальше", "pocket-btn", () => session.next()));
    d.replaceChildren(ui.top, zone, ui.status, row); this.pocket = session; if (!d.open) d.showModal();
    try { await session.begin(); } catch (error) { this.app.notify?.("Hands-free: " + error.message); }
  },
  injectPocketButton() {
    const box = this.doc.querySelector("#srs-handsfree-v8 .srs-hf"); if (!box || box.querySelector(".pocket-inject")) return;
    box.append(btn("OLED-экран (вслепую)", "pocket-inject", () => this.openPocket({ start: false })));
  }
});

/* ---------- wiring ---------- */
Object.assign(ProfileController.prototype, {
  wire() {
    const app = this.app, doc = this.doc, audio = app.audio;
    audio?.addEventListener?.("state", () => this.onState());
    audio?.addEventListener?.("tick", event => this.onTick(event.detail?.timeMs));
    let loopOn = false;
    audio?.addEventListener?.("chunkloopchange", () => { const on = Boolean(audio.chunkLoop?.enabled); if (on && !loopOn) { this.bump("loopOrShadowUses"); this.markDetail("ear"); } loopOn = on; });
    audio?.addEventListener?.("shadowingchange", event => { const active = Boolean(event.detail?.active); if (active && !this.shadowActive) { this.bump("loopOrShadowUses"); this.markDetail("ear"); } this.shadowActive = active; });
    doc.addEventListener("ear:srschange", event => this.onSrsChange(event.detail));
    doc.addEventListener("ear:srsready", () => { this.snapshotCards(); this.scheduleEvaluate(); });
    doc.addEventListener("ear:outputused", event => { this.recordOutputUsage(event.detail).catch(() => {}); });
    doc.addEventListener("ear:wordtap", () => this.markDetail("dictionary"));
    doc.addEventListener("ear:navigate", event => { this.view = event.detail?.view; this.syncShelfFx(); if (this.view === "profile") { this.scheduleEvaluate(); this.render(); this.scheduleReveal(); } });
    doc.addEventListener("ear:settingschange", event => {
      const theme = event.detail?.theme; if (!THEME_LIST.includes(theme)) return;
      if (!this.store.value.themesTried.includes(theme)) this.store.update(draft => { if (!draft.themesTried.includes(theme)) draft.themesTried.push(theme); }).then(() => this.scheduleEvaluate()).catch(() => {});
    });
    doc.addEventListener("click", event => { const b = event.target?.closest?.("button"); if (b && /Быстрая разминка/.test(b.textContent || "")) this.warmup = { armed: Date.now(), ratings: 0 }; }, true);
    doc.addEventListener("ear:srshandsfree", () => this.watchHandsFree());
    doc.addEventListener("visibilitychange", () => { this.syncShelfFx(); this.tracker.reset(); if (doc.hidden) this.store.flush().catch(() => {}); else this.scheduleEvaluate(); });
    this.win.addEventListener?.("pagehide", () => { this.store.flush().catch(() => {}); this.shelfFx?.remove(); if (this.dialogs?.pocket?.open) this.dialogs.pocket.close(); });
    const srsContent = doc.getElementById("srs-content");
    if (this.win.MutationObserver && srsContent) { this.hfObserver = new this.win.MutationObserver(() => this.injectPocketButton()); this.hfObserver.observe(srsContent, { childList: true, subtree: true }); }
    if (this.win.MutationObserver && doc.getElementById("reader-content")) {
      this.blurObserver = new this.win.MutationObserver(records => { for (const r of records) if (r.attributeName === "class" && !(r.oldValue || "").includes("learning-revealed") && (r.target.className || "").includes("learning-revealed")) { this.bump("blurParagraphsRevealed"); this.markDetail("ear"); } });
      this.blurObserver.observe(doc.getElementById("reader-content"), { attributes: true, attributeFilter: ["class"], attributeOldValue: true, subtree: true });
    }
    const storage = app.storage, put = storage.put.bind(storage);
    storage.put = async (name, record, ...rest) => { const result = await put(name, record, ...rest); if (name === "bookmarks") { this.sound?.playUi("bookmark"); this.markDetail("bookmark"); this.scheduleEvaluate(); } return result; };
    this.restorePut = () => { storage.put = put; };
  },
  watchHandsFree() {
    if (this.hfTimer) return;
    this.hfTimer = setInterval(() => {
      const snap = this.app.srs?.handsFree?.snapshot?.();
      if (!snap || !snap.running) { clearInterval(this.hfTimer); this.hfTimer = null; this.store.flush().catch(() => {}); this.scheduleEvaluate(); return; }
      if (!snap.paused) this.store.addDelta({ handsFree: 1 });
    }, 1000);
    this.hfTimer?.unref?.();
  },
  async init() {
    const app = this.app;
    await app.storage.ready(); await this.store.load();
    this.sound.setOptions(this.store.value.sound);
    this.sound.attach(app, { onGestureStart: () => this.sound.syncAmbient() });
    this.buildUi(); this.wire(); this.syncSoundUi(); this.snapshotCards();
    this.shelfFx = new ShelfFx({ doc: this.doc, getState: () => ({ enabled: this.store.value.shelfEffects, screen: this.currentScreen(), theme: this.doc.documentElement.dataset.theme, month: this.now().getMonth(), hidden: Boolean(this.doc.hidden), reduced: Boolean(this.win.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) }) });
    this.doc.addEventListener("ear:settingschange", () => this.syncShelfFx()); this.syncShelfFx();
    this.forceRender = true;
    if (!app.srs) await Promise.race([new Promise(resolve => this.doc.addEventListener("ear:srsready", resolve, { once: true })), new Promise(resolve => { const t = setTimeout(resolve, 4000); t?.unref?.(); })]);
    await app.srs?.ready; this.snapshotCards();
    await this.evaluate(); this.render(); this.forceRender = false;
    return this;
  },
  showUnlock({ svg, title, subtitle = "", kind = "relic" } = {}) {
    const doc = this.doc || globalThis.document;
    if (!doc?.body || !title) return false;
    this.unlockQueue = this.unlockQueue || [];
    this.unlockQueue.push({ svg, title, subtitle, kind });
    if (this.unlockQueue.length > 4) this.unlockQueue.splice(0, this.unlockQueue.length - 4);
    if (!this.unlockActive) this.nextUnlock();
    return true;
  },
  nextUnlock() {
    const item = (this.unlockQueue || []).shift(), doc = this.doc || globalThis.document;
    if (!item || !doc?.body) { this.unlockActive = null; return; }
    const el = h("div", `ear-unlock-toast is-${item.kind}`), art = h("span", "ear-unlock-art"), text = h("span", "ear-unlock-text");
    el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); art.setAttribute("aria-hidden", "true");
    if (item.svg) art.append(item.svg);
    text.append(h("strong", "ear-unlock-title", `Открыто: ${item.title}`));
    if (item.subtitle) text.append(h("span", "ear-unlock-sub", item.subtitle));
    el.append(art, text);
    let done = false, t1 = 0, t2 = 0;
    const finish = () => {
      if (done) return; done = true; clearTimeout(t1); clearTimeout(t2); el.remove();
      this.unlockActive = null; this.nextUnlock();
    };
    el.addEventListener("click", finish);
    this.unlockActive = { el, finish };
    doc.body.append(el);
    t1 = setTimeout(() => el.classList.add("is-leaving"), 3280);
    t2 = setTimeout(finish, 3600);
  },
  api() {
    const self = this;
    return {
      meta: PROFILE_META, ready: this.ready, store: this.store, controller: this, get value() { return self.store.snapshot(); },
      model: () => self.model(), rank: () => rankFor(self.model().metrics.mastered), evaluate: () => self.evaluate(), render: () => self.render(),
      relics: () => RELICS.map(r => ({ ...r, unlockedAt: self.store.value.unlockedRelics[r.id] || 0 })), openRelic: id => self.openRelic(id), openStats: () => self.openStats(), openTV: () => self.openTV(),
      recordOutputUsage: payload => self.recordOutputUsage(payload), recordFluencyRun: run => self.recordFluencyRun(run),
      showUnlock: o => self.showUnlock(o), flush: () => self.store.flush(), setSound: patch => self.setSound(patch), openPocket: o => self.openPocket(o), maybeReveal: () => self.maybeReveal(), cases: () => CASES.map(c => ({ ...c, ...caseProgress(c, self.store.value.unlockedRelics) }))
    };
  }
});

export async function installProfile(app, options = {}) {
  if (app.profile) return app.profile;
  const sound = options.sound || new SoundEngine({ getTheme: () => document.documentElement.dataset.theme });
  const controller = new ProfileController(app, { sound, ...options });
  app.sound = sound;
  const api = controller.api(); app.profile = api;
  api.ready = controller.ready = controller.init().then(() => api);
  await api.ready;
  document.dispatchEvent(new CustomEvent("ear:profileready", { detail: api }));
  return api;
}
function boot(app) { installProfile(app).catch(error => app.notify?.("Кабинет памяти: " + error.message)); }
if (globalThis.window?.earApp) boot(window.earApp);
else if (globalThis.document) document.addEventListener("ear:ready", event => boot(event.detail || window.earApp), { once: true });




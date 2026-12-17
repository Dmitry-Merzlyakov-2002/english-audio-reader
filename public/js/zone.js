// v3.0 Zone layer: quiet expedition planning, artifact belt and retention views.
// Everything here is additive: the 68 relics and the FSRS scheduler stay untouched.
import { artifactSvg, ARTIFACT_IDS } from "./art.js";

const DAY = 86400000;
const MAX_PHRASES = 150;
const ZONE_JOURNAL_MAX = 120;
const STASH_MAX = 120;
const SNAPSHOT_MAX = 24;
const SOURCE_TYPES = Object.freeze(["book", "ai", "ielts", "manual"]);
const SOURCE_LABELS = Object.freeze({ book: "Книга", ai: "ИИ", ielts: "IELTS", manual: "Вручную" });

const RARE_STASH = Object.freeze([
  "Медная гильза", "Сухая ветка", "Стеклянный осколок", "Ржавая гайка",
  "Кусок угля", "Полевая карта", "Тёплый камень", "Старая пуговица"
]);

export const ZONE_LABELS = Object.freeze({
  expedition: "Вылазка 60 сек", walk: "Маршрут по закладкам", srs: "Три слова из очереди",
  audio: "Минута слуха", speaking: "Офлайн Speaking 45 сек", rest: "Тихий привал"
});

export const ARTIFACTS = Object.freeze([
  { id: "medusa", name: "Медуза", subtitle: "стеклянный ток", perk: "Мягкое свечение карточек кабинета.", condition: "Собрать 50 слов.", test: ({ metrics }) => metrics.totalCards >= 50 },
  { id: "stone_flower", name: "Каменный цветок", subtitle: "медленный рост", perk: "Рост кабинета получает отдельную линию.", condition: "Собрать 120 слов.", test: ({ metrics }) => metrics.totalCards >= 120 },
  { id: "flash", name: "Вспышка", subtitle: "короткий свет", perk: "Кнопка вылазки подсвечивается в кабинете.", condition: "Провести 5 активных дней.", test: ({ activeDays }) => activeDays >= 5 },
  { id: "moonlight", name: "Лунный свет", subtitle: "ночная метка", perk: "Ночные сессии получают тихую отметку.", condition: "Провести 8 ночных сессий.", test: ({ profile }) => Number(profile.nightListenSessions) >= 8 },
  { id: "goldfish", name: "Золотая рыбка", subtitle: "устная память", perk: "Архив фраз показывает источник.", condition: "Применить слова в 8 Output-сессиях.", test: ({ profile }) => Number(profile.outputSessionsDone) >= 8 },
  { id: "soul", name: "Душа", subtitle: "след голоса", perk: "Журнал Зоны подписывает записи датой.", condition: "Завершить первую книгу.", test: ({ profile }) => profile.booksCompleted.length >= 1 },
  { id: "compass", name: "Компас", subtitle: "текущая книга", perk: "Текущая книга идёт первой в маршруте.", condition: "Завершить 20 глав.", test: ({ profile }) => profile.chaptersCompleted.length >= 20 },
  { id: "fireball", name: "Огненный шар", subtitle: "тёплый импульс", perk: "Погода Зоны получает мягкий визуальный акцент.", condition: "Собрать 300 слов.", test: ({ metrics }) => metrics.totalCards >= 300 },
  { id: "crystal", name: "Кристалл", subtitle: "зрелость колоды", perk: "Кабинет показывает зрелость колоды.", condition: "Довести 75 слов до mastered.", test: ({ metrics }) => metrics.mastered >= 75 },
  { id: "thorn", name: "Шип", subtitle: "спокойная стойкость", perk: "Журнал отмечает возвращения без упрёков.", condition: "Мягко вернуть 5 трудных слов.", test: ({ profile }) => Number(profile.leechesTamed) >= 5 },
  { id: "night_star", name: "Ночная звезда", subtitle: "тихий ориентир", perk: "Золотые дни видны в журнале Зоны.", condition: "Собрать 14 золотых дней.", test: ({ profile }) => profile.goldenDays.length >= 14 },
  { id: "oasis_heart", name: "Сердце Оазиса", subtitle: "шестая тема", perk: "Кабинет получает тёплый финальный оттенок.", condition: "Попробовать все 6 тем и 10 часов слуха.", test: ({ profile }) => profile.themesTried.length >= 6 && Number(profile.listenSecTotal) >= 36000 }
]);

export const ARTIFACT_COUNT = ARTIFACTS.length;
export function artifactById(id) { return ARTIFACTS.find(x => x.id === id) || null; }
export function artifactName(id) { return artifactById(id)?.name || "Артефакт Зоны"; }
export function artifactPerk(id) { return artifactById(id)?.perk || ""; }

export function pickExpeditionPlan({ walkCount = 0, dueCount = 0, audioAvailable = false, speakingAvailable = false } = {}) {
  if (Number(walkCount) > 0) return { kind: "walk", seconds: 60, target: Number(walkCount), label: ZONE_LABELS.walk };
  if (Number(dueCount) > 0) return { kind: "srs", seconds: 60, target: 3, label: ZONE_LABELS.srs };
  if (audioAvailable) return { kind: "audio", seconds: 60, target: 60, label: ZONE_LABELS.audio };
  if (speakingAvailable) return { kind: "speaking", seconds: 45, target: 45, label: ZONE_LABELS.speaking };
  return { kind: "rest", seconds: 0, target: 0, label: ZONE_LABELS.rest };
}

export function hasExpeditionQuery(search = "") {
  try { return new URLSearchParams(search).get("expedition") === "1"; }
  catch { return false; }
}

export function prioritizeCurrentBook(items = [], currentBookId = "", enabled = false) {
  const list = Array.isArray(items) ? [...items] : [];
  if (!enabled || !currentBookId) return list;
  return list.sort((a, b) => Number(b?.book_id === currentBookId) - Number(a?.book_id === currentBookId));
}

export function memoryHorizon(cards = [], now = Date.now()) {
  const buckets = [
    { key: "soon", label: "до 7 дней", count: 0 },
    { key: "month", label: "8–30 дней", count: 0 },
    { key: "quarter", label: "31–90 дней", count: 0 },
    { key: "half", label: "91–180 дней", count: 0 },
    { key: "far", label: "дальше", count: 0 }
  ];
  for (const card of Array.isArray(cards) ? cards : []) {
    if (!card || card.status === "known" || !Number.isFinite(Number(card.due_at))) continue;
    const days = Math.max(0, (Number(card.due_at) - Number(now)) / DAY);
    if (days <= 7) buckets[0].count++;
    else if (days <= 30) buckets[1].count++;
    else if (days <= 90) buckets[2].count++;
    else if (days <= 180) buckets[3].count++;
    else buckets[4].count++;
  }
  return buckets;
}

export function growthStats(cards = []) {
  const list = Array.isArray(cards) ? cards : [];
  const out = { total: list.length, fresh: 0, learning: 0, review: 0, mastered: 0, mature: 0, activePass2: 0 };
  for (const card of list) {
    if (!card) continue;
    if (card.fsrs_state === "new" || !card.fsrs_state) out.fresh++;
    else if (card.fsrs_state === "learning" || card.fsrs_state === "relearning") out.learning++;
    else if (card.fsrs_state === "mastered") out.mastered++;
    else out.review++;
    if (Number(card.stability) >= 21) out.mature++;
    if (Number(card.active_passes) >= 2) out.activePass2++;
  }
  return out;
}

export function wpmTrend(runs = []) {
  return (Array.isArray(runs) ? runs : []).filter(x => x && Number(x.wpm) > 0).map(x => ({ date: String(x.date || ""), wpm: Math.floor(Number(x.wpm)) })).slice(-30);
}

export function median(values = []) {
  const list = values.map(Number).filter(Number.isFinite).sort((a, b) => a - b);
  if (!list.length) return 0;
  const mid = Math.floor(list.length / 2);
  return list.length % 2 ? list[mid] : Math.round((list[mid - 1] + list[mid]) / 2);
}

export function normalizeBelt(ids = [], unlocked = {}) {
  const out = [];
  for (const id of Array.isArray(ids) ? ids : []) if (ARTIFACT_IDS.includes(id) && unlocked?.[id] && !out.includes(id) && out.length < 2) out.push(id);
  return out;
}

export function artifactPerks(unlocked = {}) {
  const has = id => Boolean(unlocked?.[id]);
  return {
    compassBook: has("compass"), profileGlow: has("medusa"), growthLine: has("stone_flower"),
    expeditionGlow: has("flash"), nightMark: has("moonlight"), phraseSource: has("goldfish"),
    journalDates: has("soul"), warmWeather: has("fireball"), deckMaturity: has("crystal"),
    gentleReturn: has("thorn"), goldenJournal: has("night_star"), oasisTone: has("oasis_heart")
  };
}

export function evaluateArtifacts(profile = {}, metrics = {}, now = Date.now()) {
  const next = { ...profile, zoneArtifacts: { ...(profile.zoneArtifacts || {}) }, zoneJournal: [...(profile.zoneJournal || [])] };
  const activeDays = new Set(Object.entries(profile.listenByDay || {}).filter(([, seconds]) => Number(seconds) > 0).map(([day]) => day)).size;
  const unlocked = [];
  for (const artifact of ARTIFACTS) {
    if (next.zoneArtifacts[artifact.id]) continue;
    let eligible = false;
    try { eligible = artifact.test({ profile: next, metrics, activeDays }); } catch { eligible = false; }
    if (!eligible) continue;
    next.zoneArtifacts[artifact.id] = Number(now);
    next.zoneJournal.push({ id: `artifact:${artifact.id}:${now}`, date: dayOf(now), kind: "artifact", text: `Найдено: ${artifact.name}. ${artifact.perk}`, artifactId: artifact.id });
    unlocked.push(artifact.id);
  }
  if (unlocked.length) next.zoneJournal = next.zoneJournal.slice(-ZONE_JOURNAL_MAX);
  return { profile: next, unlocked };
}

export function toggleBelt(profile = {}, id = "") {
  if (!ARTIFACT_IDS.includes(id) || !profile.zoneArtifacts?.[id]) return { profile, changed: false };
  const current = normalizeBelt(profile.artifactBelt, profile.zoneArtifacts);
  const belt = current.includes(id) ? current.filter(x => x !== id) : [...current, id].slice(-2);
  return { profile: { ...profile, artifactBelt: belt }, changed: true };
}

export function makeStash(detail = {}, profile = {}, now = Date.now(), tools = {}) {
  if (!detail.id) return null;
  const hash = hash32(String(detail.id)); const rare = [RARE_STASH[hash % RARE_STASH.length]];
  const unlocked = Object.keys(profile.zoneArtifacts || {}).filter(id => ARTIFACT_IDS.includes(id));
  const oldFriends = unlocked.length ? [artifactName(unlocked[hash % unlocked.length])] : [];
  const day = tools.day || dayOf(now);
  return { id: `stash:${detail.id}`, date: day, bookId: String(detail.bookId || ""), chapterId: String(detail.id), rare, oldFriends };
}

export function appendPhraseToArchive(list = [], payload = {}, now = Date.now()) {
  const current = Array.isArray(list) ? list : [];
  const rawText = typeof payload.text === "string" ? payload.text.trim() : "";
  if (!rawText) return { list: current, added: false, record: null };
  const sourceType = payload.sourceType === undefined ? "manual" : payload.sourceType;
  if (!SOURCE_TYPES.includes(sourceType)) throw new Error("Неверный sourceType фразы");
  const text = rawText.slice(0, 1000);
  const norm = value => String(value || "").trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
  const key = norm(text);
  if (current.some(x => norm(x?.text) === key)) return { list: current, added: false, record: null };
  const record = {
    id: `phrase:${now.toString(36)}:${hash32(text).toString(36)}`, text,
    source: String(payload.source || "").slice(0, 160), sourceType,
    bookTitle: String(payload.bookTitle || "").slice(0, 180), chapterTitle: String(payload.chapterTitle || "").slice(0, 180),
    firstAttempt: String(payload.firstAttempt || "").slice(0, 1500),
    targetLemmas: [...new Set((Array.isArray(payload.targetLemmas) ? payload.targetLemmas : []).filter(x => typeof x === "string" && x.trim()).map(x => x.trim().slice(0, 120)))].slice(0, 20),
    note: String(payload.note || "").slice(0, 500),
    date: dayOf(now), cardKey: String(payload.cardKey || "").slice(0, 300)
  };
  return { list: [...current, record].slice(-MAX_PHRASES), added: true, record };
}

export function activeDatesFor(profile = {}, extraDates = [], srsHistory = {}) {
  const out = new Set();
  const add = day => { if (/^\d{4}-\d{2}-\d{2}$/.test(day)) out.add(day); };
  for (const [day, seconds] of Object.entries(profile.listenByDay || {})) if (Number(seconds) > 0) add(day);
  for (const [day, count] of Object.entries(srsHistory || {})) if (Number(count) > 0) add(day);
  for (const run of Array.isArray(profile.fluencyRuns) ? profile.fluencyRuns : []) add(run?.date);
  for (const stash of Array.isArray(profile.stashesFound) ? profile.stashesFound : []) add(stash?.date);
  for (const word of Array.isArray(profile.outputWordsUsed) ? profile.outputWordsUsed : []) add(word?.lastUsedDate);
  if (profile.lastActiveDate) add(profile.lastActiveDate);
  for (const day of Array.isArray(extraDates) ? extraDates : []) add(day);
  return [...out].sort();
}

export function checkDailySurprise(profile = {}, context = {}) {
  const today = /^\d{4}-\d{2}-\d{2}$/.test(context.today || "") ? context.today : dayOf(context.now || Date.now());
  const active = Array.isArray(context.activeDates) ? context.activeDates : activeDatesFor(profile, context.extraDates, context.srsHistory);
  return surpriseForDay(profile, today, active, context.bag);
}

export function surpriseForDay(profile = {}, today = "", activeDates = [], bag = null) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || profile.zoneLastSurpriseDate === today) return null;
  const active = [...new Set(activeDates.filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x) && x <= today))].sort();
  const last = /^\d{4}-\d{2}-\d{2}$/.test(profile.zoneLastSurpriseDate || "") ? profile.zoneLastSurpriseDate : "";
  const since = active.filter(x => !last || x > last).length;
  const wait = 6 + hash32(last || "zone-start") % 5;
  if (since < wait) return null;
  const source = Array.isArray(bag) && bag.length ? bag : Array.isArray(profile.zoneSurpriseBag) && profile.zoneSurpriseBag.length ? profile.zoneSurpriseBag : surpriseBag(today);
  const id = source[0];
  const item = SURPRISES.find(x => x.id === id) || SURPRISES[0];
  return { id: item.id, date: today, text: item.text, remaining: [...source.slice(1), ...(source.length === 1 ? surpriseBag(today) : [])].slice(0, 48), lastDate: today };
}

export const SURPRISES = Object.freeze([
  { id: "radio_song", text: "Радио в кабинете поймало песню, которой нет в плейлисте." },
  { id: "dry_rain", text: "За окном прошёл дождь, не оставив ни одной капли." },
  { id: "old_map", text: "На полях карты появился маршрут, которого вчера не было." },
  { id: "warm_glass", text: "Стакан на столе тёплый, будто его только что держали." },
  { id: "night_bell", text: "Колокол вдалеке прозвучал ровно один раз." },
  { id: "paper_bird", text: "Из книги выпала бумажная птица без единой складки." },
  { id: "quiet_step", text: "В коридоре кто-то остановился и больше не пошёл дальше." },
  { id: "green_light", text: "Зелёный огонёк на панели мигнул дважды и погас." },
  { id: "tea_steam", text: "Чай в кружке ещё горячий, хотя его наливали утром." },
  { id: "lost_page", text: "На столе лежит страница с одной знакомой фразой." },
  { id: "short_wave", text: "Короткая волна прошелестела позывным без ответа." },
  { id: "stone_warm", text: "Камень у порога стал тёплым, как ладонь." }
]);

export function surpriseBag(seed = "") {
  return SURPRISES.map(x => x.id).sort((a, b) => hash32(`${seed}:${a}`) - hash32(`${seed}:${b}`)).slice(0, 48);
}

export function buildSessionDebrief({ recalled = 0, hinted = 0, weakCount = 0, memoryDelta = 0 } = {}) {
  const r = Math.max(0, Math.floor(Number(recalled) || 0));
  const h = Math.max(0, Math.floor(Number(hinted) || 0));
  const w = Math.max(0, Math.floor(Number(weakCount) || 0));
  const d = Math.max(0, Math.floor(Number(memoryDelta) || 0));
  return { recalled: r, hinted: h, weakCount: w, memoryDelta: d,
    title: "Итог сессии",
    line: `Вспомнено: ${r} · с подсказкой: ${h} · вернуть мягко: ${w}${d ? ` · память +${d}` : ""}` };
}
export function monthlyNarrative(snapshot = {}) {
  const active = Math.max(0, Number(snapshot.activeWords) || 0);
  const strong = Math.max(0, Number(snapshot.strongWords ?? snapshot.activePasses2) || 0);
  const woven = strong > 0 ? ` ${strong} слов прошли два активных повтора.` : "";
  return `В этом месяце в работе ${active} слов.${woven}`.trim();
}

export function buildMonthlySnapshot(profile = {}, cards = [], now = Date.now()) {
  const month = dayOf(now).slice(0, 7), growth = growthStats(cards), horizon = memoryHorizon(cards, now);
  const runs = wpmTrend(profile.fluencyRuns);
  const sample = [...(profile.phraseArchive || [])].reverse()[0];
  const snapshot = { month, activeWords: horizon.reduce((n, x) => n + x.count, 0), strongWords: growth.activePass2, activePasses2: growth.activePass2,
    mastered: growth.mastered, outputWords: (profile.outputWordsUsed || []).length, medianWpm: median(runs.map(x => x.wpm)), samples: runs.length,
    samplePhraseId: sample?.id || "" };
  snapshot.narrative = monthlyNarrative(snapshot);
  return snapshot;
}

export function mergeMonthlySnapshot(list = [], snapshot = null) {
  if (!snapshot?.month) return Array.isArray(list) ? list : [];
  const out = (Array.isArray(list) ? list : []).filter(x => x && x.month !== snapshot.month);
  out.push(snapshot);
  return out.sort((a, b) => a.month < b.month ? -1 : 1).slice(-SNAPSHOT_MAX);
}

function hash32(text) {
  let h = 2166136261;
  for (const ch of String(text)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function dayOf(now) {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function h(tag, cls = "", text = undefined) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}

function btn(text, cls, fn) {
  const node = h("button", cls, text); node.type = "button";
  if (fn) node.addEventListener("click", fn);
  return node;
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

async function zonePlan(app) {
  const cards = Array.isArray(app.srs?.cards) ? app.srs.cards : [];
  const now = Date.now();
  const dueCount = cards.filter(c => c.status !== "known" && c.fsrs_state !== "new" && Number(c.due_at) <= now).length;
  let walkCount = 0;
  try { walkCount = Number(await app.learning?.walkQueueCount?.()) || 0; } catch { walkCount = 0; }
  return pickExpeditionPlan({ walkCount, dueCount, audioAvailable: Boolean(app.reader?.book || app.audio?.loaded), speakingAvailable: Boolean(app.srs?.getIeltsPool?.()?.length) });
}

async function openDialog(app, dialog, copy) {
  if (!dialog) return;
  const plan = await zonePlan(app);
  copy.replaceChildren(h("p", "zone-dialog-kicker", "Короткая вылазка без давления"), h("h2", "", ZONE_LABELS.expedition),
    h("p", "zone-dialog-copy", plan.kind === "rest" ? "Очередь пуста. Можно просто открыть кабинет и оставить Зону тихой." : `${plan.label}. ${plan.seconds ? `${plan.seconds} секунд, без штрафов и напоминаний.` : "Без спешки."}`));
  const actions = h("div", "zone-dialog-actions");
  actions.append(btn("Позже", "zone-choice zone-secondary", () => dialog.close()), btn(plan.kind === "rest" ? "В кабинет" : "В Зону", "zone-choice zone-primary", () => { dialog.close(); startPlan(app, plan); }));
  copy.append(actions);
  if (!dialog.open) dialog.showModal();
}

function startPlan(app, plan) {
  if (!plan || plan.kind === "rest") { app.navigate?.("profile"); return; }
  if (plan.kind === "walk") { app.learning?.openWalkQueue?.(); return; }
  if (plan.kind === "srs") { app.navigate?.("srs"); return; }
  if (plan.kind === "audio") { app.navigate?.("reader"); return; }
  if (plan.kind === "speaking") {
    Promise.resolve(app.ielts?.open?.()).then(() => app.ielts?.startOfflineBase?.()).catch(() => app.navigate?.("srs"));
  }
}

export function installZone(app) {
  if (!app || app.zone) return app?.zone || null;
  const dialog = h("dialog", "zone-dialog"); dialog.id = "dialog-zone-expedition"; dialog.setAttribute("aria-label", "Вылазка в Зону");
  const copy = h("div", "zone-dialog-copywrap"); dialog.append(copy); document.body.append(dialog);
  let tab = "artifacts"; let host = null; let panel = null; let phraseFilter = "all"; let surpriseBusy = false;
  async function savePhrase(payload = {}) {
    if (!app.profile?.store) return false;
    if (!String(payload.text || "").trim()) return false;
    const now = Date.now();
    let added = false;
    await app.profile.store.update(draft => {
      const result = appendPhraseToArchive(draft.phraseArchive, payload, now);
      if (!result.added) return;
      draft.phraseArchive = result.list;
      added = true;
    });
    if (added) app.notify?.("Сохранено в Архив фраз");
    return added;
  }
  async function runDailySurprise(extraDates = []) {
    if (surpriseBusy) return null;
    const profile = profileValue(); if (!profile || !Object.keys(profile).length || !app.profile?.store) return null;
    const picked = checkDailySurprise(profile, { today: dayOf(Date.now()), extraDates, srsHistory: app.srs?.options?.history || {} });
    if (!picked) return null;
    surpriseBusy = true;
    try {
      await app.profile.store.update(draft => {
        if (draft.zoneLastSurpriseDate === picked.date) return;
        draft.zoneSurprises = [...(draft.zoneSurprises || []), { id: picked.id, date: picked.date, text: picked.text }].slice(-80);
        draft.zoneSurpriseBag = picked.remaining; draft.zoneLastSurpriseDate = picked.lastDate;
      });
      return picked;
    } finally { surpriseBusy = false; }
  }
  const api = {
    openExpedition: () => openDialog(app, dialog, copy), plan: () => zonePlan(app), artifacts: () => ARTIFACTS.map(x => ({ ...x, unlockedAt: app.profile?.value?.zoneArtifacts?.[x.id] || 0 })),
    savePhrase, checkDailySurprise: (profile = profileValue(), context = {}) => checkDailySurprise(profile, { ...context, srsHistory: context.srsHistory || app.srs?.options?.history || {} }),
    render: () => renderPanel(), close: () => dialog.open && dialog.close()
  };
  app.zone = api;

  function profileValue() { return app.profile?.value || app.profile?.store?.snapshot?.() || {}; }

  function ensurePanel() {
    host = document.getElementById("view-profile");
    if (!host) return null;
    panel = host.querySelector(".zone-panel");
    if (!panel) panel = h("section", "zone-panel");
    const footer = host.querySelector(":scope > .ear-app-footer");
    if (footer) host.insertBefore(panel, footer); else host.append(panel);
    return panel;
  }

  function persistArtifacts() {
    const profile = profileValue(); if (!app.profile?.store || !profile || !Object.keys(profile).length) return;
    const metrics = app.profile?.model?.()?.metrics || {};
    const result = evaluateArtifacts(profile, metrics, Date.now());
    if (!result.unlocked.length) return;
    if (profile.backfilled === true) {
      for (const id of result.unlocked) {
        try { app.profile.showUnlock?.({ svg: artifactSvg(id, { size: 40 }), title: artifactName(id), subtitle: artifactById(id)?.perk || "Артефакт Зоны", kind: "artifact" }); } catch { /* тост не критичен */ }
      }
    }
    app.profile.store.update(draft => {
      draft.zoneArtifacts = { ...(draft.zoneArtifacts || {}), ...result.profile.zoneArtifacts };
      draft.zoneJournal = result.profile.zoneJournal.slice(-ZONE_JOURNAL_MAX);
    }).then(() => renderPanel()).catch(() => {});
  }

  function persistSnapshot() {
    const profile = profileValue(); if (!profile || !Object.keys(profile).length) return;
    const snapshot = buildMonthlySnapshot(profile, app.srs?.cards || [], Date.now());
    const merged = mergeMonthlySnapshot(profile.monthlySnapshots, snapshot);
    const before = JSON.stringify(profile.monthlySnapshots || []);
    if (before === JSON.stringify(merged)) return;
    app.profile?.store?.update(draft => { draft.monthlySnapshots = merged; }).catch(() => {});
  }

  function tabRow() {
    const row = h("div", "zone-tabs"); row.setAttribute("role", "tablist"); row.setAttribute("aria-label", "Зона и рост");
    for (const [key, label] of [["artifacts", "Артефакты"], ["path", "Путь и рост"], ["archive", "Фразы"]]) {
      const button = btn(label, "zone-tab", () => { tab = key; renderPanel(); }); button.setAttribute("role", "tab"); button.dataset.tab = key; button.setAttribute("aria-selected", String(tab === key)); row.append(button);
    }
    return row;
  }

  function artifactCard(profile, artifact) {
    const unlockedAt = profile.zoneArtifacts?.[artifact.id];
    const card = h("article", `zone-artifact${unlockedAt ? " is-open" : ""}`);
    const art = h("div", "zone-artifact-art"); art.append(artifactSvg(artifact.id, { size: 46 }));
    const text = h("div", "zone-artifact-copy"); text.append(h("h3", "", artifact.name), h("p", "zone-muted", artifact.subtitle), h("p", "", unlockedAt ? artifact.perk : artifact.condition));
    card.append(art, text); return card;
  }

  function beltView(profile) {
    const unlocked = profile.zoneArtifacts || {}, belt = normalizeBelt(profile.artifactBelt, unlocked), wrap = h("div", "zone-belt-wrap");
    wrap.append(h("p", "zone-muted", "На поясе помещаются два артефакта. Только вид, навигация и атмосфера — расчёт повторов не меняется."));
    const slots = h("div", "zone-belt");
    for (let i = 0; i < 2; i++) {
      const slot = h("div", "zone-belt-slot"), id = belt[i];
      if (id) { slot.append(artifactSvg(id, { size: 38 }), h("span", "", artifactName(id))); } else slot.append(h("span", "zone-muted", "Пусто"));
      slots.append(slot);
    }
    wrap.append(slots);
    const list = h("div", "zone-belt-list");
    for (const artifact of ARTIFACTS) {
      if (!unlocked[artifact.id]) continue;
      const on = belt.includes(artifact.id), button = btn(on ? "Снять с пояса" : "Взять на пояс", "zone-belt-action", () => {
        const result = toggleBelt(profileValue(), artifact.id); if (!result.changed) return;
        app.profile.store.update(draft => { draft.artifactBelt = result.profile.artifactBelt; }).then(() => renderPanel()).catch(() => {});
      });
      button.setAttribute("aria-pressed", String(on));
      const row = h("div", "zone-belt-row"); row.append(h("span", "", artifact.name), button); list.append(row);
    }
    if (!list.childNodes.length) list.append(h("p", "zone-muted", "Пока нет артефактов. Они появляются между сессиями, без уведомлений во время чтения."));
    wrap.append(list); return wrap;
  }

  function journalView(profile) {
    const wrap = h("div", "zone-journal"); const entries = [...(profile.zoneJournal || [])].reverse().slice(0, 30);
    wrap.append(h("p", "zone-muted", "Журнал показывает только завершённые ходки и находки. Во время чтения он молчит."));
    if (!entries.length) wrap.append(h("p", "zone-muted", "Записей пока нет."));
    for (const entry of entries) {
      const row = h("article", "zone-journal-row"); row.append(h("span", "zone-journal-date", entry.date || ""), h("p", "", entry.text || ""));
      if (profile.zoneArtifacts?.[entry.artifactId]) row.prepend(artifactSvg(entry.artifactId, { size: 26 })); wrap.append(row);
    }
    const stashes = [...(profile.stashesFound || [])].reverse().slice(0, 6);
    if (stashes.length) {
      const box = h("div", "zone-stashes"); box.append(h("h3", "", "Тайники глав"));
      for (const stash of stashes) {
        const line = h("p", "zone-stash"); line.append(document.createTextNode(`${stash.date}: ${stash.rare?.[0] || "Тихий тайник"}`));
        if (stash.oldFriends?.[0]) line.append(document.createTextNode(` · Старый знакомый: ${stash.oldFriends[0]}`));
        box.append(line);
      }
      wrap.append(box);
    }
    return wrap;
  }

  function funnelSvg(stats) {
    const svg = svgEl("svg", { viewBox: "0 0 280 130", role: "img", "aria-label": "Воронка колоды" });
    const rows = [["В словаре", stats.total], ["В работе", stats.learning + stats.review + stats.mastered], ["Зрелые", stats.mastered], ["2 активных прохода", stats.activePass2]];
    rows.forEach(([label, value], i) => {
      const ratio = stats.total ? Math.max(0.03, value / stats.total) : 0; const width = 210 * ratio, x = 20 + (210 - width) / 2, y = 8 + i * 30;
      svg.append(svgEl("rect", { x, y, width, height: 20, rx: 8, class: "zone-svg-bar" }));
      const text = svgEl("text", { x: 140, y: y + 14, "text-anchor": "middle", class: "zone-svg-label" }); text.textContent = `${label}: ${value}`; svg.append(text);
    });
    return svg;
  }

  function horizonSvg(horizon) {
    const max = Math.max(1, ...horizon.map(x => x.count)); const svg = svgEl("svg", { viewBox: "0 0 300 120", role: "img", "aria-label": "Горизонт памяти" });
    horizon.forEach((bucket, i) => {
      const height = 74 * bucket.count / max, x = 16 + i * 56, y = 88 - height;
      svg.append(svgEl("rect", { x, y, width: 34, height, rx: 6, class: "zone-svg-line" }));
      const label = svgEl("text", { x: x + 17, y: 104, "text-anchor": "middle", class: "zone-svg-label" }); label.textContent = bucket.label; svg.append(label);
      const count = svgEl("text", { x: x + 17, y: Math.max(10, y - 4), "text-anchor": "middle", class: "zone-svg-count" }); count.textContent = String(bucket.count); svg.append(count);
    });
    return svg;
  }

  function wpmSvg(runs) {
    const svg = svgEl("svg", { viewBox: "0 0 300 120", role: "img", "aria-label": "Динамика темпа речи" });
    if (!runs.length) { const t = svgEl("text", { x: 150, y: 62, "text-anchor": "middle", class: "zone-svg-label" }); t.textContent = "Пока нет замеров WPM"; svg.append(t); return svg; }
    const max = Math.max(...runs.map(x => x.wpm), 1), min = Math.min(...runs.map(x => x.wpm), max), span = Math.max(1, max - min);
    const points = runs.map((x, i) => `${18 + i * (264 / Math.max(1, runs.length - 1))},${92 - ((x.wpm - min) / span) * 64}`).join(" ");
    svg.append(svgEl("polyline", { points, fill: "none", class: "zone-svg-line" }));
    const last = svgEl("text", { x: 150, y: 112, "text-anchor": "middle", class: "zone-svg-label" }); last.textContent = `${runs[runs.length - 1].wpm} WPM · честный замер, без Band-оценки`; svg.append(last); return svg;
  }

  function growthView(profile) {
    const stats = growthStats(app.srs?.cards || []), horizon = memoryHorizon(app.srs?.cards || []), runs = wpmTrend(profile.fluencyRuns), wrap = h("div", "zone-growth");
    wrap.append(h("p", "zone-muted", "Рост показывает наблюдаемые данные. IELTS Band не выдумывается, FSRS-интервалы здесь только читаются."));
    const cards = h("div", "zone-growth-grid"), hz = h("section", "zone-growth-card"), deck = h("section", "zone-growth-card"), wpm = h("section", "zone-growth-card");
    hz.append(h("h3", "", "Горизонт памяти"), horizonSvg(horizon)); deck.append(h("h3", "", "Зрелость колоды"), funnelSvg(stats)); wpm.append(h("h3", "", "Темп речи"), wpmSvg(runs));
    cards.append(hz, deck, wpm); wrap.append(cards);
    const recent = [...(profile.monthlySnapshots || [])].slice(-6).reverse();
    if (recent.length) {
      const table = h("div", "zone-snapshots"); table.append(h("h3", "", "Месячные срезы"));
      for (const snap of recent) table.append(h("p", "zone-snapshot", `${snap.month}: ${snap.totalWords || snap.activeWords} в горизонте · ${snap.mastered} mastered · ${snap.outputWords} слов в Output`));
      wrap.append(table);
    }
    return wrap;
  }

  function archiveView(profile) {
    const wrap = h("div", "zone-archive"); wrap.append(h("p", "zone-muted", "До 150 фраз из книг и занятий. Текст сохраняется без переписывания."));
    const filters = h("div", "zone-phrase-filters"); filters.setAttribute("role", "group"); filters.setAttribute("aria-label", "Фильтр Архива фраз");
    for (const [key, label] of [["all", "Все"], ["book", "Книги"], ["ielts", "IELTS"], ["ai", "ИИ"], ["manual", "Вручную"]]) {
      const button = btn(label, "zone-phrase-filter", () => { phraseFilter = key; renderPanel(); });
      button.setAttribute("aria-pressed", String(phraseFilter === key)); filters.append(button);
    }
    wrap.append(filters);
    const input = h("textarea", "zone-phrase-input"); input.maxLength = 1000; input.rows = 3; input.placeholder = "Фраза, которая осталась с вами"; input.setAttribute("aria-label", "Фраза вручную");
    const add = btn("Сохранить фразу", "zone-primary", async () => {
      const text = input.value; if (!text.trim()) return;
      try { const saved = await savePhrase({ text, source: "Кабинет Зоны", sourceType: "manual" }); if (saved) { input.value = ""; renderPanel(); } }
      catch (error) { app.notify?.(error.message); }
    });
    const manual = h("details", "zone-manual-add"); manual.append(h("summary", "", "Добавить фразу вручную"));
    const box = h("div", "zone-phrase-add"); box.append(input, add); manual.append(box); wrap.append(manual);
    const list = [...(profile.phraseArchive || [])].reverse().filter(phrase => phraseFilter === "all" || (phrase.sourceType || "manual") === phraseFilter).slice(0, 30);
    if (!list.length) wrap.append(h("p", "zone-muted", "Архив пока пуст."));
    for (const phrase of list) {
      const row = h("article", "zone-phrase"), meta = h("div", "zone-phrase-meta");
      const type = SOURCE_TYPES.includes(phrase.sourceType) ? phrase.sourceType : "manual";
      meta.append(h("span", "zone-phrase-source", SOURCE_LABELS[type]));
      if (phrase.source) meta.append(h("span", "zone-muted", phrase.source));
      row.append(h("p", "", phrase.text), meta);
      if (phrase.firstAttempt && phrase.firstAttempt.trim() && phrase.firstAttempt.trim() !== phrase.text.trim()) row.append(h("p", "zone-phrase-first", "Первая попытка: " + phrase.firstAttempt));
      if (phrase.bookTitle || phrase.chapterTitle) row.append(h("p", "zone-muted", [phrase.bookTitle, phrase.chapterTitle].filter(Boolean).join(" · ")));
      wrap.append(row);
    }
    return wrap;
  }

  function renderPanel() {
    if (!ensurePanel()) return; const profile = profileValue();
    persistArtifacts(); persistSnapshot();
    const body = h("div", "zone-panel-body");
    if (tab === "artifacts") { const grid = h("div", "zone-artifacts"); for (const artifact of ARTIFACTS) grid.append(artifactCard(profile, artifact)); body.append(grid, beltView(profile)); }
    else if (tab === "path") body.append(journalView(profile), growthView(profile));
    else body.append(archiveView(profile));
    panel.setAttribute("aria-label", "Зона и рост");
    panel.replaceChildren(tabRow(), body);
  }

  document.addEventListener("ear:profileready", () => { renderPanel(); void runDailySurprise(); });
  document.addEventListener("ear:navigate", event => {
    const view = event.detail?.view;
    if (view === "reader" || view === "srs") { if (dialog.open) dialog.close(); }
    if (view === "profile") setTimeout(renderPanel, 0);
  });
  document.addEventListener("ear:chaptercomplete", event => {
    const profile = profileValue(); if (!profile || !app.profile?.store) return;
    const stash = makeStash(event.detail || {}, profile, Date.now()); if (!stash) return;
    app.profile.store.update(draft => {
      const list = Array.isArray(draft.stashesFound) ? draft.stashesFound : [];
      if (!list.some(x => x.id === stash.id)) {
        list.push(stash);
        try {
          const svg = svgEl("svg", { viewBox: "0 0 24 24", width: 40, height: 40, fill: "none", stroke: "currentColor", "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round" });
          svg.append(svgEl("path", { d: "M4 10h16v9H4zM4 10l2-5h12l2 5M12 10v4M10 14h4" }));
          app.profile.showUnlock?.({ svg, title: "Тайник главы", subtitle: stash.rare?.[0] || "Тихий тайник", kind: "stash" });
        } catch { /* тост не критичен */ }
      }
      draft.stashesFound = list.slice(-STASH_MAX);
    }).catch(() => {});
  });
  document.addEventListener("ear:srschange", event => { const today = dayOf(Date.now()); void runDailySurprise(event.detail?.action === "import" ? [] : [today]); });
  document.addEventListener("ear:chapterchange", () => { void runDailySurprise(); });
  document.addEventListener("ear:walkdone", () => { void runDailySurprise([dayOf(Date.now())]); });
  document.addEventListener("ear:ieltscomplete", () => { const profile = profileValue(); persistSnapshotFor(profile); void runDailySurprise([dayOf(Date.now())]); });
  document.addEventListener("ear:fluencycomplete", () => { void runDailySurprise([dayOf(Date.now())]); });
  document.addEventListener("ear:expeditioncomplete", () => { void runDailySurprise([dayOf(Date.now())]); });

  function persistSnapshotFor(profile) {
    if (!profile || !Object.keys(profile).length) return;
    const snapshot = buildMonthlySnapshot(profile, app.srs?.cards || [], Date.now());
    const merged = mergeMonthlySnapshot(profile.monthlySnapshots, snapshot);
    if (JSON.stringify(merged) === JSON.stringify(profile.monthlySnapshots || [])) return;
    app.profile?.store?.update(draft => { draft.monthlySnapshots = merged; }).catch(() => {});
  }

  function installBookPhraseButton() {
    const sheet = document.getElementById("bottom-sheet-word"); if (!sheet) return;
    const inject = () => {
      const card = sheet.querySelector(".dictionary-card"); if (!card || card.querySelector(".zone-save-phrase")) return;
      const quote = card.querySelector(".dict-context");
      const text = String(quote?.textContent || "").trim(); if (!text) return;
      const sourceBook = app.reader?.book || {};
      const sourceChapter = app.reader?.chapter || {};
      const button = btn("★ Фразу в Архив", "zone-save-phrase", async () => {
        button.disabled = true;
        try {
          await savePhrase({ text, source: "Книга", sourceType: "book", bookTitle: sourceBook.title || sourceBook.name || "", chapterTitle: sourceChapter.title || sourceChapter.name || "" });
        } catch (error) { app.notify?.(error.message); }
        finally { button.disabled = false; }
      });
      const phraseRu = card.querySelector(".dict-phrase-ru");
      if (phraseRu) phraseRu.after(button); else card.append(button);
    };
    const observer = new MutationObserver(inject); observer.observe(sheet, { childList: true, subtree: true }); inject();
  }
  installBookPhraseButton();

  if (hasExpeditionQuery(globalThis.location?.search || "")) {
    setTimeout(() => { const reader = document.getElementById("view-reader"); if (!reader || reader.hidden) void openDialog(app, dialog, copy); }, 0);
  }
  return api;
}

function boot(app) {
  try { installZone(app); }
  catch (error) { app?.notify?.("Зона: " + error.message); }
}

if (globalThis.window?.earApp) boot(window.earApp);
else if (globalThis.document) document.addEventListener("ear:ready", event => boot(event.detail || window.earApp), { once: true });




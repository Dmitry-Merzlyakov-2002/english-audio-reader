# CURRENT_SPEC — earApp v2.4

## Кэши и SW
`SHELL_CACHE=ear-shell-v24-1` (61 путей, `library.json` последним), `DATA_CACHE=ear-data-v7b-1`, `EXT_CACHE=ear-dict-ext-v7b-1`. `navigate` — сначала оболочка из кэша. SW не вызывает `skipWaiting()` сам: только по сообщению `SKIP_WAITING`. `activate` удаляет только устаревшие `ear-shell-*` (и legacy `ear-data-v5-1`); `ear-data-*` и `ear-dict-ext-*` не удаляются автоматически. Сетевой fallback `navigate` без оболочки в кэше — 3500 мс.
`forceRefresh()` неразрушающий: офлайн → отмена; пробник `fetch("./sw.js",{cache:"reload"})` (8 с) не OK → отмена, ничего не удалено; затрагивается только `getRegistration("./")`; `reg.update()` + `SKIP_WAITING`; затем оболочка пересобирается и удаляются только чужие `ear-shell-*`; `ear-data-*`, `ear-dict-ext-*`, OPFS, IndexedDB и `ear_ai_keys_v1` не трогаются. `checkForUpdate()` → `update_ready | latest | offline | failed | unsupported`.

## Хранилища
- `ear_pwa_db` v1: `settings`, `progress`, `bookmarks`, `srs_cards` (+ книги/аудио в OPFS).
- `ear_ai_cache_db` v3: `blocks`, `phrases`, `recaps`, `ielts_drills` (миграция v2→v3 только добавляет store; остальные не трогаются; `clear()` очищает и `ielts_drills`). `ear_pwa_db` остаётся v1.
- `localStorage`: `ear_ai_keys_v1`, `ear_ai_usage_v1`, `ear_ai_cooldowns_v1` (паузы, без сырых ключей), `ear_preset_prev_v1` (снимок до сценария, не в бэкапе), `ear_font_ext_v1`, `ear_goal_done_v1`, `ear_last_seen_v1`.

## settings/*
`app`, `dictionary`, `srs`, `learning`, `profile`, `ai` (допустимые ключи бэкапа). `profile` дополнительно: `lastActiveDate`, `comebackAwards[≤50]`, `pendingComeback`.

## srs_cards
Основное: `key`, `lemma`, `surface`, `translation`, `pos`, `context`, `context_ru`, `en_def`, `en_example`, `note`, `confusable_with`, `tags`, `book_id/chapter_id/chunk_id`, `audio_start_ms/end_ms`, расписание (`status`, `fsrs_state`, `due_at`, `stability`, `difficulty`, `step_index`, `repetitions`, `lapses`, `consecutive_good`, `active_passes`, `last_review_at`, `updated_at`).
Опционально v2.1: `senses[]`, `contexts[]`, `alt_meanings[≤20, строки ≤120]`, `transfer_example`. Ключи: `card:<lemma>` и `card:<lemma>::<senseSlug>`.
`bookmarks` опционально: `inbox`, `inboxStatus` (`pending|done`), `source`, `chunk_start_ms`, `chunk_end_ms`.

## События document
`ear:ready`, `ear:navigate`, `ear:settingschange`, `ear:chapterchange`, `ear:bookchange`, `ear:srschange`, `ear:srsready`, `ear:srshandsfree`, `ear:srserror`, `ear:learningready`, `ear:aitutorready`, `ear:profileready`, `ear:offlineready`, `ear:relicunlocked`, `ear:opensettings`, `ear:walkqueuechange`.

## Публичные API
- `app.offline`: `getStatus`, `applyUpdate`, `checkForUpdate`, `forceRefresh`, `subscribe`.
- `app.srs`: `cards`, `options`, `rate`, `undoLast`, `patchCard`, `updateNotes`, `openAddWithContext`, `exportFullBackup`, `importFullBackup`, `startHandsFree`, `getIeltsPool`. Экспорты модуля: `scheduleCard`, `sameSchedule`, `checkMeaningAnswer`, `pickTransferContext`, `addSenseToCard`, `contrastPair`, `senseCardKey`, `validateBackup`, `planMerge`.
- `app.learning`: `bookmark({silent, inbox})`, `listBookmarks`, `walkQueue`, `walkQueueCount`, `markWalkDone`, `openWalkQueue`, `openBookmarks`.
- `app.aiTutor`: `hasKeys`, `generateTransferExample` (JSON `{"sentence"}`), `openPhrase`, `recapScene`, `setOptions`, `attachDictation(btn, input, {lang, continuous, onState, onText, dialogEl})` (abort при `close` диалога/`pagehide`; ошибки denied / no-speech / network).
- ИИ v2.2: согласие — `<dialog id="dialog-ai-consent">` (`showModal()`), `consentState: unset|accepted|declined` (declined не перезаписывается при старте); ключ Gemini — заголовок `x-goog-api-key`; HTTP 400 с auth-ошибкой ключа → auth-cooldown ключа, модель в `noThinkingModels` только после успешного повтора; 429: `Retry-After`, суточный сброс Gemini — полночь `America/Los_Angeles`, неоднозначный 429 — пауза 90–120 с; кэш `analysePhrase` включает слово (`~slug`/`~_full`); у каждой шторки свой `AbortController`+requestId.
- `app.profile`: `model`, `rank`, `relics`, `openStats`, `flush`.

## Режимы и правила
- Режимы SRS: auto, passive, active, audio, `l1_to_l2`. `active_passes += 1` при `good/easy` ТОЛЬКО в `active` (Cloze) и `l1_to_l2`; `audio` и `passive` не засчитываются (без активного вспоминания `mastered` недостижим).
- `again` на `review/mastered` → `active_passes = 0`.
- 429: минутный → `Retry-After` или 60–90 с; дневной → до 00:00 PT (Gemini), ≤ 24 ч; неоднозначный → 90–120 с.
- Награда за возвращение: пауза ≥ 5 дней + ≥ 60 с слушания или оценка SRS; `RELIC_IDS.length === 68`.

## Безопасность и стиль
Нет `innerHTML` / `outerHTML` / `insertAdjacentHTML`; DOM — `createElement`, `textContent`, `createElementNS` для статичного SVG. Залитые акценты: `background: var(--accent-fill, var(--accent)); color: var(--on-accent, #111)`. Успех — `var(--ai-ok, #4fd18b)`, ошибка — `var(--danger)`, многострочные блоки — `--radius-box` / `--radius-card`.


## Правила v2.3
- `planMerge`: `settings/profile` объединяется (реликвии/`casesOpened` — ранний timestamp; `comebackAwards` по `date`, ≤50; множества без дублей; `listenByDay/Book` и счётчики — `max`; `lastActiveDate` — более поздняя); `settings/srs` — `history` по `max`, `newHistory` по объединению ключей; `settings/ai` — согласие (`consentAccepted`/`consentState`) только локальное, из бэкапа не принимается; `srs_cards` — `senses[]`/`contexts[]`/`alt_meanings[]` объединяются (≤20), поля, удалённые в более новой записи, не воскрешаются.
- `validateBackup`: `synonyms_en` ≤20 строк ≤120; `alt_meanings` ≤20 уникальных строк ≤120; `meaning_ru` ≤300, `context` ≤1000, `en_def` ≤400; `0 ≤ audio_start_ms ≤ audio_end_ms`; `profile/learning/ai` — plain-объекты без `__proto__/constructor/prototype` и сырых ключей API.
- После импорта (`ear:srschange` `action=import`) награда «С возвращением» не начисляется из-за старого `lastActiveDate`.
- CSV: `safeCell` экранирует апострофом ячейки, начинающиеся (после пробелов/переносов) на `= + - @ TAB CR LF`; доп. значения многозначных карточек — через ` | ` в `Translation`.
- `checkMeaningAnswer`: порядок `exact` → `other_sense` → `close` (Левенштейн ≤1) → `miss`; `normEn` не нормализует короткие слова (`four/hour/tour/rise…`), снимает `to `; мусор в списке через запятую → `close`.
- `pickTransferContext`: с `repetitions ≥ 2` или `stability ≥ 5`; ротация контекстов по `card.key`; `senseId` привязан; `makeCloze` понимает словоформы. `contrastPair` не берёт карточки той же `lemma`. `undoLast` откатывает только поля расписания. `app.srs.getIeltsPool(now?)` — IELTS + книжные карточки.
- `walkAI` — read-only: `meta.json` и `ch_XXX.json` читаются напрямую, `aiTutor.openPhrase({chapter, chunk, readOnly:true})` не открывает книгу и не двигает позицию; переход в книгу — отдельное действие «↗ В книгу».
- Сценарии — только в шторке «Ещё»; смена сценария восстанавливает снимок `prev` и накладывает новый патч, операции сериализованы; ручное изменение ключевых настроек снимает `aria-pressed` («изменён»); без загруженного аудио таймер сна откладывается до загрузки.
- Ночной замок: разблокировка только удержанием 1000 мс; `pagehide` сбрасывает ночной экран. `audio.reserveTimer` работает только при воспроизведении или активном таймере сна. `overlayObserver` — debounce 40 мс.

## IELTS Lab v2.4
- Модуль `public/js/ielts.js` + `public/css/ielts.css` (в `SHELL_PATHS`, 61 путь); `window.earApp.ielts` (`open`, `getStatus`, `statusSnapshot`, `selectTargets`, `prepareBatch`, `startSession`, `startOfflineBase`), событие `ear:ieltsready`, `ear:ieltsstatus`.
- `app.aiTutor.callJson({system,user,timeoutMs,signal,maxTokens})` → `{data,provider,model,ms}` (каскад провайдеров, cooldown, счётчик, согласие, пауза фона); `app.aiTutor.ieltsCache`: `listDrills`, `putDrills`, `deleteDrill`, `clearDrills`. Экспорт ИИ-заметок `version: 3` + `ielts_drills`; импорт принимает версии 1–3.
- Drill: ключ `drill:${type}:${cardKey}:${senseId||"main"}:v1`, `type ∈ collocation_cloze | paraphrase_match`, TTL 45 дней, в кэш только `verified:true`.
- Три слоя защиты: строгий промпт → локальный валидатор (`validateClozeDrill`, `validateParaphraseDrill`) → батч-судья (`judgeClozeBatch`, `judgeParaphraseBatch`: ровно 1 подходящий индекс и он совпадает с ключом; при сбое судьи `verified` не ставится).
- В промпт уходят только `{cardKey,senseId,lemma,pos,meaning_ru,en_def,col_hint?}`: без `note` и `confusable_with`.
- Угадывание 1 из 4 не меняет SRS и `active_passes`; «⚑ Спорно» удаляет drill без штрафа; запись в SRS — только по явной кнопке.
- Вход: карточка «🎓 IELTS · 3–5 мин» на экране «Слова»; `<dialog id="dialog-ielts-lab" class="bottom-sheet ielts-dialog">`.

## CI (pages.yml, Sanity Check)
Оболочка sw.js ≡ offline.js; fonts.css; Zero-XSS guard (`js/*.js`, `sw.js`); CSS semantic guard (нет `--accent-2` в правилах успеха ai_tutor.css, нет `accent-contrast` и голого `background: var(--accent)` у кнопок/вкладок вне themes/fonts); Spec & Version sync (`SHELL_CACHE`, число путей, `APP_VERSION` ↔ заголовок спецификации); `node --check` для JS.



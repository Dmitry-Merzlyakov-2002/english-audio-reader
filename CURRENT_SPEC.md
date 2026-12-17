# CURRENT_SPEC — earApp v2.9

## Кэши и SW
`SHELL_CACHE=ear-shell-v29-1` (61 путей, `library.json` последним), `APP_RELEASE=2.9`, `DATA_CACHE=ear-data-v7b-1`, `EXT_CACHE=ear-dict-ext-v7b-1`. `navigate` — сначала оболочка из кэша. SW не вызывает `skipWaiting()` сам: только по сообщению `SKIP_WAITING`. `activate` удаляет только устаревшие `ear-shell-*` (и legacy `ear-data-v5-1`); `ear-data-*` и `ear-dict-ext-*` не удаляются автоматически. Сетевой fallback `navigate` без оболочки в кэше — 3500 мс.
`forceRefresh()` неразрушающий: офлайн → отмена; пробник `fetch("./sw.js",{cache:"reload"})` (8 с) не OK → отмена, ничего не удалено; затрагивается только `getRegistration("./")` с точной сверкой `reg.scope === new URL("./", location.href).href`; `reg.update()`, при появлении `reg.installing` — ожидание `installed`/`redundant` (15 с), затем `SKIP_WAITING` (ошибка `postMessage` → статус `false`); оболочка пересобирается и чужие `ear-shell-*` удаляются только если нет активного `reg.installing`; `ear-data-*`, `ear-dict-ext-*`, OPFS, IndexedDB и `ear_ai_keys_v1` не трогаются. `checkForUpdate()` → `update_ready | latest | offline | failed | unsupported`.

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

## IELTS Lab Output + Fluency v2.5
- `window.earApp.ielts` — 4 режима хаба: Collocation Cloze, Paraphrase Match, `Speaking 45s`, `Register Upgrade`. Новые типы в существующем store `ielts_drills` (схемы `ear_ai_cache_db` v3 и `ear_pwa_db` v1 не мигрируются): `speaking_prompt` (`part`, `question_en`, `cues_ru`, `target_lemmas`, `target_keys`, `topic_en`, `follow_up_hint_ru`) и `register_upgrade` (`target_lemma`, `b1_sentence`, `task_hint_ru`, `hedging_cue_en`, `model_c1`, `checklist_ru`). Эти типы получают `verified: true` после локального валидатора (судья однозначности — только у cloze/paraphrase).
- Speaking 45s: 18 встроенных офлайн-вопросов (бейдж «Офлайн-вопрос»), 2–3 слова из `getIeltsPool()`, таймер 45 с, диктовка `attachDictation({continuous:true})` (`joinTranscripts` убирает дубли Android), локальный детектор словоформ. Онлайн — `callJson` без оценки произношения и без Band score; `quote_fix.bad_quote` показывается только если это подстрока текста пользователя. Офлайн — черновик в `localStorage["ear_ielts_drafts_v1"]` (≤30).
- Register Upgrade: B1→C1 + hedging; обязательная 2-я попытка после `quote_fix`, затем `model_c1` и `checklist_ru`; офлайн — самопроверка/черновик. Числовые Band-оценки запрещены (схема и фильтр `hasBandScore`).
- Профиль (`settings/profile`, обратно совместимо): `outputWordsUsed[≤500]` (`lemma`, `cardKey`, `lastUsedDate`, `count`), `outputSessionsDone`, `fluencyRuns[≤30]` (`date`, `bookId`, `chapterIndex`, `words`, `sec`, `wpm`). API: `app.profile.recordOutputUsage`, `app.profile.recordFluencyRun`, событие `ear:outputused`. `RELIC_IDS.length === 68` не менялся. `planMerge` объединяет эти поля неразрушающе (`mergeOutputWords`, `mergeFluencyRuns`, `outputSessionsDone` — max).
- `app.srs.flagOutputWeak(cardKey)`: `due_at = min(due_at, now)` без сброса `stability`/`repetitions`.
- Fluency (`reading.js`): «⚡ Беглое чтение · 3 мин» в шторке «Ещё», только в режиме «Читать»; `.fluency-bar`, 180 с активного времени, WPM = слова между стартовым и конечным чанком / минуты; таймер очищается при `destroy()`, `pagehide`, смене главы/книги.

## ИИ-движок v2.6: профили Deep/Fast
- Слоты моделей (`DEFAULT_MODELS`): `geminiDeep: gemini-4-neon`, `geminiMain: gemini-4-hydrogen`, `groqMain: openai/gpt-oss-120b`, `openrouterMain: openrouter/free`, `geminiLite: gemini-3.5-flash-lite`. `geminiDeep` использует пул ключей Gemini, но свой `cooldownKey` (`geminiDeep:<hash>`); при совпадении ID с `geminiMain` звено не создаётся (нет дубля запроса). `HTTP 404` или `403` (не ошибка ключа) на `geminiDeep` → пауза 6 часов (`kind: "model"`) только для `geminiDeep:<hash>`, дальше сразу `geminiMain`.
- Профили: `fast` — `LINK_ORDER_FAST = gemini → groq → openrouter → geminiLite` (фоновые блоки, «Напомнить сцену», пример переноса, пинг); `deep` — `LINK_ORDER_DEEP = geminiDeep → gemini → groq → openrouter → geminiLite` (IELTS Lab, `analysePhrase`, проверка пересказа, мини-практика). `app.aiTutor.callJson({system,user,timeoutMs,signal,maxTokens,profile="deep",temperature,thinking})`.
- Thinking: режимы `fast` (0), `balanced` (512, фон), `deep` (2048, авто для профиля deep, если пользователь не выбрал `fast`/`auto`), `auto` (без `thinkingConfig`). Таймауты: `DEEP_ANALYSIS_TIMEOUT_MS=105000`, `MAIN_ANALYSIS_TIMEOUT_MS=70000`, `REQUEST_TIMEOUT_MS=32000`. `temperature` по умолчанию 0.3 (судья — 0). `maxOutputTokens` передаётся и в Gemini, и в Groq/OpenRouter (`max_tokens`). Ключ Gemini — заголовок `x-goog-api-key`.
- IELTS Lab: генерация cloze/paraphrase — `profile: deep`, `maxTokens ≥ 8192`, `timeout 105000`, `temperature 0.25`; судья однозначности — `deep`, `temperature 0`, `maxTokens 6144`, `timeout 95000`; speaking/register — генерация 6144/95000, проверка `temperature 0.15`, 4096/85000. Band score по-прежнему запрещён (`hasBandScore`).
- Заметки: необязательное поле `register_tag` (`academic|neutral|spoken|literary|slang`) — бейдж `.ai-register`, для `literary`/`slang` карточка IELTS получает тег `register_*` и предупреждение. Connected Speech: `1–4` реальных явления, необязательное `stress_words` (`.ai-cs-stress`). `sanitizeRecapReview(raw, answer)` отбрасывает `fixes[].original`, которых нет в ответе пользователя.

## Полировка и производительность v2.7
- Темы: `color-scheme` задан явно в каждой из 5 тем (`dark`: rammstein, rusty-lake, midnight-glow; `light`: rusty-parchment, editorial-light); `applySettings()` обновляет `<meta name="theme-color">` (rammstein `#000000`, rusty-parchment `#f3ead8`, rusty-lake `#0f1715`, midnight-glow `#0b0c10`, editorial-light `#ffffff`) и `documentElement.style.colorScheme`.
- Настройки: выбор темы — `#settings-mood-strip`; `<select id="setting-theme">` остаётся в DOM скрытым; редкие параметры (`textAlign`, `textMargins`, `paragraphStyle`, `fontWeight`, `hyphenation`, `progressScope`, `progressUnit`, иконка приложения) — в `<details class="settings-advanced">`. Все ID сохранены.
- Шапка: `data-tb-role` в HTML (`shelf`, `title`, `toc`, `ai`, `add`, `settings`) главнее эвристики `topbarRole`; динамические кнопки получают авто-роль (`data-tb-role-auto`).
- Импорт бэкапа (`ear:srschange` `action=import`) удаляет `localStorage["ear_preset_prev_v1"]` и перерисовывает сценарии.
- SRS: общее IndexedDB-соединение для `writeRecords` (сброс по `onclose`/`onversionchange`), кэш `migrateCard` (WeakMap по ссылке), `retrievability` берёт опорное время `last_review_at` → `due_at − interval_days` → `created_at` → `updated_at`. В `L1 → L2` и Cloze «Снова» (miss) или «Трудно» (успех с подсказкой) получают `.srs-grade-suggested` — ничего не блокируется. Селектор режима — внизу экрана. Файлы CSV: `ear_srs_excel_safe_YYYY-MM-DD.csv` и `ear_srs_anki_YYYY-MM-DD.csv`.
- «С прогулки»: кнопка `Очистить разобранные (N)` удаляет только `inbox && inboxStatus === "done"` (`app.learning.clearDoneWalks`).
- Батарея: `DailyThread` и таймер `.listen-view` не работают при `document.hidden`; `positionState()` — throttle ~1 с и дедупликация по `(round(duration), rate, floor(position))`, явные события — немедленно.
- Тесты: `tests/core.test.mjs` (`node --test`, только `node:test` и `node:assert/strict`), вне `public/` и вне `SHELL_PATHS`. CI: шаг WCAG Contrast Check (`--text`/`--bg` ≥ 7, `--text`/`--surface-raised` ≥ 7, `--muted`/`--surface-raised` ≥ 4.5, `--accent`/`--surface-raised` ≥ 4.5, `--on-accent`/`--accent-fill` ≥ 4.5, наличие `color-scheme`) и шаг Unit Tests.

## Финальный хотфикс v2.8 (3-й аудит v2.7)
- IELTS Lab: единый `checkCtl` (`AbortController`) + монотонный `checkSeq` для Speaking 45s, Register Upgrade и проверки черновиков; отмена при закрытии диалога, смене экрана/задания, новом запуске и `pagehide`; `signal` передаётся во все `callJson`; текст фиксируется снимком `submittedText` до `await`; после ответа проверяется `mySeq === checkSeq && dlg.open` — при отмене ничего не рендерится, `recordOutputUsage` и `removeDraft` не вызываются.
- Строгая схема: `parseSpeakingCheck` бросает ошибку без `verdict_ru` и без (`naturalness_ru` или непустого `target_usage`); `parseRegisterCheck` — без `verdict_ru`, булевых `target_used` и `register_ok`; пустой `{}` не принимается, черновик остаётся в `ear_ielts_drafts_v1`. `OUTPUT_CHECK_MAX_TOKENS = 6144`. `hasBandScore` ловит русские оценки («Оценка: 7,5», «балл 6 из 9»). `validateParaphraseDrill`: `verbatim_copy` (≥ 6 слов подряд из `proof_sentence` при длине доказательства ≥ 8 слов) и `length_bias` (верный вариант > 1.75× средней длины неверных). `selectTargets` для `collocation_cloze` пропускает шаблонные леммы (`...`, `…`, `[ ]`, `someone`, `somebody`, `one's`, `sth`, `sb`).
- ИИ: `runPractice` — `maxOutputTokens 4096`; `sanitizeDrillRecord` строго проверяет `payload` по 4 типам ( `ielts_drills` ); `sanitizeRecapReview` убирает числовые Band-оценки из `praise[]` и `fixes[].reason`.
- SRS: ключ кэша `migrateCard` включает все поля расписания; возвращается копия `{ ...hit.v }`, мутация результата не портит кэш.
- Fluency (`reading.js`): `teardown()` обнуляет `this.fluency`; «уже идёт» только при `running`/`paused`; `.fluency-result` удаляются при новом старте, смене главы/книги, выходе из «Читать» и `destroy()`; из `listen`/`sync` кнопка ставит аудио на паузу, переключает режим на «Читать» и запускает таймер; темп подписан как `~N слов/мин (оценка по прокрутке)`; `.fluency-btn { min-height: 40px }`.
- OLED-диммер `rammstein` распространяется на `.ielts-dialog` и `#dialog-ai-consent`. `ear_pwa_db` v1 и `ear_ai_cache_db` v3 не мигрируются.

## CI (pages.yml, Sanity Check)
Оболочка sw.js ≡ offline.js; fonts.css; Zero-XSS guard (`js/*.js`, `sw.js`); CSS semantic guard (нет `--accent-2` в правилах успеха ai_tutor.css, нет `accent-contrast` и голого `background: var(--accent)` у кнопок/вкладок вне themes/fonts); Spec & Version sync (`SHELL_CACHE`, число путей, `APP_VERSION` ↔ заголовок спецификации); `node --check` для JS.

## Микропатч v2.8.1
- IELTS: `selectTargets` определяет регистр карточки (`register_tag` или теги `literary`/`slang`/«Книжное»/«Сленг», в т.ч. `register_*`); `register_upgrade` пропускает `slang` и `literary`, `speaking_prompt` — `literary`.
- ИИ: Gemini с `finishReason === "MAX_TOKENS"` и `thinkingBudget > 0` — один повтор на той же модели с `thinkingOverride = "min"` (128), затем `"none"`, прежде чем отдать задачу следующему звену каскада.
- SRS: `ruClose` без срабатывания по общему суффиксу; `close` — только Левенштейн ≤ 1 при длине ≥ 5 либо ≤ 2 при длине ≥ 9 и общем префиксе ≥ 3 букв.
- Темы: токен `--ai-ok` задан в `themes.css` для всех 5 тем (тёмные `#4fd18b`, светлые `#166534`); из `ai_tutor.css` переопределение убрано, в правилах сохранён `var(--ai-ok, #4fd18b)`.


## Релиз v2.9: A1–C2, стабильные модели, переразбор и прогрузка на дорогу
- `SHELL_CACHE=ear-shell-v29-1`; ровно 61 путь `SHELL_PATHS`, `./data/library.json` последним; `DATA_CACHE=ear-data-v7b-1` и `EXT_CACHE=ear-dict-ext-v7b-1` не менялись; `APP_RELEASE=2.9` в `offline.js` совпадает с `APP_VERSION=2.9` в `profile.js` и заголовком спецификации. `ear_pwa_db` v1 и `ear_ai_cache_db` v3 не мигрируются.
- Учебная матрица `A1–C2`: `LEVELS = [A1,A2,B1,B2,C1,C2]`; санитайзеры блоков, фраз и пересказов принимают `A1|A2|B1|B2|C1|C2`; подписи уровней — `A1 — Начальный`, `A2 — Элементарный`, `B1 — Средний`, `B2 — Выше среднего`, `C1 — Продвинутый (IELTS 7.5–8.5)`, `C2 — Мастер / Литература`. `LEVEL_PROFILES` задаёт грамматику, лексику/сочетаемость, фразовые глаголы/идиомы, пунктуацию, дискурс/регистр и культуру/подтекст для всех шести уровней.
- Типы заметок: `grammar`, `collocation`, `idiom`, `punctuation`, `tone`, `culture`, `false_friend`; подписи `collocation: Сочетаемость`, `punctuation: Пунктуация`. В `TEXTBOOK_RULES`/`buildSystemPrompt` явно требуются устойчивые сочетания с зависимыми предлогами для IELTS и только смысловая/стилистическая пунктуация (запятые, меняющие смысл, `;` vs `:`, тире, британские кавычки), без тривиальных точек. Шкала приоритета: 9 — критическая ловушка/ложный друг/идиома (0–1 на блок), 7–8 — главные конструкции уровня, 5–6 — тонкие детали и пунктуация.
- Модели по умолчанию: `geminiDeep: gemini-4-hydrogen`, `geminiMain: gemini-3.8-flash`, `groqMain: openai/gpt-oss-120b`, `openrouterMain: openrouter/free`, `geminiLite: gemini-3.5-flash-lite`. В OpenRouter сразу после `openrouter/free` идёт `nvidia/nemotron-3-ultra-550b-a55b:free` с пометкой `Nemotron 3 Ultra 550B — топ качество`. `gemini-4-neon` не хардкодится в `LEGACY_MODEL_FIXES`; одноразовый `modelsMigratedV29` мигрирует старые deep/main, после чего ручной neon сохраняется.
- `HTTP 503` на `geminiDeep`: `OVERLOAD_COOLDOWN_MS=180000`, `kind: "overload"`, пауза только `geminiDeep:<hash>`, затем немедленный переход на `geminiMain`.
- Мини-панель `#ai-mini-panel`: `.ai-mp-filter-stat` показывает `Показано в главе: X из Y заметок (в кэше)` и подсказку сдвинуть фильтр при X=0; `.ai-mp-chapter-model` показывает модель главы и `(можно улучшить)` для lite; кнопка `↻ Переразобрать главу` удаляет только текущие `(bookId, chapterId, level)` из `blocks` через `AiCache.deleteChapterBlocks`, не трогая другие главы/уровни/`phrases`/`recaps`/`ielts_drills`, и сразу запускает разбор. Публично: `app.aiTutor.reanalyseChapter()`.
- Предзагрузка: `PREFETCH_AHEAD_VALUES = [1,2,3,5,"all"]`, `"all"` — «Вся глава»; поддержка в нормализации, `#ai-prefetch-ahead`, `computeBufferStatus` и `pump()` (окно 0..length−1, сначала от текущего блока вперёд, затем пропущенное позади). Кнопка: `Прогрузить сейчас (+N вперёд)` или `Прогрузить всю главу`.
- `<details class="ai-mp-road">📦 Прогрузить главы на дорогу</details>`: +3/+5 глав от текущей по `app.meta?.chapters`, `Начать прогрузку`/`Отменить` с отдельным `AbortController`, прогресс `Глава 2 из 3 · блок 3 из 5 (кэшировано: 8)`. Прогрузка строго read-only: `fetchJSON(resolvePath(ch.file, meta_url))`, без `reader.loadChapter`/`app.openBook`, без смены главы/позиции; свежие блоки через `isFreshBlock`, пауза `QUEUE_GAP_MS=3500` между сетевыми запросами, проверки `ensureConsent()` и `online()`, профиль `fast` (`LINK_ORDER_FAST`), отмена при cancel/потере сети/смене книги/`pagehide`, итог `Готово для офлайна: прогружено M новых блоков в K главах`. Публично: `app.aiTutor.preloadChapters(count)`.
- CI: Sanity Check сверяет `APP_RELEASE` из `offline.js` с `APP_VERSION` из `profile.js` и версией заголовка `CURRENT_SPEC.md`; тесты покрывают A1–C2, санитайзеры A1/A2, новые типы заметок, одноразовую миграцию моделей, prefetch 5/`all`, `computeBufferStatus` для всей главы, короткий cooldown при 503 deep, изоляцию `deleteChapterBlocks` и равенство `APP_RELEASE`/`APP_VERSION`.

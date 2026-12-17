# CURRENT_SPEC — earApp v2.2

## Кэши и SW
`SHELL_CACHE=ear-shell-v22-1` (59 путей, `library.json` последним), `DATA_CACHE=ear-data-v7b-1`, `EXT_CACHE=ear-dict-ext-v7b-1`. `navigate` — сначала оболочка из кэша. SW не вызывает `skipWaiting()` сам: только по сообщению `SKIP_WAITING`. `activate` удаляет только устаревшие `ear-shell-*` (и legacy `ear-data-v5-1`); `ear-data-*` и `ear-dict-ext-*` не удаляются автоматически. Сетевой fallback `navigate` без оболочки в кэше — 3500 мс.
`forceRefresh()` неразрушающий: офлайн → отмена; пробник `fetch("./sw.js",{cache:"reload"})` (8 с) не OK → отмена, ничего не удалено; затрагивается только `getRegistration("./")`; `reg.update()` + `SKIP_WAITING`; затем оболочка пересобирается и удаляются только чужие `ear-shell-*`; `ear-data-*`, `ear-dict-ext-*`, OPFS, IndexedDB и `ear_ai_keys_v1` не трогаются. `checkForUpdate()` → `update_ready | latest | offline | failed | unsupported`.

## Хранилища
- `ear_pwa_db` v1: `settings`, `progress`, `bookmarks`, `srs_cards` (+ книги/аудио в OPFS).
- `ear_ai_cache_db` v2: `blocks`, `phrases`, `recaps`.
- `localStorage`: `ear_ai_keys_v1`, `ear_ai_usage_v1`, `ear_ai_cooldowns_v1` (паузы, без сырых ключей), `ear_preset_prev_v1` (снимок до сценария, не в бэкапе), `ear_font_ext_v1`, `ear_goal_done_v1`, `ear_last_seen_v1`.

## settings/*
`app`, `dictionary`, `srs`, `learning`, `profile`, `ai` (допустимые ключи бэкапа). `profile` дополнительно: `lastActiveDate`, `comebackAwards[≤50]`, `pendingComeback`.

## srs_cards
Основное: `key`, `lemma`, `surface`, `translation`, `pos`, `context`, `context_ru`, `en_def`, `en_example`, `note`, `confusable_with`, `tags`, `book_id/chapter_id/chunk_id`, `audio_start_ms/end_ms`, расписание (`status`, `fsrs_state`, `due_at`, `stability`, `difficulty`, `step_index`, `repetitions`, `lapses`, `consecutive_good`, `active_passes`, `last_review_at`, `updated_at`).
Опционально v2.1: `senses[]`, `contexts[]`, `alt_meanings[≤12]`, `transfer_example`. Ключи: `card:<lemma>` и `card:<lemma>::<senseSlug>`.
`bookmarks` опционально: `inbox`, `inboxStatus` (`pending|done`), `source`, `chunk_start_ms`, `chunk_end_ms`.

## События document
`ear:ready`, `ear:navigate`, `ear:settingschange`, `ear:chapterchange`, `ear:bookchange`, `ear:srschange`, `ear:srsready`, `ear:srshandsfree`, `ear:srserror`, `ear:learningready`, `ear:aitutorready`, `ear:profileready`, `ear:offlineready`, `ear:relicunlocked`, `ear:opensettings`, `ear:walkqueuechange`.

## Публичные API
- `app.offline`: `getStatus`, `applyUpdate`, `checkForUpdate`, `forceRefresh`, `subscribe`.
- `app.srs`: `cards`, `options`, `rate`, `undoLast`, `patchCard`, `updateNotes`, `openAddWithContext`, `exportFullBackup`, `importFullBackup`, `startHandsFree`. Экспорты модуля: `scheduleCard`, `sameSchedule`, `checkMeaningAnswer`, `pickTransferContext`, `addSenseToCard`, `contrastPair`, `senseCardKey`, `validateBackup`, `planMerge`.
- `app.learning`: `bookmark({silent, inbox})`, `listBookmarks`, `walkQueue`, `walkQueueCount`, `markWalkDone`, `openWalkQueue`, `openBookmarks`.
- `app.aiTutor`: `hasKeys`, `generateTransferExample` (JSON `{"sentence"}`), `openPhrase`, `recapScene`, `setOptions`, `attachDictation(btn, input, {lang, continuous, onState, onText, dialogEl})` (abort при `close` диалога/`pagehide`; ошибки denied / no-speech / network).
- ИИ v2.2: согласие — `<dialog id="dialog-ai-consent">` (`showModal()`), `consentState: unset|accepted|declined` (declined не перезаписывается при старте); ключ Gemini — заголовок `x-goog-api-key`; HTTP 400 с auth-ошибкой ключа → auth-cooldown ключа, модель в `noThinkingModels` только после успешного повтора; 429: `Retry-After`, суточный сброс Gemini — полночь `America/Los_Angeles`, неоднозначный 429 — пауза 90–120 с; кэш `analysePhrase` включает слово (`~slug`/`~_full`); у каждой шторки свой `AbortController`+requestId.
- `app.profile`: `model`, `rank`, `relics`, `openStats`, `flush`.

## Режимы и правила
- Режимы SRS: auto, passive, active, audio, `l1_to_l2` (`good/easy` → `active_passes += 1`).
- `again` на `review/mastered` → `active_passes = 0`.
- 429: минутный → `Retry-After` или 60–90 с; дневной → до 00:00 PT (Gemini), ≤ 24 ч; неоднозначный → 90–120 с.
- Награда за возвращение: пауза ≥ 5 дней + ≥ 60 с слушания или оценка SRS; `RELIC_IDS.length === 68`.

## Безопасность и стиль
Нет `innerHTML` / `outerHTML` / `insertAdjacentHTML`; DOM — `createElement`, `textContent`, `createElementNS` для статичного SVG. Залитые акценты: `background: var(--accent-fill, var(--accent)); color: var(--on-accent, #111)`. Успех — `var(--ai-ok, #4fd18b)`, ошибка — `var(--danger)`, многострочные блоки — `--radius-box` / `--radius-card`.


## CI (pages.yml, Sanity Check)
Оболочка sw.js ≡ offline.js; fonts.css; Zero-XSS guard (`js/*.js`, `sw.js`); CSS semantic guard (нет `--accent-2` в правилах успеха ai_tutor.css, нет `accent-contrast` и голого `background: var(--accent)` у кнопок/вкладок вне themes/fonts); Spec & Version sync (`SHELL_CACHE`, число путей, `APP_VERSION` ↔ заголовок спецификации); `node --check` для JS.

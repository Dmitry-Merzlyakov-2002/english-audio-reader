"use strict";

const SHELL_CACHE = "ear-shell-v19-1";
const DATA_CACHE = "ear-data-v7b-1";
const EXT_CACHE = "ear-dict-ext-v7b-1";
const SHELL_PATHS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./manifest-raven.webmanifest",
  "./manifest-cube.webmanifest",
  "./manifest-monolith.webmanifest",
  "./manifest-wave.webmanifest",
  "./manifest-editorial.webmanifest",
  "./icons/icon.svg",
  "./icons/icon-raven.svg",
  "./icons/icon-cube.svg",
  "./icons/icon-monolith.svg",
  "./icons/icon-wave.svg",
  "./icons/icon-editorial.svg",
  "./css/fonts.css",
  "./css/themes.css",
  "./css/layout.css",
  "./css/reader.css",
  "./css/dictionary.css",
  "./css/srs.css",
  "./css/learning.css",
  "./css/profile.css",
  "./css/reading.css",
  "./css/ai_tutor.css",
  "./fonts/f01.woff2",
  "./fonts/f02.woff2",
  "./fonts/f03.woff2",
  "./fonts/f04.woff2",
  "./fonts/f05.woff2",
  "./fonts/f06.woff2",
  "./fonts/f07.woff2",
  "./fonts/f08.woff2",
  "./fonts/f09.woff2",
  "./fonts/f10.woff2",
  "./fonts/f11.woff2",
  "./fonts/f12.woff2",
  "./fonts/f13.woff2",
  "./fonts/f14.woff2",
  "./fonts/f15.woff2",
  "./fonts/f16.woff2",
  "./fonts/f17.woff2",
  "./fonts/f18.woff2",
  "./fonts/f19.woff2",
  "./fonts/f20.woff2",
  "./js/storage.js",
  "./js/zip.js",
  "./js/audio.js",
  "./js/library.js",
  "./js/reader.js",
  "./js/icons.js",
  "./js/art.js",
  "./js/sound.js",
  "./js/app.js",
  "./js/dictionary.js",
  "./js/srs.js",
  "./js/offline.js",
  "./js/learning.js",
  "./js/profile.js",
  "./js/reading.js",
  "./js/ai_tutor.js",
  "./data/library.json"
];
const scope = new URL(self.registration.scope);
const scoped = path => new URL(path, scope).href;
const shellURLs = new Set(SHELL_PATHS.map(scoped));
const dataPrefix = new URL("./data/", scope).pathname;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(SHELL_PATHS.filter(path => path !== "./data/library.json").map(path => new Request(scoped(path), { cache: "reload" })));
    const url = scoped("./data/library.json");
    let library = await fetch(new Request(url, { cache: "reload" }));
    if (library.status === 404) library = new Response(JSON.stringify({ schema_version: "1.0", books: [] }), { headers: { "Content-Type": "application/json" } });
    if (!library.ok) throw new Error("Не удалось подготовить публичный каталог.");
    await cache.put(url, library.clone());
    try { await (await caches.open(DATA_CACHE)).put(url, library.clone()); } catch {}
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    /* v1.9: удаляем любые кэши приложения прошлых версий; текущие SHELL/DATA/EXT остаются. */
    const keep = new Set([SHELL_CACHE, DATA_CACHE, EXT_CACHE]);
    const owned = ["ear-shell-", "ear-data-", "ear-dict-ext-"];
    const names = await caches.keys();
    await Promise.all(names.filter(name => owned.some(prefix => name.startsWith(prefix)) && !keep.has(name)).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

/* Обновление: install НЕ вызывает skipWaiting(). Новая версия ждёт, пока пользователь нажмёт «Обновить»
   (offline.js шлёт SKIP_WAITING, затем перезагружает страницу), поэтому старые и новые модули не смешиваются посреди чтения. */
self.addEventListener("message", event => {
  if (event.data?.type === "SKIP_WAITING") event.waitUntil(self.skipWaiting());
});

async function navigation(request) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 900);
  try {
    const response = await fetch(request, { signal: controller.signal });
    if (response.ok) return response;
    const fallback = await (await caches.open(SHELL_CACHE)).match(scoped("./index.html"));
    return fallback || response;
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    return await cache.match(scoped("./index.html")) || await cache.match(scoped("./")) ||
      new Response("Офлайн-каркас не найден. Откройте приложение с интернетом и скачайте офлайн-пакет.", {
        status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
  } finally { clearTimeout(timeout); }
}

async function cacheFirst(request, name, shellFallback = false) {
  const cache = await caches.open(name);
  if (shellFallback) {
    const shell = await caches.open(SHELL_CACHE);
    const installed = await shell.match(request);
    if (installed) return installed;
  }
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok && response.type !== "opaque" && response.status !== 206) {
    try { await cache.put(request, response.clone()); }
    catch { /* Отказ квоты не должен скрывать доступный сетевой ответ. */ }
  }
  return response;
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("Range")) return;
  const url = new URL(request.url);
  if (!["http:", "https:"].includes(url.protocol) || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (request.mode === "navigate") { event.respondWith(navigation(request)); return; }
  const dictRelative = url.pathname.slice(new URL("./data/dict/", scope).pathname.length);
  if (url.pathname.startsWith(new URL("./data/dict/", scope).pathname) &&
      /^(?:(?:en_ext|ru_ext)\/|(?:forms_ext|phrases_ext|phrases_index_ext)[^/]*\.json$)/.test(dictRelative)) {
    event.respondWith(cacheFirst(request, EXT_CACHE).catch(() => Response.error()));
    return;
  }
  if (url.pathname.startsWith(dataPrefix)) {
    event.respondWith(cacheFirst(request, DATA_CACHE, url.href === scoped("./data/library.json")));
    return;
  }
  if (shellURLs.has(url.href)) event.respondWith(cacheFirst(request, SHELL_CACHE));
});





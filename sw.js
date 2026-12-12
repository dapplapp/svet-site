/* Свет — service worker: офлайн-оболочка, но не хранилище чужих данных.

   Правила, которые здесь важны:
   - ответы API и `/uploads/` не кэшируются никогда: право на медиа проверяет
     сервер на каждом запросе, а кэш пережил бы отзыв согласия;
   - офлайн показывает только сохранённую оболочку, без чужих анкет и кадров;
   - на локальном стенде сервис молчит целиком, чтобы живой прогон читал сервер.

   Версия меняется вручную вместе с оболочкой. При активации старые кэши
   удаляются, поэтому новая версия не оставляет сохранённые медиа на телефоне.
*/

const VERSION = "svet-2026-11-25-1";
const SHELL = "svet-shell-" + VERSION;
const OFFLINE = "svet-offline-" + VERSION;

/* Список оболочки короткий нарочно: он обязан совпадать с тем, что страницы
   просят сами (`preload` шрифтов и теги `link`/`script`). Держать здесь все
   четырнадцать шрифтов — второй адрес правды о загрузке; остальное догреется
   кэшем по мере чтения. Сверяет свидетель TestOfflineShell. */
const ASSETS = [
  "css/luxe.css",
  "css/app.css",
  "css/landing.css",
  "js/app.js",
  "js/net.js",
  "js/theme.js",
  "js/stream.js",
  "js/stories.js",
  "js/rewind.js",
  "js/compose.js",
  "js/search.js",
  "js/inbox.js",
  "js/profile.js",
  "js/settings.js",
  "js/qr-block.js",
  "js/vendor/qrcode.js",
  "js/models.js",
  "js/login.js",
  "js/landing.js",
  "fonts/fonts.css",
  "fonts/prata-400-cyrillic.woff2",
  "fonts/manrope-400-cyrillic.woff2",
  "img/favicon.svg",
  "img/icon-192.png",
  "img/icon-512.png"
];

const PAGES = [
  "stream.html", "compose.html", "search.html", "inbox.html",
  "profile.html", "settings.html", "login.html", "rules.html",
  "agents.html", "dm.html", "rewind.html", "index.html", "404.html",
  "models.html"
];

function isLocal(url) {
  return url.hostname === "localhost" || url.hostname === "127.0.0.1" ||
    /^:?\d+$/.test(url.port) || url.port.length > 0;
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    // На стенде ничего не кэшируем: проверка должна читать сервер, а не память.
    if (isLocal(new URL(self.location.href))) return;
    const cache = await caches.open(SHELL);
    await Promise.all(ASSETS.concat(PAGES).map((path) =>
      cache.add(new Request(path, { cache: "reload" })).catch(() => null)));
    const offline = await caches.open(OFFLINE);
    await offline.add(new Request("stream.html", { cache: "reload" })).catch(() => null);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL, OFFLINE]);
    const names = await caches.keys();
    await Promise.all(names.filter((name) => !keep.has(name)).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;
  // Локальный стенд: пусть сеть отвечает сама, кэш здесь только мешает проверке.
  if (isLocal(url)) return;
  // API и загрузка кадров с cookie: не трогать и не сохранять.
  if (url.pathname.indexOf("/api/") === 0) return;
  // Медиа проверяет сервер на каждом запросе: кэш пережил бы отзыв согласия.
  if (url.pathname.indexOf("/uploads/") === 0) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        const cache = await caches.open(SHELL);
        cache.put(request, fresh.clone()).catch(() => null);
        return fresh;
      } catch (error) {
        const saved = await caches.match(request);
        if (saved) return saved;
        const fallback = await caches.match("stream.html");
        return fallback || Response.error();
      }
    })());
    return;
  }

  // Статика: из кэша, если есть; иначе — с сервера и в кэш.
  event.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const saved = await cache.match(request);
    if (saved) return saved;
    try {
      const answer = await fetch(request);
      if (answer && answer.ok) cache.put(request, answer.clone()).catch(() => null);
      return answer;
    } catch (error) {
      return Response.error();
    }
  })());
});

self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try { payload = event.data.json() || {}; } catch (e) { payload = {}; }
  }
  const title = payload.title || "Свет";
  const body = payload.body || "Новое событие в «Тебе».";
  const url = payload.url || "inbox.html";
  const tag = payload.tag || "sv-event";
  const opts = {
    body: body,
    tag: tag,
    data: { url: url },
    icon: "img/icon-192.png",
    badge: "img/icon-192.png"
  };
  event.waitUntil(self.registration.showNotification(title, opts));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const raw = (event.notification && event.notification.data && event.notification.data.url) || "inbox.html";
  let target = "inbox.html";
  try {
    target = new URL(raw, self.registration.scope).href;
  } catch (e) {
    target = new URL("inbox.html", self.registration.scope).href;
  }
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of clients) {
      try {
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(target);
          return;
        }
      } catch (e) {}
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});

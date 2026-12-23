/* =============================================================================
   حكايتنا — service worker
   الهدف: التطبيق يشتغل أوفلاين بالكامل بعد أول تحميل.

   التحديثات: النسخة الجديدة بتاخد السيطرة فورًا (skipWaiting + clients.claim)
   وبتمسح الكاش القديم، والصفحة بتعمل reload مرة واحدة لوحدها لما ده يحصل —
   فمش محتاج تقفل التطبيق وتفتحه عشان تشوف التحديث.

   ملاحظة: الـ service worker بيشتغل بس على https أو localhost.
   لو فتحت الملفات من file:// أو من عنوان http على الشبكة المحلية،
   اللعبة هتشتغل عادي بس من غير أوفلاين.
   ========================================================================== */

const VERSION = "v4";
const CACHE = "hekayetna-" + VERSION;
const BASE = new URL("./", self.location).href;

const ASSETS = [
  "",
  "index.html",
  "styles.css",
  "app.js",
  "content.js",
  "manifest.json",
  "fonts/cairo-arabic.woff2",
  "fonts/cairo-latin.woff2",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png",
  "icons/favicon-64.png",
].map((p) => new URL(p, BASE).href);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // مفيش أي طلبات خارجية أصلًا

  // صفحات: جرّب الشبكة الأول، ولو مفيش نت ارجع للنسخة المحفوظة
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(new URL("index.html", BASE).href, copy));
          return res;
        })
        .catch(() => caches.match(new URL("index.html", BASE).href))
    );
    return;
  }

  // ملفات: الكاش الأول، وبعدين الشبكة
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(new URL("index.html", BASE).href));
    })
  );
});

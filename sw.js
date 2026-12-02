/* Service worker: lưu sẵn giao diện để mở app nhanh, mở được cả khi mạng chập chờn.
   Ưu tiên bản mới trên mạng (cập nhật tự đến), mất mạng thì dùng bản đã lưu. Không lưu gì của dịch/giọng đọc. */
const CACHE = "pd-web-v10";
const SHELL = ["./", "index.html", "style.css", "app.js", "viet_style.js", "auth.js", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return; // dịch, giọng đọc: luôn qua mạng
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match("index.html")))
  );
});

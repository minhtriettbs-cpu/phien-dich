/* Service worker: lưu sẵn giao diện để mở app nhanh, mở được cả khi mạng chập chờn.
   Ưu tiên bản mới trên mạng (cập nhật tự đến), mất mạng thì dùng bản đã lưu. Không lưu gì của dịch/giọng đọc. */
const CACHE = "pd-web-v17";
const SHELL = ["./", "index.html", "style.css", "app.js", "full.js", "b2.js", "gia_su.js", "viet_style.js", "auth.js", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    // chỉ xoá bộ nhớ cũ của app này: app "Bé Học Vui" (thư mục be-hoc) dùng chung trang web
    .then(keys => Promise.all(keys.filter(k => k.startsWith("pd-web-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return; // dịch, giọng đọc: luôn qua mạng
  if (new URL(req.url).pathname.includes("/be-hoc/")) return; // app Bé Học Vui có bộ lưu riêng
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match("index.html")))
  );
});

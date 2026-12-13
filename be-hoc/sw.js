/* Lưu sẵn app ngay lần mở đầu; giọng đọc do trang lưu dần -> sau đó bé học được cả khi không có mạng.
   - Giọng đọc (audio/*.mp3): tên file là mã của câu, không bao giờ đổi -> lấy từ bộ nhớ trước.
   - Giao diện, bài học, bảng giọng: lấy bản mới trên mạng trước (để cập nhật tự đến), mất mạng thì dùng bản đã lưu.
   Chỉ xoá bộ nhớ CỦA APP NÀY (tên bắt đầu "be-hoc-"): app Phiên Dịch dùng chung trang web. */
const CACHE = "be-hoc-v3";
const AUDIO = "be-hoc-audio";  // giữ qua các bản cập nhật, chỉ thêm câu mới
const SHELL = ["./", "index.html", "noi_dung.js", "sach.js", "audio/am_thanh.js", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    await (await caches.open(CACHE)).addAll(SHELL.map(f => new Request(f, { cache: "no-cache" })));
    // giọng đọc KHÔNG lưu ở đây: trang tự lưu từng câu (index.html: luuAmThanh) -> cài nhanh, iPad không bỏ dở
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys())
      if (k.startsWith("be-hoc-") && k !== CACHE && k !== AUDIO) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  const url = new URL(req.url);
  if (url.pathname.includes("/audio/") && url.pathname.endsWith(".mp3")) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(res => {
      if (res.ok) { const c = res.clone(); caches.open(AUDIO).then(x => x.put(req, c)); }
      return res;
    })));
    return;
  }
  // "no-cache": luôn hỏi máy chủ có bản mới không (không dùng bản cũ trình duyệt giữ) -> sửa bài là iPad có ngay
  e.respondWith(
    fetch(url.href, { cache: "no-cache", credentials: "same-origin" }).then(res => {
      if (res.ok) { const c = res.clone(); caches.open(CACHE).then(x => x.put(req, c)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match("index.html")))
  );
});

/* Phiên Dịch AI – bản web cho điện thoại (iPhone + Android).
   Bấm 🎙 → điện thoại nhận giọng nói (Web Speech API) → dịch (Google, dự phòng MyMemory) → đọc to
   (giọng có sẵn của máy hoặc giọng Google). Xưng hô kiểu Việt chuyển từ bản máy tính (viet_style.js). */
"use strict";
(() => {
  const VERSION = "1.6.0";
  const $ = s => document.querySelector(s);
  const VS = window.VietStyle;

  // ------------------------------------------------------------------ ngôn ngữ (giống bản máy tính)
  const LANGS = [
    ["vi", "Tiếng Việt", "vi", "vi-VN"], ["en", "Tiếng Anh", "en", "en-US"],
    ["zh", "Tiếng Trung (giản thể)", "zh-CN", "zh-CN"], ["zh-TW", "Tiếng Trung (phồn thể/Đài)", "zh-TW", "zh-TW"],
    ["ja", "Tiếng Nhật", "ja", "ja-JP"], ["ko", "Tiếng Hàn", "ko", "ko-KR"], ["th", "Tiếng Thái", "th", "th-TH"],
    ["km", "Tiếng Khmer", "km", "km-KH"], ["lo", "Tiếng Lào", "lo", "lo-LA"], ["id", "Tiếng Indonesia", "id", "id-ID"],
    ["ms", "Tiếng Mã Lai", "ms", "ms-MY"], ["fil", "Tiếng Philippines", "tl", "fil-PH"], ["hi", "Tiếng Hindi", "hi", "hi-IN"],
    ["fr", "Tiếng Pháp", "fr", "fr-FR"], ["de", "Tiếng Đức", "de", "de-DE"], ["es", "Tiếng Tây Ban Nha", "es", "es-ES"],
    ["it", "Tiếng Ý", "it", "it-IT"], ["pt", "Tiếng Bồ Đào Nha", "pt", "pt-BR"], ["ru", "Tiếng Nga", "ru", "ru-RU"],
    ["uk", "Tiếng Ukraina", "uk", "uk-UA"], ["pl", "Tiếng Ba Lan", "pl", "pl-PL"], ["nl", "Tiếng Hà Lan", "nl", "nl-NL"],
    ["tr", "Tiếng Thổ Nhĩ Kỳ", "tr", "tr-TR"], ["ar", "Tiếng Ả Rập", "ar", "ar-SA"],
  ].map(([code, name, g, sr]) => ({ code, name, g, sr }));
  const LANG = c => LANGS.find(l => l.code === c) || LANGS[1];
  const short = c => LANG(c).name.replace(/^Tiếng /, "").replace(/ \(.*\)$/, "");

  // ------------------------------------------------------------------ lưu trữ trong máy (localStorage)
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* chế độ riêng tư */ } },
  };
  const DEF = { me: "vi", other: "en", style: VS.DEFAULT_STYLE, speak: true, voice: "auto", rate: 1, silence: 2, font: 1,
                typeDir: "me", listen: "auto", callReadMine: true };
  const S = Object.assign({}, DEF, store.get("pd_settings", {}));
  let HIST = store.get("pd_hist", []);
  const saveS = () => store.set("pd_settings", S);
  const saveH = () => { HIST = HIST.slice(-80); store.set("pd_hist", HIST); };

  const ua = navigator.userAgent;
  const IOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const INAPP = /FBAN|FBAV|Instagram|Zalo|Line\/|MicroMessenger|TikTok/i.test(ua);
  const STANDALONE = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (S.mig !== 2) { // bản 1.4.2: bỏ cài đặt cũ gây lỗi (micro bàn phím cần Đọc chính tả; danh sách giọng "câm" ghi nhầm)
    if (S.listen === "keyboard") S.listen = "auto";
    try { localStorage.removeItem("pd_badv"); } catch (e) { /* */ }
    S.mig = 2; saveS();
  }

  // ------------------------------------------------------------------ thông báo ngắn
  let toastT;
  function toast(msg, ms = 3500) {
    let t = $(".toast");
    if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); }
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms);
  }

  // ------------------------------------------------------------------ DỊCH
  const ENDPOINTS = [ // cổng nào báo lỗi/giới hạn thì dùng cổng kế tiếp (như bản máy tính)
    { url: "https://translate.googleapis.com/translate_a/t", client: "dict-chrome-ex" },
    { url: "https://clients5.google.com/translate_a/t", client: "dict-chrome-ex" },
    { url: "https://translate.googleapis.com/translate_a/single", client: "gtx", gtx: true },
  ];
  let gStart = 0;
  async function fetchJSON(url, ms = 8000) {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), ms);
    try {
      const r = await fetch(url, { signal: c.signal, referrerPolicy: "no-referrer" });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  }
  async function google(text, sl, tl) {
    let last;
    for (let k = 0; k < ENDPOINTS.length; k++) {
      const i = (gStart + k) % ENDPOINTS.length, e = ENDPOINTS[i];
      const q = new URLSearchParams({ client: e.client, sl, tl, q: text });
      if (e.gtx) q.append("dt", "t");
      try {
        const j = await fetchJSON(`${e.url}?${q}`);
        let out;
        if (e.gtx) out = (j[0] || []).map(s => (s && s[0]) || "").join("");
        else { let it = j; while (Array.isArray(it) && it.length) it = it[0]; out = it == null ? "" : String(it); }
        out = out.trim();
        if (out) { gStart = i; return out; }
      } catch (err) { last = err; }
    }
    throw last || new Error("Google không trả lời");
  }
  async function myMemory(text, sl, tl) {
    const j = await fetchJSON("https://api.mymemory.translated.net/get?" +
      new URLSearchParams({ q: text.slice(0, 480), langpair: `${sl}|${tl}` }));
    if (String(j.responseStatus) !== "200") throw new Error(j.responseDetails || "MyMemory lỗi");
    return (j.responseData.translatedText || "").trim();
  }
  function split(text, max) { // cắt đoạn dài theo câu để mỗi lần gửi không quá 'max' ký tự
    const parts = [];
    let cur = "";
    for (const s of text.match(/[^.!?。！？\n]+[.!?。！？]*\s*|\n+/g) || [text]) {
      if ((cur + s).length > max && cur) { parts.push(cur.trim()); cur = ""; }
      if (s.length > max) { for (let i = 0; i < s.length; i += max) parts.push(s.slice(i, i + max)); continue; }
      cur += s;
    }
    if (cur.trim()) parts.push(cur.trim());
    return parts.length ? parts : [text];
  }
  async function translate(text, src, tgt) {
    if (src === tgt) return text;
    if (navigator.onLine === false) throw new Error("Máy đang mất mạng – cần Internet để dịch.");
    const sl = LANG(src).g, tl = LANG(tgt).g, out = [];
    for (const p of split(text, 900)) {
      try { out.push(await google(p, sl, tl)); } catch (e) { out.push(await myMemory(p, sl, tl)); }
    }
    return out.join(" ").trim();
  }

  // ------------------------------------------------------------------ ĐỌC TO
  const player = $("#player");
  let voices = [];
  const loadVoices = () => { try { voices = speechSynthesis.getVoices() || []; } catch (e) { voices = []; } };
  if ("speechSynthesis" in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
  // Giọng bị "câm" (gọi đọc mà không phát ra tiếng, vd "Google US English" online của Chrome trên Windows) -> nhớ để bỏ qua
  let badVoices = new Set();
  try { badVoices = new Set(JSON.parse(localStorage.getItem("pd_badv") || "[]")); } catch (e) { /* */ }
  function markBad(v) {
    if (!v) return;
    badVoices.add(v.name);
    // giọng online lỗi thì các giọng online cùng hãng (vd mọi giọng "Google …" của Chrome) cũng lỗi -> bỏ luôn cả nhóm
    const brand = v.name.split(" ")[0];
    if (!v.localService) voices.forEach(x => { if (!x.localService && x.name.split(" ")[0] === brand) badVoices.add(x.name); });
    try { localStorage.setItem("pd_badv", JSON.stringify([...badVoices])); } catch (e) { /* */ }
  }
  function pickVoice(code) {
    const l = LANG(code), want = l.sr.toLowerCase(), base = want.split("-")[0];
    const norm = v => (v.lang || "").toLowerCase().replace("_", "-");
    const all = voices.filter(v => norm(v).split("-")[0] === base && !badVoices.has(v.name));
    // iPhone/iPad/Mac có sẵn các giọng "vui" (Albert, Fred, Bubbles, Trinoids…) nghe như nghẹt mũi/robot -> không dùng
    const good = all.filter(v => !isOddVoice(v));
    const list = good.length ? good : all;
    // ưu tiên: giọng tự nhiên/chất lượng cao > giọng mặc định của máy > giọng quen thuộc > nằm sẵn trong máy > đúng vùng
    // (giọng online của Chrome hay bị treo không ra tiếng; giọng "Natural" online của Edge thì tốt)
    const score = v => (/natural|neural|premium|enhanced|siri/i.test(v.name + " " + (v.voiceURI || "")) ? 8 : 0) +
      (v.default ? 3 : 0) + (NICE_VOICES.test(v.name) ? 2 : 0) + (v.localService ? 2 : 0) + (norm(v) === want ? 1 : 0);
    return list.slice().sort((a, b) => score(b) - score(a))[0] || null;
  }
  const NICE_VOICES = /^(samantha|alex|daniel|karen|moira|tessa|aaron|nicky|serena|arthur|martha|catherine|gordon|rishi|linh)\b/i;
  function isOddVoice(v) {
    return /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley|hysterical|deranged|pipe organ)\b/i
      .test(v.name) || /speech\.synthesis\.voice|eloquence/i.test(v.voiceURI || "");
  }
  // iPhone/iPad: sau khi bật micro, Safari để loa ở chế độ "gọi điện" (tiếng nhỏ, đục) -> trả về chế độ phát nhạc
  function audioMode(type) {
    try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { /* máy cũ không hỗ trợ */ }
  }
  audioMode("playback");
  let speakId = 0, audioBusy = false;
  function stopSpeak() {
    speakId++; audioBusy = false;
    try { speechSynthesis.cancel(); } catch (e) { /* không hỗ trợ */ }
    try { player.pause(); } catch (e) { /* */ }
  }
  function isSpeaking() {
    try { if (window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending)) return true; } catch (e) { /* */ }
    return audioBusy;
  }
  function speak(text, code, force) {
    if ((!S.speak && !force) || !text) return;
    if (CALL.on && !force) { // chế độ cuộc gọi: đọc lần lượt từng bản dịch, không cắt ngang nhau
      if (code === S.me && !S.callReadMine) return; // chỉ hiện chữ bản dịch sang tiếng của tôi
      CALL.queue.push([text, code]);
      return pumpSpeech();
    }
    speakNow(text, code);
  }
  function speakNow(text, code) {
    stopSpeak();
    const id = speakId, v = "speechSynthesis" in window ? pickVoice(code) : null;
    // iPhone/iPad: KHÔNG phát qua thẻ <audio> – lỗi WebKit 321436: sau khi <audio> phát, nhận giọng nói của Safari
    // "chết lặng" (không ra chữ, không báo lỗi) tới khi tắt hẳn Safari. Chỉ dùng giọng có sẵn của máy.
    if (IOS) {
      if ("speechSynthesis" in window) deviceSpeak(split(text, 220), v, code, id, text);
      return;
    }
    const useGoogle = S.voice === "google" || (S.voice === "auto" && !v) || !("speechSynthesis" in window);
    if (useGoogle) googleSpeak(text, v, code, id);
    else deviceSpeak(split(text, 220), v, code, id, text);
  }
  function googleSpeak(text, v, code, id) {
    const chunks = split(text, 180);
    audioBusy = true;
    (async () => {
      try {
        for (const c of chunks) {
          if (id !== speakId) return;
          player.src = "https://translate.google.com/translate_tts?" +
            new URLSearchParams({ ie: "UTF-8", client: "tw-ob", tl: LANG(code).g, q: c });
          player.playbackRate = S.rate;
          try {
            await player.play();
            await new Promise(res => { player.onended = res; player.onerror = res; player.onpause = res; });
          } catch (e) {
            if (v && id === speakId) return deviceSpeak(split(text, 220), v, code, id, null); // Google chặn -> giọng máy
            toast("Không phát được giọng đọc – kiểm tra âm lượng / chế độ im lặng.");
            return;
          }
        }
      } finally { if (id === speakId) audioBusy = false; }
    })();
  }
  let liveU = []; // giữ tham chiếu (Chrome hay "quên" câu đang đọc -> không báo xong, không đọc tiếp)
  function deviceSpeak(chunks, v, code, id, text) {
    let started = false;
    liveU = chunks.map(c => {
      const u = new SpeechSynthesisUtterance(c);
      u.lang = (v && v.lang) || LANG(code).sr;
      if (v) u.voice = v;
      u.rate = S.rate;
      u.onstart = () => { started = true; };
      return u;
    });
    liveU.forEach(u => { if (id === speakId) speechSynthesis.speak(u); });
    // Chống "đọc câm": sau 3 giây chưa phát được tiếng -> bỏ giọng đó, đọc lại bằng giọng khác hoặc giọng Google online
    if (text === null) return; // lần dự phòng cuối: không thử lại nữa
    setTimeout(() => {
      if (started || id !== speakId) return;
      mlog(`giọng đọc "${v ? v.name : LANG(code).sr}" không phát ra tiếng -> đổi giọng`);
      try { speechSynthesis.cancel(); } catch (e) { /* */ }
      if (v && !IOS) markBad(v); // iPhone/iPad: giọng trong máy chỉ chậm chứ không hỏng -> không ghi nhớ
      const v2 = IOS ? null : pickVoice(code);
      if (v2 && v2 !== v) return deviceSpeak(chunks, v2, code, id, text);
      if (!IOS) return googleSpeak(text, null, code, id);
      if (v) deviceSpeak(chunks, null, code, id, null); // iPhone/iPad: để máy tự chọn giọng
    }, 3000);
  }
  function silentWav() { // 0,05 giây im lặng (WAV 8 kHz, 8 bit) để "mở khoá" trình phát
    const n = 400, b = new ArrayBuffer(44 + n), d = new DataView(b);
    const w = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
    w(0, "RIFF"); d.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); d.setUint32(16, 16, true); d.setUint16(20, 1, true);
    d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true);
    d.setUint16(34, 8, true); w(36, "data"); d.setUint32(40, n, true);
    for (let i = 0; i < n; i++) d.setUint8(44 + i, 128);
    return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
  }
  // iPhone chỉ cho phát âm thanh sau 1 lần chạm: "mở khoá" loa ngay lần chạm đầu tiên
  let unlocked = false;
  function unlockAudio() {
    if (unlocked) return;
    unlocked = true;
    try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } catch (e) { /* */ }
    if (IOS) return; // iPhone/iPad: không dùng <audio> (xem speak())
    try {
      player.src = silentWav();
      const p = player.play();
      if (p && p.then) p.then(() => player.pause()).catch(() => {});
    } catch (e) { /* */ }
  }

  // ------------------------------------------------------------------ NHẬN GIỌNG NÓI
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  // rec: lần nghe đang chạy; recInfo: {r, side, code, attempt…} để kết thúc đúng 1 lần kể cả khi Safari không báo 'end'
  let rec = null, recSide = null, recText = "", recErr = "", silT = null, liveEl = null, recInfo = null, recTimers = [];
  let zombie = null;        // iPhone/iPad: phiên cũ đang tự kết thúc ở nền (không cắt ngang – cắt ngang dễ làm hỏng micro)
  let iosFails = 0;         // số lần liên tiếp micro của Safari không ra chữ -> chuyển sang micro bàn phím
  let kbArmed = false, kbT = null; // chế độ micro của bàn phím: tự dịch khi chữ ngừng thay đổi
  const MICLOG = [];        // nhật ký micro (Cài đặt → 🩺) để chụp gửi khi báo lỗi
  function mlog(m) { MICLOG.push(new Date().toTimeString().slice(0, 8) + "  " + m); if (MICLOG.length > 80) MICLOG.shift(); }
  const clearRecTimers = () => { recTimers.forEach(clearTimeout); recTimers = []; clearTimeout(silT); };
  // iPhone/iPad mặc định dùng micro của bàn phím (nhận giọng của Apple – luôn chạy); micro trực tiếp của Safari hay lỗi
  // Cách nghe: "record" = app tự ghi âm, nhận chữ qua Google (chạy mọi máy, không cần "Đọc chính tả" của Apple);
  // "direct" = nhận giọng của trình duyệt (Chrome Android rất tốt; Safari iPhone/iPad hay lỗi); "keyboard" = micro bàn phím.
  const CAN_RECORD = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia &&
                        (window.AudioContext || window.webkitAudioContext));
  function listenMode() {
    const m = S.listen || "auto";
    if (m === "keyboard") return "keyboard";
    if (m === "record") return CAN_RECORD ? "record" : "keyboard";
    if (m === "direct") return SR && !(IOS && iosFails >= 1) ? "direct" : CAN_RECORD ? "record" : "keyboard";
    // tự động: iPhone/iPad -> ghi âm; máy khác -> trình duyệt nghe trực tiếp, lỗi thì ghi âm
    if (IOS || !SR || directFails >= 1) return CAN_RECORD ? "record" : "keyboard";
    return "direct";
  }
  let directFails = 0;
  const useKeyboard = () => listenMode() === "keyboard";
  let kbSide = null;
  let logsSent = 0;
  async function sendMicLog(reason) { // gửi nhật ký micro về Firebase của chủ app để tìm lỗi (tối đa 6 lần/lần mở app)
    try {
      if (logsSent >= 6 || !window.PDAuth || !PDAuth.session) return false;
      logsSent++;
      const tok = await PDAuth.idToken();
      const head = `[${reason}] v${VERSION} · ${IOS ? "iPhone/iPad" : "khác"} · ${STANDALONE ? "app màn hình chính" : "trình duyệt"} · ` +
                   `cách nghe: ${S.listen} · lỗi liên tiếp: ${iosFails}`;
      const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PDAuth.projectId}/databases/(default)/documents/miclogs`, {
        method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" },
        body: JSON.stringify({ fields: {
          uid: { stringValue: PDAuth.session.uid }, at: { timestampValue: new Date().toISOString() },
          v: { stringValue: VERSION }, ua: { stringValue: ua.slice(0, 300) },
          log: { stringValue: (head + "\n" + MICLOG.join("\n")).slice(0, 15000) } } }) });
      return r.ok;
    } catch (e) { return false; }
  }
  const detach = r => { r.onresult = r.onerror = r.onend = r.onstart = r.onaudiostart = r.onspeechstart = null; };

  function srError(code, lang) {
    if (code === "not-allowed" || code === "service-not-allowed") {
      return IOS
        ? "iPhone chưa cho phép nghe: vào Cài đặt → Safari → Micro → Cho phép, và bật Cài đặt → Siri → Đọc chính tả " +
          "(Dictation). Nếu vẫn lỗi khi mở từ màn hình chính, hãy mở bằng Safari – hoặc chạm ô chữ rồi bấm micro của bàn phím."
        : "Chưa cho phép micro: bấm biểu tượng ổ khoá cạnh địa chỉ trang → Quyền → Micro → Cho phép, rồi thử lại.";
    }
    return ({
      "no-speech": "Không nghe thấy tiếng nói – bấm lại và nói gần micro hơn.",
      "network": "Nhận giọng nói cần Internet – kiểm tra mạng.",
      "audio-capture": "Không mở được micro (đang có cuộc gọi hoặc ứng dụng khác dùng micro?).",
      "language-not-supported": `Điện thoại chưa hỗ trợ nghe ${LANG(lang).name} – hãy gõ chữ, hoặc dùng micro của bàn phím.`,
      "start-timeout": "Micro chưa mở được – đợi 1 giây rồi bấm lại nút (iPhone/iPad cần chút thời gian sau khi vừa đọc xong).",
      "hang": "Micro của Safari bị treo – bấm lại. Nếu vẫn lỗi: ⚙ Cài đặt → Cách nghe → Micro của bàn phím.",
    })[code] || (code ? `Lỗi nhận giọng nói (${code}) – thử lại.` : "Không nghe thấy gì – bấm lại và nói.");
  }
  function addFinal(arr, t) { // Chrome Android đôi khi trả lặp câu đã có -> gộp lại
    const last = arr[arr.length - 1], a = t.toLowerCase();
    if (last && a.startsWith(last.toLowerCase())) arr[arr.length - 1] = t;
    else if (!(last && last.toLowerCase().startsWith(a))) arr.push(t);
  }
  function armSilence(first) {
    clearTimeout(silT);
    if (IOS) return; // iPhone/iPad: để Safari tự kết thúc câu – cắt ngang phiên nghe dễ làm hỏng micro ở lần sau
    if (!first && !(S.silence > 0)) return;
    silT = setTimeout(stopRec, first ? 10000 : S.silence * 1000);
  }
  function stopRec() { // bấm lại nút / quá 60 giây: dừng nghe -> dịch. Không bao giờ để nút treo.
    const info = recInfo;
    if (!info) return;
    info.userStopped = true;
    if (info.retrying) return finishRec(info);
    if (IOS) {
      if (recText.trim()) { // đã có chữ: dịch ngay, phiên của Safari tự kết thúc ở nền
        mlog("bấm dịch – dùng chữ đã nghe, để phiên tự kết thúc");
        zombie = info;
        info.r.onresult = info.r.onerror = info.r.onstart = info.r.onaudiostart = info.r.onspeechstart = null;
        return finishRec(info, true);
      }
      mlog("bấm dừng khi chưa có chữ – chờ phiên tự kết thúc");
      recTimers.push(setTimeout(() => {
        if (recInfo !== info) return;
        mlog("phiên không tự kết thúc – ép dừng");
        try { info.r.abort(); } catch (e) { /* */ }
        recTimers.push(setTimeout(() => finishRec(info), 800));
      }, 4000));
      return;
    }
    try { info.r.stop(); } catch (e) { /* */ }
    recTimers.push(setTimeout(() => { if (recInfo === info) { try { info.r.abort(); } catch (e) { /* */ } } }, 1500));
    recTimers.push(setTimeout(() => finishRec(info), 3000));
  }
  function finishRec(info, keepAlive) { // chạy đúng 1 lần cho mỗi lần bấm micro
    if (!info || recInfo !== info) return;
    clearRecTimers();
    if (!keepAlive) detach(info.r);
    const text = recText.trim(), err = recErr;
    rec = null; recSide = null; recInfo = null;
    if (liveEl) { liveEl.remove(); liveEl = null; }
    setMicState();
    mlog(`kết thúc: "${text.slice(0, 40)}"${err ? " lỗi " + err : ""}`);
    if (IOS) {
      if (text) iosFails = 0;
      else if (!info.userStopped && !(err === "no-speech" && !info.heard)) {
        // lỗi micro trực tiếp của Safari (kể cả lỗi quyền hay gặp khi mở app từ màn hình chính) -> chuyển micro bàn phím
        iosFails++;
        sendMicLog("lỗi micro " + (err || "không ra chữ"));
        toast("Micro trực tiếp của Safari không chạy trên máy này – bấm lại nút 🎙: app sẽ tự ghi âm rồi nhận chữ qua Google.", 8000);
        return;
      }
    } else if (!text && err && !["no-speech", "aborted"].includes(err)) {
      directFails++; // trình duyệt nghe trực tiếp lỗi -> lần sau tự chuyển sang ghi âm
      if (CAN_RECORD) { toast("Trình duyệt không nghe được – bấm lại nút 🎙: app sẽ tự ghi âm rồi nhận chữ qua Google.", 7000); return; }
    }
    const letters = text.replace(/[\s.,!?;:'"“”‘’()\-–…]/g, "");
    // chữ Latin/Việt cần ít nhất 2 chữ cái; chữ Trung/Nhật/Hàn/Thái… 1 chữ cũng có nghĩa
    const enough = letters.length >= 2 || /[^\u0000-ɏḀ-ỿ]/.test(letters);
    if (text && enough) handle(info.side, text);
    else if (text) toast(`Chỉ nghe được “${text}” – bấm lại rồi nói trọn câu.`, 4000);
    else toast(srError(err || "no-speech", info.code), err ? 9000 : 3500);
  }
  function setMicState() {
    for (const [id, side] of [["#micMe", "me"], ["#micOther", "other"]]) {
      const b = $(id), on = (rec && recSide === side) || (recA && recA.side === side), kb = kbArmed && kbSide === side;
      b.classList.toggle("rec", !!on);
      b.classList.toggle("kb", !!kb);
      b.querySelector(".lbl").textContent = on ? "ĐANG NGHE… BẤM ĐỂ DỊCH" : kb ? "⌨️ NÓI VÀO BÀN PHÍM"
        : side === "me" ? "TÔI NÓI" : "NGƯỜI KIA NÓI";
    }
  }
  // ------------------------------------------------------------------ GHI ÂM + NHẬN CHỮ QUA GOOGLE (mọi máy)
  const SVC = "https://script.google.com/macros/s/AKfycbzar3wz3MzsxjiLplcQjwiGeL1PQqd0JChIU_bUqX8hCky1cQEQFOVBOQGi6cFeD_tx/exec";
  let recA = null; // phiên ghi âm đang chạy
  const liveText = t => { if (liveEl) liveEl.querySelector(".trans").textContent = t; };
  function startRecord(side) {
    const code = side === "me" ? S.me : S.other;
    stopSpeak();
    const st = { side, code, chunks: [], len: 0, voiced: false, voiceMs: 0, lastVoice: 0, noise: [], t0: 0, done: false };
    recA = st;
    liveEl = addLive(side, code);
    liveText("Đang mở micro…");
    setMicState();
    try { // tạo + bật bộ xử lý âm thanh ngay trong lúc chạm (iPhone bắt buộc)
      const AC = window.AudioContext || window.webkitAudioContext;
      st.ctx = new AC();
      if (st.ctx.resume) st.ctx.resume();
    } catch (e) { return failRecord(st, "Máy không mở được bộ xử lý âm thanh."); }
    mlog(`ghi âm – ${LANG(code).sr}`);
    audioMode("play-and-record");
    navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true,
                                                   autoGainControl: true } })
      .then(stream => {
        st.stream = stream;
        if (recA !== st || st.done) return releaseRecord(st);
        const src = st.ctx.createMediaStreamSource(stream);
        const proc = st.ctx.createScriptProcessor(4096, 1, 1);
        st.sr = st.ctx.sampleRate; st.src = src; st.proc = proc; st.t0 = performance.now();
        proc.onaudioprocess = ev => {
          const out = ev.outputBuffer.getChannelData(0); out.fill(0); // không phát ngược ra loa
          if (st.done) return;
          const d = ev.inputBuffer.getChannelData(0);
          st.chunks.push(new Float32Array(d)); st.len += d.length;
          vadStep(st, d, d.length / st.sr * 1000);
        };
        src.connect(proc); proc.connect(st.ctx.destination);
        liveText("🔴 Đang nghe… cứ nói, ngừng là tự dịch");
        st.timers = [
          setTimeout(() => { if (!st.voiced) finishRecord(st, "no-speech"); }, 8000), // 8 giây không nói gì
          setTimeout(() => finishRecord(st), 25000)];                               // tối đa 25 giây/câu
      })
      .catch(e => {
        mlog("getUserMedia lỗi: " + (e && e.name));
        failRecord(st, e && e.name === "NotAllowedError"
          ? (IOS ? "Chưa cho phép micro: Cài đặt → Safari → Micro → Cho phép (hoặc bấm “Cho phép” khi máy hỏi), rồi thử lại."
                 : "Chưa cho phép micro: bấm biểu tượng ổ khoá cạnh địa chỉ trang → Micro → Cho phép, rồi thử lại.")
          : "Không mở được micro (đang có cuộc gọi hoặc app khác dùng micro?).");
      });
  }
  function vadStep(st, d, ms) { // nhận biết lúc bắt đầu / ngừng nói theo độ lớn âm thanh
    let s = 0;
    for (let i = 0; i < d.length; i++) s += d[i] * d[i];
    const rms = Math.sqrt(s / d.length), now = performance.now();
    if (now - st.t0 < 500) { st.noise.push(rms); return; }
    const floor = st.noise.length ? st.noise.reduce((a, b) => a + b, 0) / st.noise.length : 0.005;
    const thr = Math.max(0.012, floor * 3);
    if (rms > thr) { st.voiceMs += ms; st.lastVoice = now; if (st.voiceMs > 150) st.voiced = true; }
    if (liveEl && st.voiced) liveText("🔴 Đang nghe… " + "▮".repeat(Math.min(12, Math.round(rms / thr * 3))));
    const pause = Math.max(0.9, Math.min(2.5, (S.silence || 2) * 0.5)) * 1000; // mặc định 1 giây im lặng là dịch
    if (st.voiced && now - st.lastVoice > pause) finishRecord(st);
  }
  function releaseRecord(st) { // tắt micro thật sự (hết chấm cam trên iPhone)
    (st.timers || []).forEach(clearTimeout);
    try { st.proc && (st.proc.onaudioprocess = null, st.proc.disconnect()); } catch (e) { /* */ }
    try { st.src && st.src.disconnect(); } catch (e) { /* */ }
    try { st.stream && st.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* */ }
    try { st.ctx && st.ctx.close(); } catch (e) { /* */ }
    audioMode("playback"); // trả loa về chế độ phát bình thường -> giọng đọc rõ, to
  }
  function failRecord(st, msg) {
    st.done = true; releaseRecord(st);
    if (recA === st) recA = null;
    if (liveEl) { liveEl.remove(); liveEl = null; }
    setMicState();
    toast(msg, 9000);
  }
  async function finishRecord(st, reason) {
    if (st.done) return;
    st.done = true;
    releaseRecord(st);
    if (recA === st) recA = null;
    setMicState();
    mlog(`hết ghi âm: ${Math.round(st.len / (st.sr || 48000) * 10) / 10}s, có tiếng=${st.voiced}${reason ? ", " + reason : ""}`);
    if (!st.voiced) {
      if (liveEl) { liveEl.remove(); liveEl = null; }
      return toast("Không nghe thấy tiếng nói – bấm lại và nói gần micro hơn.", 4000);
    }
    const live = liveEl; liveEl = null;
    if (live) live.querySelector(".trans").textContent = "⏳ Đang nhận chữ…";
    try {
      const text = await sttServer(toPcm16(st), LANG(st.code).sr);
      if (live) live.remove();
      mlog("nhận chữ: " + text.slice(0, 50));
      if (text) handle(st.side, text);
      else toast("Không nghe rõ – bấm lại và nói chậm, rõ hơn.", 4000);
    } catch (e) {
      if (live) live.remove();
      mlog("nhận chữ lỗi: " + e.message);
      toast(e.message === "unauthorized" ? "Tài khoản chưa được duyệt hoặc đã hết phiên – đăng nhập lại."
        : /Failed to fetch|NetworkError|Load failed/i.test(e.message) ? "Không có mạng – nhận giọng nói cần Internet."
          : "Lỗi nhận giọng nói (" + e.message + ") – thử lại.", 6000);
    }
  }
  function toPcm16(st) { // ghép, đổi về 16 kHz, 16 bit
    const all = new Float32Array(st.len);
    let o = 0;
    for (const c of st.chunks) { all.set(c, o); o += c.length; }
    const ratio = st.sr / 16000, n = Math.floor(all.length / ratio), out = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * ratio), b = Math.min(all.length, Math.floor((i + 1) * ratio));
      let s = 0;
      for (let j = a; j < b; j++) s += all[j];
      const v = s / Math.max(1, b - a);
      out[i] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
    }
    return new Uint8Array(out.buffer);
  }
  function b64(bytes) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function sttServer(pcm, lang) {
    if (!window.PDAuth || !PDAuth.session) throw new Error("unauthorized");
    const token = await PDAuth.idToken();
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 30000);
    try {
      const r = await fetch(SVC, { method: "POST", signal: c.signal,
        body: JSON.stringify({ action: "stt", lang, token, audio: b64(pcm) }) }); // text/plain: không cần hỏi CORS trước
      const j = await r.json();
      if (j.error) throw new Error(j.error);
      return (j.text || "").trim();
    } finally { clearTimeout(t); }
  }

  // ------------------------------------------------------------------ CHẾ ĐỘ CUỘC GỌI (rảnh tay)
  // Bật loa ngoài cuộc gọi, đặt máy chạy app cạnh điện thoại: app nghe liên tục, tự cắt từng câu khi người nói ngừng,
  // tự nhận ra câu đó là tiếng của ai (gửi nhận chữ cùng lúc 2 ngôn ngữ, chọn kết quả chắc nhất), dịch và đọc to để người
  // bên kia nghe qua micro cuộc gọi. Lúc app đang đọc thì bỏ qua tiếng thu được (không tự dịch lại tiếng của chính mình).
  const CALL = { on: false, st: null, queue: [], chain: Promise.resolve(), quietUntil: 0, pending: 0, wake: null, pumpT: 0,
                 shown: "" };
  const CALL_PAUSE = 700;    // ngừng nói 0,7 giây là cắt câu, gửi dịch ngay
  const CALL_MAXSEG = 12000; // câu dài quá 12 giây thì cắt bớt để dịch kịp
  function pumpSpeech() {
    clearTimeout(CALL.pumpT);
    if (!CALL.queue.length) return;
    if (isSpeaking()) { CALL.pumpT = setTimeout(pumpSpeech, 150); return; }
    const [t, c] = CALL.queue.shift();
    speakNow(t, c);
    CALL.pumpT = setTimeout(pumpSpeech, 300);
  }
  async function startCall() {
    if (CALL.on) return;
    if (!CAN_RECORD) return toast("Máy/trình duyệt này không ghi âm được – hãy dùng Chrome hoặc Safari bản mới.", 7000);
    unlockAudio(); stopSpeak();
    if (recA) failRecord(recA, "Đã chuyển sang chế độ cuộc gọi.");
    if (recInfo) stopRec();
    if (kbArmed) endKeyboard(false);
    const st = { pre: [], preLen: 0, seg: null, floor: 0.006, voiceMs: 0, lastVoice: 0, sr: 48000 };
    CALL.on = true; CALL.st = st; CALL.queue = []; CALL.pending = 0; CALL.quietUntil = 0;
    document.body.classList.add("calling");
    callStatus("Đang mở micro…", true);
    try { // tạo bộ xử lý âm thanh ngay trong lúc chạm (iPhone bắt buộc)
      const AC = window.AudioContext || window.webkitAudioContext;
      st.ctx = new AC();
      if (st.ctx.resume) st.ctx.resume();
    } catch (e) { stopCall(); return toast("Máy không mở được bộ xử lý âm thanh.", 6000); }
    audioMode("play-and-record");
    warmServer();
    try {
      st.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true,
                                                                      noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      stopCall();
      return toast(e && e.name === "NotAllowedError"
        ? (IOS ? "Chưa cho phép micro: Cài đặt → Safari → Micro → Cho phép, rồi thử lại."
               : "Chưa cho phép micro: bấm biểu tượng ổ khoá cạnh địa chỉ trang → Micro → Cho phép, rồi thử lại.")
        : "Không mở được micro – máy đang gọi điện trên chính máy này? Hãy chạy app trên một máy khác đặt cạnh điện thoại.", 10000);
    }
    if (CALL.st !== st) return releaseRecord(st);
    st.sr = st.ctx.sampleRate;
    st.src = st.ctx.createMediaStreamSource(st.stream);
    st.proc = st.ctx.createScriptProcessor(2048, 1, 1);
    st.proc.onaudioprocess = ev => {
      ev.outputBuffer.getChannelData(0).fill(0); // không phát ngược ra loa
      callStep(st, ev.inputBuffer.getChannelData(0));
    };
    st.src.connect(st.proc); st.proc.connect(st.ctx.destination);
    lockScreen(true);
    mlog("bắt đầu chế độ cuộc gọi");
    callStatus("", true);
  }
  function stopCall() {
    const st = CALL.st;
    CALL.on = false; CALL.st = null; CALL.queue = [];
    clearTimeout(CALL.pumpT);
    if (st) releaseRecord(st);
    lockScreen(false);
    document.body.classList.remove("calling");
    if (st) mlog("dừng chế độ cuộc gọi");
  }
  function callStep(st, d) { // mỗi ~40 ms âm thanh: nhận biết bắt đầu / ngừng nói, cắt câu
    if (!CALL.on || CALL.st !== st) return;
    const now = performance.now(), ms = d.length / st.sr * 1000;
    let s = 0;
    for (let i = 0; i < d.length; i++) s += d[i] * d[i];
    const rms = Math.sqrt(s / d.length), thr = Math.max(0.012, st.floor * 3);
    if (isSpeaking()) CALL.quietUntil = now + 350;
    if (now < CALL.quietUntil) { // app đang đọc bản dịch: không thu (tránh tự dịch lại tiếng loa)
      if (st.seg) { const g = st.seg; st.seg = null; sendSeg(st, g, true); }
      st.pre = []; st.preLen = 0; st.voiceMs = 0;
      callMeter(0);
      return callStatus();
    }
    const chunk = new Float32Array(d);
    callMeter(rms / thr);
    if (!st.seg) {
      st.pre.push(chunk); st.preLen += chunk.length; // giữ 0,4 giây ngay trước lúc nói để không mất âm đầu
      while (st.pre.length > 1 && st.preLen - st.pre[0].length > st.sr * 0.4) st.preLen -= st.pre.shift().length;
      if (rms > thr) {
        st.voiceMs += ms;
        if (st.voiceMs >= 120) {
          st.seg = { chunks: st.pre, len: st.preLen, voiced: st.voiceMs, t0: now };
          st.pre = []; st.preLen = 0; st.lastVoice = now;
        }
      } else { st.voiceMs = 0; st.floor = st.floor * 0.95 + rms * 0.05; } // tiếng ồn nền thay đổi -> tự chỉnh ngưỡng
      return callStatus();
    }
    const g = st.seg;
    g.chunks.push(chunk); g.len += chunk.length;
    if (rms > thr) { st.lastVoice = now; g.voiced += ms; }
    if (now - st.lastVoice > CALL_PAUSE || now - g.t0 > CALL_MAXSEG) {
      st.seg = null; st.voiceMs = 0;
      sendSeg(st, g, now - st.lastVoice > CALL_PAUSE);
    }
    callStatus();
  }
  function sendSeg(st, g, trimTail) {
    if (g.voiced < 250) return; // tiếng động ngắn (ho, gõ bàn…) -> bỏ
    const all = new Float32Array(g.len);
    let o = 0;
    for (const c of g.chunks) { all.set(c, o); o += c.length; }
    const keep = trimTail ? Math.max(1, g.len - Math.floor(st.sr * (CALL_PAUSE - 250) / 1000)) : g.len; // bỏ đoạn im cuối
    const pcm = toPcm16({ chunks: [all.subarray(0, keep)], len: keep, sr: st.sr });
    const codes = [S.me, S.other];
    $("#empty").hidden = true;
    const ph = document.createElement("div");
    ph.className = "msg live";
    ph.innerHTML = `<div class="trans dots">⏳ Đang nhận chữ</div>`;
    chat.appendChild(ph); scrollEnd();
    CALL.pending++;
    const t0 = performance.now();
    const p = sttMulti(pcm, codes.map(c => LANG(c).sr)).then(r => pickResult(r, codes), e => ({ error: e }));
    // nhận chữ chạy song song; dịch + đọc theo đúng thứ tự người nói
    CALL.chain = CALL.chain.then(() => p).then(async r => {
      ph.remove();
      if (!r) return;
      if (r.error) {
        const m = r.error.message || "";
        mlog("cuộc gọi – nhận chữ lỗi: " + m);
        if (m === "unauthorized") { stopCall(); toast("Tài khoản chưa được duyệt hoặc đã hết phiên – đăng nhập lại.", 7000); }
        else toast(/Failed to fetch|NetworkError|Load failed|abort/i.test(m) ? "Mạng chậm – bỏ qua 1 câu." : "Lỗi nhận giọng nói (" + m + ").", 3000);
        return;
      }
      mlog(`cuộc gọi – ${r.code}: "${r.text.slice(0, 40)}" (${Math.round(performance.now() - t0)} ms)`);
      await handle(r.code === S.me ? "me" : "other", r.text, r.code, r.code === S.me ? S.other : S.me);
    }).catch(() => {}).finally(() => { CALL.pending--; callStatus(); });
  }
  // chữ đặc trưng của từng ngôn ngữ: giúp chọn đúng khi 2 kết quả nhận chữ cùng "chắc chắn"
  const SCRIPT = { vi: /[ăâđêôơưạảãáàặẳẵắằậẩẫấầẹẻẽéèệểễếềịỉĩíìọỏõóòộổỗốồợởỡớờụủũúùựửữứừỵỷỹýỳ]/i,
    zh: /[一-鿿]/, "zh-TW": /[一-鿿]/, ja: /[぀-ヿ一-鿿]/, ko: /[가-힯]/,
    th: /[฀-๿]/, km: /[ក-៿]/, lo: /[຀-໿]/, hi: /[ऀ-ॿ]/, ru: /[Ѐ-ӿ]/,
    uk: /[Ѐ-ӿ]/, ar: /[؀-ۿ]/ };
  function pickResult(res, codes) {
    const cand = (res || []).map((r, i) => ({ code: codes[i], text: String(r.text || "").trim(), conf: +r.conf || 0 }))
      .filter(c => c.code && c.text);
    if (!cand.length) return null;
    const score = c => {
      let s = c.conf;
      const re = SCRIPT[c.code];
      if (re) s += re.test(c.text) ? 0.35 : (c.text.split(/\s+/).length > 2 ? -0.35 : 0);
      return s;
    };
    return cand.sort((a, b) => score(b) - score(a))[0];
  }
  async function sttMulti(pcm, langs) {
    if (!window.PDAuth || !PDAuth.session) throw new Error("unauthorized");
    const token = await PDAuth.idToken();
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 20000);
    try {
      const r = await fetch(SVC, { method: "POST", signal: c.signal,
        body: JSON.stringify({ action: "stt", langs, token, audio: b64(pcm) }) });
      const j = await r.json();
      if (j.error) throw new Error(j.error);
      return j.results || [{ text: j.text || "", conf: 0 }]; // máy chủ cũ: chỉ 1 ngôn ngữ
    } finally { clearTimeout(t); }
  }
  let warmAt = 0;
  async function warmServer() { // "đánh thức" máy chủ nhận chữ trước để câu đầu tiên dịch nhanh hơn
    if (Date.now() - warmAt < 5 * 60000 || !window.PDAuth || !PDAuth.session) return;
    warmAt = Date.now();
    try { const token = await PDAuth.idToken(); fetch(SVC, { method: "POST", body: JSON.stringify({ action: "ping", token }) }).catch(() => {}); }
    catch (e) { /* */ }
  }
  function callMeter(x) {
    const m = $("#callMeter");
    if (m) m.style.width = Math.min(100, Math.round(x * 35)) + "%";
  }
  function callStatus(msg, force) {
    const t = msg || (!CALL.st || !CALL.st.stream ? "Đang mở micro…"
      : isSpeaking() ? "🔊 Đang đọc bản dịch…"
        : CALL.st.seg ? "🔴 Đang nghe câu nói…" : CALL.pending ? "⏳ Đang dịch…" : "🎧 Đang nghe – cứ nói, ngừng là dịch");
    if (t === CALL.shown && !force) return;
    CALL.shown = t;
    const el = $("#callStatus");
    if (el) el.textContent = t;
  }
  async function lockScreen(on) { // giữ màn hình sáng trong lúc phiên dịch cuộc gọi
    try {
      if (on && "wakeLock" in navigator && !CALL.wake) {
        CALL.wake = await navigator.wakeLock.request("screen");
        CALL.wake.addEventListener("release", () => { CALL.wake = null; });
      } else if (!on && CALL.wake) { const w = CALL.wake; CALL.wake = null; await w.release(); }
    } catch (e) { /* máy không hỗ trợ */ }
  }

  function listen(side) {
    unlockAudio();
    if (recA) { const st = recA; if (st.side === side || st.voiced) return finishRecord(st); failRecord(st, "Đã huỷ."); }
    if (recInfo) { stopRec(); return; } // đang nghe -> bấm lần nữa là dịch ngay (không bao giờ treo nút)
    if (kbArmed && kbSide === side) return endKeyboard(true); // bấm lại cùng nút: dịch chữ đã có / huỷ
    const mode = listenMode();
    if (mode === "keyboard") return keyboardMode(side);
    if (mode === "record") return startRecord(side);
    stopSpeak(); // không để loa đọc lọt vào micro
    if (zombie) { // phiên trước chưa tự kết thúc (hiếm) -> buộc dừng để mở phiên mới
      mlog("phiên trước chưa kết thúc – buộc dừng");
      const z = zombie; zombie = null; detach(z.r);
      try { z.r.abort(); } catch (e) { /* */ }
    }
    recText = ""; recErr = "";
    startSession(side, 0);
  }
  function primeSpeech() { // cách tránh lỗi WebKit đã kiểm chứng: dùng giọng đọc của máy ngay trước khi mở micro
    try { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } catch (e) { /* */ }
  }
  function startSession(side, attempt) {
    const code = side === "me" ? S.me : S.other;
    const r = new SR();
    // iPhone/iPad: nghe từng câu (máy tự biết lúc nói xong); chế độ nghe liên tục của Safari hay treo / cắt chữ
    r.lang = LANG(code).sr; r.interimResults = true; r.continuous = !IOS; r.maxAlternatives = 1;
    const info = { r, side, code, attempt, started: false, heard: false, got: false };
    rec = r; recSide = side; recInfo = info;
    if (!liveEl) liveEl = addLive(side, code);
    r.onstart = () => { info.started = true; mlog("start"); };
    r.onaudiostart = () => { info.started = true; mlog("audiostart"); };
    r.onspeechstart = () => {
      info.heard = true; mlog("speechstart");
      // có tiếng nói mà 6 giây vẫn không ra chữ -> phiên của Safari đã "chết" (lỗi WebKit) -> thử lại
      if (IOS) recTimers.push(setTimeout(() => { if (recInfo === info && !info.got) dead(info, "hang"); }, 6000));
    };
    r.onresult = e => {
      info.started = info.got = true;
      const finals = []; let interim = "";
      for (let i = 0; i < e.results.length; i++) {
        const t = (e.results[i][0] && e.results[i][0].transcript || "").trim();
        if (!t) continue;
        if (e.results[i].isFinal) addFinal(finals, t); else interim += (interim ? " " : "") + t;
      }
      // mỗi đoạn "final" là 1 lần ngắt hơi; máy nhận giọng thường không có dấu câu -> thêm dấu phẩy để dịch không dính câu
      recText = finals.concat(interim ? [interim] : [])
        .map((s, i, a) => (i < a.length - 1 && !/[.,!?;:。！？、，]$/.test(s) ? s + "," : s))
        .join(" ").replace(/\s+/g, " ").trim();
      if (liveEl) liveEl.querySelector(".trans").textContent = recText || "…";
      mlog("result: " + recText.slice(0, 50));
      armSilence(false);
      if (!recText) armSilence(true);
    };
    r.onerror = e => { mlog("error: " + e.error); if (e.error !== "aborted") recErr = e.error; };
    r.onend = () => { mlog("end"); sessionEnded(info); };
    if (IOS) primeSpeech();
    try { r.start(); mlog(`start() lần ${attempt + 1} – ${r.lang}${IOS ? " (iOS)" : ""}${STANDALONE ? " app" : " trình duyệt"}`); }
    catch (e) { mlog("start() lỗi: " + e.message); recErr = "start-timeout"; return sessionEnded(info, true); }
    if (liveEl) liveEl.querySelector(".trans").textContent = attempt ? "Đang mở lại micro…" : "…";
    setMicState();
    armSilence(true);
    // micro không mở được trong 3 giây -> phiên hỏng -> thử lại (iOS) hoặc báo bấm lại; nút không bao giờ treo
    recTimers.push(setTimeout(() => { if (recInfo === info && !info.started) dead(info, "start-timeout"); }, 3000));
    recTimers.push(setTimeout(() => { if (recInfo === info && !info.got) dead(info, recErr || "no-speech"); }, 12000));
    recTimers.push(setTimeout(stopRec, 60000)); // nghe tối đa 60 giây mỗi lần
  }
  function canRetry(info) {
    return IOS && !recText.trim() && !info.userStopped && info.attempt < 2 &&
      !["not-allowed", "service-not-allowed", "language-not-supported", "network"].includes(recErr) &&
      !(recErr === "no-speech" && !info.heard);
  }
  function retry(info) { // Safari hay hỏng phiên nghe -> tự mở lại với độ trễ tăng dần (300 ms, 1 s)
    const delay = [300, 1000, 2000][info.attempt] || 2000;
    mlog(`phiên hỏng (${recErr || "không ra chữ"}) – tự thử lại sau ${delay} ms`);
    info.retrying = true;
    if (liveEl) liveEl.querySelector(".trans").textContent = "Đang mở lại micro…";
    recErr = "";
    recTimers.push(setTimeout(() => { if (recInfo === info) startSession(info.side, info.attempt + 1); }, delay));
  }
  function sessionEnded(info, startFailed) {
    if (zombie && zombie.r === info.r) { zombie = null; mlog("phiên cũ đã tự kết thúc"); return; }
    if (recInfo !== info) return;
    clearRecTimers();
    detach(info.r);
    if (canRetry(info)) return retry(info); // kể cả khi start() lỗi ngay (startFailed)
    finishRec(info);
  }
  function dead(info, reason) { // phiên không còn phản hồi -> ép dừng, thử lại nếu được
    if (recInfo !== info) return;
    mlog("phiên không phản hồi: " + reason);
    recErr = reason;
    clearRecTimers();
    detach(info.r);
    try { info.r.abort(); } catch (e) { /* */ }
    if (canRetry(info)) return retry(info);
    finishRec(info);
  }
  function keyboardMode(side) { // micro của bàn phím iPhone/iPad: nhận giọng nói của Apple, luôn chạy được
    const code = side === "me" ? S.me : S.other;
    stopSpeak();
    S.typeDir = side; saveS(); refreshLabels();
    const t = $("#txt");
    t.value = "";
    t.placeholder = `🎤 Bấm micro trên bàn phím rồi nói ${LANG(code).name.replace(/^Tiếng/, "tiếng")}…`;
    t.focus(); // trong lúc chạm -> bàn phím mở ra
    kbArmed = true; kbSide = side;
    setMicState();
    mlog("chế độ micro bàn phím – " + LANG(code).name);
    if ((store.get("pd_kb_tip2", 0) || 0) < 3 || code !== "vi") {
      toast(`Bấm nút 🎤 của bàn phím (iPhone đời mới: góc dưới bên PHẢI, nằm dưới bàn phím) rồi nói ${LANG(code).name}. ` +
        `Ngừng nói 2 giây là app tự dịch và đọc to. Không thấy nút 🎤: Cài đặt → Cài đặt chung → Bàn phím → bật "Đọc chính tả" ` +
        `và dùng bàn phím của Apple (không dùng Laban Key/Gboard).` +
        (code !== "vi" ? ` Nếu bàn phím không nghe ra ${LANG(code).name}: bấm 🌐 trên bàn phím để đổi sang ${short(code)}.` : ""), 12000);
      if (code === "vi") store.set("pd_kb_tip2", (store.get("pd_kb_tip2", 0) || 0) + 1); // nhắc 3 lần đầu
    }
  }
  function endKeyboard(submit) { // kết thúc chế độ bàn phím: có chữ thì dịch, không thì huỷ
    const t = $("#txt");
    kbArmed = false; clearTimeout(kbT);
    const side = kbSide; kbSide = null;
    t.placeholder = "Gõ chữ (hoặc dùng micro của bàn phím)…";
    setMicState();
    const text = t.value.trim();
    t.value = ""; t.blur();
    if (submit && text) handle(side || S.typeDir, text);
  }
  function noSRHelp() {
    if (INAPP) return "Trình duyệt trong Zalo/Facebook không nghe được giọng nói. Bấm ⋯ → Mở bằng trình duyệt (Safari/Chrome).";
    return "Trình duyệt này không hỗ trợ nhận giọng nói – hãy dùng Chrome (Android) hoặc Safari (iPhone). " +
           "Tạm thời: chạm ô chữ rồi bấm micro trên bàn phím để đọc.";
  }

  // ------------------------------------------------------------------ hội thoại
  const pron = new VS.PronounContext();
  const chat = $("#chat");
  const scrollEnd = () => { chat.scrollTop = chat.scrollHeight; };
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }
  function addLive(side, code) {
    $("#empty").hidden = true;
    const d = document.createElement("div");
    d.className = `msg ${side} live`;
    d.innerHTML = `<div class="orig">🎙 Đang nghe ${esc(LANG(code).name)}…</div><div class="trans dots"></div>`;
    chat.appendChild(d); scrollEnd();
    return d;
  }
  function render(item, el) {
    el = el || document.createElement("div");
    el.className = `msg ${item.side === "me" ? "me" : "other"}`;
    const who = item.side === "me" ? "Tôi" : "Người kia";
    let body = `<div class="orig">${esc(who)} (${esc(short(item.src))}): ${esc(item.text)}</div>`;
    if (item.err) body += `<div class="err">⚠ ${esc(item.err)}</div><div class="acts"><button data-a="retry">↻ Dịch lại</button></div>`;
    else if (!item.trans) body += `<div class="trans dots">Đang dịch</div>`;
    else body += `<div class="trans" lang="${esc(LANG(item.tgt).g)}">${esc(item.trans)}</div><div class="acts">` +
      `<button data-a="say" aria-label="Đọc lại">🔊</button><button data-a="big" aria-label="Phóng to">🔍</button>` +
      `<button data-a="copy" aria-label="Chép">📋</button></div>`;
    el.innerHTML = body;
    el.onclick = ev => {
      const a = ev.target.closest("button") && ev.target.closest("button").dataset.a;
      if (a === "say") { unlockAudio(); speak(item.trans, item.tgt, true); }
      if (a === "big") showBig(item);
      if (a === "copy") copy(item.trans);
      if (a === "retry") { el.remove(); handle(item.side, item.text, item.src, item.tgt); }
    };
    return el;
  }
  async function handle(side, text, src, tgt) {
    src = src || (side === "me" ? S.me : S.other);
    tgt = tgt || (side === "me" ? S.other : S.me);
    $("#empty").hidden = true;
    const item = { side, src, tgt, text, trans: "", t: Date.now() };
    const el = render(item);
    chat.appendChild(el); scrollEnd();
    try {
      let tr = await translate(text, src, tgt);
      if (tgt === "vi" && src === "en") tr = pron.adjust(text, tr); // he/she theo người vừa nhắc
      if (src === "en") pron.remember(text);
      if (tgt === "vi" && side === "other") tr = VS.applyAddress(tr, S.style); // tôi–bạn -> anh–em…
      item.trans = tr;
      render(item, el); scrollEnd();
      HIST.push(item); saveH();
      speak(tr, tgt);
    } catch (e) {
      item.err = (e && e.name === "AbortError") ? "Mạng chậm, quá thời gian chờ." : (e && e.message) || "Không dịch được.";
      render(item, el); scrollEnd();
    }
    return item;
  }
  function copy(t) {
    const done = () => toast("Đã chép bản dịch.", 1500);
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, () => toast(t, 6000));
    else toast(t, 6000);
  }
  let bigItem = null;
  function showBig(item) {
    bigItem = item;
    $("#bigText").textContent = item.trans;
    $("#bigText").lang = LANG(item.tgt).g;
    $("#big").classList.remove("rot");
    $("#big").hidden = false;
  }

  // ------------------------------------------------------------------ giao diện
  function fillLangs() {
    for (const id of ["#selMe", "#selOther"]) {
      const sel = $(id);
      sel.innerHTML = LANGS.map(l => `<option value="${l.code}">${esc(l.name)}</option>`).join("");
    }
    $("#selMe").value = S.me; $("#selOther").value = S.other;
  }
  function refreshLabels() {
    $("#micMeLang").textContent = LANG(S.me).name;
    $("#micOtherLang").textContent = LANG(S.other).name;
    $("#btnDir").textContent = S.typeDir === "me" ? `${short(S.me)} → ${short(S.other)}` : `${short(S.other)} → ${short(S.me)}`;
    document.documentElement.style.setProperty("--fs", S.font);
    if ($("#callMeLang")) { $("#callMeLang").textContent = short(S.me); $("#callOtherLang").textContent = short(S.other); }
  }
  function openSettings() {
    $("#setStyle").innerHTML = Object.keys(VS.ADDRESS_STYLES).map(k => `<option>${esc(k)}</option>`).join("");
    $("#setStyle").value = S.style;
    $("#setSpeak").checked = S.speak;
    $("#setVoice").value = S.voice;
    $("#setRate").value = S.rate; $("#rateVal").textContent = `${Math.round(S.rate * 100)}%`;
    $("#setSil").value = S.silence;
    $("#silVal").textContent = S.silence > 0 ? `sau ${S.silence} giây im lặng` : "tắt – chỉ dịch khi bấm lại nút";
    $("#setFont").value = S.font; $("#fontVal").textContent = `${Math.round(S.font * 100)}%`;
    $("#installHelp").innerHTML = installHelp();
    $("#ver").textContent = VERSION;
    $("#setListen").value = S.listen || "auto";
    $("#setVoice").querySelector('option[value="google"]').disabled = IOS; // iPhone/iPad: chỉ giọng của máy (tránh lỗi Safari)
    $("#micLog").hidden = true;
    $("#settings").hidden = false;
  }
  function installHelp() {
    const v = "speechSynthesis" in window ? pickVoice(S.me) : null;
    const voiceNote = "speechSynthesis" in window
      ? `Giọng ${esc(LANG(S.me).name)} có sẵn trong máy: <b>${v ? esc(v.name) : IOS
        ? "chưa có – cài thêm: Cài đặt → Trợ năng → Nội dung được đọc → Giọng nói" : "chưa có (sẽ dùng giọng Google)"}</b>.<br>` : "";
    if (STANDALONE) return voiceNote + "✔ Đã cài trên màn hình chính.";
    if (IOS) return voiceNote + "<b>Cài lên iPhone:</b> mở trang này bằng <b>Safari</b> → bấm nút <b>Chia sẻ</b> (ô vuông có mũi tên " +
      "⬆) → <b>Thêm vào MH chính</b> → <b>Thêm</b>.";
    return voiceNote + "<b>Cài lên Android:</b> mở bằng <b>Chrome</b> → bấm <b>⋮</b> → <b>Thêm vào màn hình chính</b> / " +
      "<b>Cài đặt ứng dụng</b>.";
  }
  function banner() {
    const b = $("#banner");
    if (INAPP) {
      b.innerHTML = "Bạn đang mở trong Zalo/Facebook – trình duyệt này không nghe được giọng nói. Bấm <b>⋯</b> → " +
        "<b>Mở bằng trình duyệt</b> (Safari / Chrome).";
      b.hidden = false; return;
    }
    if (!SR) {
      b.innerHTML = esc(noSRHelp()); b.hidden = false; return;
    }
    if (!STANDALONE && !store.get("pd_hide_install", false)) {
      b.innerHTML = (IOS ? "📲 Cài như ứng dụng: bấm <b>Chia sẻ ⬆</b> → <b>Thêm vào MH chính</b>."
                         : "📲 Cài như ứng dụng: bấm <b>⋮</b> → <b>Thêm vào màn hình chính</b>.") +
        `<br><button class="pill" id="bnInstall" hidden>Cài đặt ngay</button><button class="pill" id="bnHide">Ẩn</button>`;
      b.hidden = false;
      $("#bnHide").onclick = () => { b.hidden = true; store.set("pd_hide_install", true); };
      if (deferredPrompt) showInstallBtn();
    }
  }
  let deferredPrompt = null;
  function showInstallBtn() {
    const btn = $("#bnInstall");
    if (!btn) return;
    btn.hidden = false;
    btn.onclick = async () => { deferredPrompt.prompt(); try { await deferredPrompt.userChoice; } catch (e) { /* */ } deferredPrompt = null; btn.hidden = true; };
  }
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredPrompt = e; showInstallBtn(); });

  function restoreHistory() {
    if (!HIST.length) return;
    $("#empty").hidden = true;
    for (const it of HIST.slice(-30)) chat.appendChild(render(it));
    scrollEnd(); requestAnimationFrame(scrollEnd); setTimeout(scrollEnd, 300);
  }

  function bind() {
    $("#micMe").onclick = () => listen("me");
    $("#micOther").onclick = () => listen("other");
    $("#selMe").onchange = e => { S.me = e.target.value; saveS(); refreshLabels(); };
    $("#selOther").onchange = e => { S.other = e.target.value; saveS(); refreshLabels(); };
    $("#btnSwap").onclick = () => { [S.me, S.other] = [S.other, S.me]; saveS(); fillLangs(); refreshLabels(); };
    $("#btnDir").onclick = () => { S.typeDir = S.typeDir === "me" ? "other" : "me"; saveS(); refreshLabels(); };
    const submitTyped = () => {
      if (kbArmed) return endKeyboard(true);
      const t = $("#txt").value.trim();
      if (!t) return;
      $("#txt").value = ""; $("#txt").blur();
      handle(S.typeDir, t);
    };
    $("#typeForm").onsubmit = e => { e.preventDefault(); unlockAudio(); submitTyped(); };
    // micro của bàn phím: chữ đọc vào ngừng thay đổi 2 giây -> tự dịch và đọc to
    $("#txt").addEventListener("input", () => {
      if (!kbArmed) return;
      clearTimeout(kbT);
      kbT = setTimeout(() => { if (kbArmed && $("#txt").value.trim()) endKeyboard(true); }, 2000);
    });
    // đóng bàn phím (bấm ra ngoài): có chữ thì dịch luôn, không có thì thôi
    $("#txt").addEventListener("blur", () => {
      if (!kbArmed) return;
      setTimeout(() => { if (kbArmed && document.activeElement !== $("#txt")) endKeyboard(true); }, 300);
    });
    $("#setListen").onchange = e => { S.listen = e.target.value; iosFails = 0; saveS(); };
    $("#btnMicLog").onclick = () => {
      const box = $("#micLog");
      box.hidden = !box.hidden;
      box.textContent = [`Máy: ${IOS ? "iPhone/iPad" : "khác"} · ${STANDALONE ? "mở từ màn hình chính" : "trong trình duyệt"} · ` +
        `nhận giọng: ${SR ? "có" : "không"} · lỗi liên tiếp: ${iosFails}`, ua.slice(0, 140), "", ...MICLOG].join("\n");
    };
    $("#btnSettings").onclick = openSettings;
    $("#setClose").onclick = () => { $("#settings").hidden = true; };
    $("#settings").onclick = e => { if (e.target.id === "settings") $("#settings").hidden = true; };
    $("#setStyle").onchange = e => { S.style = e.target.value; saveS(); };
    $("#setSpeak").onchange = e => { S.speak = e.target.checked; saveS(); };
    $("#setVoice").onchange = e => { S.voice = e.target.value; saveS(); };
    $("#setRate").oninput = e => { S.rate = +e.target.value; $("#rateVal").textContent = `${Math.round(S.rate * 100)}%`; saveS(); };
    $("#setSil").oninput = e => {
      S.silence = +e.target.value; saveS();
      $("#silVal").textContent = S.silence > 0 ? `sau ${S.silence} giây im lặng` : "tắt – chỉ dịch khi bấm lại nút";
    };
    $("#setFont").oninput = e => { S.font = +e.target.value; $("#fontVal").textContent = `${Math.round(S.font * 100)}%`; saveS(); refreshLabels(); };
    $("#btnTest").onclick = () => {
      unlockAudio();
      speak(S.me === "vi" ? "Xin chào, tôi là Phiên Dịch AI." : "Hello, I am your interpreter.", S.me, true);
    };
    $("#btnClear").onclick = () => {
      if (!confirm("Xoá toàn bộ hội thoại trong máy này?")) return;
      HIST = []; saveH(); pron.clear();
      chat.querySelectorAll(".msg").forEach(m => m.remove());
      $("#empty").hidden = false; $("#settings").hidden = true;
    };
    $("#bigClose").onclick = () => { $("#big").hidden = true; };
    $("#bigRotate").onclick = () => $("#big").classList.toggle("rot");
    $("#bigSpeak").onclick = () => { if (bigItem) { unlockAudio(); speak(bigItem.trans, bigItem.tgt, true); } };
    document.addEventListener("touchend", unlockAudio, { once: true, passive: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && recInfo) { const info = recInfo; try { info.r.abort(); } catch (e) { /* */ } setTimeout(() => finishRec(info), 800); }
      if (!document.hidden && CALL.on && CALL.st) { // quay lại app: bật lại bộ xử lý âm thanh + giữ màn hình sáng
        try { CALL.st.ctx.resume(); } catch (e) { /* */ }
        lockScreen(true);
      }
    });
    // chế độ cuộc gọi
    $("#btnCall").onclick = () => { if (CALL.on) stopCall(); else startCall(); };
    $("#callStop").onclick = stopCall;
    $("#callReadMine").checked = S.callReadMine;
    $("#callReadMine").onchange = e => { S.callReadMine = e.target.checked; saveS(); };
    $("#callMeLang").textContent = short(S.me);
    $("#callOtherLang").textContent = short(S.other);
  }

  // app chỉ chạy sau khi auth.js xác nhận: đã đăng nhập + đã xác nhận email + được chủ app duyệt
  window.PDBoot = () => { fillLangs(); refreshLabels(); bind(); restoreHistory(); banner(); if (CAN_RECORD) warmServer();
    if (window.PDFull) window.PDFull.boot(); };
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  // dùng cho kiểm thử
  window.PD = { handle, translate, speak, S, LANGS, pron, version: VERSION, sendMicLog,
    // dùng chung cho các phần Phụ đề video / Đọc văn bản (full.js)
    LANG, short, saveS, toast, esc, unlockAudio, stopSpeak, speakNow, isSpeaking, toPcm16, sttServer, sttMulti, warmServer,
    stopAll() { if (CALL.on) stopCall(); if (recA) failRecord(recA, "Đã dừng nghe."); if (recInfo) stopRec(); } };
})();

/* Phiên Dịch AI – bản web cho điện thoại (iPhone + Android).
   Bấm 🎙 → điện thoại nhận giọng nói (Web Speech API) → dịch (Google, dự phòng MyMemory) → đọc to
   (giọng có sẵn của máy hoặc giọng Google). Xưng hô kiểu Việt chuyển từ bản máy tính (viet_style.js). */
"use strict";
(() => {
  const VERSION = "1.0.0";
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
                typeDir: "me" };
  const S = Object.assign({}, DEF, store.get("pd_settings", {}));
  let HIST = store.get("pd_hist", []);
  const saveS = () => store.set("pd_settings", S);
  const saveH = () => { HIST = HIST.slice(-80); store.set("pd_hist", HIST); };

  const ua = navigator.userAgent;
  const IOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const INAPP = /FBAN|FBAV|Instagram|Zalo|Line\/|MicroMessenger|TikTok/i.test(ua);
  const STANDALONE = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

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
  function pickVoice(code) {
    const l = LANG(code), want = l.sr.toLowerCase(), base = want.split("-")[0];
    const norm = v => (v.lang || "").toLowerCase().replace("_", "-");
    const list = voices.filter(v => norm(v) === want).concat(voices.filter(v => norm(v).split("-")[0] === base));
    // ưu tiên giọng tự nhiên / chất lượng cao nếu máy có
    return list.find(v => /natural|neural|premium|enhanced|google/i.test(v.name)) || list[0] || null;
  }
  let speakId = 0;
  function stopSpeak() {
    speakId++;
    try { speechSynthesis.cancel(); } catch (e) { /* không hỗ trợ */ }
    try { player.pause(); } catch (e) { /* */ }
  }
  function speak(text, code, force) {
    if ((!S.speak && !force) || !text) return;
    stopSpeak();
    const id = speakId, v = "speechSynthesis" in window ? pickVoice(code) : null;
    const useGoogle = S.voice === "google" || (S.voice === "auto" && !v) || !("speechSynthesis" in window);
    const chunks = split(text, useGoogle ? 180 : 220);
    if (useGoogle) {
      (async () => {
        for (const c of chunks) {
          if (id !== speakId) return;
          player.src = "https://translate.google.com/translate_tts?" +
            new URLSearchParams({ ie: "UTF-8", client: "tw-ob", tl: LANG(code).g, q: c });
          player.playbackRate = S.rate;
          try {
            await player.play();
            await new Promise(res => { player.onended = res; player.onerror = res; player.onpause = res; });
          } catch (e) {
            if (v && id === speakId) return deviceSpeak(chunks, v, code, id); // Google chặn -> giọng máy
            toast("Không phát được giọng đọc – kiểm tra âm lượng / chế độ im lặng.");
            return;
          }
        }
      })();
    } else deviceSpeak(chunks, v, code, id);
  }
  function deviceSpeak(chunks, v, code, id) {
    for (const c of chunks) {
      const u = new SpeechSynthesisUtterance(c);
      u.lang = (v && v.lang) || LANG(code).sr;
      if (v) u.voice = v;
      u.rate = S.rate;
      if (id === speakId) speechSynthesis.speak(u);
    }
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
    try {
      player.src = silentWav();
      const p = player.play();
      if (p && p.then) p.then(() => player.pause()).catch(() => {});
    } catch (e) { /* */ }
  }

  // ------------------------------------------------------------------ NHẬN GIỌNG NÓI
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  // rec: lần nghe đang chạy; recInfo: {r, side, code} để kết thúc đúng 1 lần kể cả khi Safari không báo 'end'
  let rec = null, recSide = null, recText = "", recErr = "", silT = null, liveEl = null, recInfo = null, recTimers = [];
  const clearRecTimers = () => { recTimers.forEach(clearTimeout); recTimers = []; clearTimeout(silT); };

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
    })[code] || (code ? `Lỗi nhận giọng nói (${code}) – thử lại.` : "Không nghe thấy gì – bấm lại và nói.");
  }
  function addFinal(arr, t) { // Chrome Android đôi khi trả lặp câu đã có -> gộp lại
    const last = arr[arr.length - 1], a = t.toLowerCase();
    if (last && a.startsWith(last.toLowerCase())) arr[arr.length - 1] = t;
    else if (!(last && last.toLowerCase().startsWith(a))) arr.push(t);
  }
  function armSilence(first) {
    clearTimeout(silT);
    // iPhone/iPad trả kết quả theo từng đợt, chậm hơn Android -> chờ ít nhất 4 giây mới coi là đã ngừng nói
    const sil = IOS ? Math.max(S.silence || 0, 4) : S.silence;
    if (!first && !(sil > 0)) return;
    silT = setTimeout(stopRec, first ? 10000 : sil * 1000);
  }
  function stopRec() { // dừng nghe -> dịch; Safari đôi khi không báo kết thúc -> ép dừng rồi tự kết thúc
    const info = recInfo;
    if (!info) return;
    try { info.r.stop(); } catch (e) { /* */ }
    recTimers.push(setTimeout(() => { if (recInfo === info) { try { info.r.abort(); } catch (e) { /* */ } } }, 1500));
    recTimers.push(setTimeout(() => finishRec(info), 3000));
  }
  function finishRec(info) { // chạy đúng 1 lần cho mỗi lần nghe
    if (!info || recInfo !== info) return;
    clearRecTimers();
    const r = info.r;
    r.onresult = r.onerror = r.onend = r.onstart = r.onaudiostart = null;
    const text = recText.trim(), err = recErr;
    rec = null; recSide = null; recInfo = null;
    if (liveEl) { liveEl.remove(); liveEl = null; }
    setMicState();
    const letters = text.replace(/[\s.,!?;:'"“”‘’()\-–…]/g, "");
    // chữ Latin/Việt cần ít nhất 2 chữ cái; chữ Trung/Nhật/Hàn/Thái… 1 chữ cũng có nghĩa
    const enough = letters.length >= 2 || /[^\u0000-ɏḀ-ỿ]/.test(letters);
    if (text && enough) handle(info.side, text);
    else if (text) toast(`Chỉ nghe được “${text}” – bấm lại rồi nói trọn câu.`, 4000);
    else toast(srError(err || "no-speech", info.code), err ? 9000 : 3500);
  }
  function setMicState() {
    for (const [id, side] of [["#micMe", "me"], ["#micOther", "other"]]) {
      const b = $(id), on = rec && recSide === side;
      b.classList.toggle("rec", !!on);
      b.querySelector(".lbl").textContent = on ? "ĐANG NGHE… BẤM ĐỂ DỊCH" : side === "me" ? "TÔI NÓI" : "NGƯỜI KIA NÓI";
    }
  }
  function listen(side) {
    unlockAudio();
    if (rec) { stopRec(); return; } // đang nghe -> bấm lần nữa là dịch ngay (không bao giờ treo nút)
    if (!SR) { $("#txt").focus(); toast(noSRHelp(), 7000); return; }
    stopSpeak(); // không để loa đọc lọt vào micro
    const code = side === "me" ? S.me : S.other;
    const r = new SR();
    // iPhone/iPad: nghe từng câu (máy tự biết lúc nói xong); chế độ nghe liên tục của Safari hay treo / cắt chữ
    r.lang = LANG(code).sr; r.interimResults = true; r.continuous = !IOS; r.maxAlternatives = 1;
    const info = { r, side, code };
    rec = r; recSide = side; recText = ""; recErr = ""; recInfo = info;
    liveEl = addLive(side, code);
    let started = false;
    r.onstart = r.onaudiostart = () => { started = true; };
    r.onresult = e => {
      started = true;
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
      armSilence(false);
      if (!recText) armSilence(true);
    };
    r.onerror = e => { if (e.error !== "aborted") recErr = e.error; };
    r.onend = () => finishRec(info);
    try { r.start(); } catch (e) { recErr = "start-timeout"; finishRec(info); return; }
    setMicState();
    armSilence(true);
    // micro không mở được (hay gặp trên iPhone/iPad ngay sau khi vừa đọc) -> tự huỷ, báo bấm lại, nút không treo
    recTimers.push(setTimeout(() => {
      if (recInfo === info && !started) {
        recErr = "start-timeout";
        try { r.abort(); } catch (e) { /* */ }
        recTimers.push(setTimeout(() => finishRec(info), 800));
      }
    }, 3000));
    recTimers.push(setTimeout(stopRec, 60000)); // nghe tối đa 60 giây mỗi lần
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
    $("#settings").hidden = false;
  }
  function installHelp() {
    const v = "speechSynthesis" in window ? pickVoice(S.me) : null;
    const voiceNote = "speechSynthesis" in window
      ? `Giọng ${esc(LANG(S.me).name)} có sẵn trong máy: <b>${v ? esc(v.name) : "chưa có (sẽ dùng giọng Google)"}</b>.<br>` : "";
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
    $("#typeForm").onsubmit = e => {
      e.preventDefault(); unlockAudio();
      const t = $("#txt").value.trim();
      if (!t) return;
      $("#txt").value = ""; $("#txt").blur();
      handle(S.typeDir, t);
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
    });
  }

  // app chỉ chạy sau khi auth.js xác nhận: đã đăng nhập + đã xác nhận email + được chủ app duyệt
  window.PDBoot = () => { fillLangs(); refreshLabels(); bind(); restoreHistory(); banner(); };
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  // dùng cho kiểm thử
  window.PD = { handle, translate, speak, S, LANGS, pron, version: VERSION };
})();

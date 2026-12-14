/* Phiên Dịch AI – 🎓 Ôn B2 trên web (chuyển từ bản máy tính: app/tutor/mock_ui.py + coach.py).
   - Đề + bài ôn của khoá nằm trong b2/data.bin, b2/i/*.bin ĐÃ MÃ HOÁ (AES-GCM). Khoá giải mã chỉ được dịch vụ Apps Script
     của chủ app trả cho chủ app + email trong danh sách cho phép (học viên của khoá; chủ app quản lý ở bảng 👑) – để không
     phát tán tài liệu bản quyền của EduLife. Người khác xem mã trang cũng không đọc được đề.
   - Hai trang: 👩‍🏫 Gia sư (gia_su.js – ôn hằng ngày như bản máy tính) và 🏁 Thi thử.
   - 🏁 Thi thử 13 đề: Ngữ pháp & Từ vựng, Đọc, Nghe (file nghe thật của khoá), Nói (ghi âm, nhận chữ, chấm theo template),
     Viết (chấm theo tiêu chí khoá); đồng hồ đúng giờ thi, quy về thang 0–50 và CEFR theo điểm chuẩn khoá; 📕 Sổ lỗi sai.
   - Tiến độ lưu trong máy và đồng bộ theo tài khoản (học máy nào cũng tiếp tục được). */
"use strict";
(() => {
  const $ = s => document.querySelector(s);
  const SVC = "https://script.google.com/macros/s/AKfycbzar3wz3MzsxjiLplcQjwiGeL1PQqd0JChIU_bUqX8hCky1cQEQFOVBOQGi6cFeD_tx/exec";
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* */ } },
  };
  const MINUTES = { core: 25, reading: 35, listening: 40, speaking: 12, writing: 50 };
  const NAMES = { core: "Ngữ pháp & Từ vựng", reading: "Đọc", listening: "Nghe", speaking: "Nói", writing: "Viết" };
  const SHORT = { core: "NP&TV", reading: "Đọc", listening: "Nghe", speaking: "Nói", writing: "Viết" };
  const ALL_SECS = ["core", "reading", "listening", "speaking", "writing"];
  // điểm chuẩn (thang 0–50) để đạt A2 / B1 / B2 / C – theo slide khoá
  const CUT = { listening: [16, 24, 34, 42], reading: [16, 26, 38, 46], speaking: [16, 26, 41, 48], writing: [18, 26, 41, 48] };
  const LEVELS = ["A1", "A2", "B1", "B2", "C"];
  const cefr = (s, x) => { const [a2, b1, b2, c] = CUT[s]; return x >= c ? "C" : x >= b2 ? "B2" : x >= b1 ? "B1" : x >= a2 ? "A2" : "A1"; };
  const secsOf = t => t.sections || (t.core_only ? ["core"] : ALL_SECS);
  const tname = t => `Đề ${t.id}` + (secsOf(t).join() === ALL_SECS.join() ? "" : " (" + secsOf(t).map(x => SHORT[x]).join("+") + ")");
  function overall(lv) { // quy tắc khoá: B2 = 2 kỹ năng B2 + 2 kỹ năng B1, không kỹ năng nào dưới B1
    const v = ["listening", "reading", "speaking", "writing"].filter(s => lv[s]).map(s => LEVELS.indexOf(lv[s]));
    if (v.length < 4) return null;
    if (Math.min(...v) >= 2 && v.filter(x => x >= 3).length >= 2) return "B2";
    if (Math.min(...v) >= 1 && v.filter(x => x >= 2).length >= 2) return "B1";
    return "A2";
  }
  let PD, D = null, KEY = null, P = null, loading = null;
  const X = { test: 1, sec: null, deadline: 0, items: [], texts: {}, audio: null, plays: {}, timerT: 0, speak: null };
  const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const root = () => $("#b2Root");
  const main = () => $("#b2Main");
  const today = () => new Date().toISOString().slice(0, 10);

  // ------------------------------------------------------------------ máy chủ + mã hoá
  async function call(action, extra) {
    const token = await PDAuth.idToken();
    const r = await fetch(SVC, { method: "POST", body: JSON.stringify(Object.assign({ action, token }, extra || {})) });
    const j = await r.json();
    if (j.error) { const e = new Error(j.error); e.j = j; throw e; }
    return j;
  }
  const b64d = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const decrypt = buf => crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, KEY, buf.slice(12));
  async function fetchBin(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error("HTTP " + r.status);
    return new Uint8Array(await r.arrayBuffer());
  }
  async function getKey() {
    const uid = PDAuth.session.uid, cached = LS.get("pd_b2k");
    const check = call("b2key").then(j => { LS.set("pd_b2k", { uid, key: j.key }); return j.key; }, e => {
      if (/b2-denied|unauthorized/.test(e.message)) { LS.set("pd_b2k", null); if (D) lockOut(e); }
      throw e;
    });
    if (cached && cached.uid === uid) { check.catch(() => {}); return cached.key; } // mở ngay, kiểm tra lại ngầm
    return check;
  }
  async function load() {
    if (D) return;
    const k = await getKey();
    KEY = await crypto.subtle.importKey("raw", b64d(k), "AES-GCM", false, ["decrypt"]);
    D = JSON.parse(new TextDecoder().decode(await decrypt(await fetchBin("b2/data.bin"))));
    const uid = PDAuth.session.uid;
    P = Object.assign({ mock: {}, mistakes: [], t: 0 }, LS.get("pd_b2_" + uid, {}));
    sync();
  }
  const IMG = {};
  function img(name) { // "mock/t1_1.jpg" -> địa chỉ ảnh đã giải mã
    const id = name.replace(/\//g, "_").replace(/\.\w+$/, "");
    IMG[id] = IMG[id] || fetchBin(`b2/i/${id}.bin`).then(decrypt)
      .then(b => URL.createObjectURL(new Blob([b], { type: /\.png$/i.test(name) ? "image/png" : "image/jpeg" })));
    return IMG[id];
  }
  function fillImgs(el) { el.querySelectorAll("img[data-b2]").forEach(i => img(i.dataset.b2).then(u => { i.src = u; }, () => { i.alt = "(không tải được ảnh)"; })); }

  // ------------------------------------------------------------------ tiến độ (máy + tài khoản)
  let saveT = 0;
  function saveP() {
    P.t = Date.now();
    P.mistakes = P.mistakes.slice(-200);
    while (JSON.stringify(P).length > 280000 && P.mistakes.length > 20) P.mistakes = P.mistakes.slice(20); // máy chủ nhận tối đa ~300 KB
    LS.set("pd_b2_" + PDAuth.session.uid, P);
    clearTimeout(saveT);
    saveT = setTimeout(() => call("b2save", { data: JSON.stringify(P) }).catch(() => {}), 1500);
  }
  async function sync() {
    try {
      const j = await call("b2load");
      const r = j.data ? JSON.parse(j.data) : null;
      if (r && (r.t || 0) > (P.t || 0)) {
        P = Object.assign({ mock: {}, mistakes: [] }, r);
        LS.set("pd_b2_" + PDAuth.session.uid, P);
        if (!X.sec && $("#b2Main")) home();
        else if (window.PDTutor && $("#tuRoot")) PDTutor.refresh();
      } else if ((P.t || 0) > ((r && r.t) || 0)) call("b2save", { data: JSON.stringify(P) }).catch(() => {});
    } catch (e) { /* mất mạng: dùng bản trong máy */ }
  }

  // ------------------------------------------------------------------ mở thẻ Ôn B2
  async function open() {
    if (!window.PDAuth || !PDAuth.session) return;
    PD = window.PD;
    if (D) { if (!$("#b2Body")) shell(); return; }
    root().innerHTML = `<h2>🎓 Ôn thi Aptis B2</h2><p class="muted">⏳ Đang mở khoá đề của khoá…</p>`;
    try {
      loading = loading || load();
      await loading;
      shell();
    } catch (e) {
      loading = null;
      lockOut(e);
    }
  }
  function lockOut(e) {
    D = null; KEY = null; loading = null;
    const m = e && e.message || "";
    root().innerHTML = `<h2>🎓 Ôn thi Aptis B2</h2>` + (/b2-denied/.test(m)
      ? `<p>Phần Ôn B2 có đề, đáp án và file nghe <b>có bản quyền của khoá EduLife</b> nên chỉ mở cho học viên của khoá.</p>
         <p class="muted small">Tài khoản ${esc(PDAuth.session && PDAuth.session.email)} chưa nằm trong danh sách này.
         Các phần Phiên dịch, Phụ đề video, Đọc văn bản vẫn dùng bình thường.</p>`
      : /unauthorized/.test(m) ? `<p>Phiên đăng nhập đã hết hạn – đăng xuất rồi đăng nhập lại.</p>`
        : `<p>Không mở được phần Ôn B2 (${esc(m)}). Kiểm tra Internet rồi bấm lại thẻ 🎓 Ôn B2.</p>`);
  }
  // 2 trang: 👩‍🏫 Gia sư (ôn hằng ngày – gia_su.js) và 🏁 Thi thử 13 đề
  function shell() {
    root().innerHTML = `<div class="b2mode"><button data-mode="tutor">👩‍🏫 Gia sư – ôn mỗi ngày</button><button data-mode="mock">🏁 Thi thử 13 đề</button></div><div id="b2Body"></div>`;
    root().querySelectorAll("[data-mode]").forEach(b => { b.onclick = () => setMode(b.dataset.mode); });
    setMode(window.PDTutor ? LS.get("pd_b2_mode", "tutor") : "mock", true);
  }
  function setMode(m, first) {
    if (!first && !busy("chuyển trang")) return false;
    if (window.PDTutor) PDTutor.stop();
    if (!window.PDTutor) m = "mock";
    LS.set("pd_b2_mode", m);
    root().querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
    clearInterval(X.timerT);
    if (m === "tutor") PDTutor.render($("#b2Body"));
    else mockShell();
    return true;
  }
  function goMock(id, sec) { // từ nhiệm vụ "THI THỬ Đề n – phần …" của Gia sư
    if (!setMode("mock")) return;
    if (D.mock.tests.some(t => t.id === id)) { X.test = id; $("#b2Test").value = id; }
    if (ALL_SECS.includes(sec)) openSec(sec);
  }
  function mockShell() {
    const T = D.mock.tests;
    $("#b2Body").innerHTML = `
      <div class="b2bar">
        <select id="b2Test" aria-label="Chọn đề">${T.map(t => `<option value="${t.id}">${esc(tname(t))}</option>`).join("")}</select>
        ${ALL_SECS.map(s => `<button class="pill" data-sec="${s}">${NAMES[s]} <small>${MINUTES[s]}'</small></button>`).join("")}
        <button class="pill" id="b2Mist">📕 Sổ lỗi sai</button>
        <button class="pill" id="b2Home">📊 Kết quả</button>
        <span class="b2tm"><b id="b2Timer"></b><button class="pill primary" id="b2Submit" hidden>✅ NỘP BÀI</button></span>
      </div>
      <div id="b2Main"></div>`;
    $("#b2Test").value = X.test;
    $("#b2Test").onchange = e => { if (busy("đổi đề")) { X.test = +e.target.value; home(); } else e.target.value = X.test; };
    root().querySelectorAll("[data-sec]").forEach(b => { b.onclick = () => openSec(b.dataset.sec); });
    $("#b2Mist").onclick = () => { if (busy("xem sổ lỗi sai")) mistakes(); };
    $("#b2Home").onclick = () => { if (busy("xem kết quả")) home(); };
    $("#b2Submit").onclick = () => { if (confirm("Nộp bài phần " + NAMES[X.sec] + "?")) submit(); };
    clearInterval(X.timerT);
    X.timerT = setInterval(tick, 500);
    home();
  }
  const test = () => D.mock.tests.find(t => t.id === X.test) || D.mock.tests[0];
  function busy(what) {
    if (!X.deadline && !X.speak) return true;
    if (!confirm(`Đang làm phần ${NAMES[X.sec]}. Bỏ dở để ${what}?`)) return false;
    stopAll();
    return true;
  }
  function stopAll() {
    X.deadline = 0; X.sec = null;
    if (X.audio) { X.audio.pause(); }
    if (X.speak) { X.speak.stop(); X.speak = null; }
    if ($("#b2Submit")) { $("#b2Submit").hidden = true; $("#b2Timer").textContent = ""; }
  }
  function tick() {
    if (!X.deadline || !$("#b2Timer")) return;
    const left = (X.deadline - Date.now()) / 1000;
    if (left <= 0) {
      X.deadline = 0; $("#b2Timer").textContent = "00:00";
      PD.toast("Hết giờ – tự nộp bài như phòng thi thật.", 6000);
      submit();
      return;
    }
    const el = $("#b2Timer");
    el.textContent = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(Math.floor(left % 60)).padStart(2, "0")}`;
    el.classList.toggle("late", left < 300);
  }

  // ------------------------------------------------------------------ dựng câu hỏi
  function mcq(no, q, opts, ans, kind, alt) {
    const i = X.items.length;
    X.items.push({ kind, ans, alt: alt || [], q: q || String(no), get: () => { const c = document.querySelector(`input[name="b2r${i}"]:checked`); return c ? +c.value : -1; },
      show: x => x >= 0 && x < opts.length ? `${"ABC"[x]}. ${opts[x]}` : "(bỏ trống)" });
    return `<div class="b2q" data-i="${i}"><div class="qt">${esc(no)}${q ? ". " + esc(q) : ""}</div><div class="b2opts">` +
      opts.map((o, j) => `<label><input type="radio" name="b2r${i}" value="${j}"> ${"ABC"[j]}. ${esc(o)}</label>`).join("") +
      `</div><div class="mark"></div></div>`;
  }
  function pick(prompt, choices, ans, kind, alt, cut) {
    const i = X.items.length, L = Object.fromEntries(choices);
    X.items.push({ kind, ans, alt: alt || [], q: prompt || "", get: () => $(`#b2s${i}`).value,
      show: x => x ? `${x} – ${L[x] || ""}`.replace(/ – $/, "") : "(bỏ trống)" });
    return `<div class="b2q" data-i="${i}">${prompt ? `<div class="qt">${esc(prompt)}</div>` : ""}<select id="b2s${i}"><option value="">– chọn –</option>` +
      choices.map(([c, t]) => `<option value="${esc(c)}">${esc(c)}${t ? " – " + esc(cut ? t.slice(0, cut) : t) : ""}</option>`).join("") +
      `</select><div class="mark"></div></div>`;
  }
  const head = t => `<h3 class="b2h">${esc(t)}</h3>`;
  const para = (t, cls) => `<p class="${cls || ""}">${esc(t).replace(/\n/g, "<br>")}</p>`;
  const sorted = o => Object.entries(o).sort((a, b) => a[0] < b[0] ? -1 : 1);

  function openSec(sec) {
    const t = test();
    if (!secsOf(t).includes(sec)) {
      return PD.toast(`${tname(t)} chỉ có phần: ${secsOf(t).map(s => NAMES[s]).join(", ")}. Đủ 5 phần (cả Nói, Viết): chọn Đề 1–7.`, 7000);
    }
    if ((X.deadline || X.speak) && X.sec !== sec && !busy("chuyển phần khác")) return;
    stopAll();
    X.sec = sec; X.items = []; X.texts = {}; X.plays = {};
    let h = `<div class="b2title">ĐỀ ${t.id} – ${NAMES[sec].toUpperCase()} <small>(${MINUTES[sec]} phút)</small></div><div id="b2Result"></div>`;
    h += ({ core: rCore, reading: rReading, listening: rListening, speaking: rSpeaking, writing: rWriting })[sec](t);
    main().innerHTML = h;
    fillImgs(main());
    bindSec(sec, t);
    $(".panel[data-panel=b2]").scrollTop = 0;
    if (sec !== "speaking") {
      X.deadline = Date.now() + MINUTES[sec] * 60000;
      $("#b2Submit").hidden = false;
      tick();
      PD.toast(`Bắt đầu tính giờ ${MINUTES[sec]} phút – làm xong bấm ✅ NỘP BÀI (hết giờ tự nộp).`, 5000);
    }
  }
  function rCore(t) {
    let h = t.core_only ? para("Đề luyện 'Gram + Voc' của khoá (Google Form). Đáp án do Gia sư soạn; câu có 2 cách đúng đều được chấm đúng.", "muted") : "";
    h += head(`Part 1: Grammar – chọn đáp án đúng (${t.grammar.length} câu)`);
    t.grammar.forEach((q, i) => { h += mcq(i + 1, q.q, q.opts, q.ans, "grammar", q.alt); });
    h += head("Part 2: Vocabulary – 5 bài × 5 câu");
    t.vocab.forEach((v, n) => {
      const bank = sorted(v.bank), alts = v.alt || [];
      h += `<div class="b2box"><div class="qt"><b>${t.grammar.length + n + 1}. ${esc(v.title)}</b></div>` +
        para("Từ cho sẵn:  " + bank.map(([k, w]) => `${k}. ${w}`).join("   "), "muted");
      v.items.forEach((it, j) => { h += pick(`${j + 1}. ${it}`, bank, v.ans[j], "vocab", alts[j]); });
      h += `</div>`;
    });
    return h;
  }
  function rReading(t) {
    const r = t.reading;
    let h = head("Part 1: Chọn 1 từ cho mỗi chỗ trống") + para(r.p1.text, "b2text") + para(`(0) ví dụ: ${r.p1.example[0]}`, "muted");
    r.p1.gaps.forEach((g, i) => { h += mcq(`(${i + 1})`, "", g.opts, g.ans, "reading"); });
    h += head("Part 2: Sắp xếp câu thành đoạn văn (câu A đứng đầu)");
    r.p2.forEach(s => {
      h += `<div class="b2box"><div class="qt"><b>${esc(s.title)}</b></div>` +
        "ABCDEF".split("").filter(k => s.sents[k]).map(k => `<p class="${k === "A" ? "ok" : ""}">${k}. ${esc(s.sents[k])}</p>`).join("");
      const ch = "BCDEF".split("").filter(k => s.sents[k] != null).map(k => [k, s.sents[k] || ""]);
      s.ans.forEach((a, pos) => { h += pick(`Câu thứ ${pos + 2}:`, ch, a, "reading", null, 70); });
      h += `</div>`;
    });
    const p3 = r.p3;
    h += head("Part 3: Ghép ý kiến với người nói (A, B, C, D)") + para(p3.title, "b2sub") +
      "ABCD".split("").map(k => para(`Person ${k}: ${p3.people[k]}`, "b2text")).join("");
    p3.qs.forEach((q, i) => { h += pick(`${i + 1}. ${q.q}`, "ABCD".split("").map(k => [k, ""]), q.ans, "reading"); });
    const p4 = r.p4, heads = sorted(p4.headings);
    h += head("Part 4: Chọn tiêu đề cho từng đoạn (có 1 tiêu đề thừa)") + para(p4.title, "b2sub") + (p4.intro ? para(p4.intro, "muted") : "") +
      para(heads.map(([k, x]) => `${k}. ${x}`).join("\n"), "muted");
    p4.paras.forEach((pa, i) => { h += para(`${i + 1}. ${pa}`, "b2text") + pick("", heads, p4.ans[i], "reading"); });
    return h;
  }
  function audioUrl(a) { return a.url || `https://drive.usercontent.google.com/download?id=${encodeURIComponent(a.drive_id)}&export=download&confirm=t`; }
  function rListening(t) {
    const li = t.listening, parts = li.audio_parts;
    let h = "";
    const btn = key => parts && parts[key] ? `<div class="b2play"><button class="pill" data-play="${key}">▶ Nghe</button> <span class="muted small" data-pl="${key}"></span></div>` : "";
    if (parts) h += para("🎧 File nghe thật của lớp – bấm ▶ ngay trên từng câu. Như thi thật: đọc câu hỏi trước, mỗi câu chỉ được nghe 2 lần (nộp bài xong thì nghe lại thoải mái).", "muted");
    else h += `<div class="b2box"><b>🎧 File nghe của đề (thật, của khoá)</b> – thi thật chỉ nghe mỗi câu 2 lần.
      <audio id="b2Aud" controls preload="none" src="${esc(audioUrl(li.audio))}"></audio>
      <div class="muted small" id="b2AudMsg">Lần đầu có thể chờ vài giây để tải file nghe. Dùng thanh tua để nghe lại đoạn cần.</div></div>`;
    h += head("Part 1: Nghe và chọn đáp án (13 câu)");
    li.p1.forEach((q, i) => { h += btn(`p1_${i + 1}`) + mcq(i + 1, q.q, q.opts, q.ans, "listening"); });
    h += head("Part 2: " + (li.p2.q || "Ghép người nói với ý")) + btn("p2");
    const opts = sorted(li.p2.opts);
    h += para(opts.map(([k, o]) => `${k}. ${o}`).join("\n"), "muted");
    "ABCD".split("").forEach((spk, j) => { h += pick(`Speaker ${spk}:`, opts, li.p2.ans[j], "listening"); });
    h += head("Part 3: " + ((li.p3.q || "").slice(0, 160) || "Ai nói ý này: nam, nữ hay cả hai?")) + btn("p3");
    li.p3.stmts.forEach((s, i) => { h += mcq(i + 1, s.s, s.opts, s.ans, "listening"); });
    h += head("Part 4: Nghe đoạn dài và trả lời");
    li.p4.forEach((m, k) => {
      const n = 16 + k;
      h += `<div class="qt"><b>${n}. ${esc(m.intro)}</b></div>` + btn(`p4_${k + 1}`);
      m.subs.forEach((sub, j) => { h += mcq(`${n}${"ab"[j]}`, sub.q, sub.opts, sub.ans, "listening"); });
    });
    return h;
  }
  function rSpeaking(t) {
    const sp = t.speaking, mo = t.speaking_models || {};
    const titles = { p1: "Part 1 – 3 câu về bản thân (30 giây/câu)", p2: "Part 2 – tả tranh + 2 câu hỏi (45 giây/câu)",
                     p3: "Part 3 – so sánh 2 tranh + 2 câu hỏi (45 giây/câu)", p4: "Part 4 – 1 phút chuẩn bị, nói liền 2 phút cho 3 câu" };
    let h = para("Bấm ▶ THI NÓI: máy đọc câu hỏi, đếm ngược, bíp, ghi âm đúng giờ như phòng thi (4 phần, ~12 phút), nhận chữ, chấm theo template của khoá rồi lưu vào bảng điểm. Cần micro và Internet; nên đeo tai nghe.", "muted") +
      `<button class="pill primary big" id="b2SpGo">▶ THI NÓI ĐỀ NÀY (12 phút)</button><div id="b2Sp"></div>`;
    ["p1", "p2", "p3", "p4"].forEach(p => {
      h += head(titles[p]);
      (sp.images && sp.images[p] || []).forEach(im => { h += `<img class="b2img" data-b2="mock/${esc(im)}" alt="Tranh ${p}">`; });
      (sp[p] || []).forEach((q, i) => {
        h += para(`Q${i + 1}: ${q}`) + (mo[`${p}q${i + 1}`] ? `<details class="b2model"><summary>Gợi ý của khoá</summary>${para(mo[`${p}q${i + 1}`])}</details>` : "");
      });
    });
    return h;
  }
  function rWriting(t) {
    const w = t.writing;
    const box = (key, rows) => `<div class="b2w"><textarea data-w="${key}" rows="${rows}" spellcheck="false"></textarea><span class="muted small" data-wc="${key}">0 từ</span></div>`;
    let h = head(`Part 1 – trả lời ngắn 1–5 từ (bạn muốn tham gia ${w.club || "club"})`);
    w.p1.forEach((q, i) => { h += `<div class="b2p1"><span>${i + 1}. ${esc(q)}</span><input data-w="p1_${i + 1}" autocomplete="off" spellcheck="false"></div>`; });
    h += head("Part 2 – điền form, 20–30 từ") + para(w.p2) + box("p2", 3);
    h += head("Part 3 – trả lời 3 tin nhắn, 30–40 từ mỗi câu");
    w.p3.forEach((c, i) => { h += para(`${c.who}: ${c.q}`) + box(`p3_${i + 1}`, 3); });
    h += head("Part 4 – 2 email") + para(w.p4.email, "b2text") + para("Q1 (thân mật, ~50 từ): " + w.p4.q1) + box("p4a", 5) +
      para("Q2 (trang trọng, 120–150 từ): " + w.p4.q2) + box("p4b", 10);
    return h;
  }
  function bindSec(sec, t) {
    if (sec === "listening" && $("#b2Aud")) { // trình phát không mở được file trên Drive -> mở thẳng trên Google Drive
      $("#b2Aud").onerror = () => {
        const id = t.listening.audio && t.listening.audio.drive_id;
        if (id) $("#b2AudMsg").innerHTML = `⚠️ Trình duyệt chưa phát được file nghe. <a href="https://drive.google.com/file/d/${encodeURIComponent(id)}/view" target="_blank" rel="noopener">Mở file nghe trên Google Drive</a> (tab mới) rồi quay lại làm bài – đồng hồ vẫn chạy.`;
      };
    }
    if (sec === "listening" && t.listening.audio_parts) {
      main().querySelectorAll("[data-play]").forEach(b => { b.onclick = () => playPart(t, b.dataset.play, b); });
    }
    if (sec === "writing") {
      main().querySelectorAll("[data-w]").forEach(el => {
        X.texts[el.dataset.w] = el;
        el.oninput = () => { const c = main().querySelector(`[data-wc="${el.dataset.w}"]`); if (c) c.textContent = words(el.value).length + " từ"; };
      });
    }
    if (sec === "speaking") $("#b2SpGo").onclick = () => runSpeaking(t);
  }
  function playPart(t, key, b) {
    const n = X.plays[key] || 0;
    if (n >= 2 && X.deadline) return PD.toast("Thi thật chỉ được nghe 2 lần – hãy chọn đáp án (nộp bài xong được nghe lại).");
    X.plays[key] = n + 1;
    if (!X.audio) X.audio = new Audio();
    const a = X.audio, lbl = main().querySelector(`[data-pl="${key}"]`);
    a.pause(); a.src = audioUrl(t.listening.audio_parts[key]);
    a.ontimeupdate = () => { if (lbl) lbl.textContent = `${Math.floor(a.currentTime)}s / ${Math.floor(a.duration || 0)}s`; };
    a.play().catch(e => PD.toast("Không phát được file nghe (" + e.message + ").", 6000));
    b.textContent = X.plays[key] >= 2 && X.deadline ? "✔ Đã nghe 2 lần" : "▶ Nghe lại";
  }

  // ------------------------------------------------------------------ nộp + chấm
  function submit() {
    if (!X.sec || X.sec === "speaking") return;
    const sec = X.sec, t = test();
    X.deadline = 0; $("#b2Submit").hidden = true; $("#b2Timer").textContent = "";
    if (X.audio) X.audio.pause();
    if (sec === "writing") return gradeWriting(t);
    let right = 0;
    const wrong = [];
    X.items.forEach((it, i) => {
      const got = it.get(), ok = got === it.ans || it.alt.includes(got);
      it.ok = ok; right += ok;
      const m = main().querySelector(`.b2q[data-i="${i}"] .mark`);
      if (m) { m.className = "mark " + (ok ? "ok" : "err"); m.textContent = ok ? "✔ đúng" : `✘ sai – đáp án: ${it.show(it.ans)}`; }
      if (!ok) wrong.push({ sec: it.kind, q: String(it.q).slice(0, 160), your: got === "" || got === -1 ? "(bỏ trống)" : it.show(got), right: it.show(it.ans) });
    });
    const total = X.items.length;
    let s50, msg;
    if (sec === "core") {
      const ng = X.items.filter(x => x.kind === "grammar").length, nv = total - ng;
      const g = X.items.filter(x => x.kind === "grammar" && x.ok).length, v = right - g;
      s50 = Math.round(25 * g / Math.max(1, ng) + 25 * v / Math.max(1, nv));
      save(t.id, "core", s50, `ngữ pháp ${g}/${ng}, từ vựng ${v}/${nv}`, 30 + (right >> 1));
      msg = `Ngữ pháp & Từ vựng: ${s50}/50 (ngữ pháp ${g}/${ng}, từ vựng ${v}/${nv})`;
    } else {
      s50 = Math.round(right * 50 / Math.max(1, total));
      save(t.id, sec, s50, `${right}/${total} câu`, 30 + (right >> 1));
      msg = `${NAMES[sec]}: ${right}/${total} câu đúng → ${s50}/50 → ${cefr(sec, s50)}`;
    }
    wrong.forEach(w => P.mistakes.push(Object.assign(w, { test: t.id, date: today() })));
    saveP();
    result(msg + `<br>Sai ${wrong.length} câu – đã đánh dấu ✘ ngay dưới từng câu (kèm đáp án) và chép vào 📕 Sổ lỗi sai.`);
  }
  function save(id, sec, s50, detail, xp) {
    const rec = P.mock[id] = P.mock[id] || {};
    rec[sec] = Object.assign({ score: s50, detail, date: today() }, CUT[sec] ? { cefr: cefr(sec, s50) } : {});
    saveP();
    // Gia sư: thưởng XP + tính nhiệm vụ "THI THỬ Đề n – …" (như bản máy tính)
    if (window.PDTutor) PDTutor.mockDone(sec, id, s50, xp || (sec === "writing" ? 40 : sec === "speaking" ? 10 : 30));
  }
  function result(html, extra) {
    const r = $("#b2Result");
    r.innerHTML = `<div class="b2res"><b>KẾT QUẢ</b><div class="big">${html}</div>${extra || ""}</div>`;
    $(".panel[data-panel=b2]").scrollTop = 0;
  }

  // ------------------------------------------------------------------ chấm Viết (theo tiêu chí khoá – coach.py)
  const LINKERS = ["firstly", "secondly", "finally", "however", "moreover", "furthermore", "in addition", "besides",
    "therefore", "because", "so", "for example", "for instance", "after that", "at first", "then",
    "in contrast", "both", "also", "although", "while", "as a result", "to be honest", "personally"];
  const IRREG = new Set("went was were had did saw took made ate came got felt bought met spent left told said thought found gave knew began ran swam drove rode wrote read sat stood taught brought caught flew slept won lost paid heard kept became chose drank forgot understood".split(" "));
  const words = t => String(t || "").match(/[A-Za-z']+/g) || [];
  const pastCount = t => words(t).map(w => w.toLowerCase()).filter(w => IRREG.has(w) || (w.length > 4 && w.endsWith("ed"))).length;
  const has = (rx, t) => new RegExp(rx, "i").test(t || "");
  const needsPast = q => has(String.raw`\b(last time|a time|yesterday|did you|best holiday|ever had|last (week|month|year))\b`, q);
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const linksIn = low => LINKERS.filter(k => new RegExp(`\\b${reEsc(k)}\\b`).test(low));
  const CONTR = String.raw`\b(\w+n't|i'm|you're|we're|they're|i've|you've|we've|i'll|you'll|we'll|it's|that's|there's|he's|she's|what's|let's|i'd|we'd|you'd|can't|won't)\b`;
  const DAYS = "monday tuesday wednesday thursday friday saturday sunday january february march april june july august september october november december english vietnamese vietnam hanoi".split(" ").concat(["ha noi"]);
  const cap = w => w.replace(/\b\w/g, c => c.toUpperCase());
  function writingCheck(kind, text, question) {
    const [, lo, hi] = D.content_writing.RULES[kind];
    text = String(text || "").replace(/\(\s*\d+\s*words?\s*\)|\((?:ghi|viết)[^)]*\)/gi, " ").trim();
    const n = words(text).length, out = [];
    if (kind === "1") out.push([n >= 1 && n <= 5 ? "ok" : "warn", `${n} từ (Part 1: 1–5 từ mỗi câu)`]);
    else {
      out.push([n >= lo && n <= hi ? "ok" : n < lo ? "err" : "warn", `${n} từ – yêu cầu ${lo}–${hi} từ` +
        (n < lo ? " → VIẾT THÊM (thiếu từ bị trừ điểm nặng)" : n > hi ? " → cắt bớt câu thừa" : "")]);
      const c = { "4a": 60, "4b": 150 }[kind];
      if (c && c < n && n <= hi) out.push(["warn", `Dài hơn giới hạn đề (${kind === "4a" ? "khoảng 50" : "120–150"} từ) – cô giáo lớp đã nhắc lỗi này, cắt bớt cho gọn`]);
    }
    if (/(?<![\w'])i(?![\w'])/.test(text)) out.push(["err", "Viết 'i' thường → phải viết hoa 'I' (khoá nhấn mạnh lỗi này)"]);
    const m = text.match(/[.!?]\s+([a-z])/);
    if (m) out.push(["err", `Sau dấu chấm phải viết hoa: '… ${m[0].trim()}'`]);
    if (text && text[0] !== text[0].toUpperCase()) out.push(["err", "Chữ cái đầu bài phải viết hoa"]);
    if (text && !".!?,".includes(text.slice(-1)) && ["1", "2", "3"].includes(kind)) {
      out.push(["warn", "Kết thúc câu cần dấu chấm" + (kind === "1" ? " (vd. 'Watching movies.' – cô giáo lớp đã nhắc)" : "")]);
    }
    const low = text.toLowerCase();
    DAYS.forEach(w => { if (new RegExp(`\\b${w}\\b`).test(text) && !new RegExp(`\\b${cap(w)}\\b`).test(text)) out.push(["err", `'${w}' phải viết hoa: ${cap(w)}`]); });
    const rep = low.match(/\b(\w+) \1\b/);
    if (rep) out.push(["warn", "Lặp từ liền nhau: " + rep[0]]);
    if (kind === "4b") {
      const cs = [...new Set((text.match(new RegExp(CONTR, "gi")) || []))].sort();
      if (cs.length) out.push(["err", "Thư trang trọng KHÔNG viết tắt: " + cs.slice(0, 6).join(", ")]);
      [[String.raw`\bdear (sir|madam|manager|mr|ms|mrs|president|director|club)`, "Chào: Dear Sir or Madam / Dear Manager"],
       [String.raw`\b(my name is|i am a (club )?member|i have been a (club )?member|as a (club )?member)\b`, "Giới thiệu: My name is …, a member of the club"],
       [String.raw`\b(i am writing|i'm writing|this email serves|i would like to (express|share|give|suggest)|i am contacting)\b`, "Mục đích: I am writing this email to …"],
       [String.raw`\b(according to|referring to|regarding|with regard to|in regard to|concerning|as for|in response to)\b`, "Nêu lại vấn đề: According to the announcement, …"],
       [String.raw`\b(delighted|disappointed|pleased|concerned|worried|happy|sad|upset|thrilled|excited|glad|sorry|surprised|annoyed|frustrated)\b`, "Cảm xúc"],
       [String.raw`\b(firstly|first of all|to begin with|i (would )?suggest|i think (that )?the club (should|could)|i believe the club (should|could)|one (solution|idea))\b`, "Giải pháp 1: Firstly, I think we should …"],
       [String.raw`\b(secondly|it would be great if|in addition|moreover|furthermore|also,|another (idea|solution)|besides)\b`, "Giải pháp 2: Secondly, it would be great if …"],
       [String.raw`\b(look forward to|hope to hear|hope we can|thank you for (your|reading|informing|considering|taking))\b`, "Kết thư: I look forward to hearing from you soon."],
       [String.raw`\b(yours (faithfully|sincerely)|best regards|kind regards|best wishes|sincerely|regards)\b`, "Ký tên: Yours faithfully, + Tên Họ."],
      ].forEach(([rx, label]) => out.push([has(rx, text) ? "ok" : "err", label]));
      const sig = [...text.matchAll(/\b(yours (faithfully|sincerely)|best regards|kind regards|best wishes|regards)\b\s*,?/gi)];
      if (sig.length) {
        const last = sig[sig.length - 1];
        if (!/[A-Za-zÀ-ỹ]{2,}/.test(text.slice(last.index + last[0].length))) out.push(["err", `Thiếu TÊN người viết sau '${last[0].trim()}' (cô giáo lớp đã nhắc)`]);
      }
    } else if (kind === "4a") {
      [[String.raw`^\s*(hi|hello|hey|dear)\b`, "Chào: Hi + tên,"],
       [String.raw`\b(how's it going|how are you|how have you been|long time no see|how are things|hope you)\b`, "Hỏi thăm: How's it going?"],
       [String.raw`\b(heard|news|email|did you see|guess what|announcement|message)\b`, "Nêu tin: Have you heard the news that …?"],
       [String.raw`\b(happy|sad|over the moon|down|worried|excited|disappointed|annoyed|delighted|glad|upset|sorry|thrilled|can't wait|love)\b`, "Cảm xúc"],
       [String.raw`\b(should|suggest|why don't|how about|let's|what about|we could|maybe|how does that sound|what do you think)\b`, "Gợi ý: Do you think we should …?"],
       [String.raw`\b(love|best|take care|cheers|see you|bye|talk soon|regards)\b`, "Ký: Love, / Best, + tên"],
      ].forEach(([rx, label]) => out.push([has(rx, text) ? "ok" : "err", label]));
    }
    if (["2", "3", "4a", "4b"].includes(kind)) {
      const l = linksIn(low);
      out.push([l.length >= (["2", "3"].includes(kind) ? 1 : 2) ? "ok" : "warn", `Từ nối đã dùng: ${l.length ? l.join(", ") : "chưa có"}`]);
    }
    if (["2", "3"].includes(kind) && question) {
      if (needsPast(question)) out.push([pastCount(text) >= 2 ? "ok" : "err", "Câu hỏi về quá khứ → viết quá khứ đơn (went, was, …)"]);
      out.push([has(String.raw`\b(because|since|as|so)\b`, text) ? "ok" : "warn", "Lý do (because…)"]);
      out.push([has(String.raw`\b(for example|for instance|i usually|i often|i always)\b`, text) ? "ok" : "warn", "Ví dụ bản thân (For example, I usually …)"]);
    }
    return [n, out];
  }
  function gradeWriting(t) {
    const w = t.writing, mo = t.writing_models || {}, parts = {}, lines = [];
    const p1 = [1, 2, 3, 4, 5].map(i => X.texts[`p1_${i}`].value);
    const ok1 = p1.filter(x => { const n = words(x).length; return n >= 1 && n <= 5; }).length;
    parts.p1 = ok1 / 5;
    lines.push(`<p class="h">Part 1: ${ok1}/5 câu đúng độ dài 1–5 từ</p>`);
    const list = [["p2", "2", w.p2]].concat(w.p3.map((c, i) => [`p3_${i + 1}`, "3", c.q]), [["p4a", "4a", w.p4.q1], ["p4b", "4b", w.p4.q2]]);
    list.forEach(([key, kind, q]) => {
      const text = X.texts[key].value.trim();
      const [n, fb] = writingCheck(kind, text, q);
      const sc = fb.filter(([, m]) => !m.startsWith("Dài hơn giới hạn đề")).map(([lv]) => lv);
      const val = text ? sc.reduce((a, lv) => a + { ok: 1, warn: 0.5, err: 0 }[lv], 0) / Math.max(1, sc.length) : 0;
      parts[key] = val;
      lines.push(`<p class="h">${key.toUpperCase()} – ${n} từ – đạt ${Math.round(val * 100)}% tiêu chí</p>` +
        fb.map(([lv, m]) => `<div class="${lv}">${lv === "ok" ? "✔" : "•"} ${esc(m)}</div>`).join(""));
    });
    const p3 = (parts.p3_1 + parts.p3_2 + parts.p3_3) / 3;
    const score = 0.1 * parts.p1 + 0.15 * parts.p2 + 0.3 * p3 + 0.15 * parts.p4a + 0.3 * parts.p4b;
    const s50 = Math.round(50 * Math.pow(score, 0.6)); // hiệu chỉnh theo bài mẫu của khoá (như bản máy tính)
    save(t.id, "writing", s50, "ước lượng theo tiêu chí khoá");
    let models = "";
    if (Object.keys(mo).length) {
      models = `<details class="b2model" open><summary>BÀI MẪU CỦA KHOÁ</summary>` +
        (mo.p1 ? para("Part 1: " + mo.p1.join(" | ")) : "") + (mo.p2 ? para("Part 2: " + mo.p2) : "") +
        (mo.p3 || []).map((x, i) => para(`Part 3 – Q${i + 1}: ${x}`)).join("") +
        (mo.p4 || []).map((x, i) => para(`Part 4 – email ${i + 1}:\n${x}`)).join("") + `</details>`;
    }
    result(`Viết: ~${s50}/50 → ${cefr("writing", s50)} (ước lượng theo tiêu chí của khoá – giám khảo thật chấm cả ý và ngữ pháp)`,
      `<div class="b2fb">${lines.join("")}</div>${models}`);
  }

  // ------------------------------------------------------------------ thi Nói: đọc câu hỏi → bíp → ghi âm → nhận chữ → chấm
  function speakingChecks(part, qi, question, t) {
    const c = [];
    const H = (rx, label, tip) => c.push([has(rx, t), label, tip || ""]);
    if (part === 4) {
      H(String.raw`\b(i had (three|3) questions|after one minute|i am ready to answer)\b`, "Mở bài Part 4", "I had three questions. After one minute of making notes, I am ready to answer them.");
      H(String.raw`\b(firstly|first of all|i would like to talk about)\b`, "Câu 1: 'Firstly, I would like to talk about a time when…'", "Mở câu 1 bằng 'Firstly…'");
      c.push([pastCount(t) >= 4, `Kể chuyện bằng quá khứ đơn (dùng ${pastCount(t)} động từ quá khứ)`, "Dùng went, was, had, felt, visited… ít nhất 4 lần"]);
      H(String.raw`\b(at first|after that|then|finally)\b`, "Diễn biến: At first → After that → Finally", "Kể theo 3 giai đoạn");
      H(String.raw`\b(moving (on )?to the second|second question)\b`, "Chuyển câu 2: 'Moving to the second question'", "Đọc lại câu 2 (đổi you → I) rồi trả lời cảm xúc");
      H(String.raw`\b(felt|feel|delighted|excited|nervous|worried|happy|proud|sad|disappointed)\b`, "Nói cảm xúc (felt + tính từ)", "To be honest, I felt delighted/nervous…");
      H(String.raw`\b(regarding the last|last question|third question)\b`, "Chuyển câu 3: 'Regarding the last question'", "Regarding the last question … Honestly, …");
      H(String.raw`\b(thank you for listening|these are my answers|here are my answers)\b`, "Kết bài", "These are my answers. Thank you for listening.");
      return c;
    }
    if (part === 2 && qi === 0) {
      H(String.raw`\b(i can see|looking at the picture|in the picture)\b`, "Mở đầu: 'Looking at the picture, I can see…'");
      H(String.raw`\b(years old|in their (twenties|thirties|forties)|same age|different ages|seems? to be)\b`, "Độ tuổi", "He/She seems to be around 30 years old.");
      H(String.raw`\b(i think they are|relationship|mother|father|son|daughter|friends|family|couple|co-workers)\b`, "Mối quan hệ", "About their relationship, I think they are…");
      H(String.raw`\b(is|are) \w+ing\b`, "Hoạt động – hiện tại tiếp diễn (are + V-ing)", "They are + V-ing…");
      H(String.raw`\b(look(s)? (happy|relaxed|excited|sad|worried|focused|interested)|smiles?)\b`, "Cảm xúc", "They look happy because I can clearly see smiles on their faces.");
      H(String.raw`\b(wearing|dressed|outfits?|clothes)\b`, "Trang phục", "They are wearing casual outfits…");
      H(String.raw`\b(weather|sunny|cloudy|background|atmosphere|room|outdoors|indoors)\b`, "Thời tiết / bối cảnh", "The weather is beautiful. / In the background, I can see…");
      H(String.raw`\b(i (really )?(like|love) (this|the) (picture|photo|image))\b`, "Kết bài", "I really love the picture because…");
      return c;
    }
    if (part === 3 && qi === 0) {
      H(String.raw`\b(let me compare|both (pictures|photos)|the two pictures)\b`, "Mở đầu: 'Let me compare the two pictures'");
      H(String.raw`\bboth\b`, "Điểm giống: 'Both pictures are about…'");
      H(String.raw`\b(first picture|picture one|picture 1)\b`, "Tả tranh 1", "In the first picture, I can see…");
      H(String.raw`\b(in contrast|second picture|picture two|picture 2|whereas|while)\b`, "Tả tranh 2 + từ đối lập", "In contrast, in the second picture…");
      H(String.raw`\b\w+er than\b|\b(more|less) \w+ than\b`, "Có câu so sánh hơn", "… is more exciting than …");
      H(String.raw`\b(i (love|like) both|thank you for sharing)\b`, "Kết bài", "I love both pictures because…");
      return c;
    }
    H(String.raw`\b(well|for the (first|second|third|last|next) question|let me tell you|to be honest|this is an? (interesting|difficult)|i'?m going to (tell|talk)|regarding|moving to|in my opinion|personally|i think)\b`, "Câu dẫn ý / mở đầu", "Well, it is an interesting question!");
    let direct = has(String.raw`\b(yes|no|i (really )?(like|love|enjoy|prefer|think|usually|always|often|went|visited)|my favourite|it is|it's|there (is|are))\b`, t);
    if ((part === 2 || part === 3) && words(t).length >= 8) direct = true;
    c.push([direct, "Trả lời trực tiếp (Answer)", ""]);
    H(String.raw`\b(because|since|as it|the reason|so that|due to|that's why)\b`, "Lý do (Reason): because…", "… because it helps me relax / because it makes me feel happy.");
    H(String.raw`\b(for example|for instance|i usually|i often|i always|i sometimes|last (week|month|year|weekend|sunday)|when i was)\b`, "Ví dụ bản thân (Example)", "For example, I usually … with my family … at weekends.");
    if (needsPast(question)) c.push([pastCount(t) >= 2, `Kể chuyện quá khứ đơn (${pastCount(t)} động từ quá khứ)`, "Câu hỏi về quá khứ → went, was, visited, felt…"]);
    H(String.raw`\b(feel|felt|happy|relax|special place|i love it|excited|interesting|enjoy)\b`, "Cảm nhận / kết ý", "It makes me feel happy. / I love it.");
    return c;
  }
  const TARGET = { 1: 55, 2: 80, 3: 80, 4: 210 };
  function speakingFeedback(part, qi, question, text, speechSec, allotted) {
    const ws = words(text), n = ws.length, uniq = new Set(ws.map(w => w.toLowerCase())).size;
    const wpm = speechSec > 3 ? n / (speechSec / 60) : 0;
    const coverage = allotted ? Math.min(1, speechSec / allotted) : 0;
    const checks = speakingChecks(part, qi, question, text);
    const struct = checks.filter(x => x[0]).length / Math.max(1, checks.length);
    const links = linksIn(String(text || "").toLowerCase());
    const score = 30 * Math.min(1, n / TARGET[part]) + 25 * struct + 15 * coverage + 10 * Math.min(1, links.length / 3) +
      10 * (wpm >= 85 && wpm <= 170 ? 1 : wpm >= 60 ? 0.5 : 0) + 10 * Math.min(1, (uniq / Math.max(1, n)) / 0.6);
    const band = score >= 75 ? "B2" : score >= 55 ? "B1" : score >= 35 ? "A2" : "A1";
    const tips = [];
    if (coverage < 0.8) tips.push(`Bạn mới nói ${Math.round(speechSec)}/${allotted} giây. Khoá dạy: NÓI HẾT GIỜ để tối đa điểm – thêm lý do (because…) và ví dụ (For example…).`);
    if (n < TARGET[part] * 0.6) tips.push(`Mới ${n} từ – mục tiêu B2 khoảng ${TARGET[part]} từ. Kéo dài bằng câu chữa cháy + A-R-E.`);
    if (wpm > 0 && wpm < 80) tips.push("Nói hơi chậm/ngắt quãng. Luyện nhại theo bài mẫu (Shadowing) 3 lần để trôi chảy hơn.");
    if (links.length < 2) tips.push("Dùng thêm từ nối: Firstly, However, Moreover, For example, After that…");
    checks.forEach(([ok, label, tip]) => { if (!ok && tip) tips.push(`Thiếu '${label}' → ${tip}`); });
    return { band, score: Math.round(score), words: n, wpm: Math.round(wpm), checks, links, tips: tips.slice(0, 6) };
  }
  function beep() {
    try {
      const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 880; g.gain.value = 0.25; o.connect(g); g.connect(c.destination); o.start();
      setTimeout(() => { o.stop(); c.close(); }, 350);
    } catch (e) { /* */ }
  }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function runSpeaking(t) {
    if (X.speak) return;
    const sp = t.speaking, mo = t.speaking_models || {}, TIM = D.content_speaking.TIMING, PREP = D.content_speaking.PREP;
    const im = (p, i) => sp.images && sp.images[p] && sp.images[p][i || 0] ? "mock/" + sp.images[p][i || 0] : null;
    const steps = [];
    sp.p1.forEach((q, i) => steps.push({ part: 1, q, model: mo[`p1q${i + 1}`] || "", img: null, qi: i }));
    sp.p2.forEach((q, i) => steps.push({ part: 2, q, model: mo[`p2q${i + 1}`] || "", img: im("p2"), qi: i }));
    sp.p3.forEach((q, i) => steps.push({ part: 3, q, model: mo[`p3q${i + 1}`] || "", img: im("p3"), qi: i }));
    steps.push({ part: 4, q: sp.p4.join(" / "), qs: sp.p4, model: [1, 2, 3].map(i => mo[`p4q${i}`] || "").join(" "), img: im("p4"), qi: 0 });
    const box = $("#b2Sp");
    let stream, ctx, proc, rec = null, stopped = false, skip = null;
    X.speak = { stop() { stopped = true; if (skip) skip(); } };
    PD.unlockAudio();
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.resume) ctx.resume();
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      X.speak = null;
      return PD.toast("Không mở được micro – cho phép micro cho trang này rồi thử lại.", 7000);
    }
    const src = ctx.createMediaStreamSource(stream);
    proc = ctx.createScriptProcessor(4096, 1, 1);
    proc.onaudioprocess = ev => {
      ev.outputBuffer.getChannelData(0).fill(0);
      if (!rec) return;
      const d = ev.inputBuffer.getChannelData(0);
      let s = 0; for (let i = 0; i < d.length; i++) s += d[i] * d[i];
      const rms = Math.sqrt(s / d.length);
      rec.chunks.push(new Float32Array(d)); rec.len += d.length;
      if (rms > 0.015) rec.voiced += d.length / ctx.sampleRate;
      const m = $("#b2SpMeter"); if (m) m.style.width = Math.min(100, rms * 900) + "%";
    };
    src.connect(proc); proc.connect(ctx.destination);
    $("#b2SpGo").hidden = true;
    const jobs = [];
    const wait = (sec, label) => new Promise(res => {
      const end = Date.now() + sec * 1000;
      skip = () => { skip = null; clearInterval(iv); res(); };
      const iv = setInterval(() => {
        const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
        const el = $("#b2SpClock"); if (el) el.textContent = `${label} ${left}s`;
        if (left <= 0 || stopped) { clearInterval(iv); skip = null; res(); }
      }, 200);
    });
    try {
      for (let k = 0; k < steps.length && !stopped; k++) {
        const s = steps[k];
        box.innerHTML = `<div class="b2spk"><div class="b2title">PART ${s.part} – câu ${k + 1}/${steps.length}</div>
          ${s.img ? `<img class="b2img" data-b2="${esc(s.img)}" alt="">` : ""}
          <div class="b2spq">${(s.qs || [s.q]).map(x => esc(x)).join("<br>")}</div>
          <div class="b2spbar"><b id="b2SpClock">🔊 Đang đọc câu hỏi…</b><span class="meter"><i id="b2SpMeter"></i></span>
          <button class="pill" id="b2SpSkip">⏭ Xong câu này</button><button class="pill danger" id="b2SpStop">■ Dừng thi</button></div></div>`;
        fillImgs(box);
        $("#b2SpStop").onclick = () => { if (confirm("Dừng bài thi Nói?")) X.speak.stop(); };
        $("#b2SpSkip").onclick = () => { if (skip) skip(); };
        box.scrollIntoView({ block: "start" });
        PD.speakNow(s.qs ? s.qs.join(" ") : s.q, "en");
        await sleep(400);
        while (PD.isSpeaking() && !stopped) await sleep(150);
        if (stopped) break;
        if (PREP[s.part]) await wait(PREP[s.part], "📝 Chuẩn bị (ghi chú ra giấy):");
        if (stopped) break;
        beep(); await sleep(400);
        rec = { chunks: [], len: 0, voiced: 0 };
        await wait(TIM[s.part], "🔴 Đang ghi âm – nói đi:");
        const r = rec; rec = null;
        beep();
        const sr = ctx.sampleRate;
        jobs.push((async () => {
          const pcm = PD.toPcm16({ chunks: r.chunks, len: r.len, sr });
          const parts = [];
          for (let o = 0; o < pcm.length; o += 16000 * 2 * 25) parts.push(pcm.subarray(o, o + 16000 * 2 * 25));
          let text = "";
          for (const p of parts) { try { text += " " + await PD.sttServer(p, "en-US"); } catch (e) { s.err = e.message; } }
          s.text = text.trim();
          s.fb = speakingFeedback(s.part, s.qi, s.q, s.text, Math.min(r.voiced * 1.3, r.len / sr), TIM[s.part]);
        })());
        await sleep(600);
      }
    } finally {
      try { proc.onaudioprocess = null; proc.disconnect(); src.disconnect(); stream.getTracks().forEach(x => x.stop()); ctx.close(); } catch (e) { /* */ }
    }
    if (stopped) { X.speak = null; box.innerHTML = ""; $("#b2SpGo").hidden = false; return; }
    box.innerHTML = `<div class="b2res"><b>⏳ Đang nhận chữ và chấm…</b></div>`;
    await Promise.all(jobs);
    X.speak = null; $("#b2SpGo").hidden = false;
    const done = steps.filter(s => s.fb);
    const avg = done.reduce((a, s) => a + s.fb.score, 0) / Math.max(1, steps.length);
    const s50 = Math.round(avg / 2);
    save(t.id, "speaking", s50, `${done.length} câu`);
    const errs = steps.filter(s => s.err).length;
    box.innerHTML = `<div class="b2res"><b>KẾT QUẢ THI THỬ NÓI</b><div class="big">Đề ${t.id} – Nói: ${s50}/50 → ${cefr("speaking", s50)} (ước lượng)</div>
      ${errs ? `<p class="err">${errs} câu không nhận được chữ (mạng / micro) – các câu đó tính 0 điểm.</p>` : ""}
      ${steps.map(s => `<div class="b2spres"><div class="h">Part ${s.part} • ${s.fb ? s.fb.band + " (" + s.fb.score + "/100)" : "–"} • ${esc(s.q.slice(0, 90))}</div>
        <div class="muted small">Bạn nói (${s.fb ? s.fb.words : 0} từ): ${esc(s.text || "(không nhận được chữ)")}</div>
        ${s.fb ? s.fb.checks.map(([ok, l]) => `<div class="${ok ? "ok" : "err"}">${ok ? "✔" : "✘"} ${esc(l)}</div>`).join("") + s.fb.tips.map(x => `<div class="warn">• ${esc(x)}</div>`).join("") : ""}
        ${s.model ? `<details class="b2model"><summary>Gợi ý của khoá</summary>${para(s.model)}</details>` : ""}</div>`).join("")}</div>`;
    box.scrollIntoView({ block: "start" });
  }

  // ------------------------------------------------------------------ bảng kết quả + sổ lỗi sai
  function home() {
    stopAll();
    const T = D.mock.tests, best = {};
    let rows = "";
    T.forEach(t => {
      const rec = P.mock[t.id] || {}, lv = {};
      let tds = "";
      ["core", "listening", "reading", "speaking", "writing"].forEach(s => {
        const x = rec[s];
        if (x && CUT[s]) { lv[s] = x.cefr; best[s] = Math.max(best[s] || 0, x.score); }
        const cls = !x ? "na" : ["B2", "C"].includes(x.cefr) ? "ok" : x.cefr === "B1" ? "warn" : x.cefr ? "err" : "";
        tds += `<td class="${cls}">${x ? x.score + (x.cefr ? ` (${x.cefr})` : "") : "–"}</td>`;
      });
      const ov = overall(lv), part = secsOf(t).join() !== ALL_SECS.join();
      rows += `<tr><td><button class="link" data-t="${t.id}">${esc(tname(t))}</button></td>${tds}<td class="${ov === "B2" ? "ok" : part ? "na" : "warn"}">${ov || (part ? "(chỉ " + secsOf(t).map(s => SHORT[s]).join("+") + ")" : "(làm đủ 4 kỹ năng)")}</td></tr>`;
    });
    const cls = Object.entries(D.teacher.CLASS_SCORES || {}).map(([s, [sc, src]]) => {
      if (CUT[s] && !(s in best)) best[s] = sc;
      return `• ${NAMES[s]}: ${sc}/50${CUT[s] ? " → " + cefr(s, sc) : ""} (${esc(src)})`;
    });
    const tips = ["listening", "reading", "speaking", "writing"].map(s => {
      const b2 = CUT[s][2];
      return !(s in best) ? `• ${NAMES[s]}: chưa thi thử – làm ít nhất 1 đề.` : best[s] >= b2 ? `• ${NAMES[s]}: ✔ đã đạt B2 (${best[s]}/50).`
        : `• ${NAMES[s]}: tốt nhất ${best[s]}/50 – cần ${b2} cho B2 (thiếu ${b2 - best[s]} điểm).`;
    });
    main().innerHTML = `<div class="b2title">🏁 THI THỬ APTIS CỦA KHOÁ – ${T.length} ĐỀ</div>
      <p class="muted small">Đề 1–7: sách 'Đề APTIS' của EduLife (đáp án, bài mẫu, file nghe thật của khoá). Đề 8–12: đề luyện 'Gram + Voc' (chỉ Ngữ pháp & Từ vựng).
      Đề 13: Reading + Listening Test 1 của lớp. Chọn đề ở ô trên, bấm từng phần – mỗi phần có đồng hồ đúng giờ thi.</p>
      <h3 class="b2h">📊 Kết quả các lần thi thử (thang 0–50 → CEFR theo điểm chuẩn khoá)</h3>
      <div class="b2tbl"><table><tr><th>Đề</th><th>NP&amp;TV</th><th>Nghe</th><th>Đọc</th><th>Nói</th><th>Viết</th><th>Tổng</th></tr>${rows}</table></div>
      <h3 class="b2h">🏫 Điểm bài tập trên lớp EduLife (mốc thật của bạn)</h3><p>${cls.join("<br>")}<br>• Nói &amp; Viết: giáo viên chỉ nhận xét, không chấm điểm. Ưu tiên số 1: NGHE.</p>
      <h3 class="b2h">🎯 Còn thiếu gì để đạt B2?</h3><p>${tips.join("<br>")}<br>• Quy tắc khoá: 2 kỹ năng B2 + 2 kỹ năng B1 (không kỹ năng nào dưới B1) = B2. Nói và Viết dễ lên B2 nhất nhờ template.</p>
      <p class="muted">📕 Sổ lỗi sai đang có ${P.mistakes.length} câu – bấm “Sổ lỗi sai” để ôn lại trước khi thi đề tiếp.</p>
      <p class="muted small">Tiến độ lưu trong máy và theo tài khoản ${esc(PDAuth.session.email)} – học máy khác vẫn tiếp tục được.</p>`;
    main().querySelectorAll("[data-t]").forEach(b => { b.onclick = () => { X.test = +b.dataset.t; $("#b2Test").value = X.test; PD.toast(`Đã chọn ${b.textContent} – bấm phần muốn thi ở thanh trên.`); }; });
  }
  function mistakes() {
    stopAll();
    const book = P.mistakes, N = { grammar: "Ngữ pháp", vocab: "Từ vựng", reading: "Đọc", listening: "Nghe" };
    let h = `<div class="b2title">📕 SỔ LỖI SAI – ôn lại những câu đã làm sai</div>`;
    if (!book.length) h += `<p>Chưa có câu sai nào – hãy làm một phần thi thử.</p>`;
    Object.keys(N).forEach(s => {
      const it = book.filter(m => m.sec === s);
      if (!it.length) return;
      h += `<h3 class="b2h">${N[s]} (${it.length} câu)</h3>` + it.slice(-80).reverse().map(m =>
        `<div class="b2mis"><div>[Đề ${m.test}] ${esc(m.q)}</div><span class="err">bạn chọn: ${esc(m.your)}</span> · <span class="ok">đúng: ${esc(m.right)}</span></div>`).join("");
    });
    if (book.length) h += `<button class="pill danger" id="b2MisClr">🗑 Xoá sổ lỗi sai</button>`;
    main().innerHTML = h;
    const c = $("#b2MisClr");
    if (c) c.onclick = () => { if (confirm("Xoá toàn bộ sổ lỗi sai?")) { P.mistakes = []; saveP(); mistakes(); } };
  }

  // ------------------------------------------------------------------ 👑 chủ app: email được ôn B2
  async function adminPanel(box) {
    if (!box) return;
    box.innerHTML = `<h3>🎓 Ôn B2 – email được phép</h3><p class="muted small">Chỉ các email này (và chủ app) mở được phần Ôn B2 (đề, đáp án, file nghe có bản quyền của khoá EduLife) – chỉ thêm người ĐÃ MUA khoá. Người khác có tài khoản vẫn dùng Phiên dịch, Phụ đề, Đọc văn bản.</p><p class="muted">Đang tải…</p>`;
    const render = j => {
      box.innerHTML = `<h3>🎓 Ôn B2 – email được phép</h3>
        <p class="muted small">Chỉ các email này (và chủ app) mở được phần Ôn B2 (đề, đáp án, file nghe có bản quyền của khoá EduLife) – chỉ thêm người ĐÃ MUA khoá. Người khác có tài khoản vẫn dùng Phiên dịch, Phụ đề, Đọc văn bản.</p>
        ${j.list.map(e => `<div class="urow"><span>${esc(e)}</span><button class="pill danger" data-del="${esc(e)}">Bỏ</button></div>`).join("") || "<p class='muted'>Chưa có email nào.</p>"}
        <form id="b2AddF" class="b2add"><input id="b2AddE" type="email" placeholder="Thêm email…" required><button class="pill primary">Thêm</button></form>`;
      box.querySelectorAll("[data-del]").forEach(b => { b.onclick = () => { if (confirm("Bỏ quyền Ôn B2 của " + b.dataset.del + "?")) op("del", b.dataset.del); }; });
      $("#b2AddF").onsubmit = ev => { ev.preventDefault(); op("add", $("#b2AddE").value); };
      document.querySelectorAll("#adminList .urow[data-email]").forEach(r => {
        const em = r.dataset.email.toLowerCase(), on = j.list.includes(em);
        let b = r.querySelector("[data-b2t]");
        if (!b) { b = document.createElement("button"); b.className = "pill"; b.dataset.b2t = "1"; (r.querySelector(".ubtns") || r).appendChild(b); }
        b.textContent = on ? "🎓 Bỏ B2" : "🎓 Cho ôn B2";
        b.onclick = () => op(on ? "del" : "add", em);
      });
    };
    const op = async (o, email) => {
      try { render(await call("b2admin", o ? { op: o, email } : {})); }
      catch (e) { box.insertAdjacentHTML("beforeend", `<p class="err">${esc(e.message)}</p>`); }
    };
    op();
  }

  window.PDB2 = { open, adminPanel, get data() { return D; }, get prog() { return P; }, writingCheck, speakingFeedback,
    api: { get D() { return D; }, get P() { return P; }, saveP, img, fillImgs, esc, beep, words, writingCheck, speakingFeedback,
      call, goMock, LS, stopMock: () => { if (X.deadline || X.speak) stopAll(); } },
    _test: { setKey(k) { LS.set("pd_b2k", { uid: PDAuth.session.uid, key: k }); }, X } };
})();

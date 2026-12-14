/* Phiên Dịch AI – 👩‍🏫 Gia sư Aptis B2 trên web (chuyển từ bản máy tính: app/tutor/ui.py, progress.py, plan.py, coach.py).
   Nằm trong thẻ 🎓 Ôn B2, dùng chung nội dung ĐÃ MÃ HOÁ và tiến độ của b2.js (PDB2.api) – chỉ email được chủ app cho phép mới mở.
   Trang: 🏠 Hôm nay (nhiệm vụ, XP, chuỗi ngày, lời gia sư) · 🎤 Nói (ghi âm, chấm theo template, nhại theo, thi thử 12 phút)
   · 📜 Template (nghe + nhắc lại, chấm % giống) · ✍ Viết (chấm theo tiêu chí khoá, sửa ngữ pháp online, bài mẫu)
   · 🎧 Nghe (file nghe thật của khoá, 2 lượt) · 📖 Đọc · 🧩 Ngữ pháp & Từ vựng (25 câu, bài tập từ, thẻ từ ôn ngắt quãng)
   · 🗓 Lộ trình & thành tích. Tiến độ gia sư nằm trong P.tutor – đồng bộ theo tài khoản cùng phần Thi thử. */
"use strict";
(() => {
  const $ = s => document.querySelector(s);
  let A = null, PD = null;
  const esc = s => A.esc(s);
  const D = () => A.D;
  const C = k => D()["content_" + k];
  const M = () => $("#tuMain");
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dOf = s => new Date(s + "T00:00:00");
  const todayS = () => ymd(new Date());
  const nowS = () => { const d = new Date(); return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  const addDays = (s, n) => { const d = dOf(s); d.setDate(d.getDate() + n); return ymd(d); };
  const diffDays = (a, b) => Math.round((dOf(a) - dOf(b)) / 864e5);
  const fmtD = s => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
  const mmss = s => { s = Math.max(0, Math.ceil(s)); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const plain = en => en.replace(/…/g, " ").replace(/\.\.\./g, " ").replace(/\s+/g, " ").replace(/^[ ,]+|[ ,]+$/g, "");
  const toast = (m, ms) => PD.toast(m, ms);
  const NAMES = { core: "Ngữ pháp & Từ vựng", reading: "Đọc", listening: "Nghe", speaking: "Nói", writing: "Viết" };
  const bandCls = b => b === "B2" || b === "C" ? "ok" : b === "B1" ? "warn" : "err";

  // trạng thái các trang (giữ khi chuyển qua lại)
  const T = { tab: "home", run: null, busy: false, lastRec: null, audio: null, wrT: 0,
    sp: { part: 1, idx: 0 }, tp: "", wr: { part: "1", set: 0, draft: {}, mock: null, boxes: [], deadline: 0 },
    li: { part: 1, q: 0, slow: false, plays: {} }, rd: { part: 1, set: 0 },
    gv: { sub: "gram", order: null, i: 0, score: 0, checked: false, set: 0 }, fc: { queue: [], cur: null } };

  // ================================================================== tiến độ (progress.py)
  const LEVELS = [[0, "A1 – Tập sự 🐣"], [300, "A2 – Khởi động 🚶"], [900, "B1 – Vững vàng 🏃"], [1800, "B1+ – Bứt phá 🚴"],
    [2800, "B2 – Chiến binh ⚔️"], [4000, "B2+ – Cao thủ 🏆"]];
  const BOX_DAYS = [0, 1, 2, 4, 7, 15]; // thẻ nhớ Leitner: ô 0..5 -> ôn lại sau n ngày
  function pr() {
    const P = A.P, t = P.tutor = P.tutor || {};
    t.xp = t.xp || 0; t.days = t.days || {}; t.cards = t.cards || {}; t.badges = t.badges || [];
    ["speaking", "writing", "scores"].forEach(k => { t[k] = t[k] || []; });
    return t;
  }
  function save() {
    const t = pr(), old = addDays(todayS(), -60); // giữ gọn (máy chủ lưu tối đa ~96 KB / người)
    Object.keys(t.days).forEach(k => { if (k < old) delete t.days[k]; });
    A.saveP();
  }
  function day(s) { const t = pr(), k = s || todayS(); return t.days[k] = t.days[k] || { xp: 0, counts: {}, done: [] }; }
  function addXp(n, kind, count) {
    const t = pr(), d = day();
    t.xp += n; d.xp += n;
    if (kind) d.counts[kind] = (d.counts[kind] || 0) + (count || 1);
    save();
  }
  function level() {
    const xp = pr().xp;
    let i = 0;
    LEVELS.forEach((l, k) => { if (xp >= l[0]) i = k; });
    const nx = LEVELS[i + 1];
    return { name: LEVELS[i][1], xp, prev: LEVELS[i][0], next: nx ? nx[0] : null, nextName: nx ? nx[1] : null };
  }
  function streak() {
    const days = pr().days, ok = s => days[s] && days[s].xp > 0;
    let n = 0, cur = todayS();
    if (!ok(cur)) cur = addDays(cur, -1); // hôm nay chưa học vẫn giữ chuỗi tới hết ngày
    while (ok(cur)) { n++; cur = addDays(cur, -1); }
    return n;
  }
  const studiedYesterday = () => { const d = pr().days[addDays(todayS(), -1)]; return !!(d && d.xp > 0); };
  const countToday = k => day().counts[k] || 0;
  const missionDone = m => day().done.includes(m);
  function completeMission(m, xp) { const d = day(); if (d.done.includes(m)) return false; d.done.push(m); addXp(xp); return true; }
  function badge(name) { const t = pr(); if (t.badges.includes(name)) return false; t.badges.push(name); save(); return true; }
  function log(kind, e) { const t = pr(); t[kind].push(Object.assign({}, e, { date: nowS() })); t[kind] = t[kind].slice(-60); save(); }
  function dueCards(ws, n) {
    const c = pr().cards, td = todayS(), due = [], fresh = [];
    ws.forEach(w => { const x = c[w]; if (!x) fresh.push(w); else if (x.due <= td) due.push(w); });
    return due.concat(fresh).slice(0, n);
  }
  function reviewCard(w, ok) {
    const c = pr().cards, box = ok ? Math.min(5, ((c[w] || {}).box || 0) + 1) : 0;
    c[w] = { box, due: addDays(todayS(), BOX_DAYS[box]) };
    save();
  }
  const knownWords = () => Object.values(pr().cards).filter(c => c.box >= 3).length;
  const tplHits = g => new Set(((day().tpl_hits || {})[g]) || []);
  function addTplHit(g, k) {
    const d = day(); d.tpl_hits = d.tpl_hits || {};
    const h = d.tpl_hits[g] = d.tpl_hits[g] || [];
    if (!h.includes(k)) { h.push(k); save(); }
  }

  // ================================================================== lộ trình (plan.py)
  function planFor() {
    const PL = D().plan, all = PL.ALL_DAYS, i = Math.max(0, Math.min(diffDays(todayS(), PL.START), all.length - 1));
    return { week: all[i][0], missions: all[i][1], dayNo: i + 1, i, total: all.length };
  }
  const daysLeft = () => [diffDays(D().plan.DEADLINE, todayS()), diffDays(D().plan.EXAM_TARGET, todayS())];
  function checkMissions() {
    planFor().missions.forEach(([mid, label, target, xp]) => {
      if (!missionDone(mid) && mid !== "review" && mid !== "exam" && countToday(mid) >= target && completeMission(mid, xp))
        toast(`🎉 Hoàn thành nhiệm vụ: ${label} (+${xp} XP)`, 6000);
    });
  }
  function award(xp, kind, count, msg) {
    addXp(xp, kind, count || 1);
    if (msg) toast(`+${xp} XP – ${msg}`);
    checkMissions();
    head();
  }
  function mockDone(sec, id, s50, xp) { // b2.js gọi khi nộp một phần Thi thử
    if (!A || !A.P) return;
    log("scores", { kind: "mock_" + sec, test: id, score: s50 });
    award(xp, `full:${sec}#${id}`, 1, `thi thử ${NAMES[sec] || sec} đề ${id}`);
  }

  // ================================================================== lời gia sư (coach.tutor_message)
  const PRAISE = [
    "Giỏi quá! Cứ đà này thì B2 chỉ là chuyện thời gian thôi. 💪",
    "Tuyệt vời! Hôm nay bạn đã hơn hôm qua một chút – đó chính là bí quyết.",
    "Gia sư 20 năm nghề nói thật: người chăm như bạn hiếm lắm. Giữ lửa nhé! 🔥",
    "Xuất sắc! Thêm vài ngày như thế này là phát âm của bạn khác hẳn.",
    "Hay lắm! Mỗi câu bạn nói hôm nay là một viên gạch xây chứng chỉ B2."];
  const PUSH = [
    "Hôm qua bạn nghỉ rồi đấy. Hôm nay KHÔNG được nghỉ nữa – chỉ 15 phút thôi, bắt đầu ngay!",
    "Còn {left} ngày là đến hạn 30/12. Lệ phí thi 2 triệu – đừng để tiền rơi vì lười nhé!",
    "Gia sư đang nhìn đây 👀. Mở phần Nói, ghi âm 3 câu Part 1 rồi hẵng làm việc khác.",
    "Người thi đỗ B2 không giỏi hơn bạn – họ chỉ không bỏ buổi nào. Vào học thôi!",
    "Chuỗi ngày học đang chờ bạn giữ. Mất chuỗi là phải đếm lại từ 1 đó!"];
  const LURE = [
    "Làm xong nhiệm vụ hôm nay được thưởng {xp} XP – sắp lên cấp '{next}' rồi! 🎁",
    "Chỉ cần 10 phút: học 10 thẻ từ là đủ giữ chuỗi 🔥. Dễ mà!",
    "Thử thách nhỏ: nói Part 1 đủ 30 giây không ngừng. Làm được là bạn đã hơn 70% thí sinh!",
    "Tưởng tượng ngày cầm chứng chỉ B2 trên tay… Hôm nay góp thêm một bước nhé! 🏅"];
  const QUOTES = ["“Practice makes progress, not perfect.”", "“Small steps every day lead to big results.”",
    "“The expert in anything was once a beginner.”", "“Don't watch the clock; do what it does. Keep going.”"];
  const WELCOME = "Chào bạn! Mình là gia sư Aptis của bạn – 20 năm luyện thi, từng đưa rất nhiều học viên 'mất gốc' lên B2. " +
    "Còn {left} ngày, mỗi ngày chỉ cần 60 phút theo đúng nhiệm vụ bên dưới. Mình sẽ vừa dỗ vừa ép – " +
    "bạn chỉ cần bấm 'Làm ngay ▶' nhiệm vụ đầu tiên. Bắt đầu nào! 🚀";
  function tutorMessage(st, yest, done, total, left, nextName, xpLeft, first) {
    const f = s => s.replace("{left}", left).replace("{xp}", xpLeft || 50).replace("{next}", nextName || "B2+");
    if (first) return f(WELCOME);
    if (done >= total && total) return pick(PRAISE) + " Hôm nay đã hoàn thành – nghỉ ngơi xứng đáng! " + pick(QUOTES);
    if (!yest && st === 0 && done === 0) return f(pick(PUSH));
    if (done === 0) return f(pick(LURE));
    return `Đã xong ${done}/${total} nhiệm vụ – cố thêm chút nữa! ` + f(pick(LURE));
  }

  // ================================================================== micro, giọng đọc, nhận chữ
  const MIC = { stream: null, ctx: null, src: null, proc: null, take: null };
  async function micOpen() {
    if (MIC.stream) return;
    PD.unlockAudio();
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.resume) ctx.resume();
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) { try { ctx.close(); } catch (x) { /* */ } throw new Error("mic"); }
    const src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1);
    proc.onaudioprocess = ev => {
      ev.outputBuffer.getChannelData(0).fill(0);
      const d = ev.inputBuffer.getChannelData(0);
      let s = 0;
      for (let i = 0; i < d.length; i++) s += d[i] * d[i];
      const rms = Math.sqrt(s / d.length), m = $("#tuMeter");
      if (m) m.style.width = Math.min(100, rms * 900) + "%";
      const tk = MIC.take;
      if (!tk) return;
      const dt = d.length / ctx.sampleRate;
      tk.chunks.push(new Float32Array(d)); tk.len += d.length;
      if (rms > 0.015) { tk.voiced += dt; tk.sil = 0; if (tk.voiced > 0.25) tk.heard = true; } else tk.sil += dt;
    };
    src.connect(proc); proc.connect(ctx.destination);
    Object.assign(MIC, { stream, ctx, src, proc });
  }
  function micClose() {
    MIC.take = null;
    if (!MIC.stream) return;
    try { MIC.proc.onaudioprocess = null; MIC.proc.disconnect(); MIC.src.disconnect(); MIC.stream.getTracks().forEach(x => x.stop()); MIC.ctx.close(); } catch (e) { /* */ }
    Object.assign(MIC, { stream: null, ctx: null, src: null, proc: null });
    const el = $("#tuMeter"); if (el) el.style.width = "0";
  }
  const startTake = () => MIC.take = { chunks: [], len: 0, voiced: 0, sil: 0, heard: false, sr: MIC.ctx.sampleRate };
  async function stt(tk) { // khúc dài cắt 25 giây cho máy nhận chữ
    const pcm = PD.toPcm16(tk), step = 16000 * 2 * 25;
    let text = "";
    for (let o = 0; o < pcm.length; o += step) text += " " + await PD.sttServer(pcm.subarray(o, o + step), "en-US");
    return text.trim();
  }
  async function sayWait(text, lang, run) {
    PD.speakNow(text, lang || "en");
    await sleep(400);
    while (PD.isSpeaking() && !(run && run.abort)) await sleep(150);
  }
  let repCtx = null;
  function replay(tk) {
    stopReplay();
    if (!tk || !tk.len) return toast("Chưa có bài ghi âm – bấm ▶ BẮT ĐẦU TRẢ LỜI trước.");
    const ctx = repCtx = new (window.AudioContext || window.webkitAudioContext)(), buf = ctx.createBuffer(1, tk.len, tk.sr), ch = buf.getChannelData(0);
    let o = 0;
    tk.chunks.forEach(c => { ch.set(c, o); o += c.length; });
    const s = ctx.createBufferSource();
    s.buffer = buf; s.connect(ctx.destination); s.start();
    s.onended = () => { if (repCtx === ctx) stopReplay(); };
  }
  function stopReplay() { if (repCtx) { try { repCtx.close(); } catch (e) { /* */ } repCtx = null; } }
  // một việc dùng micro/loa tại một thời điểm
  function begin() {
    if (T.busy) { toast("Đang làm việc khác – bấm ■ Dừng trước đã."); return null; }
    T.busy = true;
    return T.run = { abort: false, finish: false, rec: false };
  }
  function end(run) { if (T.run === run) { T.busy = false; T.run = null; } }
  function stop() {
    if (T.run) T.run.abort = true;
    T.run = null; T.busy = false;
    micClose();
    try { PD && PD.stopSpeak(); } catch (e) { /* */ }
    if (T.audio) { try { T.audio.pause(); } catch (e) { /* */ } T.audio = null; }
    stopReplay();
    clearInterval(T.wrT); T.wrT = 0;
  }
  // nhắc lại 1 câu mẫu: bíp → ghi tới khi NÓI XONG (tự dừng) → nhận chữ → % giống (ui.repeat_after)
  async function repeatAfter(target, onState, endSil, run) {
    const maxSec = Math.max(8, A.words(target).length + 5);
    onState("⏳ Đang mở micro…", "muted");
    try { await micOpen(); } catch (e) { onState("Không mở được micro – cho phép micro cho trang này rồi thử lại.", "err"); return null; }
    if (run.abort) return null;
    A.beep(); await sleep(400);
    const tk = startTake(), t0 = Date.now();
    onState("🔴 NÓI ĐI… (nói xong tự dừng)", "err");
    while (!run.abort) {
      await sleep(150);
      const el = (Date.now() - t0) / 1000;
      if ((tk.heard && tk.sil >= endSil) || el >= maxSec || (el >= 6 && !tk.heard)) break;
    }
    micClose();
    if (run.abort) return null;
    onState("⏳ Đang chấm…", "muted");
    let said = "";
    if (tk.heard) { try { said = await stt(tk); } catch (e) { toast("Không chép được lời nói (cần Internet?): " + e.message, 6000); } }
    const [pct, missed] = similarity(target, said);
    return { pct, said, missed };
  }
  function similarity(model, said) { // % từ của câu mẫu nói đúng (theo thứ tự) + các từ bị thiếu
    const a = A.words(model).map(w => w.toLowerCase()), b = A.words(said).map(w => w.toLowerCase());
    if (!a.length) return [0, []];
    const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const hit = new Set();
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { hit.add(i); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
    }
    return [Math.round(100 * hit.size / n), a.filter((_, k) => !hit.has(k))];
  }

  // ================================================================== khung trang
  const TABS = [["home", "🏠 Hôm nay"], ["speak", "🎤 Nói"], ["tpl", "📜 Template"], ["write", "✍ Viết"], ["listen", "🎧 Nghe"],
    ["read", "📖 Đọc"], ["gv", "🧩 Ngữ pháp & Từ"], ["plan", "🗓 Lộ trình"]];
  function render(box) {
    A = window.PDB2.api; PD = window.PD;
    T.tab = A.LS.get("pd_tu_tab", "home");
    if (!TABS.some(t => t[0] === T.tab)) T.tab = "home";
    box.innerHTML = `<div id="tuRoot"><nav class="tunav">${TABS.map(([k, l]) => `<button class="pill" data-tu="${k}">${l}</button>`).join("")}
      <span id="tuHead" class="tuhead"></span></nav><div id="tuMain"></div></div>`;
    box.querySelectorAll("[data-tu]").forEach(b => { b.onclick = () => go(b.dataset.tu); });
    go(T.tab);
  }
  function go(tab, arg) {
    stop();
    T.tab = tab; A.LS.set("pd_tu_tab", tab);
    document.querySelectorAll("[data-tu]").forEach(b => b.classList.toggle("on", b.dataset.tu === tab));
    head();
    ({ home: pgHome, speak: pgSpeak, tpl: pgTpl, write: pgWrite, listen: pgListen, read: pgRead, gv: pgGv, plan: pgPlan })[tab](arg);
    const p = $(".panel[data-panel=b2]"); if (p) p.scrollTop = 0;
  }
  function head() { const h = $("#tuHead"); if (h && A && A.P) { const l = level(); h.textContent = `⭐ ${l.xp} XP · 🔥 ${streak()} ngày`; } }
  function refresh() { if (!$("#tuRoot")) return; if (!T.busy && T.tab === "home") pgHome(); else head(); }
  const seg = (list, cur, attr) => `<div class="tuseg">${list.map(([v, l]) => `<button class="pill${String(v) === String(cur) ? " on" : ""}" data-${attr}="${v}">${l}</button>`).join("")}</div>`;
  const bindSeg = (attr, fn) => M().querySelectorAll(`[data-${attr}]`).forEach(b => { b.onclick = () => fn(b.dataset[attr]); });

  // ================================================================== 🏠 HÔM NAY
  function pgHome() {
    const [left, examLeft] = daysLeft(), l = level(), st = streak(), pl = planFor(), PL = D().plan;
    const pct = l.next ? 100 * (l.xp - l.prev) / Math.max(1, l.next - l.prev) : 100;
    let done = 0;
    const rows = pl.missions.map(([mid, label, target, xp]) => {
      const ok = missionDone(mid);
      done += ok;
      const manual = mid === "review" || mid === "exam";
      const prog = manual || mid.startsWith("tpl") ? "" : ` (${Math.min(countToday(mid), target)}/${target})`;
      return `<div class="tumis${ok ? " ok" : ""}"><span>${ok ? "✅" : "⬜"} ${esc(label)}${prog} <small class="muted">+${xp} XP</small></span>` +
        (ok ? "" : manual ? `<button class="pill" data-man="${esc(mid)}" data-xp="${xp}">Đánh dấu đã làm</button>`
          : `<button class="pill primary" data-go="${esc(mid)}">Làm ngay ▶</button>`) + `</div>`;
    }).join("");
    const msg = tutorMessage(st, studiedYesterday(), done, pl.missions.length, left, l.nextName, l.next ? l.next - l.xp : null, pr().xp === 0);
    const sc = D().teacher.CLASS_SCORES, TS = D().teacher.SPEAKING;
    M().innerHTML = `
      <div class="b2title">${left >= 0 ? `Còn ${left} ngày đến hạn ${fmtD(PL.DEADLINE)} • đề xuất thi ngày ${fmtD(PL.EXAM_TARGET).slice(0, 5)} (còn ${Math.max(0, examLeft)} ngày)`
        : `Đã qua hạn ${fmtD(PL.DEADLINE)} – vẫn ôn đều để giữ phong độ!`}</div>
      <div class="tustats"><b>Cấp độ: ${esc(l.name)} (${l.xp} XP)</b><b class="tustreak">🔥 Chuỗi: ${st} ngày</b><b class="ok">📚 Đã thuộc ${knownWords()} từ</b></div>
      <div class="tubar"><i style="width:${pct.toFixed(1)}%"></i></div>
      <div class="tumsg"><div><b>👩‍🏫 Lời gia sư (20 năm dạy Aptis)</b><p>${esc(msg)}</p></div><button class="pill" id="tuSayMsg">🔊 Nghe</button></div>
      <h3 class="b2h">Ngày ${pl.dayNo}/${pl.total} – ${esc(pl.week.name)}</h3><p class="muted">Mục tiêu tuần: ${esc(pl.week.goal)}</p>
      <h3 class="b2h">Nhiệm vụ hôm nay (~60 phút) – làm xong mỗi nhiệm vụ được thưởng XP</h3>${rows}
      <h3 class="b2h">🏫 Lớp EduLife K2902 – điểm bài tập thật & lời dặn của giáo viên</h3>
      <p>Đọc ${sc.reading[0]}/50 (B2 ✔) • Nghe ${sc.listening[0]}/50 (B1 – cần 34 cho B2: <b>ƯU TIÊN SỐ 1</b>) • Ngữ pháp & Từ vựng ${sc.core[0]}/50 ✔</p>
      <p class="muted">Nói: ${esc(TS.all.slice(0, 2).join(" "))} Viết: bám đúng số từ (Email 2: 120–150), viết hoa + dấu chấm ở Part 1, ký tên cuối thư.</p>
      <h3 class="b2h">🎯 Chiến lược đạt B2 (theo quy tắc chấm của Aptis)</h3>
      <p>${Object.entries(C("grammar").TARGETS).map(([k, v]) => `• <b>${esc(k)}</b>: ${esc(v)}`).join("<br>")}</p>
      <p class="muted small">⏰ Nhắc học mỗi ngày: bản web không tự bật lên được như bản máy tính – hãy đặt báo thức hằng ngày trên điện thoại
      (ví dụ 20:00) và thêm trang này vào màn hình chính. Tiến độ lưu theo tài khoản ${esc(PDAuth.session.email)} – học máy nào cũng tiếp tục được.</p>`;
    $("#tuSayMsg").onclick = () => { PD.unlockAudio(); PD.speakNow(msg, "vi"); };
    M().querySelectorAll("[data-go]").forEach(b => { b.onclick = () => goto(b.dataset.go); });
    M().querySelectorAll("[data-man]").forEach(b => {
      b.onclick = () => { if (completeMission(b.dataset.man, +b.dataset.xp)) toast(`+${b.dataset.xp} XP`); head(); pgHome(); };
    });
  }
  function goto(mid) {
    const i = mid.indexOf(":"), kind = i < 0 ? mid : mid.slice(0, i), arg = i < 0 ? "" : mid.slice(i + 1);
    if (kind === "speak") return go("speak", { part: +arg || 1 });
    if (kind === "mock" && arg === "speaking") { go("speak"); return spMock(); }
    if (kind === "mock" && arg === "writing") return go("write", { part: "mock" });
    if (kind === "write") return go("write", { part: arg || "1" });
    if (kind === "listen") return go("listen", { part: +arg || 1 });
    if (kind === "read") return go("read", { part: +arg || 1 });
    if (kind === "tpl") return go("tpl", { group: arg });
    if (kind === "grammar" || kind === "vocab" || kind === "vocabset") return go("gv", { sub: { grammar: "gram", vocabset: "set", vocab: "card" }[kind] });
    if (kind === "full") { const [sec, num] = arg.split("#"); return A.goMock(+num, sec); }
    go("plan");
  }

  // ================================================================== 🎤 NÓI
  const SP_PARTS = [[1, "Part 1 – thông tin cá nhân (30s)"], [2, "Part 2 – tả tranh (45s)"], [3, "Part 3 – so sánh 2 tranh (45s)"], [4, "Part 4 – 1' chuẩn bị + 2' nói"]];
  function spItems(part) {
    const S = C("speaking");
    if (part === 1) return S.PART1.map(q => ({ part, q: q.q, model: q.model, img: null, scene: null, qi: 0, src: q.src }));
    const out = [];
    S["PART" + part].forEach(s => {
      if (part === 4) out.push({ part, q: s.qs.join(" / "), qs: s.qs, model: s.model, img: s.image, scene: "Ghi chú gợi ý: " + s.notes, qi: 0, src: s.src });
      else s.qs.forEach((q, i) => out.push({ part, q, model: s.models[i], img: s.image, scene: s.scene, qi: i, src: s.src }));
    });
    return out;
  }
  function spFormula(part, qi) {
    return {
      1: "A-R-E: Câu dẫn ý → Trả lời → Lý do (because…) → Ví dụ (For example…)",
      2: qi === 0 ? "Tả tranh: số người → tuổi → quan hệ → hoạt động (V-ing) → cảm xúc → trang phục → thời tiết → kết"
        : "A-R-E: Trả lời → Lý do → Ví dụ (kể chuyện dùng quá khứ đơn)",
      3: qi === 0 ? "So sánh: Let me compare → Both… → In the first picture… → In contrast… → kết" : "A-R-E: Trả lời → Lý do → Ví dụ",
      4: "1 phút ghi chú → I had three questions… → Firstly… → Moving to the second… → Regarding the last… → Thank you for listening.",
    }[part];
  }
  function pgSpeak(arg) {
    if (arg && arg.part) { T.sp.part = arg.part; T.sp.idx = 0; }
    const part = T.sp.part, items = spItems(part);
    if (T.sp.idx >= items.length) T.sp.idx = 0;
    M().innerHTML = seg(SP_PARTS, part, "sp") + `
      <div class="turow"><select id="tuSpSel" aria-label="Chọn câu hỏi">${items.map((it, i) => `<option value="${i}">${esc(it.q.slice(0, 110))} [${esc(it.src)}]</option>`).join("")}</select></div>
      <div class="turow"><button class="pill" id="tuSpMock">🏁 THI THỬ SPEAKING 12 PHÚT</button><span class="muted small">Giống thi thật: 4 phần liên tục, không dừng lại.</span></div>
      <div class="b2spk" id="tuSpBox"></div><div id="tuFb" class="tufb"></div>`;
    bindSeg("sp", v => { T.sp.part = +v; T.sp.idx = 0; go("speak"); });
    $("#tuSpSel").value = T.sp.idx;
    $("#tuSpSel").onchange = e => { if (T.busy) { e.target.value = T.sp.idx; return toast("Đang ghi âm – bấm ■ Dừng trước đã."); } T.sp.idx = +e.target.value; spShow(items[T.sp.idx]); };
    $("#tuSpMock").onclick = spMock;
    spShow(items[T.sp.idx]);
  }
  function spShow(it, label) {
    const S = C("speaking");
    $("#tuSpBox").innerHTML = `<div class="b2spq">${esc(label || "")}${it.part === 4 ? (it.qs || []).map((x, i) => `${i + 1}. ${esc(x)}`).join("<br>") : esc(it.q)}</div>
      ${it.scene ? `<p class="muted">${esc(it.scene)}</p>` : ""}${it.img ? `<img class="b2img" data-b2="${esc(it.img)}" alt="">` : ""}
      <div class="b2spbar"><b id="tuClock" class="tuclock">${mmss(S.TIMING[it.part])}</b><b id="tuState"></b><span class="meter"><i id="tuMeter"></i></span></div>
      <div class="tubar"><i id="tuBar"></i></div>
      <div class="tubtns"><button class="pill" id="tuSpSay">🔊 Nghe câu hỏi</button><button class="pill primary" id="tuSpGo">▶ BẮT ĐẦU TRẢ LỜI</button>
        <button class="pill danger" id="tuSpStop">■ Dừng</button><button class="pill" id="tuSpRep">🔁 Nghe lại bài mình</button>
        <button class="pill" id="tuSpModel">📗 Nghe bài mẫu</button><button class="pill" id="tuSpShadow">🗣 Nhại theo bài mẫu</button></div>`;
    A.fillImgs($("#tuSpBox"));
    $("#tuSpSay").onclick = () => { PD.unlockAudio(); PD.speakNow(it.q.replace(/ \/ /g, ". "), "en"); };
    $("#tuSpGo").onclick = () => spOne(it);
    $("#tuSpStop").onclick = () => { const r = T.run; if (!r) return; if (r.rec) r.finish = true; else stop(); state("Đã dừng.", "muted"); };
    $("#tuSpRep").onclick = () => replay(T.lastRec);
    $("#tuSpModel").onclick = () => { PD.unlockAudio(); PD.speakNow(it.model, "en"); };
    $("#tuSpShadow").onclick = () => spShadow(it);
    if (!label) $("#tuFb").innerHTML = `<div class="b2res"><p><b>Công thức khoá học:</b> ${esc(spFormula(it.part, it.qi))}</p>
      <p>Bấm ▶ BẮT ĐẦU: máy đọc câu hỏi → 3 giây đếm ngược → tiếng bíp → bạn nói. Nói HẾT GIỜ nhé! Bấm ■ Dừng nếu nói xong sớm.</p></div>`;
  }
  function state(t, cls) { const e = $("#tuState"); if (e) { e.textContent = t; e.className = cls || ""; } }
  async function countdown(sec, label, run) {
    const end_ = Date.now() + sec * 1000;
    while (!run.abort && !run.finish && Date.now() < end_) {
      state(label, "warn");
      const c = $("#tuClock"); if (c) c.textContent = mmss((end_ - Date.now()) / 1000);
      await sleep(250);
    }
    run.finish = false;
  }
  // đọc câu hỏi → (chuẩn bị) → 3-2-1 → bíp → ghi âm đủ giờ → nhận chữ → chấm (ui.sp_start/_sp_grade)
  async function spAnswer(it, run) {
    const S = C("speaking"), total = S.TIMING[it.part], prep = S.PREP[it.part];
    try { await micOpen(); } catch (e) { toast("Không mở được micro – cho phép micro cho trang này rồi thử lại.", 7000); return null; }
    state("Giám khảo đang đọc câu hỏi…", "muted");
    await sayWait(it.q.replace(/ \/ /g, ". "), "en", run);
    if (run.abort) return null;
    if (prep) await countdown(prep, "📝 1 phút ghi chú ý tưởng (When/Who/Where/What/How)…", run);
    for (let n = 3; n > 0 && !run.abort; n--) { state(`Chuẩn bị… ${n}`, "warn"); await sleep(1000); }
    if (run.abort) return null;
    A.beep(); await sleep(450);
    const tk = startTake(), t0 = Date.now();
    run.rec = true; run.finish = false;
    state("● ĐANG GHI ÂM – hãy nói!", "err");
    for (;;) {
      const el = (Date.now() - t0) / 1000;
      const c = $("#tuClock"), b = $("#tuBar");
      if (c) c.textContent = mmss(total - el);
      if (b) b.style.width = Math.min(100, 100 * el / total) + "%";
      if (run.abort || run.finish || el >= total) break;
      await sleep(100);
    }
    run.rec = false; MIC.take = null;
    if (run.abort) return null;
    A.beep();
    T.lastRec = tk;
    state("Đang chấm bài…", "muted");
    const speech = Math.min(tk.voiced * 1.3, tk.len / tk.sr);
    let text = "", err = "";
    if (speech > 0.5) { try { text = await stt(tk); } catch (e) { err = e.message; } }
    const f = A.speakingFeedback(it.part, it.qi, it.q, text, speech, total);
    log("speaking", { part: it.part, q: it.q.slice(0, 80), words: f.words, band: f.band, score: f.score, speech: Math.round(speech * 10) / 10 });
    return { f, text, speech, total, err };
  }
  function spFeedback(r, it) {
    const { f, text, speech, total } = r, TS = D().teacher.SPEAKING;
    const notes = (TS[String(it.part)] || []).concat(TS.all.slice(0, 2));
    state(`Ước lượng: ${f.band} (${f.score}/100)`, bandCls(f.band));
    $("#tuFb").innerHTML = `<div class="b2res"><div class="big">Ước lượng band: ${f.band} • ${f.score}/100</div>
      <p>Nói được ${Math.round(speech)}/${total} giây • ${f.words} từ • ${f.wpm} từ/phút • từ nối: ${esc(f.links.join(", ") || "chưa có")}</p>
      <p class="h">Bạn đã nói (máy nghe được):</p><p>${esc(text || (r.err ? `(không nhận được chữ: ${r.err})` : "(không nghe rõ – nói to, gần micro hơn)"))}</p>
      <p class="h">Đối chiếu template của khoá:</p>${f.checks.map(([ok, l]) => `<div class="${ok ? "ok" : "err"}">${ok ? "✔" : "✘"} ${esc(l)}</div>`).join("")}
      ${f.tips.length ? `<p class="h">Gia sư góp ý:</p>` + f.tips.map(x => `<div class="warn">• ${esc(x)}</div>`).join("") : ""}
      <p class="h">🏫 Cô giáo lớp K2902 đã nhận xét bài nói của bạn – nhớ sửa:</p>${notes.map(x => `<div class="warn">• ${esc(x)}</div>`).join("")}
      <p class="h">Bài mẫu (học thuộc + nhại theo):</p><div class="b2model">${esc(it.model)}</div></div>`;
    const xp = 10 + (f.band === "B1" || f.band === "B2" ? 5 : 0) + (speech >= 0.8 * total ? 5 : 0);
    award(xp, `speak:${it.part}`, 1, `bài nói Part ${it.part} (${f.band})`);
    if (f.band === "B2" && badge("Lần đầu đạt B2 khi nói")) toast("🏅 Huy hiệu mới: lần đầu tiên bài nói đạt B2! Gia sư tự hào lắm! 🎉", 8000);
  }
  async function spOne(it) {
    const run = begin(); if (!run) return;
    PD.unlockAudio();
    $("#tuSpGo").disabled = true;
    try {
      const r = await spAnswer(it, run);
      if (r) spFeedback(r, it);
    } finally { micClose(); end(run); const g = $("#tuSpGo"); if (g) g.disabled = false; }
  }
  async function spShadow(it) { // nghe 2 câu đầu bài mẫu → nhắc lại → % giống
    const run = begin(); if (!run) return;
    PD.unlockAudio();
    try {
      const sents = (it.model.match(/[^.!?]+[.!?]*/g) || []).map(s => s.trim()).filter(Boolean), chunk = sents.slice(0, 2).join(" ");
      $("#tuFb").innerHTML = `<div class="b2res"><div class="big">Nhại theo (Shadowing)</div><p>Nghe kỹ rồi nhắc lại y hệt sau tiếng bíp:</p><div class="b2model">${esc(chunk)}</div></div>`;
      state("🔊 Nghe câu mẫu…", "muted");
      await sayWait(chunk, "en", run);
      if (run.abort) return;
      const r = await repeatAfter(chunk, state, 2.0, run);
      if (!r) return;
      state(`Giống bài mẫu ${r.pct}%`, r.pct >= 80 ? "ok" : "warn");
      $("#tuFb").innerHTML = `<div class="b2res"><div class="big">Nhại theo: giống ${r.pct}%</div><p class="h">Câu mẫu:</p><div class="b2model">${esc(chunk)}</div>
        <p class="h">Bạn nói:</p><p>${esc(r.said || "(không nghe rõ)")}</p>
        <p class="h">Từ cần luyện phát âm:</p><p class="warn">${esc(r.missed.slice(0, 15).join(", ") || "Không có – xuất sắc! 🎉")}</p></div>`;
      award(r.pct >= 60 ? 5 : 2, "shadow", 1, `nhại theo ${r.pct}%`);
    } finally { micClose(); end(run); }
  }
  async function spMock() { // thi thử Speaking 12 phút: câu ngẫu nhiên từ ngân hàng câu của khoá
    if (T.busy) return toast("Đang ghi âm – bấm ■ Dừng trước đã.");
    if (!confirm("Thi thử đủ 4 Part (~12 phút) như phòng thi thật:\nPart 1: 3 câu × 30s • Part 2: 3 câu × 45s • Part 3: 3 câu × 45s • Part 4: 1' chuẩn bị + 2' nói.\n\nBắt đầu?")) return;
    const S = C("speaking"), s2 = pick(S.PART2), s3 = pick(S.PART3), s4 = pick(S.PART4);
    const steps = shuffle(S.PART1.slice()).slice(0, 3).map((q, i) => ({ part: 1, q: q.q, model: q.model, img: null, scene: null, qi: i }));
    s2.qs.forEach((q, i) => steps.push({ part: 2, q, model: s2.models[i], img: s2.image, scene: s2.scene, qi: i }));
    s3.qs.forEach((q, i) => steps.push({ part: 3, q, model: s3.models[i], img: s3.image, scene: s3.scene, qi: i }));
    steps.push({ part: 4, q: s4.qs.join(" / "), qs: s4.qs, model: s4.model, img: s4.image, scene: null, qi: 0 });
    const run = begin(); if (!run) return;
    PD.unlockAudio();
    const res = [];
    try {
      for (let k = 0; k < steps.length && !run.abort; k++) {
        const it = steps[k];
        spShow(it, `[THI THỬ – câu ${k + 1}/${steps.length} – Part ${it.part}]  `);
        $("#tuSpBox").scrollIntoView({ block: "start" });
        const r = await spAnswer(it, run);
        if (!r) break;
        spFeedback(r, it);
        res.push({ part: it.part, q: it.q, band: r.f.band, score: r.f.score });
        await sleep(1500);
      }
    } finally { micClose(); end(run); }
    if (res.length < steps.length) return;
    const avg = res.reduce((a, x) => a + x.score, 0) / res.length, band = avg >= 75 ? "B2" : avg >= 55 ? "B1" : avg >= 35 ? "A2" : "A1";
    $("#tuFb").innerHTML = `<div class="b2res"><div class="big">KẾT QUẢ THI THỬ SPEAKING: ước lượng ${band} (${Math.round(avg)}/100)</div>
      ${res.map(x => `<div class="${bandCls(x.band)}">Part ${x.part} • ${x.band} (${x.score}) • ${esc(x.q.slice(0, 80))}</div>`).join("")}</div>`;
    $("#tuFb").scrollIntoView({ block: "start" });
    log("scores", { kind: "mock_speaking", band, score: Math.round(avg) });
    award(80, "mock:speaking", 1, "hoàn thành thi thử Speaking");
    badge("Hoàn thành thi thử Speaking");
  }

  // ================================================================== 📜 TEMPLATE
  const tplGroups = () => Object.keys(C("speaking").TEMPLATES).concat(Object.keys(C("writing").TEMPLATES).map(k => "[Viết] " + k));
  const tplLines = g => g.startsWith("[Viết] ") ? (C("writing").TEMPLATES[g.slice(7)] || []).map(x => [x, ""]) : C("speaking").TEMPLATES[g] || [];
  function pgTpl(arg) {
    const gs = tplGroups();
    if (arg && arg.group) T.tp = arg.group;
    if (!gs.includes(T.tp)) T.tp = gs[0];
    const g = T.tp, lines = tplLines(g), hits = tplHits(g);
    M().innerHTML = `<div class="turow"><select id="tuTpG" aria-label="Nhóm template">${gs.map(x => `<option>${esc(x)}</option>`).join("")}</select>
        <button class="pill" id="tuTpAll">🔊 Đọc cả nhóm</button><button class="pill danger" id="tuTpStop">■</button><b id="tuTpInfo"></b></div>
      <p class="muted small">Khoá học yêu cầu HỌC THUỘC các mẫu câu này. Bấm 🔊 để nghe, 🗣 rồi chờ tiếng bíp và nói (nói xong máy tự dừng,
      tự chấm % giống). Mỗi câu ≥ 80% = thuộc; thuộc cả nhóm = hoàn thành nhiệm vụ.</p><span class="meter"><i id="tuMeter"></i></span>
      ${lines.map(([en, vi], i) => `<div class="tutpl" data-k="${i}"><button class="pill" data-say="${i}" aria-label="Nghe">🔊</button><button class="pill" data-try="${i}" aria-label="Nói theo">🗣</button>
        <div><div class="en">${esc(en)}</div>${vi ? `<div class="muted small">${esc(vi)}</div>` : ""}<div class="res${hits.has(i) ? " ok" : ""}">${hits.has(i) ? "✔ đã thuộc (hôm nay)" : ""}</div></div></div>`).join("")}`;
    $("#tuTpG").value = g;
    $("#tuTpG").onchange = e => { T.tp = e.target.value; go("tpl"); };
    $("#tuTpAll").onclick = () => { PD.unlockAudio(); PD.speakNow(lines.map(([e]) => plain(e)).join(" ... "), "en"); };
    $("#tuTpStop").onclick = () => stop();
    M().querySelectorAll("[data-say]").forEach(b => { b.onclick = () => { PD.unlockAudio(); PD.speakNow(plain(lines[+b.dataset.say][0]), "en"); }; });
    M().querySelectorAll("[data-try]").forEach(b => { b.onclick = () => tpTry(g, +b.dataset.try); });
    tpProgress(g);
  }
  function tpProgress(g) {
    const n = tplLines(g).length, done = tplHits(g).size, e = $("#tuTpInfo");
    if (!e) return;
    e.textContent = `Hôm nay: ${done}/${n} câu đạt ≥ 80%` + (n && done >= n ? " – HOÀN THÀNH 🎉" : "");
    e.className = n && done >= n ? "ok" : "warn";
  }
  async function tpTry(g, k) {
    const run = begin(); if (!run) return;
    PD.unlockAudio();
    const n = tplLines(g).length, target = plain(tplLines(g)[k][0]);
    const st = (t, c) => { const e = M() && M().querySelector(`.tutpl[data-k="${k}"] .res`); if (e) { e.textContent = t; e.className = "res " + (c || ""); } };
    try {
      const r = await repeatAfter(target, st, 1.6, run);
      if (!r) return;
      if (!r.said) return st("😶 Không nghe thấy bạn nói – bấm 🗣 lại, nói to, rõ ngay sau tiếng bíp", "err");
      if (r.pct >= 80) st(`✔ ${r.pct}% – giỏi lắm!`, "ok");
      else st(`${r.pct}% • luyện lại: ${r.missed.slice(0, 5).join(", ")} (máy nghe: “${r.said.slice(0, 60)}”)`, "warn");
      const before = tplHits(g).size;
      if (r.pct >= 80) addTplHit(g, k);
      const after = tplHits(g).size;
      tpProgress(g);
      if (before < n && n <= after) award(20, `tpl:${g}`, 1, "thuộc cả nhóm template! 🎉");
      else award(r.pct >= 50 ? 2 : 1, "tplline", 1);
    } finally { end(run); }
  }

  // ================================================================== ✍ VIẾT
  const WR_PARTS = [["1", "Part 1 (1–5 từ)"], ["2", "Part 2 (20–30 từ)"], ["3", "Part 3 (chat 30–40 từ)"], ["4", "Part 4 (2 email)"], ["mock", "🏁 THI THỬ 50 phút"]];
  const WR_TIP = {
    1: "trả lời trực tiếp 1–5 từ, viết hoa chữ đầu, có dấu chấm.",
    2: "A-R-E: trả lời + lý do (because…) + ví dụ bản thân; 20–30 từ (B2: 30–35).",
    3: "Câu 1 chào + giới thiệu tên. Mỗi câu A-R-E 30–40 từ (B2: 40–50).",
    4: "Thư 1 thân mật 50–75 từ; thư 2 trang trọng 120–170 từ, KHÔNG viết tắt, ký 'Yours faithfully'." };
  const WR_MIN = { 1: 3, 2: 7, 3: 10, 4: 30, mock: 50 };
  function wrSets() {
    const W = C("writing"), part = T.wr.part;
    if (part !== "mock") {
      const list = W["PART" + part];
      if (T.wr.set >= list.length) T.wr.set = 0;
      return [[part, list[T.wr.set], `w${part}_${T.wr.set}`]];
    }
    if (!T.wr.mock) T.wr.mock = ["1", "2", "3", "4"].map(p => [p, Math.floor(Math.random() * W["PART" + p].length)]);
    return T.wr.mock.map(([p, i]) => [p, W["PART" + p][i], `m${p}`]);
  }
  function wrRender(part, s, key, boxes) {
    let h = s.context ? `<p class="muted">${esc(s.context)}</p>` : "";
    const ta = (kind, q, rows) => {
      const id = `tuW_${key}_${boxes.length}`;
      boxes.push({ kind, q, id });
      return `<p class="tuq">${esc(q).replace(/\n/g, "<br>")}</p><textarea class="tuta" id="${id}" rows="${rows}" spellcheck="false">${esc(T.wr.draft[id] || "")}</textarea>`;
    };
    if (part === "1" || part === "3") s.qs.forEach(q => { h += ta(part, q, part === "1" ? 1 : 3); });
    else if (part === "2") h += ta("2", s.q, 5);
    else h += `<div class="b2text">${esc(s.email).replace(/\n/g, "<br>")}</div>` + ta("4a", s.task_a, 5) + ta("4b", s.task_b, 10);
    return h;
  }
  function pgWrite(arg) {
    if (arg && arg.part) { T.wr.part = String(arg.part); T.wr.set = 0; }
    const part = T.wr.part, W = C("writing"), sets = wrSets(), boxes = [];
    let body = "";
    sets.forEach(([p, s, key]) => { body += (part === "mock" ? `<h3 class="b2h">——— WRITING PART ${p} ———</h3>` : "") + wrRender(p, s, key, boxes); });
    T.wr.boxes = boxes;
    M().innerHTML = seg(WR_PARTS, part, "wp") + `
      <div class="turow">${part !== "mock" ? `Đề: <select id="tuWrSet">${W["PART" + part].map((_, i) => `<option value="${i}">${i + 1}</option>`).join("")}</select>`
        : `<button class="pill" id="tuWrNew">🔀 Đổi bộ đề khác</button>`}
        <button class="pill" id="tuWrTime">⏱ Bắt đầu tính giờ (${WR_MIN[part]}')</button><b id="tuWrClock" class="tuclock"></b></div>
      <div id="tuWrBody">${body}</div><div id="tuWrCount" class="muted small"></div>
      <div class="tubtns"><button class="pill primary" id="tuWrCheck">✔ Chấm bài</button><button class="pill" id="tuWrLT">🌐 Sửa ngữ pháp online</button>
        <button class="pill" id="tuWrModel">📗 Bài mẫu</button><button class="pill" id="tuWrTpl">📋 Template</button><button class="pill danger" id="tuWrClr">🗑 Xoá bài</button></div>
      <div id="tuFb" class="tufb"><div class="b2res">${part === "mock" ? "<b>THI THỬ WRITING: 50 phút cho cả 4 Part.</b><br>Khoá gợi ý: làm Part 1 → Part 4 → quay lại Part 2, 3. Bấm ⏱ để bắt đầu."
        : `<b>Mẹo của khoá:</b> ${esc(WR_TIP[part])}`}</div></div>`;
    bindSeg("wp", v => { T.wr.part = v; T.wr.set = 0; go("write"); });
    if ($("#tuWrSet")) { $("#tuWrSet").value = T.wr.set; $("#tuWrSet").onchange = e => { T.wr.set = +e.target.value; go("write"); }; }
    if ($("#tuWrNew")) $("#tuWrNew").onclick = () => { if (!confirm("Đổi sang bộ đề khác (xoá bài đang viết)?")) return; T.wr.mock = null; Object.keys(T.wr.draft).forEach(k => { if (/^tuW_m/.test(k)) delete T.wr.draft[k]; }); go("write"); };
    M().querySelectorAll(".tuta").forEach(t => { t.oninput = () => { T.wr.draft[t.id] = t.value; wrCount(); }; });
    $("#tuWrTime").onclick = () => {
      clearInterval(T.wrT);
      T.wr.deadline = Date.now() + WR_MIN[part] * 60000;
      const tickW = () => {
        const c = $("#tuWrClock"); if (!c) { clearInterval(T.wrT); return; }
        const left = (T.wr.deadline - Date.now()) / 1000;
        c.textContent = mmss(left); c.classList.toggle("err", left < 60);
        if (left <= 0) { clearInterval(T.wrT); T.wrT = 0; toast("Hết giờ! Bấm ✔ Chấm bài để xem kết quả.", 7000); }
      };
      tickW(); T.wrT = setInterval(tickW, 500);
    };
    $("#tuWrCheck").onclick = wrCheck;
    $("#tuWrLT").onclick = wrLT;
    $("#tuWrModel").onclick = () => {
      const pairs = [];
      sets.forEach(([p, s]) => {
        if (p === "1" || p === "3") s.qs.forEach((q, i) => pairs.push([q, s.models[i]]));
        else if (p === "2") pairs.push([s.q, s.model]);
        else pairs.push(["Thư thân mật:", s.model_a], ["Thư trang trọng:", s.model_b]);
      });
      $("#tuFb").innerHTML = `<div class="b2res"><div class="big">Bài mẫu (viết theo template khoá):</div>${pairs.map(([q, m]) => `<p class="h">${esc(q)}</p><div class="b2model">${esc(m).replace(/\n/g, "<br>")}</div>`).join("")}</div>`;
    };
    $("#tuWrTpl").onclick = () => {
      $("#tuFb").innerHTML = `<div class="b2res"><div class="big">Template viết thư (học thuộc):</div>${Object.entries(W.TEMPLATES).map(([k, ls]) => `<p class="h">${esc(k)}</p>${ls.map(x => `<div>• ${esc(x)}</div>`).join("")}`).join("")}</div>`;
    };
    $("#tuWrClr").onclick = () => { if (!confirm("Xoá hết chữ trong các ô của đề này?")) return; boxes.forEach(b => { delete T.wr.draft[b.id]; const t = $("#" + b.id); if (t) t.value = ""; }); wrCount(); };
    wrCount();
  }
  const boxText = b => { const t = $("#" + b.id); return t ? t.value.trim() : ""; };
  function wrCount() {
    const e = $("#tuWrCount");
    if (e) e.textContent = "Số từ: " + T.wr.boxes.map(b => A.words(boxText(b)).length + " từ").join(" | ");
  }
  function wrCheck() {
    let total = 0, h = "";
    const shown = new Set(), TW = D().teacher.WRITING;
    T.wr.boxes.forEach(b => {
      const txt = boxText(b);
      if (!txt) { h += `<div class="err">✘ Bỏ trống: ${esc(b.q.slice(0, 60))}</div>`; total += 3; return; }
      const [, res] = A.writingCheck(b.kind, txt, b.q);
      h += `<p class="h">${esc(b.q.slice(0, 70))}</p>` + res.map(([lv, m]) => `<div class="${lv}">${lv === "ok" ? "✔" : lv === "warn" ? "⚠" : "✘"} ${esc(m)}</div>`).join("");
      total += res.filter(([lv]) => lv === "err").length;
      const notes = TW[b.kind];
      if (notes && notes.length && !shown.has(b.kind)) { shown.add(b.kind); h += `<div class="warn">🏫 Cô giáo lớp K2902 đã dặn: ${esc(notes.join(" "))}</div>`; }
    });
    const grade = total <= 1 ? "Tốt – gần chuẩn B2!" : total <= 4 ? "Khá – sửa các lỗi ✘" : "Cần sửa nhiều";
    $("#tuFb").innerHTML = `<div class="b2res"><div class="big">Kết quả: ${grade}</div>${h}<p class="muted small">Mẹo: bấm 🌐 để sửa ngữ pháp/chính tả chi tiết (cần Internet).</p></div>`;
    $("#tuFb").scrollIntoView({ block: "start" });
    const part = T.wr.part;
    clearInterval(T.wrT); T.wrT = 0;
    log("writing", { part, errors: total });
    award(part === "mock" ? 80 : 15 + (total <= 1 ? 10 : 0), part === "mock" ? "mock:writing" : `write:${part}`, 1, "bài viết");
  }
  async function wrLT() {
    const texts = T.wr.boxes.map(b => [b.q, boxText(b)]).filter(x => x[1]);
    if (!texts.length) return toast("Chưa viết gì để kiểm tra.");
    if (!confirm("Bài viết sẽ được gửi tới dịch vụ miễn phí LanguageTool (languagetool.org) để kiểm tra ngữ pháp/chính tả. Tiếp tục?")) return;
    const fb = $("#tuFb");
    fb.innerHTML = `<div class="b2res"><b>⏳ Đang kiểm tra ngữ pháp…</b></div>`;
    let h = `<div class="big">Sửa ngữ pháp & chính tả (LanguageTool)</div>`;
    try {
      for (const [q, txt] of texts) {
        const r = await fetch("https://api.languagetool.org/v2/check", { method: "POST", body: new URLSearchParams({ text: txt, language: "en-GB" }) });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const ms = (await r.json()).matches || [];
        h += `<p class="h">${esc(q.slice(0, 60))}: ${ms.length} lỗi</p>` + (ms.length ? ms.slice(0, 15).map(m =>
          `<div class="err">✘ '${esc(txt.substr(m.offset, m.length))}' → ${esc((m.replacements || []).slice(0, 3).map(x => x.value).join(", ") || "?")} <span class="muted">(${esc(m.message)})</span></div>`).join("")
          : `<div class="ok">✔ Không thấy lỗi!</div>`);
      }
    } catch (e) { h += `<div class="err">Không kết nối được LanguageTool: ${esc(e.message)}</div>`; }
    if ($("#tuFb") === fb) fb.innerHTML = `<div class="b2res">${h}</div>`;
  }

  // ================================================================== 🎧 NGHE
  const LI_PARTS = [[1, "Part 1 – 13 câu (B1)"], [2, "Part 2 – 4 người nói"], [3, "Part 3 – nam/nữ"], [4, "Part 4 – độc thoại"]];
  const playRow = key => `<div class="tuplay" data-key="${key}"><button class="pill primary" data-play="${key}">▶ NGHE</button><button class="pill" data-pstop="1" aria-label="Dừng">■</button>
    <span class="muted cnt">Còn ${T.li.plays[key] == null ? 2 : T.li.plays[key]} lượt nghe</span><div class="amsg small"></div></div>`;
  function pgListen(arg) {
    if (arg && arg.part) { T.li.part = arg.part; T.li.q = 0; }
    T.li.plays = {};
    M().innerHTML = seg(LI_PARTS, T.li.part, "lp") + `
      <label class="tuchk"><input type="checkbox" id="tuSlow"${T.li.slow ? " checked" : ""}> 🐢 Nghe chậm (người mới)</label>
      <p class="muted small">File nghe THẬT của khoá (đề mẫu Listening Part 1–4). Như thi thật: đọc câu hỏi + gạch chân từ khoá TRƯỚC, mỗi bài chỉ nghe
      tối đa 2 lần. Chú ý bẫy: not / but / however / instead. Thi thử 7 đề đầy đủ: trang 🏁 Thi thử.</p><div id="tuLi"></div>`;
    bindSeg("lp", v => { T.li.part = +v; T.li.q = 0; go("listen"); });
    $("#tuSlow").onchange = e => { T.li.slow = e.target.checked; if (T.audio) T.audio.playbackRate = T.li.slow ? 0.85 : 1; };
    liBody();
  }
  function liBody() {
    const LI = C("listening"), part = T.li.part, box = $("#tuLi");
    if (part === 1) {
      const i = T.li.q, it = LI.PART1[i];
      box.innerHTML = `<div class="tuseg">${LI.PART1.map((_, k) => `<button class="pill${k === i ? " on" : ""}" data-lq="${k}">Câu ${k + 1}</button>`).join("")}</div>
        <p class="tuq"><b>${i + 1}. ${esc(it.q)}</b></p>${playRow(`li_p1_${i}`)}
        <div class="b2opts col">${it.opts.map((o, k) => `<label><input type="radio" name="tuLi1" value="${k}"> ${"abc"[k]}. ${esc(o)}</label>`).join("")}</div>
        <div class="tubtns"><button class="pill primary" data-chk="1">✔ Kiểm tra</button><button class="pill" data-scr="1">📜 Xem lời thoại</button>
          <button class="pill" data-next="1">Câu tiếp ▶</button></div><div class="tuout"></div>`;
      box.querySelectorAll("[data-lq]").forEach(b => { b.onclick = () => { liStop(); T.li.q = +b.dataset.lq; liBody(); }; });
      const out = box.querySelector(".tuout");
      let done = false;
      box.querySelector("[data-chk]").onclick = () => {
        const v = box.querySelector("input[name=tuLi1]:checked");
        if (!v) return toast("Chọn một đáp án trước đã.");
        const ok = +v.value === it.ans;
        out.className = "tuout " + (ok ? "ok" : "err");
        out.textContent = (ok ? "✔ ĐÚNG! " : `✘ Chưa đúng. Đáp án: ${it.opts[it.ans]}. `) + it.why + `\nCâu then chốt: “${it.quote}”`;
        if (!done) { done = true; award(ok ? 3 : 1, "listen:1", 1); }
      };
      box.querySelector("[data-scr]").onclick = () => { out.className = "tuout"; out.textContent = it.script.map(([w, t]) => `${w}: ${t}`).join("\n"); };
      box.querySelector("[data-next]").onclick = () => { liStop(); T.li.q = Math.min(i + 1, LI.PART1.length - 1); liBody(); };
      return liBind(box, { [`li_p1_${i}`]: it.script });
    }
    if (part === 2 || part === 3) {
      const s = LI["PART" + part][0], opts = part === 2 ? s.opts : ["Man", "Woman", "Both"];
      const rows = part === 2 ? s.speakers : s.statements, ans = part === 2 ? s.ans : s.ans.map(a => opts.indexOf(a)), key = `li_p${part}`;
      box.innerHTML = `<p class="tuq"><b>${esc(s.title)}</b></p>${playRow(key)}
        ${rows.map((r, i) => `<div class="b2q"><div class="qt">${esc(r)}</div><select data-m="${i}"><option value="">— chọn —</option>${opts.map((o, k) => `<option value="${k}">${esc(o)}</option>`).join("")}</select></div>`).join("")}
        <div class="tubtns"><button class="pill primary" data-chk="1">✔ Kiểm tra</button><button class="pill" data-scr="1">📜 Xem lời thoại</button></div><div class="tuout"></div>`;
      const out = box.querySelector(".tuout");
      let done = false;
      box.querySelector("[data-chk]").onclick = () => {
        const good = ans.filter((a, i) => box.querySelector(`[data-m="${i}"]`).value === String(a)).length;
        out.className = "tuout";
        out.textContent = `Đúng ${good}/${ans.length}.\nĐáp án: ` + rows.map((r, i) => `${r} → ${opts[ans[i]]}`).join("; ") + `\n\n${s.why}`;
        box.querySelectorAll("[data-m]").forEach((sel, i) => { sel.classList.toggle("bad", sel.value !== String(ans[i])); });
        if (!done) { done = true; award(3 * good, `listen:${part}`, 1, `Listening Part ${part}: ${good}/${ans.length}`); }
      };
      box.querySelector("[data-scr]").onclick = () => { out.className = "tuout"; out.textContent = s.script.map(([, t]) => t).join("\n\n"); };
      return liBind(box, { [key]: s.script });
    }
    const scripts = {};
    box.innerHTML = LI.PART4.map((s, k) => {
      scripts[`li_p4_${k}`] = s.script;
      return `<div class="b2box" data-p4="${k}"><p class="tuq"><b>Bài ${k + 1}: ${esc(s.title)}</b></p>${playRow(`li_p4_${k}`)}
        ${s.qs.map(([q, opts], j) => `<p class="tuq">${esc(q)}</p><div class="b2opts col">${opts.map((o, x) => `<label><input type="radio" name="tuP4_${k}_${j}" value="${x}"> ${x + 1}. ${esc(o)}</label>`).join("")}</div>`).join("")}
        <div class="tubtns"><button class="pill primary" data-chk4="${k}">✔ Kiểm tra</button></div><div class="tuout"></div></div>`;
    }).join("");
    box.querySelectorAll("[data-chk4]").forEach(b => {
      let done = false;
      b.onclick = () => {
        const k = +b.dataset.chk4, s = LI.PART4[k], card = box.querySelector(`[data-p4="${k}"]`);
        const good = s.qs.filter(([, , a], j) => { const v = card.querySelector(`input[name=tuP4_${k}_${j}]:checked`); return v && +v.value === a; }).length;
        const out = card.querySelector(".tuout");
        out.className = "tuout";
        out.textContent = `Đúng ${good}/${s.qs.length}. Đáp án: ` + s.qs.map(([, o, a]) => o[a]).join(" | ") + `\n${s.why}`;
        if (!done) { done = true; award(4 * good, "listen:4", 1, `Listening Part 4: ${good}/${s.qs.length}`); }
      };
    });
    liBind(box, scripts);
  }
  function liBind(box, scripts) {
    box.querySelectorAll("[data-play]").forEach(b => { b.onclick = () => liPlay(b.dataset.play, scripts[b.dataset.play], b.closest(".tuplay")); });
    box.querySelectorAll("[data-pstop]").forEach(b => { b.onclick = liStop; });
  }
  function liStop() { if (T.audio) { try { T.audio.pause(); } catch (e) { /* */ } T.audio = null; } try { PD.stopSpeak(); } catch (e) { /* */ } }
  function liPlay(key, script, row) {
    const left = T.li.plays[key] == null ? 2 : T.li.plays[key];
    if (left <= 0) return toast("Thi thật chỉ được nghe 2 lần. Hãy chọn đáp án! (Xem lời thoại sau khi kiểm tra.)", 6000);
    T.li.plays[key] = left - 1;
    row.querySelector(".cnt").textContent = `Còn ${left - 1} lượt nghe`;
    liStop();
    PD.unlockAudio();
    const msg = row.querySelector(".amsg"), id = (D().tutor_audio || {})[key];
    const tts = () => PD.speakNow(script.map(([, t]) => t).join(" ... "), "en");
    if (!id) { msg.textContent = "Giọng máy đọc lời thoại."; return tts(); }
    const a = T.audio = new Audio(`https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`);
    a.defaultPlaybackRate = a.playbackRate = T.li.slow ? 0.85 : 1;
    a.preservesPitch = true;
    msg.textContent = "⏳ Đang tải file nghe của khoá…";
    a.onplaying = () => { a.playbackRate = T.li.slow ? 0.85 : 1; msg.textContent = "🔊 File nghe thật của khoá."; };
    a.onended = () => { msg.textContent = ""; };
    a.onerror = () => {
      if (T.audio !== a) return;
      msg.innerHTML = `Không tải được file nghe của khoá – máy đọc lời thoại thay. <a href="https://drive.google.com/file/d/${encodeURIComponent(id)}/view" target="_blank" rel="noopener">Mở file nghe trên Google Drive</a>`;
      T.audio = null; tts();
    };
    a.play().catch(() => {});
  }

  // ================================================================== 📖 ĐỌC
  const RD_PARTS = [[1, "Part 1 – chọn từ"], [2, "Part 2 – sắp xếp câu"], [3, "Part 3 – nối ý kiến"], [4, "Part 4 – nối tiêu đề"]];
  function pgRead(arg) {
    if (arg && arg.part) { T.rd.part = arg.part; T.rd.set = 0; }
    const R = C("reading"), part = T.rd.part, sets = R["PART" + part];
    if (T.rd.set >= sets.length) T.rd.set = 0;
    const s = sets[T.rd.set], getters = [];
    let h = "";
    if (part === 1) {
      s.items.forEach(([sent, opts, a, why], i) => {
        const [pre, post] = sent.split("___");
        h += `<div class="b2q">${esc(pre)}<select data-r="${i}"><option value="">…</option>${opts.map((o, k) => `<option value="${k}">${esc(o)}</option>`).join("")}</select>${esc(post || "")}</div>`;
        getters.push([() => M().querySelector(`[data-r="${i}"]`).value === String(a), `${sent.replace("___", opts[a].toUpperCase())} – ${why}`]);
      });
    } else if (part === 2) {
      const order = shuffle([0, 1, 2, 3, 4].slice(0, s.sentences.length));
      h += `<p><b>Câu 1 (cho sẵn):</b> ${esc(s.first)}</p><p class="muted small">Bấm ▲ ▼ để xếp các câu còn lại đúng thứ tự.</p>
        <div class="tuord">${order.map(i => `<div class="r" data-i="${i}"><span>${esc(s.sentences[i])}</span><button class="pill" data-mv="-1" aria-label="Lên">▲</button><button class="pill" data-mv="1" aria-label="Xuống">▼</button></div>`).join("")}</div>`;
      s.sentences.forEach((x, i) => getters.push([() => { const r = M().querySelectorAll(".tuord .r")[i]; return r && +r.dataset.i === i; }, `${i + 2}. ${x}`]));
      getters.push([() => true, "Mẹo: " + s.tip]);
    } else if (part === 3) {
      const ppl = Object.keys(s.people);
      h += Object.entries(s.people).map(([p, t]) => `<p class="h">Person ${esc(p)}</p><div class="b2text">${esc(t)}</div>`).join("");
      h += `<h3 class="b2h">Ai nói điều này?</h3>` + s.qs.map(([q, a, why], i) => {
        getters.push([() => M().querySelector(`[data-r="${i}"]`).value === a, `${q} → ${a}  (“${why}”)`]);
        return `<div class="b2q"><div class="qt">${esc(q)}</div><select data-r="${i}"><option value="">…</option>${ppl.map(p => `<option>${esc(p)}</option>`).join("")}</select></div>`;
      }).join("");
    } else {
      const letters = s.headings.map(x => x[0]);
      h += `<div class="b2box">${s.headings.map(x => `<div>${esc(x)}</div>`).join("")}</div>`;
      h += s.paragraphs.map(([p, a], i) => {
        getters.push([() => M().querySelector(`[data-r="${i}"]`).value === a, `Đoạn ${i + 1} → ${a}`]);
        return `<div class="b2q"><p class="h">Đoạn ${i + 1} – tiêu đề: <select data-r="${i}"><option value="">…</option>${letters.map(l => `<option>${esc(l)}</option>`).join("")}</select></p><div class="b2text">${esc(p)}</div></div>`;
      }).join("");
      getters.push([() => true, "Mẹo: " + s.tip]);
    }
    M().innerHTML = seg(RD_PARTS, part, "rp") + `<div class="turow">Bài: <select id="tuRdSet">${sets.map((_, i) => `<option value="${i}">${i + 1}</option>`).join("")}</select></div>
      <p class="muted small">Khoá dạy: đọc câu hỏi trước, gạch chân từ khoá, rồi mới tìm trong bài. Không bỏ trống câu nào!</p>
      <p class="b2sub">${esc(s.title)}</p>${h}<div class="tubtns"><button class="pill primary" id="tuRdChk">✔ Kiểm tra</button></div><div id="tuRdOut" class="tuout"></div>`;
    bindSeg("rp", v => { T.rd.part = +v; T.rd.set = 0; go("read"); });
    $("#tuRdSet").value = T.rd.set;
    $("#tuRdSet").onchange = e => { T.rd.set = +e.target.value; go("read"); };
    M().querySelectorAll("[data-mv]").forEach(b => {
      b.onclick = () => {
        const r = b.closest(".r"), d = +b.dataset.mv, sib = d < 0 ? r.previousElementSibling : r.nextElementSibling;
        if (sib) d < 0 ? sib.before(r) : sib.after(r);
      };
    });
    let done = false;
    $("#tuRdChk").onclick = () => {
      const res = getters.map(([g, info]) => [g(), info]), real = res.filter(([, info]) => !info.startsWith("Mẹo"));
      const good = real.filter(([ok]) => ok).length;
      $("#tuRdOut").innerHTML = `<div class="b2res"><div class="big">Đúng ${good}/${real.length}</div>${res.map(([ok, info]) => `<div class="${info.startsWith("Mẹo") ? "muted" : ok ? "ok" : "err"}">${info.startsWith("Mẹo") ? "💡" : ok ? "✔" : "✘"} ${esc(info)}</div>`).join("")}</div>`;
      if (!done) {
        done = true;
        award(3 * good + 5, `read:${part}`, 1, `Reading Part ${part}: ${good}/${real.length}`);
        log("scores", { kind: `read${part}`, good, total: real.length });
      }
    };
  }

  // ================================================================== 🧩 NGỮ PHÁP & TỪ VỰNG
  const GV_SUBS = [["gram", "Ngữ pháp (25 câu của khoá)"], ["set", "Bài tập từ vựng"], ["card", "🃏 Thẻ từ (ôn ngắt quãng)"]];
  function pgGv(arg) {
    if (arg && arg.sub) T.gv.sub = arg.sub;
    M().innerHTML = seg(GV_SUBS, T.gv.sub, "gs") + `<div id="tuGv"></div>`;
    bindSeg("gs", v => { T.gv.sub = v; go("gv"); });
    ({ gram: gvGram, set: gvSet, card: fcShow })[T.gv.sub]();
  }
  function gvGram() {
    const G = C("grammar").GRAMMAR, g = T.gv;
    if (!g.order) { g.order = shuffle(G.map((_, i) => i)); g.i = 0; g.score = 0; }
    const [q, opts] = G[g.order[g.i % G.length]];
    g.checked = false;
    $("#tuGv").innerHTML = `<p class="b2spq">Câu ${g.i + 1}. ${esc(q)}</p>
      <div class="b2opts col">${opts.map((o, k) => `<label><input type="radio" name="tuG" value="${k}"> ${"ABC"[k]}. ${esc(o)}</label>`).join("")}</div>
      <div class="tubtns"><button class="pill primary" id="tuGChk">✔ Kiểm tra</button><button class="pill" id="tuGNext">Câu tiếp ▶</button>
        <span class="muted">Điểm phiên này: ${g.score}/${g.i}</span></div><div id="tuGOut" class="tuout"></div>`;
    $("#tuGChk").onclick = () => {
      const v = $("#tuGv input[name=tuG]:checked");
      if (g.checked || !v) return v ? null : toast("Chọn một đáp án trước đã.");
      g.checked = true;
      const [, o, a, why] = G[g.order[g.i % G.length]], ok = +v.value === a;
      g.score += ok;
      const out = $("#tuGOut");
      out.className = "tuout " + (ok ? "ok" : "err");
      out.textContent = (ok ? "✔ Chính xác! " : `✘ Đáp án đúng: ${o[a]}. `) + why;
      award(ok ? 2 : 1, "grammar", 1);
    };
    $("#tuGNext").onclick = () => { g.i++; gvGram(); };
  }
  function gvSet() {
    const VS = C("grammar").VOCAB_SETS;
    if (T.gv.set >= VS.length) T.gv.set = 0;
    const s = VS[T.gv.set];
    $("#tuGv").innerHTML = `<div class="turow"><select id="tuVsSel">${VS.map((x, i) => `<option value="${i}">${esc(x.type)}</option>`).join("")}</select></div>
      <p class="b2sub">${esc(s.instr)}</p><p class="muted small">Danh sách: ${esc(s.pool.join(", "))}</p>
      ${s.items.map(([l], i) => `<div class="b2q"><div class="qt">${esc(l)}</div><select data-v="${i}"><option value="">…</option>${s.pool.map(p => `<option>${esc(p)}</option>`).join("")}</select></div>`).join("")}
      <div class="tubtns"><button class="pill primary" id="tuVsChk">✔ Kiểm tra</button></div><div id="tuVsOut" class="tuout"></div>`;
    $("#tuVsSel").value = T.gv.set;
    $("#tuVsSel").onchange = e => { T.gv.set = +e.target.value; gvSet(); };
    let done = false;
    $("#tuVsChk").onclick = () => {
      const good = s.items.filter(([, a], i) => $(`#tuGv [data-v="${i}"]`).value === a).length, out = $("#tuVsOut");
      out.className = "tuout " + (good >= s.items.length - 1 ? "ok" : "err");
      out.textContent = `Đúng ${good}/${s.items.length}.  Đáp án: ` + s.items.map(([l, a]) => `${l} → ${a}`).join(", ");
      if (!done) { done = true; award(2 * good + 3, "vocabset", 1, `từ vựng ${good}/${s.items.length}`); }
    };
  }
  function fcShow() {
    const FC = C("grammar").FLASHCARDS, f = T.fc;
    if (!f.cur) {
      if (!f.queue.length) f.queue = dueCards(FC.map(c => c[0]), 20);
      const w = f.queue.shift();
      f.cur = w ? FC.find(c => c[0] === w) : null;
    }
    const due = dueCards(FC.map(c => c[0]), 999).length;
    $("#tuGv").innerHTML = `<p class="muted">Thẻ cần ôn hôm nay: ${due} • Đã thuộc lâu dài: ${knownWords()}/${FC.length} từ</p>` + (f.cur
      ? `<div class="tucard"><div class="w">${esc(f.cur[0])}</div><div class="b" id="tuFcBack">(bấm 🔄 Lật thẻ để xem nghĩa)</div>
        <div class="tubtns center"><button class="pill" id="tuFcSay">🔊 Phát âm</button><button class="pill" id="tuFcFlip">🔄 Lật thẻ</button>
        <button class="pill primary" id="tuFcOk">✔ Đã nhớ</button><button class="pill danger" id="tuFcNo">✘ Chưa nhớ</button></div></div>`
      : `<div class="tucard"><div class="w">🎉 Hết thẻ hôm nay!</div><div class="b">Quay lại vào ngày mai để ôn tiếp.</div></div>`);
    if (!f.cur) return;
    const [w, vi, ex] = f.cur;
    $("#tuFcSay").onclick = () => { PD.unlockAudio(); PD.speakNow(w, "en"); };
    $("#tuFcFlip").onclick = () => { $("#tuFcBack").innerHTML = `${esc(vi)}<br><br><i>“${esc(ex)}”</i>`; PD.unlockAudio(); PD.speakNow(ex, "en"); };
    const rate = ok => { reviewCard(w, ok); if (!ok) f.queue.push(w); f.cur = null; award(1, "vocab", 1); fcShow(); };
    $("#tuFcOk").onclick = () => rate(true);
    $("#tuFcNo").onclick = () => rate(false);
  }

  // ================================================================== 🗓 LỘ TRÌNH & THÀNH TÍCH
  const STRATEGY = ["Chiến lược 'B2 bằng template':",
    "• Speaking + Writing: mục tiêu B2 (học thuộc template của khoá – kỹ năng dễ tăng điểm nhất với người mới)",
    "• Listening + Reading: giữ chắc B1+ (Part 1–2 phải gần như tuyệt đối) – theo quy tắc 2 B2 + 2 B1 = B2",
    "• Grammar & Vocab ≥ 32/50 để 'kéo' kỹ năng đang chấp chới lên band trên.",
    "Mỗi ngày ~60 phút, chia nhỏ 5 nhiệm vụ để không ngán."];
  function pgPlan() {
    const PL = D().plan, ti = planFor().i, t = pr();
    let i = 0, h = "";
    PL.WEEKS.forEach(w => {
      h += `<h3 class="b2h">${esc(w.name)}</h3><p class="b2model">Mục tiêu: ${esc(w.goal)}</p>`;
      w.days.forEach(d => {
        const date = addDays(PL.START, i), cls = i < ti ? "past" : i === ti ? "today" : "";
        h += `<div class="day ${cls}">${i === ti ? "▶ " : ""}${fmtD(date).slice(0, 5)}: ${esc(d.map(m => m[1]).join(" • "))}</div>`;
        i++;
      });
    });
    const sp = t.speaking, sc = t.scores.filter(x => /^mock_/.test(x.kind)).slice(-10).reverse();
    M().innerHTML = `<div class="tuplan"><div class="b2title">LỘ TRÌNH ${PL.ALL_DAYS.length} NGÀY ĐẾN ${fmtD(PL.DEADLINE)} – mục tiêu Aptis B2</div>
      <p>${STRATEGY.map(esc).join("<br>")}</p>${h}
      <h3 class="b2h">🏆 THÀNH TÍCH</h3>
      <p>Cấp độ: <b>${esc(level().name)}</b> (${t.xp} XP) • 🔥 chuỗi ${streak()} ngày • 📚 đã thuộc ${knownWords()} từ</p>
      ${sp.length ? `<p>Bài nói đầu tiên (gần đây): ${sp[0].date.slice(0, 10)} – ${sp[0].band} (${sp[0].score}) • Gần nhất: ${sp[sp.length - 1].date.slice(0, 10)} – ${sp[sp.length - 1].band} (${sp[sp.length - 1].score})<br>
        Đã ghi âm ${sp.length} bài nói gần đây (bản web không lưu tệp ghi âm – bấm 🔁 ngay sau khi nói để nghe lại).</p>` : "<p>Chưa có bài nói nào – vào 🎤 Nói ghi âm câu đầu tiên!</p>"}
      <p>Bài viết đã chấm: ${t.writing.length}</p>
      ${sc.length ? `<p>Thi thử gần đây: ${sc.map(x => `${x.kind === "mock_speaking" ? "Nói 12 phút" : NAMES[x.kind.slice(5)] || x.kind} ${x.test ? "đề " + x.test : ""}: ${x.score}${x.band ? " (" + x.band + ")" : ""}`).map(esc).join(" • ")}</p>` : ""}
      <p class="ok">Huy hiệu: ${esc(t.badges.join(", ") || "chưa có – cố lên!")}</p></div>`;
  }

  window.PDTutor = { render, stop, refresh, mockDone, _test: { T, similarity, pr, planFor, goto, MIC } };
})();

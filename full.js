/* Phiên Dịch AI – các phần của "bản máy tính đầy đủ" chạy ngay trên trình duyệt (không cần cài):
   🎬 Phụ đề video / Lồng tiếng: nghe âm thanh của tab video (Chrome/Edge trên máy tính: chia sẻ tab có tiếng) hoặc micro
      → cắt từng câu theo chỗ ngừng → nhận chữ (dịch vụ Google của chủ app) → dịch → hiện phụ đề lớn / đọc lồng tiếng.
      Lồng tiếng: tắt tiếng gốc của tab và phát lại nhỏ (giảm tiếng phim) – như bản máy tính.
      📌 Cửa sổ nổi (Chrome/Edge 116+): phụ đề nằm trên cùng, đè lên video kể cả khi xem toàn màn hình ở cửa sổ khác.
   📖 Đọc văn bản: dán chữ / mở file .txt → dịch → đọc to (giọng máy hoặc giọng Google).
   Dùng chung các hàm của app.js qua window.PD; chỉ chạy sau khi đăng nhập (auth.js gọi PDBoot → PDFull.boot). */
"use strict";
(() => {
  const $ = s => document.querySelector(s);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* */ } },
  };
  const F = Object.assign({ tab: "dich", subSrc: "tab", subLang: "en", subTgt: "vi", subMode: "sub", subBi: true, subFont: 30,
                            subDuck: 25, rdLang: "vi", rdTgt: "en" }, store.get("pd_full", {}));
  const saveF = () => store.set("pd_full", F);
  const DESKTOP = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) &&
                  !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform));
  let PD;

  // ------------------------------------------------------------------ THẺ (tab) trên cùng
  function showTab(t) {
    F.tab = t; saveF();
    document.body.dataset.tab = t;
    document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === t));
    document.querySelectorAll(".panel").forEach(p => { p.hidden = p.dataset.panel !== t; });
    if (t !== "dich") PD.stopAll();
    if (t !== "b2" && window.PDTutor) window.PDTutor.stop(); // rời thẻ Ôn B2: tắt micro / tiếng của Gia sư
    if (t === "b2" && window.PDB2) window.PDB2.open();
  }

  function fillSel(sel, val, extra) {
    sel.innerHTML = (extra || "") + PD.LANGS.map(l => `<option value="${l.code}">${l.name}</option>`).join("");
    sel.value = val;
  }

  // ------------------------------------------------------------------ 🎬 PHỤ ĐỀ VIDEO / LỒNG TIẾNG
  const SUB = { on: false, st: null, chain: Promise.resolve(), queue: [], pumpT: 0, pending: 0, lines: [], pip: null, n: 0 };
  const PAUSE = 550;    // ngừng 0,55 giây là cắt câu
  const MAXSEG = 7000;  // nói liền quá 7 giây thì cắt để phụ đề không trễ

  function subUI() {
    document.body.classList.toggle("subbing", SUB.on);
    $("#subStart").hidden = SUB.on; $("#subStop").hidden = !SUB.on;
    ["#subSrc", "#subMode"].forEach(s => { $(s).disabled = SUB.on; });
    $("#subDuckRow").hidden = F.subMode !== "dub" || F.subSrc !== "tab";
    $("#subTabHelp").hidden = F.subSrc !== "tab";
    $("#subMicHelp").hidden = F.subSrc !== "mic";
  }
  function subStatus(m) { $("#subStatus").textContent = m; }

  async function subStart() {
    if (SUB.on) return;
    PD.unlockAudio(); PD.stopSpeak(); PD.stopAll();
    const st = { pre: [], preLen: 0, seg: null, floor: 0.004, voiceMs: 0, lastVoice: 0, sr: 48000, quiet: 0 };
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      st.ctx = new AC();
      if (st.ctx.resume) st.ctx.resume();
    } catch (e) { return PD.toast("Trình duyệt không mở được bộ xử lý âm thanh.", 6000); }
    const dub = F.subMode === "dub";
    try {
      if (F.subSrc === "tab") {
        if (!DESKTOP) { st.ctx.close(); return PD.toast("Nghe tiếng video trong máy chỉ chạy trên máy tính (Chrome / Edge). Trên điện thoại hãy chọn 🎙 Micro.", 9000); }
        subStatus("Chọn tab đang phát video → bật “Chia sẻ âm thanh của thẻ” → Chia sẻ…");
        st.stream = await navigator.mediaDevices.getDisplayMedia({
          video: { displaySurface: "browser", frameRate: 1, width: 320 },
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false,
                   suppressLocalAudioPlayback: dub }, // lồng tiếng: tắt tiếng gốc, app tự phát lại nhỏ
          preferCurrentTab: false, selfBrowserSurface: "exclude", surfaceSwitching: "include", systemAudio: "include",
        });
        st.stream.getVideoTracks().forEach(t => { t.onended = subStop; });
        if (!st.stream.getAudioTracks().length) {
          st.stream.getTracks().forEach(t => t.stop()); st.ctx.close(); subStatus("");
          return PD.toast("Chưa có âm thanh: khi chọn tab, nhớ BẬT ô “Chia sẻ âm thanh của thẻ” (Share tab audio).", 10000);
        }
      } else {
        st.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true,
                                                                        noiseSuppression: true, autoGainControl: true } });
      }
    } catch (e) {
      try { st.ctx.close(); } catch (x) { /* */ }
      subStatus("");
      if (e && e.name === "NotAllowedError") return PD.toast(F.subSrc === "tab" ? "Đã huỷ chia sẻ." : "Chưa cho phép micro.", 5000);
      return PD.toast("Không mở được nguồn âm thanh (" + (e && e.message || e) + ").", 8000);
    }
    SUB.on = true; SUB.st = st; SUB.queue = []; SUB.pending = 0;
    st.sr = st.ctx.sampleRate;
    st.src = st.ctx.createMediaStreamSource(new MediaStream(st.stream.getAudioTracks()));
    if (F.subSrc === "tab" && dub) { // phát lại tiếng phim gốc nhỏ đi (giảm tiếng phim như bản máy tính)
      st.gain = st.ctx.createGain(); st.gain.gain.value = F.subDuck / 100;
      st.src.connect(st.gain); st.gain.connect(st.ctx.destination);
    }
    st.proc = st.ctx.createScriptProcessor(4096, 1, 1);
    st.proc.onaudioprocess = ev => { ev.outputBuffer.getChannelData(0).fill(0); step(st, ev.inputBuffer.getChannelData(0)); };
    st.src.connect(st.proc); st.proc.connect(st.ctx.destination);
    PD.warmServer();
    subUI();
    subStatus("🎧 Đang nghe…");
    if (!SUB.lines.length) showLine({ trans: "🎧 Đang nghe – phụ đề sẽ hiện ở đây.", orig: "" });
  }
  function subStop() {
    const st = SUB.st;
    SUB.on = false; SUB.st = null; SUB.queue = [];
    clearTimeout(SUB.pumpT); PD.stopSpeak();
    if (st) {
      try { st.proc.onaudioprocess = null; st.proc.disconnect(); } catch (e) { /* */ }
      try { st.src.disconnect(); } catch (e) { /* */ }
      try { st.stream.getTracks().forEach(t => t.stop()); } catch (e) { /* */ }
      try { st.ctx.close(); } catch (e) { /* */ }
    }
    subUI(); subStatus("Đã dừng.");
  }
  function step(st, d) { // mỗi ~85 ms âm thanh: nhận biết bắt đầu / ngừng nói, cắt câu
    if (!SUB.on || SUB.st !== st) return;
    const now = performance.now(), ms = d.length / st.sr * 1000;
    let s = 0;
    for (let i = 0; i < d.length; i++) s += d[i] * d[i];
    const rms = Math.sqrt(s / d.length), thr = Math.max(F.subSrc === "tab" ? 0.006 : 0.012, st.floor * 2.5);
    meter(rms / thr);
    // micro + lồng tiếng: lúc app đang đọc thì không thu (tránh tự dịch lại tiếng loa)
    if (F.subSrc === "mic" && F.subMode === "dub" && PD.isSpeaking()) { st.quiet = now + 300; }
    if (now < st.quiet) { if (st.seg) { const g = st.seg; st.seg = null; send(st, g, true); } st.pre = []; st.preLen = 0; return; }
    const chunk = new Float32Array(d);
    if (!st.seg) {
      st.pre.push(chunk); st.preLen += chunk.length;
      while (st.pre.length > 1 && st.preLen - st.pre[0].length > st.sr * 0.35) st.preLen -= st.pre.shift().length;
      if (rms > thr) {
        st.voiceMs += ms;
        if (st.voiceMs >= 120) { st.seg = { chunks: st.pre, len: st.preLen, voiced: st.voiceMs, t0: now }; st.pre = []; st.preLen = 0; st.lastVoice = now; }
      } else { st.voiceMs = 0; st.floor = st.floor * 0.97 + rms * 0.03; }
      return;
    }
    const g = st.seg;
    g.chunks.push(chunk); g.len += chunk.length;
    if (rms > thr) { st.lastVoice = now; g.voiced += ms; }
    const paused = now - st.lastVoice > PAUSE;
    if (paused || now - g.t0 > MAXSEG) { st.seg = null; st.voiceMs = 0; send(st, g, paused); }
  }
  function meter(x) { const m = $("#subMeter"); if (m) m.style.width = Math.min(100, Math.round(x * 30)) + "%"; }

  function send(st, g, trimTail) {
    if (g.voiced < 250) return;
    const all = new Float32Array(g.len);
    let o = 0;
    for (const c of g.chunks) { all.set(c, o); o += c.length; }
    const keep = trimTail ? Math.max(1, g.len - Math.floor(st.sr * (PAUSE - 200) / 1000)) : g.len;
    const pcm = PD.toPcm16({ chunks: [all.subarray(0, keep)], len: keep, sr: st.sr });
    const src = F.subLang, tgt = F.subTgt;
    SUB.pending++; subStatus(`⏳ Đang nhận chữ… (${SUB.pending})`);
    const p = PD.sttServer(pcm, PD.LANG(src).sr)
      .then(text => text ? PD.translate(text, src, tgt).then(trans => ({ text, trans })) : null)
      .catch(e => ({ error: e }));
    // nhận chữ + dịch chạy song song; hiện / đọc theo đúng thứ tự trong video
    SUB.chain = SUB.chain.then(() => p).then(r => {
      if (!r || !SUB.on && !r.trans) return;
      if (r.error) {
        const m = r.error.message || "";
        if (m === "unauthorized") { subStop(); PD.toast("Phiên đăng nhập hết hạn – mở lại app để đăng nhập.", 7000); }
        else subStatus(/Failed to fetch|NetworkError|Load failed|abort/i.test(m) ? "⚠️ Mạng chậm – bỏ qua 1 câu." : "⚠️ Lỗi nhận chữ: " + m);
        return;
      }
      showLine({ orig: r.text, trans: r.trans });
      if (F.subMode === "dub") { SUB.queue.push([r.trans, tgt]); pump(); }
    }).catch(() => {}).finally(() => { SUB.pending--; if (SUB.on) subStatus(SUB.pending ? `⏳ Đang nhận chữ… (${SUB.pending})` : "🎧 Đang nghe…"); });
  }
  function pump() { // lồng tiếng: đọc lần lượt, không cắt ngang; dồn nhiều câu thì bỏ bớt câu cũ để theo kịp video
    clearTimeout(SUB.pumpT);
    if (!SUB.queue.length) return;
    if (PD.isSpeaking()) { SUB.pumpT = setTimeout(pump, 120); return; }
    while (SUB.queue.length > 3) SUB.queue.shift();
    const [t, c] = SUB.queue.shift();
    const r0 = PD.S.rate;
    PD.S.rate = Math.min(1.6, r0 * (SUB.queue.length >= 2 ? 1.25 : SUB.queue.length ? 1.12 : 1));
    PD.speakNow(t, c);
    PD.S.rate = r0;
    SUB.pumpT = setTimeout(pump, 250);
  }
  function showLine(it) {
    if (it.orig || SUB.lines.length && !SUB.lines[0].orig) SUB.lines = SUB.lines.filter(l => l.orig);
    SUB.lines.push(it);
    SUB.lines = SUB.lines.slice(-2);
    renderSub($("#subBox"));
    if (SUB.pip) renderSub(SUB.pip.document.getElementById("subBox"));
    if (it.orig) {
      const li = document.createElement("div");
      li.className = "subhist-item";
      li.innerHTML = `<div class="o">${PD.esc(it.orig)}</div><div class="t">${PD.esc(it.trans)}</div>`;
      const h = $("#subHist");
      h.prepend(li);
      while (h.children.length > 200) h.lastChild.remove();
      $("#subHistWrap").hidden = false;
    }
  }
  function renderSub(box) {
    if (!box) return;
    box.style.setProperty("--subfs", F.subFont + "px");
    box.innerHTML = SUB.lines.map((l, i) => `<div class="ln${i === SUB.lines.length - 1 ? " cur" : ""}">` +
      (F.subBi && l.orig ? `<div class="o">${PD.esc(l.orig)}</div>` : "") + `<div class="t">${PD.esc(l.trans)}</div></div>`).join("");
  }
  async function openPip() {
    if (!("documentPictureInPicture" in window)) {
      return PD.toast("Cửa sổ nổi cần Chrome hoặc Edge bản mới trên máy tính. Có thể bấm ⛶ để xem phụ đề toàn màn hình.", 8000);
    }
    if (SUB.pip) { SUB.pip.focus(); return; }
    try {
      const w = await documentPictureInPicture.requestWindow({ width: 900, height: Math.round(F.subFont * 4.6 + 30) });
      const css = w.document.createElement("style");
      css.textContent = `html,body{margin:0;height:100%;background:#000;font-family:"Segoe UI",Roboto,Arial,sans-serif}
        #subBox{height:100%;box-sizing:border-box;padding:8px 14px;display:flex;flex-direction:column;justify-content:flex-end;
          color:#fff;text-align:center;font-size:var(--subfs);line-height:1.25}
        .ln{opacity:.55}.ln.cur{opacity:1}.o{font-size:.62em;color:#ffe680}.t{font-weight:700;text-shadow:0 2px 3px #000}`;
      w.document.head.appendChild(css);
      w.document.title = "Phụ đề – Phiên Dịch AI";
      const box = w.document.createElement("div"); box.id = "subBox"; w.document.body.appendChild(box);
      SUB.pip = w; renderSub(box);
      w.addEventListener("pagehide", () => { SUB.pip = null; });
    } catch (e) { PD.toast("Không mở được cửa sổ nổi (" + e.message + ").", 6000); }
  }

  // ------------------------------------------------------------------ 📖 ĐỌC VĂN BẢN
  async function rdTranslate() {
    const t = $("#rdSrc").value.trim();
    if (!t) return PD.toast("Dán hoặc gõ văn bản vào ô trên trước.");
    $("#rdDst").value = "⏳ Đang dịch…";
    try { $("#rdDst").value = await PD.translate(t, F.rdLang, F.rdTgt); }
    catch (e) { $("#rdDst").value = ""; PD.toast("Không dịch được: " + e.message, 6000); }
  }
  function rdRead(which) {
    PD.unlockAudio();
    const t = (which === "src" ? $("#rdSrc") : $("#rdDst")).value.trim();
    if (!t || t.startsWith("⏳")) return PD.toast(which === "src" ? "Chưa có văn bản." : "Bấm 🌐 Dịch trước.");
    PD.speakNow(t, which === "src" ? F.rdLang : F.rdTgt);
  }
  function rdOpen(file) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      let t = String(r.result || "");
      if (/\.srt$|\.vtt$/i.test(file.name)) t = t.replace(/^\d+\s*$/gm, "").replace(/^[\d:,.]+ --> .*$/gm, "").replace(/^WEBVTT.*$/m, "").replace(/\n{2,}/g, "\n").trim();
      $("#rdSrc").value = t;
      store.set("pd_rd_text", t.slice(0, 200000));
    };
    r.readAsText(file, "utf-8");
  }

  // ------------------------------------------------------------------ khởi động
  function boot() {
    PD = window.PD;
    document.querySelectorAll(".tabs button").forEach(b => { b.onclick = () => showTab(b.dataset.tab); });
    // phụ đề
    fillSel($("#subLang"), F.subLang); fillSel($("#subTgt"), F.subTgt);
    $("#subLang").onchange = e => { F.subLang = e.target.value; saveF(); };
    $("#subTgt").onchange = e => { F.subTgt = e.target.value; saveF(); };
    $("#subSwap").onclick = () => { [F.subLang, F.subTgt] = [F.subTgt, F.subLang]; saveF(); $("#subLang").value = F.subLang; $("#subTgt").value = F.subTgt; };
    if (!DESKTOP && F.subSrc === "tab") F.subSrc = "mic";
    $("#subSrc").value = F.subSrc; $("#subMode").value = F.subMode;
    $("#subSrc").onchange = e => { F.subSrc = e.target.value; saveF(); subUI(); };
    $("#subMode").onchange = e => { F.subMode = e.target.value; saveF(); subUI(); };
    $("#subBi").checked = F.subBi;
    $("#subBi").onchange = e => { F.subBi = e.target.checked; saveF(); renderSub($("#subBox")); if (SUB.pip) renderSub(SUB.pip.document.getElementById("subBox")); };
    $("#subFont").value = F.subFont;
    $("#subFont").oninput = e => { F.subFont = +e.target.value; saveF(); renderSub($("#subBox")); if (SUB.pip) renderSub(SUB.pip.document.getElementById("subBox")); };
    $("#subDuck").value = F.subDuck; $("#subDuckVal").textContent = F.subDuck + "%";
    $("#subDuck").oninput = e => { F.subDuck = +e.target.value; saveF(); $("#subDuckVal").textContent = F.subDuck + "%";
      if (SUB.st && SUB.st.gain) SUB.st.gain.gain.value = F.subDuck / 100; };
    $("#subStart").onclick = subStart;
    $("#subStop").onclick = subStop;
    $("#subPip").onclick = openPip;
    $("#subFull").onclick = () => { const b = $("#subBox"); (b.requestFullscreen || b.webkitRequestFullscreen || (() => {})).call(b); };
    $("#subClear").onclick = () => { $("#subHist").innerHTML = ""; $("#subHistWrap").hidden = true; };
    $("#subCopy").onclick = () => {
      const t = [...document.querySelectorAll("#subHist .subhist-item")].reverse()
        .map(x => x.querySelector(".o").textContent + "\n" + x.querySelector(".t").textContent).join("\n\n");
      navigator.clipboard && navigator.clipboard.writeText(t).then(() => PD.toast("Đã chép toàn bộ phụ đề."), () => {});
    };
    $("#subTabOpt").disabled = !DESKTOP;
    subUI(); renderSub($("#subBox"));
    // đọc văn bản
    fillSel($("#rdLang"), F.rdLang); fillSel($("#rdTgt"), F.rdTgt);
    $("#rdLang").onchange = e => { F.rdLang = e.target.value; saveF(); };
    $("#rdTgt").onchange = e => { F.rdTgt = e.target.value; saveF(); };
    $("#rdSrc").value = store.get("pd_rd_text", "") || "";
    $("#rdSrc").oninput = () => store.set("pd_rd_text", $("#rdSrc").value.slice(0, 200000));
    $("#rdFile").onchange = e => rdOpen(e.target.files[0]);
    $("#rdTrans").onclick = rdTranslate;
    $("#rdReadSrc").onclick = () => rdRead("src");
    $("#rdReadDst").onclick = () => rdRead("dst");
    $("#rdStop").onclick = () => PD.stopSpeak();
    $("#rdCopy").onclick = () => { const t = $("#rdDst").value; t && navigator.clipboard && navigator.clipboard.writeText(t).then(() => PD.toast("Đã chép bản dịch.")); };
    $("#rdVoice").value = PD.S.voice;
    $("#rdVoice").onchange = e => { PD.S.voice = e.target.value; PD.saveS(); };
    $("#rdRate").value = PD.S.rate; $("#rdRateVal").textContent = Math.round(PD.S.rate * 100) + "%";
    $("#rdRate").oninput = e => { PD.S.rate = +e.target.value; PD.saveS(); $("#rdRateVal").textContent = Math.round(PD.S.rate * 100) + "%"; };
    showTab(["dich", "phude", "doc", "b2"].includes(F.tab) ? F.tab : "dich");
  }
  window.PDFull = { boot, showTab, subStart, subStop, get SUB() { return SUB; }, F };
})();

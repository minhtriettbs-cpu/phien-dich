/* Khoá truy cập: có tài khoản + mật khẩu (đã xác nhận email) là dùng được ngay – không phải chờ chủ app duyệt
   (chủ app yêu cầu 14/12/2026). Chủ app vẫn CHẶN được người không muốn cho dùng (bảng 👑).
   Dùng Firebase (gói miễn phí) qua REST – không nạp thư viện:
   - Identity Toolkit: đăng ký / đăng nhập email + mật khẩu, gửi email xác nhận, quên mật khẩu.
   - Firestore: users/{uid} = {email, name, status: pending|approved|blocked, createdAt}.
     Luật bảo mật (firestore.rules) chỉ cho chủ app đọc danh sách và đổi trạng thái. */
"use strict";
(() => {
  // cấu hình công khai của dự án Firebase (không phải mật khẩu – quyền truy cập do luật bảo mật Firestore quyết định)
  const FB = { apiKey: "AIzaSyC3PzVctAhxxnEkX-OXyCH07jQxeaB8RG8", projectId: "phien-dich-475f8" };
  // dịch vụ Apps Script của chủ app: gửi email báo có người xin dùng (kèm nút Duyệt / Chặn trong thư)
  const NOTIFY_URL = "https://script.google.com/macros/s/AKfycbzar3wz3MzsxjiLplcQjwiGeL1PQqd0JChIU_bUqX8hCky1cQEQFOVBOQGi6cFeD_tx/exec";
  const $ = s => document.querySelector(s);
  const ID = "https://identitytoolkit.googleapis.com/v1/accounts:";
  const FS = () => `https://firestore.googleapis.com/v1/projects/${FB.projectId}/databases/(default)/documents`;
  const LS = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* */ } },
  };
  let sess = LS.get("pd_auth"); // {idToken, refreshToken, uid, email, exp}
  let isAdmin = false;

  // ------------------------------------------------------------------ gọi máy chủ
  const ERR = {
    EMAIL_EXISTS: "Email này đã đăng ký – hãy chọn 'Đăng nhập'.",
    INVALID_LOGIN_CREDENTIALS: "Sai email hoặc mật khẩu.",
    INVALID_PASSWORD: "Sai email hoặc mật khẩu.",
    EMAIL_NOT_FOUND: "Sai email hoặc mật khẩu.",
    INVALID_EMAIL: "Email không đúng dạng.",
    WEAK_PASSWORD: "Mật khẩu quá yếu – dùng ít nhất 8 ký tự.",
    TOO_MANY_ATTEMPTS_TRY_LATER: "Thử quá nhiều lần – đợi vài phút rồi thử lại.",
    USER_DISABLED: "Tài khoản đã bị khoá.",
    QUOTA_EXCEEDED: "Hôm nay đã gửi quá nhiều email – thử lại ngày mai.",
    PERMISSION_DENIED: "Không có quyền.",
  };
  function msgOf(code) {
    code = String(code || "");
    const k = Object.keys(ERR).find(x => code.startsWith(x));
    if (k) return ERR[k];
    if (/Failed to fetch|NetworkError|Load failed/i.test(code)) return "Không có mạng – kiểm tra Internet.";
    return /[à-ỹ]/i.test(code) ? code : "Lỗi: " + code; // câu báo tiếng Việt của chính app -> giữ nguyên
  }
  async function post(url, body, headers) {
    const r = await fetch(url, { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, headers || {}),
      body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && (j.error.message || j.error.status)) || "HTTP " + r.status);
    return j;
  }
  function save(j) {
    sess = { idToken: j.idToken || j.id_token, refreshToken: j.refreshToken || j.refresh_token,
             uid: j.localId || j.user_id || (sess && sess.uid), email: j.email || (sess && sess.email),
             exp: Date.now() + (Number(j.expiresIn || j.expires_in || 3600) - 120) * 1000 };
    LS.set("pd_auth", sess);
  }
  async function token(force) {
    if (!sess) throw new Error("NOT_SIGNED_IN");
    if (force || Date.now() > sess.exp) {
      const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${FB.apiKey}`, {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: sess.refreshToken }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { signOut(true); throw new Error((j.error && j.error.message) || "TOKEN_EXPIRED"); }
      save(j);
    }
    return sess.idToken;
  }
  async function fs(method, path, body) {
    const r = await fetch(FS() + path, { method, headers: Object.assign({ Authorization: "Bearer " + await token() },
      body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error((j.error && (j.error.status || j.error.message)) || "HTTP " + r.status);
    return j;
  }
  const str = (d, k) => (d && d.fields && d.fields[k] && (d.fields[k].stringValue || d.fields[k].timestampValue)) || "";

  // ------------------------------------------------------------------ màn hình khoá
  const gate = $("#gate");
  function show(view, info) {
    document.body.classList.add("locked");
    gate.hidden = false;
    for (const v of gate.querySelectorAll("[data-view]")) v.hidden = v.dataset.view !== view;
    if (info) for (const [k, v] of Object.entries(info)) gate.querySelectorAll(`[data-f="${k}"]`).forEach(el => { el.textContent = v; });
    setMsg("");
  }
  function setMsg(t, ok) { const m = $("#gateMsg"); m.textContent = t || ""; m.className = "gate-msg" + (ok ? " ok" : ""); }
  function busy(on) { gate.querySelectorAll("button").forEach(b => { b.disabled = on; }); }
  async function act(fn) {
    busy(true); setMsg("Đang xử lý…", true);
    try { await fn(); } catch (e) { setMsg(msgOf(e && e.message)); } finally { busy(false); }
  }

  let pollT = null, booted = false;
  function unlock() {
    clearInterval(pollT);
    gate.hidden = true;
    document.body.classList.remove("locked");
    LS.set("pd_ok", { uid: sess.uid, t: Date.now() });
    if (!booted && window.PDBoot) { booted = true; window.PDBoot(); }
    const a = $("#acctInfo"); if (a) a.textContent = sess.email;
    $("#btnAdmin").hidden = !isAdmin;
    if (isAdmin) refreshPendingBadge();
  }
  function lockOut() { booted && location.reload(); }

  // kiểm tra trạng thái: đăng nhập -> đã xác nhận email -> đã được duyệt
  async function check() {
    if (!sess) return show("login");
    const info = await post(`${ID}lookup?key=${FB.apiKey}`, { idToken: await token() });
    const u = (info.users || [])[0];
    if (!u) { signOut(true); return show("login"); }
    if (!u.emailVerified) return show("verify", { email: sess.email });
    await token(true); // lấy thẻ mới có email_verified = true
    // chủ app: được đọc danh sách người dùng
    try { await fs("GET", "/users?pageSize=1"); isAdmin = true; } catch (e) { isAdmin = false; }
    if (isAdmin) return unlock();
    let doc = await fs("GET", `/users/${sess.uid}`);
    if (!doc) {
      const name = u.displayName || LS.get("pd_name") || ""; // họ tên lưu trong tài khoản -> đúng cả khi xác nhận ở máy khác
      doc = await fs("POST", `/users?documentId=${sess.uid}`, { fields: {
        email: { stringValue: sess.email }, name: { stringValue: name.slice(0, 80) },
        status: { stringValue: "pending" }, createdAt: { timestampValue: new Date().toISOString() } } });
    }
    // có tài khoản là vào được; chỉ người bị chủ app CHẶN mới bị khoá (không gửi thư xin duyệt nữa)
    if (str(doc, "status") !== "blocked") return unlock();
    LS.set("pd_ok", null);
    if (booted) return lockOut();
    return show("blocked", { email: sess.email });
  }
  let notified = false;
  function notifyAdmin() {
    if (notified || !/^https:/.test(NOTIFY_URL) || !sess) return;
    notified = true;
    fetch(`${NOTIFY_URL}?action=notify&uid=${encodeURIComponent(sess.uid)}`, { mode: "no-cors" }).catch(() => { notified = false; });
  }
  function signOut(silent) {
    sess = null; isAdmin = false; LS.set("pd_auth", null); LS.set("pd_ok", null); clearInterval(pollT);
    if (!silent) { if (booted) location.reload(); else show("login"); }
  }

  function bindGate() {
    $("#goSignup").onclick = () => show("signup");
    $("#goLogin").onclick = () => show("login");
    $("#formLogin").onsubmit = e => { e.preventDefault(); act(async () => {
      const email = $("#liEmail").value.trim(), pw = $("#liPw").value;
      save(await post(`${ID}signInWithPassword?key=${FB.apiKey}`, { email, password: pw, returnSecureToken: true }));
      await check();
    }); };
    $("#formSignup").onsubmit = e => { e.preventDefault(); act(async () => {
      const name = $("#suName").value.trim(), email = $("#suEmail").value.trim(), pw = $("#suPw").value;
      if (name.length < 2) throw new Error("Nhập họ tên để chủ app biết bạn là ai.");
      if (pw.length < 8) throw new Error("WEAK_PASSWORD");
      if (pw !== $("#suPw2").value) throw new Error("Hai lần nhập mật khẩu không giống nhau.");
      save(await post(`${ID}signUp?key=${FB.apiKey}`, { email, password: pw, returnSecureToken: true }));
      LS.set("pd_name", name);
      try { await post(`${ID}update?key=${FB.apiKey}`, { idToken: await token(), displayName: name.slice(0, 80) }); } catch (e) { /* không bắt buộc */ }
      await sendVerify();
      show("verify", { email });
      setMsg("Đã gửi email xác nhận – mở hộp thư (cả mục Spam/Quảng cáo).", true);
    }); };
    $("#btnVerified").onclick = () => act(async () => {
      await check();
      if (!gate.hidden && gate.querySelector('[data-view="verify"]:not([hidden])')) setMsg("Chưa thấy xác nhận – bấm link trong email rồi thử lại.");
    });
    $("#btnResend").onclick = () => act(async () => { await sendVerify(); setMsg("Đã gửi lại email xác nhận.", true); });
    $("#btnForgot").onclick = () => act(async () => {
      const email = $("#liEmail").value.trim();
      if (!email) throw new Error("Nhập email ở ô trên rồi bấm 'Quên mật khẩu'.");
      await post(`${ID}sendOobCode?key=${FB.apiKey}`, { requestType: "PASSWORD_RESET", email }, { "X-Firebase-Locale": "vi" });
      setMsg("Nếu email đã đăng ký, bạn sẽ nhận thư đặt lại mật khẩu.", true);
    });
    $("#btnRecheck").onclick = () => act(check);
    gate.querySelectorAll("[data-signout]").forEach(b => { b.onclick = () => signOut(); });
  }
  async function sendVerify() {
    await post(`${ID}sendOobCode?key=${FB.apiKey}`, { requestType: "VERIFY_EMAIL", idToken: await token(),
      continueUrl: location.origin + location.pathname }, { "X-Firebase-Locale": "vi" });
  }

  // ------------------------------------------------------------------ trang duyệt (chỉ chủ app)
  async function listUsers() {
    const out = [];
    let pageToken = "";
    do {
      const j = await fs("GET", `/users?pageSize=300${pageToken ? "&pageToken=" + encodeURIComponent(pageToken) : ""}`);
      for (const d of (j && j.documents) || []) out.push({ uid: d.name.split("/").pop(), email: str(d, "email"),
        name: str(d, "name"), status: str(d, "status"), createdAt: str(d, "createdAt") });
      pageToken = j && j.nextPageToken;
    } while (pageToken);
    const order = { pending: 0, approved: 1, blocked: 2 };
    return out.sort((a, b) => (order[a.status] - order[b.status]) || (b.createdAt > a.createdAt ? 1 : -1));
  }
  async function refreshPendingBadge() {
    try {
      const n = (await listUsers()).filter(u => u.status === "pending").length;
      const b = $("#btnAdmin");
      b.textContent = n ? `👑 ${n}` : "👑";
      b.classList.toggle("has-pending", n > 0);
    } catch (e) { /* */ }
  }
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const LABEL = { pending: "🆕 Mới đăng ký", approved: "✅ Đã duyệt", blocked: "⛔ Đã chặn" };
  async function openAdmin() {
    const box = $("#adminList");
    $("#admin").hidden = false;
    box.innerHTML = "<p class='muted'>Đang tải…</p>";
    try {
      const users = await listUsers();
      if (!users.length) { box.innerHTML = "<p class='muted'>Chưa có ai đăng ký.</p>"; return; }
      box.innerHTML = users.map(u => `<div class="urow" data-uid="${esc(u.uid)}" data-email="${esc(u.email)}">
        <div><b>${esc(u.name || "(không tên)")}</b><br><span class="muted small">${esc(u.email)} · ${esc((u.createdAt || "").slice(0, 10))}</span>
        <br><span class="st ${esc(u.status)}">${LABEL[u.status] || esc(u.status)}</span></div>
        <div class="ubtns">${u.status !== "approved" ? '<button class="pill primary" data-s="approved">Duyệt</button>' : ""}
        ${u.status !== "blocked" ? '<button class="pill danger" data-s="blocked">Chặn</button>' : ""}</div></div>`).join("");
      box.querySelectorAll("button[data-s]").forEach(b => { b.onclick = async () => {
        const uid = b.closest(".urow").dataset.uid;
        b.disabled = true;
        try {
          await fs("PATCH", `/users/${uid}?updateMask.fieldPaths=status`, { fields: { status: { stringValue: b.dataset.s } } });
          await openAdmin(); refreshPendingBadge();
        } catch (e) { alert(msgOf(e.message)); b.disabled = false; }
      }; });
      if (window.PDB2) window.PDB2.adminPanel($("#b2Admin"));
    } catch (e) { box.innerHTML = `<p class="err">${esc(msgOf(e.message))}</p>`; }
  }

  // ------------------------------------------------------------------ khởi động
  function start() {
    bindGate();
    $("#btnAdmin").onclick = openAdmin;
    $("#adminClose").onclick = () => { $("#admin").hidden = true; };
    $("#btnSignOut").onclick = () => { if (confirm("Đăng xuất khỏi app trên máy này?")) signOut(); };
    if (FB.apiKey.startsWith("__")) { show("login"); setMsg("App chưa được cấu hình đăng nhập."); return; }
    // đã được duyệt trên máy này -> mở ngay, kiểm tra lại ngầm (bị chặn thì khoá lại)
    const ok = LS.get("pd_ok");
    if (sess && ok && ok.uid === sess.uid) {
      gate.hidden = true; document.body.classList.remove("locked");
      booted = true; window.PDBoot && window.PDBoot();
      const a = $("#acctInfo"); if (a) a.textContent = sess.email;
      check().catch(e => { if (/NOT_SIGNED_IN|TOKEN|PERMISSION/.test(e.message)) location.reload(); });
      return;
    }
    show("login");
    if (sess) act(check);
  }
  window.PDAuth = { check, signOut, get session() { return sess; }, get isAdmin() { return isAdmin; },
                    idToken: () => token(), projectId: FB.projectId };
  start();
})();

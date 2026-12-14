/* 独立网站版的后端接线：登录 + 数据库 + 罚单照片 + 罚单识别。
   页面（index.html）只认识 window.claude.use(...)，这里用 Supabase 把它实现出来，
   所以同一份页面既能当 Claude 页面用，也能当独立网站用。
   config.js 没填时什么都不做，页面会自己进入演示模式。 */
(function () {
  "use strict";
  var cfg = window.APP_CONFIG || {};
  if (!cfg.supabaseUrl || !cfg.supabaseKey || !window.supabase) return;

  var BUCKET = "fines", COLLS = ["vehicles", "rentals", "fines"];
  var sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
  var session = null, readyDone, ready = new Promise(function (r) { readyDone = r; });

  /* ---------- 登录界面 ---------- */
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) { if (k === "text") e.textContent = attrs[k]; else if (k === "style") e.style.cssText = attrs[k]; else e.setAttribute(k, attrs[k]); }
    (kids || []).forEach(function (c) { e.appendChild(c); });
    return e;
  }
  var gate, msg, btn, emailIn, passIn;
  function buildGate() {
    var inputCss = "display:block;width:100%;box-sizing:border-box;margin-top:6px;padding:12px;font-size:16px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink)";
    emailIn = el("input", { type: "email", autocomplete: "username", inputmode: "email", autocapitalize: "none", required: "", style: inputCss });
    passIn = el("input", { type: "password", autocomplete: "current-password", required: "", style: inputCss });
    msg = el("p", { role: "alert", style: "min-height:1.5em;margin:12px 0 0;color:#c0392b;font-size:14px" });
    btn = el("button", { type: "submit", text: "登录", style: "width:100%;margin-top:8px;padding:14px;font-size:16px;font-weight:600;border:0;border-radius:10px;background:var(--accent);color:var(--accent-ink);cursor:pointer" });
    var form = el("form", { style: "width:100%;max-width:360px;background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:24px" }, [
      el("h1", { text: "巴黎车行", style: "margin:0;font-size:22px" }),
      el("p", { text: "租车管理 · 员工登录", style: "margin:4px 0 18px;color:var(--muted)" }),
      el("label", { style: "display:block;font-size:14px;color:var(--muted)" }, [document.createTextNode("邮箱"), emailIn]),
      el("label", { style: "display:block;font-size:14px;color:var(--muted);margin-top:14px" }, [document.createTextNode("密码"), passIn]),
      msg, btn,
      el("p", { text: "账号由老板开通。忘记密码请找老板重设。", style: "margin:14px 0 0;font-size:13px;color:var(--muted)" })
    ]);
    form.addEventListener("submit", function (e) { e.preventDefault(); signIn(); });
    gate = el("div", { id: "login-gate", style: "position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:20px;background:var(--bg);color:var(--ink);overflow:auto" }, [form]);
    document.body.appendChild(gate);
  }
  function showGate(text) { if (!gate) buildGate(); gate.style.display = "flex"; msg.textContent = text || ""; btn.disabled = false; btn.textContent = "登录"; }
  function hideGate() { if (gate) gate.style.display = "none"; }

  async function signIn() {
    btn.disabled = true; btn.textContent = "正在登录…"; msg.textContent = "";
    try {
      var r = await sb.auth.signInWithPassword({ email: emailIn.value.trim(), password: passIn.value });
      if (r.error || !r.data || !r.data.session) { showGate(r.error && /invalid/i.test(r.error.message || "") ? "邮箱或密码不对。" : "没登录上，请检查网络后再试一次。"); return; }
      await enter(r.data.session);
    } catch (e) { showGate("没登录上，请检查网络后再试一次。"); }
  }
  async function enter(s) {
    var ok = null;
    try { var r = await sb.rpc("is_staff"); if (!r.error) ok = r.data === true; } catch (e) { }
    if (ok === false) { await sb.auth.signOut().catch(function () { }); showGate("这个账号还没有加入员工名单，请找老板开通。"); return; }
    if (ok === null) { showGate("连不上服务器，请检查网络后再试一次。"); return; }
    session = s; passIn && (passIn.value = ""); hideGate(); addFooter(s); readyDone();
  }
  function addFooter(s) {
    if (document.getElementById("who")) return;
    var out = el("button", { type: "button", text: "退出登录", style: "border:0;background:none;color:var(--accent);font:inherit;cursor:pointer;padding:8px" });
    out.addEventListener("click", async function () { await sb.auth.signOut().catch(function () { }); location.reload(); });
    var f = el("footer", { id: "who", style: "text-align:center;color:var(--muted);font-size:13px;padding:8px 16px 110px" }, [document.createTextNode("已登录：" + ((s.user && s.user.email) || "") + " · "), out]);
    (document.querySelector("main") || document.body).insertAdjacentElement("afterend", f);
  }

  /* ---------- 数据库：一张 docs 表，按 coll 分三类 ---------- */
  var cache = {}, subs = {}, errs = {};
  function snapOf(n) { return { docs: Object.keys(cache[n] || {}).map(function (id) { var v = cache[n][id]; return { id: id, data: function () { return v; } }; }), metadata: { fromCache: false } }; }
  function fire(n) { (subs[n] || []).forEach(function (f) { try { f(snapOf(n)); } catch (e) { console.error(e); } }); }
  async function refresh(n) {
    var r; try { r = await sb.from("docs").select("id,data").eq("coll", n); } catch (e) { r = { error: e }; }
    if (r.error) { (errs[n] || []).forEach(function (f) { try { f(r.error); } catch (e) { } }); return; }
    var m = {}; (r.data || []).forEach(function (row) { m[row.id] = row.data; });
    cache[n] = m; fire(n);
  }
  function fail(error) { var e = new Error((error && error.message) || "write failed"); e.code = /row-level|permission|JWT|401|403/i.test(e.message) ? "permission_denied" : "unavailable"; return e; }
  function newId() { var a = new Uint8Array(12); crypto.getRandomValues(a); return Array.from(a, function (b) { return b.toString(36).padStart(2, "0"); }).join("").slice(0, 20); }
  function ref(n, id) {
    return {
      id: id,
      set: async function (v) { var r = await sb.from("docs").upsert({ coll: n, id: id, data: v, updated_at: new Date().toISOString() }); if (r.error) throw fail(r.error); (cache[n] = cache[n] || {})[id] = v; fire(n); },
      update: async function (v) {
        var cur = await sb.from("docs").select("data").eq("coll", n).eq("id", id).maybeSingle(); if (cur.error) throw fail(cur.error);
        var next = Object.assign({}, cur.data ? cur.data.data : {}, v);
        var r = await sb.from("docs").upsert({ coll: n, id: id, data: next, updated_at: new Date().toISOString() }); if (r.error) throw fail(r.error);
        (cache[n] = cache[n] || {})[id] = next; fire(n);
      },
      delete: async function () { var r = await sb.from("docs").delete().eq("coll", n).eq("id", id); if (r.error) throw fail(r.error); if (cache[n]) delete cache[n][id]; fire(n); }
    };
  }
  var watching = false;
  function watch() {
    if (watching) return; watching = true;
    var all = function () { if (document.visibilityState === "visible") Object.keys(subs).forEach(refresh); };
    setInterval(all, 30000);
    document.addEventListener("visibilitychange", all); window.addEventListener("online", all);
    try { // 别的同事改了数据，这里马上跟着更新；实时通道没开也没关系，上面每 30 秒会刷新一次
      sb.channel("docs").on("postgres_changes", { event: "*", schema: "public", table: "docs" }, function (p) { var row = (p && (p.new && p.new.coll ? p.new : p.old)) || {}; if (row.coll && subs[row.coll]) refresh(row.coll); else Object.keys(subs).forEach(refresh); }).subscribe();
    } catch (e) { }
  }
  var db = {
    doc: function (path) { var p = path.split("/"); return ref(p[0], p[1]); },
    collection: function (n) {
      return {
        doc: function (id) { return ref(n, id || newId()); },
        onSnapshot: function (cb, onErr) { (subs[n] = subs[n] || []).push(cb); if (onErr) (errs[n] = errs[n] || []).push(onErr); refresh(n); watch(); return function () { subs[n] = (subs[n] || []).filter(function (f) { return f !== cb; }); }; }
      };
    }
  };

  /* ---------- 罚单照片：私有存储，用带时效的链接显示 ---------- */
  var urls = {};
  var assets = {
    upload: async function (blob, opts) {
      var path = new Date().toISOString().slice(0, 7) + "/" + newId() + ".jpg";
      var r = await sb.storage.from(BUCKET).upload(path, blob, { contentType: (opts && opts.type) || blob.type || "image/jpeg", upsert: false });
      if (r.error) throw fail(r.error); return { id: path };
    },
    delete: async function (id) { var r = await sb.storage.from(BUCKET).remove([id]); if (r.error) throw fail(r.error); delete urls[id]; }
  };
  async function assetUrl(id) {
    var c = urls[id]; if (c && c.until > Date.now()) return c.url;
    var r = await sb.storage.from(BUCKET).createSignedUrl(id, 3600); if (r.error) throw fail(r.error);
    urls[id] = { url: r.data.signedUrl, until: Date.now() + 50 * 60000 }; return r.data.signedUrl;
  }

  /* ---------- 罚单识别：图片发给自己的服务器函数，由它去调用 Claude（密钥只在服务器上） ---------- */
  function b64(blob) { return new Promise(function (res, rej) { var fr = new FileReader(); fr.onload = function () { res(String(fr.result).split(",")[1]); }; fr.onerror = rej; fr.readAsDataURL(blob); }); }
  var sample = {
    limits: async function () { return { images: { maxCount: 3 } }; },
    json: async function (prompt, opts) {
      opts = opts || {};
      var images = await Promise.all((opts.images || []).map(async function (b) { return { type: b.type || "image/jpeg", data: await b64(b) }; }));
      var s = (await sb.auth.getSession()).data.session, resp, body;
      try {
        resp = await fetch(cfg.supabaseUrl.replace(/\/$/, "") + "/functions/v1/read-fine", { method: "POST", signal: opts.signal, headers: { "Content-Type": "application/json", apikey: cfg.supabaseKey, Authorization: "Bearer " + (s ? s.access_token : cfg.supabaseKey) }, body: JSON.stringify({ prompt: prompt, images: images }) });
        body = await resp.json().catch(function () { return null; });
      } catch (e) { var er = new Error("request failed"); er.code = e && e.name === "AbortError" ? "cancelled" : "unavailable"; throw er; }
      if (!resp.ok || !body || body.error) { var e2 = new Error((body && body.error) || "HTTP " + resp.status); e2.code = (body && body.code) || (resp.status === 429 ? "rate_limited" : "unavailable"); throw e2; }
      return body.result;
    }
  };

  var downloads = {
    save: async function (o) {
      var blob = o.data instanceof Blob ? o.data : new Blob([o.data], { type: "text/plain" });
      var a = el("a", { href: URL.createObjectURL(blob), download: o.filename || "download" }); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000); return { status: "saved" };
    }
  };
  var user = { can: async function () { return true; } };

  var caps = { db: db, assets: assets, downloads: downloads, user: user };
// 罚单识别三种模式："local"（默认，免费，在本机认字）/ "claude"（服务器函数调用 Claude，更准，按张计费）/ false（只手动填）
  var localSample = { limits: async function () { return { images: { maxCount: 1 } }; }, json: function (prompt, opts) { return window.localFineReader.read(opts.images[0], opts.signal); } };
  if (cfg.fineReader === "claude") caps.sample = sample; else if (cfg.fineReader !== false && window.localFineReader) caps.sample = localSample;
  window.claude = { use: function (name) { return ready.then(function () { if (!caps[name]) throw new Error("no capability: " + name); return caps[name]; }); }, assetUrl: assetUrl };

  /* ---------- 启动：已经登录过就直接进，否则显示登录 ---------- */
  function boot() {
    sb.auth.getSession().then(function (r) { var s = r && r.data && r.data.session; if (s) { buildGate(); msg.textContent = ""; btn.disabled = true; btn.textContent = "正在进入…"; enter(s); } else showGate(); }, function () { showGate(); });
    sb.auth.onAuthStateChange(function (ev) { if (ev === "SIGNED_OUT" && session) location.reload(); });
  }
  if (document.body) boot(); else document.addEventListener("DOMContentLoaded", boot);
})();

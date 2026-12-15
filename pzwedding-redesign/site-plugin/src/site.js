/* PZ Wedding — front-end behaviour. No dependencies. */
(function () {
  "use strict";
  var d = document, w = window;
  function $(s, r) { return (r || d).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); }
  function json(id) { try { return JSON.parse(d.getElementById(id).textContent) || {}; } catch (e) { return {}; } }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }

  var CFG = json("pzws-cfg"), T = json("pzws-t");
  d.documentElement.classList.add("js");

  /* ---------- Header ---------- */
  var hd = $("#hd"), nav = $("#nav"), burger = $("#burger");
  if (hd) {
    var onScroll = function () { hd.classList.toggle("solid", w.scrollY > 60 || (nav && nav.classList.contains("open"))); };
    onScroll();
    w.addEventListener("scroll", onScroll, { passive: true });
    if (nav && burger) {
      var setNav = function (open) {
        nav.classList.toggle("open", open);
        burger.setAttribute("aria-expanded", open ? "true" : "false");
        onScroll();
      };
      var links = $$("a", nav), isOpen = function () { return nav.classList.contains("open"); };
      burger.addEventListener("click", function () {
        setNav(!isOpen());
        if (isOpen() && links[0]) links[0].focus();
      });
      links.forEach(function (a) { a.addEventListener("click", function () { setNav(false); }); });
      d.addEventListener("keydown", function (e) {
        if (!isOpen()) return;
        if (e.key === "Escape") { setNav(false); burger.focus(); return; }
        /* The panel sits before the button in the page: leaving it by either end returns to the button. */
        if (e.key === "Tab" && ((e.shiftKey && d.activeElement === links[0]) || (!e.shiftKey && d.activeElement === links[links.length - 1]))) {
          e.preventDefault(); setNav(false); burger.focus();
        }
      });
      nav.addEventListener("focusout", function (e) {
        if (isOpen() && e.relatedTarget && !nav.contains(e.relatedTarget) && e.relatedTarget !== burger) setNav(false);
      });
      d.addEventListener("pointerdown", function (e) {
        if (isOpen() && !nav.contains(e.target) && !burger.contains(e.target)) setNav(false);
      });
    }
  }

  /* ---------- Reveal on scroll ---------- */
  var reveals = $$(".reveal");
  if ("IntersectionObserver" in w) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { threshold: 0.12 });
    reveals.forEach(function (e) { io.observe(e); });
  } else {
    reveals.forEach(function (e) { e.classList.add("in"); });
  }

  /* ---------- Dialogs (WeChat QR, lightbox) ---------- */
  var lastFocus = null, openModal = null;
  function focusables(m) { return $$("button,[href],input,select,textarea,[tabindex]:not([tabindex='-1'])", m).filter(function (e) { return e.offsetParent !== null; }); }
  function showModal(m, opener) {
    if (!m) return;
    lastFocus = opener || d.activeElement;
    openModal = m;
    m.classList.add("on");
    d.documentElement.classList.add("lock");
    var x = $(".x", m);
    if (x) x.focus();
  }
  function hideModal() {
    if (!openModal) return;
    openModal.classList.remove("on");
    openModal = null;
    d.documentElement.classList.remove("lock");
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  $$("[data-open]").forEach(function (b) {
    b.addEventListener("click", function () { showModal(d.getElementById(b.getAttribute("data-open")), b); });
  });
  $$(".modal").forEach(function (m) {
    m.addEventListener("click", function (e) { if (e.target === m || e.target.classList.contains("x")) hideModal(); });
  });
  d.addEventListener("keydown", function (e) {
    if (!openModal) return;
    if (e.key === "Escape") { hideModal(); return; }
    if (e.key === "Tab") {
      var f = focusables(openModal);
      if (!f.length) { e.preventDefault(); return; }
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (d.activeElement === first || !openModal.contains(d.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (d.activeElement === last || !openModal.contains(d.activeElement))) { e.preventDefault(); first.focus(); }
    }
  });
  var lb = $("#lightbox");
  if (lb) {
    $$(".mason a").forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        var i = $("img", lb), t = $("img", a);
        i.src = a.href;
        i.alt = t ? t.alt : "";
        showModal(lb, a);
      });
    });
  }

  /* ---------- Measurement: nothing loads before consent ---------- */
  var hasTags = !!(CFG.ga || CFG.px), tagsLoaded = false;
  function track(ev, p) {
    p = p || {};
    if (w.gtag) w.gtag("event", ev, p);
    if (w.fbq) w.fbq("track", ev === "generate_lead" ? "Lead" : "Contact", p);
  }
  function loadTags() {
    if (tagsLoaded) return;
    tagsLoaded = true;
    if (CFG.ga) {
      var s = d.createElement("script");
      s.async = true;
      s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(CFG.ga);
      d.head.appendChild(s);
      w.dataLayer = w.dataLayer || [];
      w.gtag = function () { w.dataLayer.push(arguments); };
      w.gtag("js", new Date());
      w.gtag("config", CFG.ga);
    }
    if (CFG.px) {
      (function (f, b, e, v, n, t, s) {
        if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
        if (!f._fbq) f._fbq = n; n.push = n; n.loaded = true; n.version = "2.0"; n.queue = [];
        t = b.createElement(e); t.async = true; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
      })(w, d, "script", "https://connect.facebook.net/en_US/fbevents.js");
      w.fbq("init", CFG.px);
      w.fbq("track", "PageView");
    }
  }
  $$("[data-track]").forEach(function (a) {
    a.addEventListener("click", function () { track("contact", { method: a.getAttribute("data-track") }); });
  });
  var ck = $("#cookie"), ckOpen = $("#ckOpen");
  if (ck && hasTags) {
    /* The choice is kept 6 months and only for the tools that were configured when it was made. */
    var KEY = "pz_consent", SIX_MONTHS = 182 * 864e5, tools = (CFG.ga ? "g" : "") + (CFG.px ? "m" : "");
    var readConsent = function () {
      try {
        var r = JSON.parse(store(KEY));
        if (r && (r.v === "yes" || r.v === "no") && r.k === tools && Date.now() - r.t < SIX_MONTHS) return r.v;
      } catch (e) {}
      return null;
    };
    var dropCookies = function () {
      var parts = w.location.hostname.split("."), domains = [""];
      for (var i = 0; i < parts.length - 1; i++) domains.push("; domain=." + parts.slice(i).join("."));
      d.cookie.split(";").forEach(function (c) {
        var n = c.split("=")[0].trim();
        if (/^(_ga|_gid|_gat|_gcl_|_fbp|_fbc)/.test(n)) domains.forEach(function (dom) { d.cookie = n + "=; Max-Age=0; path=/" + dom; });
      });
    };
    /* Refusal or withdrawal: switch the tools off first (they rewrite their cookies when the page closes). */
    var stopTags = function () {
      if (CFG.ga) w["ga-disable-" + CFG.ga] = true;
      if (w.fbq) { try { w.fbq("consent", "revoke"); } catch (e) {} }
      dropCookies();
    };
    var fromFooter = false;
    var showCk = function () { ck.classList.add("on"); };
    var decide = function (v) {
      var before = readConsent();
      store(KEY, JSON.stringify({ v: v, t: Date.now(), k: tools }));
      ck.classList.remove("on");
      if (fromFooter && ckOpen) ckOpen.focus({ preventScroll: true });
      fromFooter = false;
      if (v === "yes") { loadTags(); return; }
      stopTags();
      if (before === "yes" && tagsLoaded) w.location.reload(); /* withdrawal: stop the tags already running */
    };
    var consent = readConsent();
    if (consent === "yes") loadTags();
    else if (consent === "no") dropCookies(); /* anything rewritten after the refusal, e.g. by another tab */
    else w.setTimeout(showCk, 1800);
    /* The choice was changed in another tab: stop here too, without reloading (a form may be half filled in). */
    w.addEventListener("storage", function (e) {
      if (e.key === KEY && tagsLoaded && readConsent() !== "yes") stopTags();
    });
    $("#ckYes").addEventListener("click", function () { decide("yes"); });
    $("#ckNo").addEventListener("click", function () { decide("no"); });
    if (ckOpen) ckOpen.addEventListener("click", function () { fromFooter = true; showCk(); $("#ckYes").focus(); });
  }

  /* ---------- Quote form ---------- */
  var form = $("#form");
  if (!form) return;
  var err = $("#formErr"), done = $("#formDone"), started = Date.now(), busy = false;
  $$("[data-pick]").forEach(function (a) {
    a.addEventListener("click", function () { form.elements.service.value = a.getAttribute("data-pick"); });
  });
  function val(n) { return (form.elements[n].value || "").trim(); }
  function fail(msg, field) {
    err.textContent = msg;
    err.hidden = false;
    $$("[aria-invalid]", form).forEach(function (e) { e.removeAttribute("aria-invalid"); });
    if (field) { field.setAttribute("aria-invalid", "true"); field.setAttribute("aria-describedby", "formErr"); field.focus(); }
  }
  form.addEventListener("input", function (e) {
    if (e.target.getAttribute && e.target.getAttribute("aria-invalid")) {
      e.target.removeAttribute("aria-invalid");
      e.target.removeAttribute("aria-describedby");
      err.hidden = true;
    }
  });
  function validContact(v) {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return true;
    return /^[+\d][\d\s().\-]{5,}$/.test(v) && v.replace(/\D/g, "").length >= 6;
  }
  function today() { var n = new Date(); return n.getFullYear() + "-" + ("0" + (n.getMonth() + 1)).slice(-2) + "-" + ("0" + n.getDate()).slice(-2); }
  if (form.elements.date) {
    form.elements.date.min = today();
    form.elements.date.max = (new Date().getFullYear() + 10) + "-12-31";
  }
  function summary() {
    var svc = form.elements.service, label = svc.options[svc.selectedIndex].text;
    var sep = T.waSep || ": ";
    var lines = ["PZ Wedding — " + (T.waHead || "") + sep + label, val("name") + (val("contact") ? " · " + val("contact") : "")];
    var extra = [];
    if (val("date")) extra.push((T.waDate || "Date") + sep + val("date"));
    if (val("guests")) extra.push((T.waGuests || "Guests") + sep + val("guests"));
    if (extra.length) lines.push(extra.join(" · "));
    if (val("msg")) lines.push(val("msg"));
    return lines.join("\n");
  }
  function waUrl(text) { return "https://wa.me/" + (CFG.wa || "33665748232") + "?text=" + encodeURIComponent(text); }
  function validGuests(v) { return v === "" || (/^\d{1,3}$/.test(v) && +v >= 1 && +v <= 500); }
  var via = "form";
  $$("button[type=submit]", form).forEach(function (b) {
    b.addEventListener("click", function () { via = b.getAttribute("data-via") || "form"; });
  });
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return;
    var mode = via; via = "form";
    err.hidden = true;
    if (!val("name")) return fail(T.errName, form.elements.name);
    if (mode === "whatsapp") {
      track("generate_lead", { method: "whatsapp", service: val("service") });
      w.open(waUrl(summary()), "_blank", "noopener");
      return;
    }
    if (!validContact(val("contact"))) return fail(T.errContact, form.elements.contact);
    var dt = val("date");
    if (dt && (dt < today() || dt > form.elements.date.max)) return fail(T.errDate, form.elements.date);
    var g = form.elements.guests;
    if (!validGuests(val("guests")) || (g.validity && g.validity.badInput)) return fail(T.errGuests, g);
    var btn = $("button[data-via=form]", form), label = $("span", btn), old = label.textContent;
    busy = true; btn.disabled = true; label.textContent = T.sending || old;
    var body = { lang: CFG.lang || "fr", elapsed: Date.now() - started };
    ["name", "contact", "service", "date", "guests", "msg", "pzws_hp"].forEach(function (k) { body[k] = val(k); });
    var reset = function () { busy = false; btn.disabled = false; label.textContent = old; };
    fetch(CFG.rest, { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify(body), credentials: "omit" })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { s: r.status, j: j }; }); })
      .then(function (r) {
        reset();
        if (r.s === 200 && r.j && r.j.ok) {
          track("generate_lead", { method: "form", service: val("service") });
          /* The request is already stored: the follow-up message only needs to say who is writing. */
          var svc = form.elements.service, ok = $("#okWa");
          if (ok) ok.href = waUrl("PZ Wedding — " + (T.waHead || "") + (T.waSep || ": ") + svc.options[svc.selectedIndex].text + "\n" + val("name"));
          form.hidden = true; done.hidden = false; done.classList.add("in");
          done.focus({ preventScroll: true }); done.scrollIntoView({ block: "start" });
          return;
        }
        if (r.s === 429) return fail(T.errRate);
        if (r.s === 400 && r.j && r.j.field && form.elements[r.j.field]) {
          var m = { name: T.errName, contact: T.errContact, date: T.errDate, guests: T.errGuests }[r.j.field];
          return fail(m || T.errSend, form.elements[r.j.field]);
        }
        fail(T.errSend);
      })
      .catch(function () { reset(); fail(T.errSend); });
  });
  /* Submitting only works with this script: the buttons ship disabled and are enabled here. */
  $$("button[type=submit]", form).forEach(function (b) { b.disabled = false; });
})();

/* PZ Wedding — front-end behaviour. No dependencies. */
(function () {
  "use strict";
  var d = document, w = window;
  function $(s, r) { return (r || d).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); }
  function json(id) { try { return JSON.parse(d.getElementById(id).textContent) || {}; } catch (e) { return {}; } }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; }

  var CFG = json("pzw-cfg"), T = json("pzw-t");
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
      burger.addEventListener("click", function () { setNav(!nav.classList.contains("open")); });
      $$("a", nav).forEach(function (a) { a.addEventListener("click", function () { setNav(false); }); });
      d.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && nav.classList.contains("open")) { setNav(false); burger.focus(); }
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
    var consent = store("pz_consent");
    var showCk = function () { ck.classList.add("on"); };
    var decide = function (v) {
      var before = store("pz_consent");
      store("pz_consent", v);
      ck.classList.remove("on");
      if (v === "yes") loadTags();
      else if (before === "yes" && tagsLoaded) w.location.reload(); /* withdraw: stop the tags already running */
      if (ckOpen) ckOpen.focus();
    };
    if (consent === "yes") loadTags();
    else if (consent !== "no") w.setTimeout(showCk, 1800);
    $("#ckYes").addEventListener("click", function () { decide("yes"); });
    $("#ckNo").addEventListener("click", function () { decide("no"); });
    if (ckOpen) ckOpen.addEventListener("click", function () { showCk(); $("#ckYes").focus(); });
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
    if (field) { field.setAttribute("aria-invalid", "true"); field.focus(); }
  }
  function validContact(v) {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return true;
    return /^[+\d][\d\s().\-]{5,}$/.test(v) && v.replace(/\D/g, "").length >= 6;
  }
  function today() { var n = new Date(); return n.getFullYear() + "-" + ("0" + (n.getMonth() + 1)).slice(-2) + "-" + ("0" + n.getDate()).slice(-2); }
  if (form.elements.date) form.elements.date.min = today();
  function summary() {
    var svc = form.elements.service, label = svc.options[svc.selectedIndex].text;
    var lines = ["PZ Wedding — " + (T.waHead || "") + " : " + label, val("name") + (val("contact") ? " · " + val("contact") : "")];
    var extra = [];
    if (val("date")) extra.push((T.waDate || "Date") + " : " + val("date"));
    if (val("guests")) extra.push((T.waGuests || "Guests") + " : " + val("guests"));
    if (extra.length) lines.push(extra.join(" · "));
    if (val("msg")) lines.push(val("msg"));
    return lines.join("\n");
  }
  function waUrl() { return "https://wa.me/" + (CFG.wa || "33665748232") + "?text=" + encodeURIComponent(summary()); }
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
      w.open(waUrl(), "_blank", "noopener");
      return;
    }
    if (!validContact(val("contact"))) return fail(T.errContact, form.elements.contact);
    if (val("date") && val("date") < today()) return fail(T.errDate, form.elements.date);
    var btn = $("button[data-via=form]", form), label = $("span", btn), old = label.textContent;
    busy = true; btn.disabled = true; label.textContent = T.sending || old;
    var body = { lang: CFG.lang || "fr", elapsed: Date.now() - started };
    ["name", "contact", "service", "date", "guests", "msg", "website"].forEach(function (k) { body[k] = val(k); });
    var reset = function () { busy = false; btn.disabled = false; label.textContent = old; };
    fetch(CFG.rest, { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: JSON.stringify(body), credentials: "omit" })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { s: r.status, j: j }; }); })
      .then(function (r) {
        reset();
        if (r.s === 200 && r.j && r.j.ok) {
          track("generate_lead", { method: "form", service: val("service") });
          var ok = $("#okWa"); if (ok) ok.href = waUrl();
          form.hidden = true; done.hidden = false; done.classList.add("in"); done.focus();
          return;
        }
        if (r.s === 429) return fail(T.errRate);
        if (r.s === 400 && r.j && r.j.field && form.elements[r.j.field]) {
          var m = { name: T.errName, contact: T.errContact, date: T.errDate }[r.j.field];
          return fail(m || T.errSend, form.elements[r.j.field]);
        }
        fail(T.errSend);
      })
      .catch(function () { reset(); fail(T.errSend); });
  });
})();

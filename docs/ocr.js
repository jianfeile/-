/* 免费的本地罚单识别：在员工自己的手机/电脑上认字（Tesseract，开源），照片不发给任何第三方，也不花钱。
   只认法国的 avis de contravention 上印刷的几项：车牌、违章日期时间、金额、扣分、编号。认不出的留空，由人补。 */
(function () {
  "use strict";
  var base = new URL("ocr/", document.currentScript.src).href, workerP = null;
  function loadLib() { return new Promise(function (res, rej) { if (window.Tesseract) return res(); var s = document.createElement("script"); s.src = base + "tesseract.min.js"; s.onload = function () { res(); }; s.onerror = function () { rej(new Error("ocr lib")); }; document.head.appendChild(s); }); }
  function getWorker() {
    if (!workerP) workerP = loadLib().then(function () { return window.Tesseract.createWorker("fra", 1, { workerPath: base + "worker.min.js", corePath: base, langPath: base, gzip: true }); }).catch(function (e) { workerP = null; throw e; });
    return workerP;
  }
  // 把照片切成 2×3 块（互相重叠），每块转灰度、放大到约 2 倍再认：小字（车牌那一格）这样才认得出
  async function tiles(blob) {
    var bmp = await createImageBitmap(blob), W = bmp.width, H = bmp.height, out = [];
    var k = Math.max(1, Math.min(2, 5200 / Math.max(W, H)));
    for (var r = 0; r < 3; r++) for (var c = 0; c < 2; c++) {
      var x = Math.round(c * W * 0.45), y = Math.round(r * H * 0.3), w = Math.round(Math.min(W - x, W * 0.55)), h = Math.round(Math.min(H - y, H * 0.4));
      var cv = document.createElement("canvas"); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
      var g = cv.getContext("2d"); g.filter = "grayscale(1) contrast(1.25)"; g.imageSmoothingQuality = "high"; g.drawImage(bmp, x, y, w, h, 0, 0, cv.width, cv.height);
      out.push(cv);
    }
    if (bmp.close) bmp.close(); return out;
  }
  var iso = function (d, m, y) { return y + "-" + m + "-" + d; };
  function parse(text) {
    var t = text.replace(/[ \t]+/g, " "), r = { plate: null, date: null, time: null, place: null, offence: null, amount: null, amountReduced: null, amountMajor: null, points: null, noticeNo: null, noticeDate: null, unclear: [] }, m;
    var P = "([A-Za-z]{2})\\s?[-–—:.·=_ ]\\s?(\\d{3})\\s?[-–—:.·=_ ]\\s?([A-Za-z]{2})";
    m = new RegExp("mmatric\\S*[^A-Za-z0-9\\n]{0,12}" + P).exec(t) || new RegExp("(?:^|[^A-Za-z0-9])" + P + "(?![A-Za-z0-9])").exec(t);
    if (m) r.plate = (m[1] + "-" + m[2] + "-" + m[3]).toUpperCase();
    m = /constatat\S*\s*:?\s*le (\d{2})\/(\d{2})\/(20\d{2}) [àa] (\d{1,2}) ?h ?(\d{2})/i.exec(t) || /\ble (\d{2})\/(\d{2})\/(20\d{2}) [àa] (\d{1,2}) ?h ?(\d{2})/i.exec(t);
    if (m) { r.date = iso(m[1], m[2], m[3]); r.time = ("0" + m[4]).slice(-2) + ":" + m[5]; }
    m = /compter du (\d{2})\/(\d{2})\/(20\d{2})/i.exec(t); if (m) r.noticeDate = iso(m[1], m[2], m[3]);
    m = /(?:^|\D)(\d{10})(?!\d)/.exec(t); if (m) r.noticeNo = m[1];
    var money = function (re) { var x = re.exec(t); if (!x) return null; var n = Number(x[1]); return n >= 4 && n <= 3750 ? n : null; };
    r.amount = money(/s['’ ]?[ée]l[èe]ve [àa] ?:? ?(\d{2,4}) ?€/i); r.amountReduced = money(/ramen[ée] [àa] ?:? ?(\d{2,4}) ?€/i); r.amountMajor = money(/major[ée]e? ?:? ?(\d{2,4}) ?€/i);
    m = /retrait de (\d{1,2}) point/i.exec(t); if (m) r.points = Number(m[1]);
    var sp = /vitesse de (\d{2,3}) ?km/i.exec(t), lim = /autoris[ée]e de (\d{2,3}) ?km/i.exec(t);
    if (/exc[eèé]s de vitesse/i.test(t)) r.offence = "超速" + (sp && lim ? "，限速" + lim[1] + "实测" + sp[1] : "") + "（excès de vitesse）";
    else if (/stationnement/i.test(t)) r.offence = "违章停车（stationnement）";
    else if (/feu rouge/i.test(t)) r.offence = "闯红灯（feu rouge）";
    else if (/t[ée]l[ée]phone/i.test(t)) r.offence = "开车用手机（téléphone）";
    ["plate", "date", "amount"].forEach(function (k) { if (r[k] == null) r.unclear.push(k); });
    return r;
  }
  window.localFineReader = {
    parse: parse,
    read: async function (blob, signal) {
      var w = await getWorker(), cvs = await tiles(blob), text = "";
      for (var i = 0; i < cvs.length; i++) { if (signal && signal.aborted) { var e = new Error("cancelled"); e.code = "cancelled"; throw e; } text += (await w.recognize(cvs[i])).data.text + "\n"; }
      var r = parse(text); if (!r.plate && !r.date && !/contravention|amende|infraction/i.test(text)) return { notFine: true };
      return r;
    }
  };
})();

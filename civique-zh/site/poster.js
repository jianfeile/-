// Posters for the seller to send out: a picture with the site's pitch and a QR code that opens the site (with the
// referrer's code when there is one). Drawn in the browser on a canvas; needs vendor/qrcode.js.
(function () {
  'use strict';
  var MASCOT = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 120 120\" width=\"480\" height=\"480\"><g fill=\"none\" stroke=\"#5A2F1C\" stroke-width=\"2.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M48 97 19 76M72 97l29-21\" stroke-width=\"13\"/><path d=\"M16 73h.01M104 73h.01\" stroke-width=\"17\"/><path d=\"M48 97 19 76M72 97l29-21\" stroke-width=\"8\" stroke=\"#FFDFC4\"/><path d=\"M16 73h.01M104 73h.01\" stroke-width=\"12\" stroke=\"#FFDFC4\"/><path d=\"M25 62C25 28 95 28 95 62c0 12 3 21-5 26H30c-8-5-5-14-5-26z\" fill=\"#5A2F1C\"/><path d=\"M53 113v4M67 113v4\" stroke-width=\"7\"/><path d=\"M49 90l-11 22q22 6 44 0L71 90z\" fill=\"#FFC933\"/><ellipse cx=\"60\" cy=\"64\" rx=\"32\" ry=\"27\" fill=\"#FFDFC4\"/><path d=\"M29 59q4-19 31-19t31 19q-16 0-25-12-11 13-37 12z\" fill=\"#5A2F1C\"/><path d=\"M34 77h4M82 77h4\" stroke-width=\"6.5\" stroke=\"#FF9E9E\"/><path d=\"M42 89q18 9 36 0l1 7q-19 10-38 0zM64 99l9 9-12 1z\" fill=\"#FFF4DC\" stroke=\"#0B7A52\"/><path d=\"M23 48Q10 25 48 16q42-9 50 16 3 15-10 14-33-8-65 2z\" stroke-width=\"6.4\" stroke=\"#FFEFE2\"/><g stroke=\"#A81F1A\"><path d=\"M62 15l3-8\" stroke-width=\"4\"/><path d=\"M23 48Q10 25 48 16q42-9 50 16 3 15-10 14-33-8-65 2z\" fill=\"#E8362D\"/></g><path d=\"M33 30q9-7 21-8\" stroke-width=\"4\" stroke=\"#FF8E7E\"/><g stroke=\"#3B1D10\" stroke-width=\"3\"><path d=\"M45 67v2M75 67v2\" stroke-width=\"10\"/><path d=\"M46.6 65.5h.01m30 0h.01\" stroke-width=\"3.8\" stroke=\"#fff\"/><path d=\"M51 76h18q-1 10-9 10t-9-10z\" fill=\"#C8302A\"/></g></g></svg>";
  var W = 1080, H = 1440;
  var FONT = '"Poster Sans", "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

  // the QR code of a text as a square of booleans
  function matrix(text) {
    var q = window.qrcode(0, 'M');
    q.addData(text); q.make();
    var n = q.getModuleCount(), rows = [];
    for (var r = 0; r < n; r++) { var row = []; for (var c = 0; c < n; c++) row.push(q.isDark(r, c)); rows.push(row); }
    return rows;
  }
  // drawn on whole pixels, with the quiet margin scanners need
  function drawQr(ctx, text, x, y, size) {
    var m = matrix(text), n = m.length, quiet = 3, cell = Math.floor(size / (n + quiet * 2)), full = cell * (n + quiet * 2);
    var ox = x + Math.floor((size - full) / 2), oy = y + Math.floor((size - full) / 2);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#0B1915';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (m[r][c]) ctx.fillRect(ox + (c + quiet) * cell, oy + (r + quiet) * cell, cell, cell);
  }
  function rounded(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function hexagon(ctx, cx, cy, r) {
    ctx.beginPath();
    for (var i = 0; i < 6; i++) { var a = Math.PI / 3 * i; ctx[i ? 'lineTo' : 'moveTo'](cx + r * Math.cos(a), cy + r * Math.sin(a)); }
    ctx.closePath();
  }
  function image(src) {
    return new Promise(function (ok) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = src; });
  }
  // opt: { link, total (questions in the bank), cards }
  function poster(opt) {
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var x = cv.getContext('2d');
    return image('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(MASCOT)).then(function (mascot) {
      // page
      x.fillStyle = '#EEF4F0'; x.fillRect(0, 0, W, H);
      // green top
      var g = x.createLinearGradient(0, 0, 0, 640); g.addColorStop(0, '#00B877'); g.addColorStop(1, '#00935F');
      x.fillStyle = g; rounded(x, 0, -80, W, 700, 80); x.fill();
      x.fillStyle = 'rgba(255,255,255,.10)'; hexagon(x, 960, 90, 170); x.fill(); hexagon(x, 110, 560, 120); x.fill();
      // kicker
      x.font = '700 34px ' + FONT; x.textBaseline = 'middle';
      var kick = 'examen civique · 中文题库 · 非官方', kw = x.measureText(kick).width + 56;
      x.fillStyle = 'rgba(0,0,0,.20)'; rounded(x, 72, 84, kw, 64, 32); x.fill();
      x.fillStyle = '#FFFFFF'; x.fillText(kick, 100, 117);
      // title
      x.textBaseline = 'alphabetic'; x.fillStyle = '#FFFFFF'; x.font = '900 104px ' + FONT;
      x.fillText('法国公民考试', 72, 300);
      x.fillStyle = '#FFC933'; x.fillText('用中文看懂', 72, 430);
      x.fillText('每一题', 72, 560);
      if (mascot) x.drawImage(mascot, 640, 250, 400, 400);
      // what is inside
      x.fillStyle = '#FFFFFF'; rounded(x, 56, 668, W - 112, 372, 44); x.fill();
      x.strokeStyle = '#D5E2DB'; x.lineWidth = 4; rounded(x, 56, 668, W - 112, 372, 44); x.stroke();
      var rows = [['#FF6B5E', (opt.total || 617) + ' 道题，逐题中文翻译和讲解'], ['#8B5CF6', '40 题模拟考试，和正式考试一样'], ['#2F8CFF', '中文考点速记，考生机经'], ['#FF9F1C', '多年卡、十年卡、入籍都能练']];
      rows.forEach(function (r, i) {
        var cy = 730 + i * 82;
        x.fillStyle = r[0]; hexagon(x, 116, cy, 22); x.fill();
        x.fillStyle = '#0B1915'; x.font = '700 44px ' + FONT; x.textBaseline = 'middle'; x.fillText(r[1], 160, cy + 2);
      });
      // scan
      x.fillStyle = '#FFFFFF'; rounded(x, 56, 1072, W - 112, 300, 44); x.fill();
      x.strokeStyle = '#00A66C'; x.lineWidth = 6; rounded(x, 56, 1072, W - 112, 300, 44); x.stroke();
      drawQr(x, opt.link, 84, 1092, 260);
      x.textBaseline = 'alphabetic'; x.fillStyle = '#00704A'; x.font = '900 68px ' + FONT; x.fillText('扫码免费试用', 384, 1180);
      x.fillStyle = '#0B1915'; x.font = '600 38px ' + FONT; x.fillText('长按识别二维码，微信里直接打开', 384, 1246);
      x.fillStyle = '#5B6B64'; x.font = '600 36px ' + FONT; x.fillText('不用下载 · kaocivique.com', 384, 1308);
      // footer
      x.fillStyle = '#5B6B64'; x.font = '500 28px ' + FONT; x.textAlign = 'center';
      x.fillText('非官方网站，与法国政府和考试机构无关。官方备考资料免费。', W / 2, 1412);
      x.textAlign = 'left';
      return cv;
    });
  }
  // how to put the site on the phone's home screen
  function guide(opt) {
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var x = cv.getContext('2d');
    return image('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(MASCOT)).then(function (mascot) {
      x.fillStyle = '#EEF4F0'; x.fillRect(0, 0, W, H);
      var g = x.createLinearGradient(0, 0, 0, 380); g.addColorStop(0, '#00B877'); g.addColorStop(1, '#00935F');
      x.fillStyle = g; rounded(x, 0, -80, W, 440, 80); x.fill();
      x.fillStyle = 'rgba(255,255,255,.10)'; hexagon(x, 980, 60, 150); x.fill();
      x.textBaseline = 'alphabetic'; x.fillStyle = '#FFFFFF'; x.font = '900 84px ' + FONT; x.fillText('把题库放到', 72, 150);
      x.fillStyle = '#FFC933'; x.fillText('手机桌面', 72, 258);
      x.fillStyle = '#FFFFFF'; x.font = '700 38px ' + FONT; x.fillText('像 App 一样，一点就开，不用再找网址', 72, 326);
      if (mascot) x.drawImage(mascot, 760, 60, 290, 290);
      var steps = [
        ['在微信里打开的，先换到浏览器', ['点右上角  ···', '选“在默认浏览器中打开”'], 'dots'],
        ['苹果手机（Safari）', ['点底部中间的分享按钮', '往下找“添加到主屏幕”，点“添加”'], 'share'],
        ['安卓手机（Chrome 等）', ['点右上角  ⋮', '选“添加到主屏幕”或“安装应用”'], 'more'],
        ['以后从桌面图标打开', ['第一次要重新登录', '买过的：填付款邮箱，自动解锁'], 'tap']
      ];
      steps.forEach(function (s, i) {
        var y = 396 + i * 196;
        x.fillStyle = '#FFFFFF'; rounded(x, 56, y, W - 112, 176, 36); x.fill();
        x.strokeStyle = '#D5E2DB'; x.lineWidth = 4; rounded(x, 56, y, W - 112, 176, 36); x.stroke();
        x.fillStyle = '#00A66C'; x.beginPath(); x.arc(126, y + 88, 42, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#FFFFFF'; x.font = '900 52px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(i + 1), 126, y + 91); x.textAlign = 'left';
        x.textBaseline = 'alphabetic'; x.fillStyle = '#0B1915'; x.font = '900 44px ' + FONT; x.fillText(s[0], 196, y + 62);
        x.fillStyle = '#34453E'; x.font = '600 36px ' + FONT; x.fillText(s[1][0], 196, y + 112); x.fillText(s[1][1], 196, y + 156);
        // a small picture of the button to look for
        var ix = 900, iy = y + 88;
        x.strokeStyle = '#00704A'; x.fillStyle = '#00704A'; x.lineWidth = 7; x.lineCap = 'round'; x.lineJoin = 'round';
        if (s[2] === 'dots') { [-34, 0, 34].forEach(function (d) { x.beginPath(); x.arc(ix + d, iy, 9, 0, Math.PI * 2); x.fill(); }); }
        else if (s[2] === 'more') { [-34, 0, 34].forEach(function (d) { x.beginPath(); x.arc(ix, iy + d, 9, 0, Math.PI * 2); x.fill(); }); }
        else if (s[2] === 'share') {
          x.beginPath(); x.moveTo(ix - 26, iy - 8); x.lineTo(ix - 34, iy - 8); x.lineTo(ix - 34, iy + 46); x.lineTo(ix + 34, iy + 46); x.lineTo(ix + 34, iy - 8); x.lineTo(ix + 26, iy - 8); x.stroke();
          x.beginPath(); x.moveTo(ix, iy + 18); x.lineTo(ix, iy - 46); x.moveTo(ix - 18, iy - 28); x.lineTo(ix, iy - 46); x.lineTo(ix + 18, iy - 28); x.stroke();
        } else {
          rounded(x, ix - 40, iy - 40, 80, 80, 20); x.fillStyle = '#00A66C'; x.fill();
          x.fillStyle = '#FFC933'; hexagon(x, ix, iy, 24); x.fill();
        }
      });
      // scan
      var by = 1188;
      x.fillStyle = '#FFFFFF'; rounded(x, 56, by, W - 112, 204, 36); x.fill();
      x.strokeStyle = '#00A66C'; x.lineWidth = 6; rounded(x, 56, by, W - 112, 204, 36); x.stroke();
      drawQr(x, opt.link, 78, by + 12, 180);
      x.textBaseline = 'alphabetic'; x.fillStyle = '#00704A'; x.font = '900 54px ' + FONT; x.fillText('还没打开过？扫码进入', 290, by + 84);
      x.fillStyle = '#5B6B64'; x.font = '600 36px ' + FONT; x.fillText('法国公民考试中文题库 · kaocivique.com', 290, by + 146);
      x.fillStyle = '#5B6B64'; x.font = '500 26px ' + FONT; x.textAlign = 'center';
      x.fillText('非官方网站，与法国政府和考试机构无关。', W / 2, 1424); x.textAlign = 'left';
      return cv;
    });
  }
  // the QR code alone, for people who make their own poster
  function qrOnly(link, size) {
    var cv = document.createElement('canvas'); cv.width = cv.height = size || 1024;
    drawQr(cv.getContext('2d'), link, 0, 0, cv.width);
    return cv;
  }

  // ---------------------------------------------------------------- the second series: one message per poster
  // Each poster says one thing in big type, shows one proof, and ends on the QR code with what scanning gives.
  var INK = '#0B1915', GREEN = '#00A66C', DEEP = '#00704A', SUN = '#FFC933';
  var LEVEL = {
    csp: { name: '多年居留卡', fr: 'carte de séjour pluriannuelle', c: '#00A66C', d: '#00704A' },
    cr: { name: '十年居留卡', fr: 'carte de résident', c: '#2F7CF6', d: '#1D4FB0' },
    nat: { name: '入籍', fr: 'naturalisation', c: '#E67E22', d: '#A8520C' }
  };
  var dataP = null;
  function data() {
    if (!dataP) dataP = fetch('/data/free.json').then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    return dataP;
  }
  function facts(d) {
    var f = { total: 617, sessions: 0, recalled: 0, hot: 0, latest: '', perLevel: {}, sessionsBy: {}, lines: [], quiz: [] };
    if (!d) return f;
    f.total = (d.meta && d.meta.total) || f.total; f.cards = d.meta && d.meta.cards;
    ['csp', 'cr', 'nat'].forEach(function (lv) {
      var c = d.meta && d.meta.counts && d.meta.counts[lv], n = 0;
      if (c) Object.keys(c).forEach(function (t) { n += (c[t].c || 0) + (c[t].s || 0); });
      f.perLevel[lv] = n; f.sessionsBy[lv] = 0;
    });
    var rec = d.recall || [], heat = {};
    f.sessions = rec.length; f.latest = rec.length ? rec[0].w : '';
    rec.forEach(function (r) {
      if (f.sessionsBy[r.l] !== undefined) f.sessionsBy[r.l]++;
      r.i.forEach(function (x) { if (x.r) heat[x.r] = (heat[x.r] || 0) + 1; });
    });
    f.recalled = Object.keys(heat).length;
    f.hot = Object.keys(heat).filter(function (k) { return heat[k] >= 2; }).length;
    // short recollections in Chinese, newest first, for the recollections poster
    var seen = {};
    rec.forEach(function (r) { r.i.forEach(function (x) { var t = (x.x || '').replace(/\s+/g, ''); if (t && t.length >= 6 && t.length <= 16 && !seen[t]) { seen[t] = 1; f.lines.push(t); } }); });
    // official knowledge questions that candidates reported, shortest first: the quiz poster
    (d.qs || []).forEach(function (q) { if (q.k === 'c' && heat[q.id] >= 2 && q.o && q.oz) f.quiz.push(q); });
    f.quizHot = f.quiz.length > 0;
    if (!f.quiz.length) f.quiz = (d.qs || []).filter(function (q) { return q.k === 'c'; });
    f.quiz.sort(function (a, b) { return (a.q.length + a.o.join('').length) - (b.q.length + b.o.join('').length); });
    return f;
  }
  function month(w) { var p = String(w).split('-'); return p.length === 2 ? p[0] + ' 年 ' + Number(p[1]) + ' 月' : ''; }

  // text: words stay whole in French, Chinese breaks anywhere, punctuation never starts a line
  var CJK = '\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F';
  var TOK = new RegExp('[' + CJK + ']|[^\\s' + CJK + ']+|\\s+', 'g');
  function wrap(x, t, maxW) {
    var lines = [], cur = '';
    (String(t).match(TOK) || []).forEach(function (tok) {
      var test = cur + tok;
      if (x.measureText(test.replace(/\s+$/, '')).width > maxW && cur.trim() && !/^[，。！？、；：）」』,.!?;:)]/.test(tok)) { lines.push(cur.replace(/\s+$/, '')); cur = tok.replace(/^\s+/, ''); }
      else cur = test;
    });
    if (cur.trim()) lines.push(cur.replace(/\s+$/, ''));
    return lines;
  }
  function fit(x, t, weight, max, min, maxW, maxLines) {
    for (var s = max; s >= min; s -= 2) {
      x.font = weight + ' ' + s + 'px ' + FONT;
      var l = wrap(x, t, maxW);
      if (l.length <= maxLines) return { size: s, lines: l, weight: weight };
    }
    x.font = weight + ' ' + min + 'px ' + FONT;
    var all = wrap(x, t, maxW), cut = all.slice(0, maxLines);
    if (all.length > maxLines) cut[maxLines - 1] = cut[maxLines - 1].replace(/.$/, '…');
    return { size: min, lines: cut, weight: weight };
  }
  function write(x, f, left, top, color, lh, align) {
    x.font = f.weight + ' ' + f.size + 'px ' + FONT; x.fillStyle = color; x.textBaseline = 'top'; x.textAlign = align || 'left';
    f.lines.forEach(function (l, i) { x.fillText(l, left, top + i * f.size * (lh || 1.3)); });
    x.textAlign = 'left';
    return top + f.lines.length * f.size * (lh || 1.3);
  }
  function label(x, text, size, weight, color, left, top, align) {
    x.font = weight + ' ' + size + 'px ' + FONT; x.fillStyle = color; x.textBaseline = 'top'; x.textAlign = align || 'left';
    x.fillText(text, left, top); var w = x.measureText(text).width; x.textAlign = 'left'; return w;
  }
  function pill(x, text, left, top, bg, fg, size) {
    x.font = '800 ' + size + 'px ' + FONT;
    var w = x.measureText(text).width + size * 1.4, h = size * 1.9;
    x.fillStyle = bg; rounded(x, left, top, w, h, h / 2); x.fill();
    x.fillStyle = fg; x.textBaseline = 'middle'; x.fillText(text, left + size * 0.7, top + h / 2 + 1);
    return w;
  }
  // the end of every poster: the QR code and what scanning gives
  function scanBar(x, link, title, sub, accent, onDark) {
    var top = 1112, h = 248;
    x.fillStyle = '#FFFFFF'; rounded(x, 48, top, W - 96, h, 40); x.fill();
    x.strokeStyle = accent; x.lineWidth = 6; rounded(x, 48, top, W - 96, h, 40); x.stroke();
    drawQr(x, link, 66, top + 18, 212);
    var t = fit(x, title, '900', 60, 40, W - 96 - 260 - 40, 1);
    write(x, t, 310, top + 52, accent === SUN ? INK : accent, 1.2);
    var s2 = fit(x, sub, '700', 34, 26, W - 96 - 260 - 40, 2);
    write(x, s2, 310, top + 52 + t.size * 1.35, '#34453E', 1.35);
    label(x, '长按识别 · kaocivique.com', 28, '600', '#5B6B64', 310, top + h - 56);
    label(x, '非官方网站，与法国政府和考试机构无关。官方备考资料免费。', 26, '500', onDark ? 'rgba(255,255,255,.62)' : '#5B6B64', W / 2, 1392, 'center');
  }
  function mascotImg() { return image('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(MASCOT)); }
  function canvas() { var cv = document.createElement('canvas'); cv.width = W; cv.height = H; return cv; }

  // ---------------------------------------------------------------- the earlier kinds, in the same style as the six:
  // cream page, a small sans kicker, a serif title with a yellow marker, a real screenshot in a phone, the QR card.
  function page(x) { x.fillStyle = '#F6F3EC'; x.fillRect(0, 0, W, H); }
  // lines = [[[text, marked], …], …]; returns the bottom of the title (or of the body line when given)
  function head(x, kicker, lines, body, size) {
    size = size || 96;
    x.font = '700 32px ' + BF; x.fillStyle = '#6f6a5f'; x.textBaseline = 'top'; x.textAlign = 'left'; x.fillText(kicker, 76, 84);
    var top = 136, cx, y;
    x.font = '900 ' + size + 'px ' + TF;
    lines.forEach(function (line, li) {
      cx = 76; y = top + size * 0.86 + li * size * 1.18;
      line.forEach(function (t) { var w = x.measureText(t[0]).width; if (t[1]) { x.fillStyle = '#FFD84D'; x.fillRect(cx, y - size * 0.3, w, size * 0.34); } x.fillStyle = INK; x.textBaseline = 'alphabetic'; x.fillText(t[0], cx, y); cx += w; });
    });
    y = top + lines.length * size * 1.18 + 20;
    return body ? write(x, fit(x, body, '500', 36, 30, W - 152, 3), 76, y, '#4e4a43', 1.5) : y;
  }
  // a row of white cards, each a number over a word
  function chips(x, items, top) {
    var n = items.length, gap = 16, cw = (W - 152 - gap * (n - 1)) / n;
    items.forEach(function (c, j) {
      var left = 76 + j * (cw + gap);
      x.fillStyle = '#FFFFFF'; rounded(x, left, top, cw, 128, 24); x.fill(); x.strokeStyle = '#e6e1d6'; x.lineWidth = 3; rounded(x, left, top, cw, 128, 24); x.stroke();
      x.font = '900 48px ' + TF; x.fillStyle = INK; x.textAlign = 'center'; x.textBaseline = 'top'; x.fillText(String(c[0]), left + cw / 2, top + 20);
      x.font = '400 26px ' + BF; x.fillStyle = '#8a8378'; x.fillText(c[1], left + cw / 2, top + 82);
    });
    x.textAlign = 'left';
    return top + 128;
  }
  // the phone, cut where the QR card begins
  function phoneTo(x, im, top) { x.save(); x.beginPath(); x.rect(0, 0, W, 1098); x.clip(); phone(x, im, top, 0); x.restore(); }
  function qrCard(x, link, big, small) {
    x.fillStyle = '#F6F3EC'; x.fillRect(0, 1098, W, H - 1098);
    x.fillStyle = '#FFFFFF'; rounded(x, 56, 1116, W - 112, 236, 32); x.fill(); x.strokeStyle = '#e6e1d6'; x.lineWidth = 3; rounded(x, 56, 1116, W - 112, 236, 32); x.stroke();
    drawQr(x, link, 72, 1130, 208);
    x.font = '900 52px ' + TF; x.fillStyle = INK; x.textBaseline = 'top'; x.textAlign = 'left'; x.fillText(big, 310, 1150);
    x.font = '400 30px ' + BF; x.fillStyle = '#4e4a43'; x.fillText(small, 310, 1226);
    x.fillStyle = '#8a8378'; x.fillText('kaocivique.com', 310, 1276);
  }
  function foot(x, text) { x.font = '400 24px ' + BF; x.fillStyle = '#8a8378'; x.textBaseline = 'top'; x.textAlign = 'left'; x.fillText(text, 76, 1392); }
  var NOTE = '非官方网站，与法国政府和考试机构无关。官方备考资料免费。';

  // 机经: the main reason people come
  function recallPoster(opt, f, m, im) {
    var cv = canvas(), x = cv.getContext('2d'); page(x);
    var y = head(x, '考生回忆 · 非官方' + (f.latest ? ' · 已更新到 ' + month(f.latest) : ''), [[['公民考试', 0], ['机经', 1]], [['我整理好了', 0]]], '');
    chips(x, [[f.sessions || 65, '场考生回忆'], [f.recalled || 327, '道题'], [f.hot || 168, '道反复出现']], y + 4);
    phoneTo(x, im, 570);
    qrCard(x, opt.link, '最新一场完整免费看', '长按识别，微信里直接打开，不用下载');
    foot(x, '机经是考生回忆，不是官方题 · 非官方网站，与法国政府和考试机构无关');
    return cv;
  }
  // 这道题你会吗: one official question, the answer behind the QR code
  function quizPoster(opt, f) {
    var cv = canvas(), x = cv.getContext('2d'); page(x);
    var list = f.quiz.length ? f.quiz : [{ q: 'Quelle est la devise de la République française ?', qz: '法兰西共和国的格言是什么？', o: ['Liberté, Égalité, Fraternité', 'Travail, Famille, Patrie', 'Un pour tous, tous pour un', 'Paix, Justice, Progrès'], oz: ['自由、平等、博爱', '劳动、家庭、祖国', '人人为我，我为人人', '和平、正义、进步'] }];
    var q = null;
    if (opt.qid) list.forEach(function (c) { if (c.id === opt.qid) q = c; });
    if (!q) q = list[((opt.pick || 0) % Math.min(list.length, 12) + Math.min(list.length, 12)) % Math.min(list.length, 12)];
    var top = head(x, '法国公民考试 · 官方知识题' + (f.quizHot ? ' · 考生说考到过' : ''), [[['这道题', 0]], [['你会吗', 1], ['？', 0]]], '');
    x.fillStyle = '#FFFFFF'; rounded(x, 56, top, W - 112, 1080 - top, 32); x.fill(); x.strokeStyle = '#e6e1d6'; x.lineWidth = 3; rounded(x, 56, top, W - 112, 1080 - top, 32); x.stroke();
    var y = write(x, fit(x, q.q, '800', 44, 32, W - 176, 3), 88, top + 30, INK, 1.28);
    y = write(x, fit(x, q.qz, '500', 32, 26, W - 176, 2), 88, y + 8, '#6f6a5f', 1.3) + 18;
    var order = [2, 0, 3, 1], room = (1080 - 24 - y) / 4;
    order.forEach(function (o, i) {
      var t2 = y + i * room, h = room - 12;
      x.fillStyle = '#F6F3EC'; rounded(x, 80, t2, W - 160, h, 20); x.fill();
      x.fillStyle = '#FFD84D'; x.beginPath(); x.arc(126, t2 + h / 2, 26, 0, Math.PI * 2); x.fill();
      label(x, 'ABCD'[i], 30, '900', INK, 126, t2 + h / 2 - 17, 'center');
      var fr = fit(x, q.o[o], '700', 34, 26, W - 160 - 120, 1), zh = fit(x, q.oz[o], '500', 26, 22, W - 160 - 120, 1);
      var block = fr.size * 1.2 + zh.size * 1.2;
      write(x, fr, 172, t2 + (h - block) / 2, INK, 1.2);
      write(x, zh, 172, t2 + (h - block) / 2 + fr.size * 1.2, '#6f6a5f', 1.2);
    });
    qrCard(x, opt.link, '答案和中文讲解', '扫码就能看，还有 ' + f.total + ' 道题可以练');
    foot(x, NOTE);
    return cv;
  }
  // a friend's recommendation: their name first, the words of a person rather than an advert
  function friendPoster(opt, f, m, im) {
    var cv = canvas(), x = cv.getContext('2d'); page(x);
    var name = String(opt.name || '').replace(/[（(][^）)]*[）)]/g, '').trim() || '朋友';
    if (name.length > 8) name = name.slice(0, 8);
    x.font = '900 96px ' + TF;
    var size = Math.min(96, Math.floor(96 * (W - 152) / x.measureText(name + ' 推荐').width));
    head(x, '朋友做的法国公民考试中文题库', [[[name, 1], [' 推荐', 0]], [['公民考试题库', 0]]], '每道题都有中文讲解，还有考生机经和模拟考试。要办居留卡、入籍的朋友，可以先免费试试。', size);
    phoneTo(x, im, 560);
    qrCard(x, opt.link, '扫码免费试用', '微信里直接打开，不用下载，不用注册');
    foot(x, '多年居留卡、十年居留卡、入籍都能练 · 非官方网站，与法国政府和考试机构无关');
    return cv;
  }
  // one exam type, or the whole site when lv is empty
  function levelPoster(opt, f, m, im, lv) {
    var L = LEVEL[lv] || { name: '中文题库', fr: 'examen civique', c: GREEN, d: DEEP };
    var cv = canvas(), x = cv.getContext('2d'); page(x);
    var n = lv ? f.perLevel[lv] || f.total : f.total;
    var y = lv ? head(x, '法国公民考试 · ' + L.fr, [[[L.name, 0]], [[n + ' 道官方题', 1]]], '')
      : head(x, '法国公民考试 · examen civique · 中文题库', [[['多年卡、十年卡、入籍', 0]], [['都能练', 1]]], '', 88);
    chips(x, [[n, '道题带讲解'], [lv && f.sessionsBy[lv] >= 5 ? f.sessionsBy[lv] : (f.sessions || 65), '场机经'], ['40', '题模考'], [f.cards || 84, '张速记']], y + 4);
    phoneTo(x, im, 570);
    qrCard(x, opt.link, '扫码免费试用', lv ? '先免费做一组' + L.name + '的题，看中文讲解' : '先免费做一组，微信里直接打开');
    foot(x, NOTE);
    return cv;
  }
  // ---------------------------------------------------------------- the set of six: one line of big type and a real screenshot
  // The fonts come from the site (fonts/*.woff2, Noto Serif SC Black for titles, Noto Sans SC for the rest); the screenshots from posters/.
  var fontsP = null;
  function fonts() {
    if (fontsP) return fontsP;
    var list = [['Poster Serif', 'fonts/NotoSerifSC-Black.woff2', '900'], ['Poster Sans', 'fonts/NotoSansSC-Regular.woff2', '400'], ['Poster Sans', 'fonts/NotoSansSC-Black.woff2', '900']];
    if (!window.FontFace || !document.fonts) return (fontsP = Promise.resolve(false));
    fontsP = Promise.all(list.map(function (f) {
      var ff = new FontFace(f[0], 'url(' + f[1] + ')', { weight: f[2] });
      return ff.load().then(function (l) { document.fonts.add(l); return true; }, function () { return false; });
    })).then(function (r) { return r.every(Boolean); });
    return fontsP;
  }
  var TF = '"Poster Serif", "Noto Serif SC", "Songti SC", serif', BF = '"Poster Sans", "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  var shotP = {};
  function shot(name) { return shotP[name] || (shotP[name] = image('posters/' + name + '.jpg')); }
  // a line of type where some words carry a yellow marker: parts = [[text, marked], …]
  function marked(x, parts, left, top, size, font, lh) {
    x.font = '900 ' + size + 'px ' + font; x.textBaseline = 'alphabetic';
    var lines = [[]], w = 0, maxW = W - 152;
    parts.forEach(function (p) {
      (p[0].match(TOK) || []).forEach(function (tok) {
        var tw = x.measureText(tok).width;
        if (w + tw > maxW && lines[lines.length - 1].length) { lines.push([]); w = 0; if (/^\s+$/.test(tok)) return; }
        lines[lines.length - 1].push([tok, p[1], tw]); w += tw;
      });
    });
    lines.forEach(function (line, i) {
      var cx = left, y = top + size * 0.86 + i * size * lh;
      line.forEach(function (t) {
        if (t[1]) { x.fillStyle = '#FFD84D'; x.fillRect(cx, y - size * 0.3, t[2], size * 0.34); }
        x.fillStyle = INK; x.fillText(t[0], cx, y); cx += t[2];
      });
    });
    return top + lines.length * size * lh;
  }
  function phone(x, im, top, cut) {
    var w = 560, h = H - 70 - top, left = (W - w) / 2, r = 52, b = 12;
    x.save();
    x.shadowColor = 'rgba(0,0,0,.22)'; x.shadowBlur = 70; x.shadowOffsetY = 34;
    x.fillStyle = '#1c1c1c'; x.beginPath(); x.moveTo(left, top + r); x.arcTo(left, top, left + w, top, r); x.arcTo(left + w, top, left + w, top + h, r); x.lineTo(left + w, top + h); x.lineTo(left, top + h); x.closePath(); x.fill();
    x.restore();
    x.save(); x.beginPath(); var ir = r - b; x.moveTo(left + b, top + b + ir); x.arcTo(left + b, top + b, left + w - b, top + b, ir); x.arcTo(left + w - b, top + b, left + w - b, top + h, ir); x.lineTo(left + w - b, top + h); x.lineTo(left + b, top + h); x.closePath(); x.clip();
    if (im) { var iw = w - 2 * b, ih = im.height * iw / im.width; x.drawImage(im, left + b, top + b - (cut || 0), iw, ih); }
    x.restore();
  }
  var SIX = [
    { k: '法国居留、入籍都要考的 examen civique', t: [['公民考试', 0], ['机经', 1], ['\n我整理好了', 0]], s: '65 场考生回忆、327 道题，按月份排好。被不同的人反复提到的题，单独标了出来。', shot: 'recall', top: 560, foot: '机经是考生回忆，不是官方题 · 非官方网站' },
    { k: '法语题看不懂？', t: [['每道题都有\n', 0], ['中文讲解', 1]], s: '答完马上看：对在哪、错在哪，生词也顺手列好了。', shot: 'q-answer', top: 520 },
    { k: '不认识的法语词', t: [['点一下\n就出', 0], ['中文', 1]], s: '还会告诉你它和哪个英语词长得像，记得住。', shot: 'q-word', top: 500 },
    { k: '正式考试 40 题里有 12 道情景题', t: [['情景题', 1], ['\n先看懂，再选', 0]], s: '考的是法国的规矩：学校、工作、宗教、男女平等。题干有中文，答完还有讲解。', shot: 'situ', top: 560 },
    { k: '模拟考试', t: [['40 题 · 45 分钟\n答对 ', 0], ['32 题', 1], ['就过', 0]], s: '和正式考试一样的节奏。考完告诉你哪个主题最弱，错题自动进错题本。', shot: 'result', top: 520 },
    { k: '法国公民考试 · 中文题库', t: [['多年卡、十年卡、入籍\n都能练', 0]], s: '微信里直接打开，不用下载，不用注册。先免费做一组，觉得有用再买：12.99 欧一次买断，不是订阅。', last: true }
  ];
  function sixOne(i, opt, im) {
    var d = SIX[i], cv = canvas(), x = cv.getContext('2d');
    x.fillStyle = '#F6F3EC'; x.fillRect(0, 0, W, H);
    label(x, (i + 1) + '/6', 30, '800', '#b9b2a5', W - 76, 84, 'right');
    x.font = '700 32px ' + BF; x.fillStyle = '#6f6a5f'; x.textBaseline = 'top'; x.fillText(d.k, 76, 92);
    // the title: '\n' in a part starts a new line
    var parts = [];
    d.t.forEach(function (p) { p[0].split('\n').forEach(function (seg, j) { if (j) parts.push(['\n', 0]); if (seg) parts.push([seg, p[1]]); }); });
    var size = 92, top = 92 + 32 + 20, lines = [[]];
    x.font = '900 ' + size + 'px ' + TF;
    parts.forEach(function (p) { if (p[0] === '\n') lines.push([]); else lines[lines.length - 1].push([p[0], p[1], x.measureText(p[0]).width]); });
    lines.forEach(function (line, li) {
      var cx = 76, y = top + size * 0.86 + li * size * 1.2;
      line.forEach(function (t) { if (t[1]) { x.fillStyle = '#FFD84D'; x.fillRect(cx, y - size * 0.3, t[2], size * 0.34); } x.fillStyle = INK; x.textBaseline = 'alphabetic'; x.fillText(t[0], cx, y); cx += t[2]; });
    });
    var y = top + lines.length * size * 1.2 + 24;
    y = write(x, fit(x, d.s, '500', 36, 30, W - 152, 3), 76, y, '#4e4a43', 1.5);
    if (d.last) {
      var cols = [['多年卡', 'pluriannuelle'], ['十年卡', 'résident'], ['入籍', 'naturalisation']], cw = (W - 152 - 32) / 3;
      cols.forEach(function (c, j) {
        var left = 76 + j * (cw + 16), t2 = y + 40;
        x.fillStyle = '#FFFFFF'; rounded(x, left, t2, cw, 130, 24); x.fill(); x.strokeStyle = '#e6e1d6'; x.lineWidth = 3; rounded(x, left, t2, cw, 130, 24); x.stroke();
        x.font = '900 40px ' + TF; x.fillStyle = INK; x.textAlign = 'center'; x.textBaseline = 'top'; x.fillText(c[0], left + cw / 2, t2 + 22);
        x.font = '400 24px ' + BF; x.fillStyle = '#8a8378'; x.fillText(c[1], left + cw / 2, t2 + 80); x.textAlign = 'left';
      });
      x.fillStyle = '#FFFFFF'; rounded(x, 76, H - 450, 300, 300, 24); x.fill(); x.strokeStyle = '#e6e1d6'; x.lineWidth = 3; rounded(x, 76, H - 450, 300, 300, 24); x.stroke();
      drawQr(x, opt.link, 90, H - 436, 272);
      x.font = '900 56px ' + TF; x.fillStyle = INK; x.textBaseline = 'top'; x.fillText('长按识别', 420, H - 440); x.fillText('免费试用', 420, H - 370);
      x.font = '400 32px ' + BF; x.fillStyle = '#4e4a43'; x.fillText('kaocivique.com', 420, H - 282);
      write(x, fit(x, '非官方网站，与法国政府和考试机构无关。官方备考资料免费。', '400', 32, 26, W - 420 - 76, 2), 420, H - 236, '#4e4a43', 1.5);
    } else phone(x, im, d.top, 0);
    x.fillStyle = '#F6F3EC'; x.fillRect(0, H - 70, W, 70); x.fillStyle = '#e6e1d6'; x.fillRect(0, H - 70, W, 2);
    x.font = '400 24px ' + BF; x.fillStyle = '#8a8378'; x.textBaseline = 'top'; x.fillText('kaocivique.com · ' + (d.foot || '非官方网站，与法国政府和考试机构无关'), 76, H - 48);
    return cv;
  }
  // one picture that says it all: the cover's title, one screenshot, the QR code. For 朋友圈, groups and printing.
  function solo(opt, im) {
    var cv = canvas(), x = cv.getContext('2d'), d = SIX[0];
    x.fillStyle = '#F6F3EC'; x.fillRect(0, 0, W, H);
    x.font = '700 32px ' + BF; x.fillStyle = '#6f6a5f'; x.textBaseline = 'top'; x.fillText(d.k, 76, 84);
    var size = 96, top = 136, cx, y;
    x.font = '900 ' + size + 'px ' + TF;
    [[['公民考试', 0], ['机经', 1]], [['我整理好了', 0]]].forEach(function (line, li) {
      cx = 76; y = top + size * 0.86 + li * size * 1.18;
      line.forEach(function (t) { var w = x.measureText(t[0]).width; if (t[1]) { x.fillStyle = '#FFD84D'; x.fillRect(cx, y - size * 0.3, w, size * 0.34); } x.fillStyle = INK; x.textBaseline = 'alphabetic'; x.fillText(t[0], cx, y); cx += w; });
    });
    y = write(x, fit(x, '65 场考生回忆、327 道题，每道题都有中文讲解。被不同的人反复提到的题，单独标了出来。', '500', 36, 30, W - 152, 3), 76, top + 2 * size * 1.18 + 20, '#4e4a43', 1.5);
    // the phone, cut at the QR card
    x.save(); x.beginPath(); x.rect(0, 0, W, 1098); x.clip(); phone(x, im, 520, 0); x.restore();
    x.fillStyle = '#F6F3EC'; x.fillRect(0, 1098, W, H - 1098);
    x.fillStyle = '#FFFFFF'; rounded(x, 56, 1116, W - 112, 236, 32); x.fill(); x.strokeStyle = '#e6e1d6'; x.lineWidth = 3; rounded(x, 56, 1116, W - 112, 236, 32); x.stroke();
    drawQr(x, opt.link, 72, 1130, 208);
    x.font = '900 52px ' + TF; x.fillStyle = INK; x.textBaseline = 'top'; x.fillText('最新一场完整免费看', 310, 1150);
    x.font = '400 30px ' + BF; x.fillStyle = '#4e4a43'; x.fillText('长按识别，微信里直接打开，不用下载', 310, 1226);
    x.fillStyle = '#8a8378'; x.fillText('kaocivique.com', 310, 1276);
    x.font = '400 24px ' + BF; x.fillStyle = '#8a8378'; x.fillText('机经是考生回忆，不是官方题 · 非官方网站，与法国政府和考试机构无关', 76, 1392);
    return cv;
  }
  // Poster.six({ link }) → Promise<[canvas × 6]>
  function six(opt) {
    opt = opt || {};
    return fonts().then(function () { return Promise.all(SIX.map(function (d) { return d.shot ? shot(d.shot) : null; })); })
      .then(function (ims) { return SIX.map(function (d, i) { return sixOne(i, opt, ims[i]); }); });
  }
  function soloP(opt) { return fonts().then(function () { return shot('recall'); }).then(function (im) { return solo(opt, im); }); }
  var KINDS = {
    solo: { name: '单图', draw: function (o) { return soloP(o); } },
    recall: { name: '机经', draw: recallPoster, shot: 'recall' },
    quiz: { name: '这题你会吗', draw: quizPoster },
    friend: { name: '朋友推荐', draw: friendPoster, shot: 'q-answer' },
    main: { name: '综合', draw: function (o, f, m, im) { return levelPoster(o, f, m, im, ''); }, shot: 'home' },
    csp: { name: '多年卡', draw: function (o, f, m, im) { return levelPoster(o, f, m, im, 'csp'); }, shot: 'home-csp' },
    cr: { name: '十年卡', draw: function (o, f, m, im) { return levelPoster(o, f, m, im, 'cr'); }, shot: 'home-cr' },
    nat: { name: '入籍', draw: function (o, f, m, im) { return levelPoster(o, f, m, im, 'nat'); }, shot: 'home-nat' }
  };
  // Poster.make(kind, { link, name, pick, qid }) → Promise<canvas>; kind: one of Poster.kinds, or 'guide'
  function make(kind, opt) {
    opt = opt || {};
    if (kind === 'guide') return guide(opt);
    var k = KINDS[kind] || KINDS.main;
    if (kind === 'solo') return soloP(opt);
    return Promise.all([data(), mascotImg(), fonts(), k.shot ? shot(k.shot) : null]).then(function (r) { return k.draw(opt, facts(r[0]), r[1], r[3]); });
  }
  window.Poster = { poster: poster, guide: guide, qrOnly: qrOnly, matrix: matrix, make: make, six: six,
    kinds: Object.keys(KINDS).map(function (k) { return { key: k, name: KINDS[k].name }; }) };
})();

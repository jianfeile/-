// A referrer's own page: kaocivique.com/partner#<key>. Asks /api/partner, shows the numbers, the link and two posters.
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var LEVEL = { csp: '多年卡', cr: '十年卡', nat: '入籍' };
  var key = (location.hash || '').replace(/^#/, ''), data = null, canv = {};
  function eur(c) { return '€' + (c / 100).toFixed(2).replace(/\.00$/, ''); }
  function ago(ms) {
    var m = Math.round((Date.now() - ms) / 60000);
    if (m < 60) return m <= 1 ? '刚刚' : m + ' 分钟前';
    if (m < 1440) return Math.round(m / 60) + ' 小时前';
    return Math.round(m / 1440) + ' 天前';
  }
  function load() {
    $('msg').hidden = false; $('msg').textContent = '读取中…';
    if (!/^[0-9a-f]{24}$/.test(key)) { $('msg').textContent = '这个链接不完整。请把收到的链接整个复制到浏览器里打开。'; return; }
    fetch('/api/partner', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ view: key }) })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.ok) { $('page').hidden = true; $('msg').textContent = d.error === 'not_found' ? '这个链接已失效。请向 kaocivique 要一个新的。' : '暂时读不到，稍后再试。'; return; }
        data = d; draw();
      }, function () { $('msg').textContent = '网络不通，稍后再试。'; });
  }
  function draw() {
    var t = data.totals;
    $('msg').hidden = true; $('page').hidden = false;
    $('who').textContent = (String(data.name).replace(/[（(][^）)]*[）)]/g, '').trim() || data.name) + ' 的推广数据';      // the admin's note in brackets is not for them
    $('asof').textContent = '更新于 ' + new Date().toLocaleString('zh-CN', { timeZone: 'Europe/Paris', hour12: false }) + '（巴黎时间）';
    $('n-people').textContent = t.people; $('n-tried').textContent = t.tried; $('n-paid').textContent = t.orders || t.paid;
    $('n-comm').textContent = t.salesOk ? eur(t.commission) : '—';
    $('comm-note').textContent = t.salesOk ? '你的佣金（' + data.pct + '%）' : '付款数据暂时读不到';
    $('link').textContent = data.link;
    var max = Math.max(1, Math.max.apply(null, data.days.map(function (x) { return x.people; })));
    $('bars').innerHTML = '';
    data.days.forEach(function (x) {
      var i = document.createElement('i');
      i.style.height = Math.round(100 * x.people / max) + '%';
      if (x.orders) i.className = 'o';
      i.title = x.day + '：' + x.people + ' 人' + (x.orders ? '，' + x.orders + ' 单' : '');
      $('bars').appendChild(i);
    });
    $('d0').textContent = data.days.length ? data.days[0].day.slice(5).replace('-', '/') : '';
    $('recent').innerHTML = '';
    if (!data.recent.length) { var e = document.createElement('li'); e.textContent = '还没有人通过你的链接进来。把链接发出去试试。'; $('recent').appendChild(e); }
    data.recent.forEach(function (r) {
      var li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span');
      a.textContent = ago(r.t) + ' · ' + (LEVEL[r.level] || '还没选考试') + ' · 做了 ' + r.seen + ' 题';
      b.className = 'tag' + (r.paid ? ' paid' : ''); b.textContent = r.paid ? '已付费' : '试用中';
      li.appendChild(a); li.appendChild(b); $('recent').appendChild(li);
    });
    if (window.Poster && window.Poster.six) {
      window.Poster.six({ link: data.link }).then(function (cs) {
        var box = $('six'); box.innerHTML = '';
        cs.forEach(function (cv, i) {
          canv['six' + (i + 1)] = cv;
          var fig = document.createElement('figure'), im = document.createElement('img'), cap = document.createElement('figcaption');
          im.src = cv.toDataURL('image/png'); im.alt = '第 ' + (i + 1) + ' 张';
          cap.textContent = (i + 1) + '/6 ';
          var b = document.createElement('button'); b.type = 'button'; b.className = 'ghost'; b.textContent = '下载'; b.setAttribute('data-dl', 'six' + (i + 1)); b.style.padding = '2px 8px'; b.style.minHeight = '30px'; b.style.fontSize = '12px';
          cap.appendChild(b); fig.appendChild(im); fig.appendChild(cap); box.appendChild(fig);
        });
      });
    }
    if (window.Poster && window.Poster.make) {
      ['friend', 'recall'].forEach(function (k) {
        window.Poster.make(k, { link: data.link, name: data.name }).then(function (cv) { canv[k] = cv; $('p-' + k).src = cv.toDataURL('image/png'); });
      });
    }
  }
  $('copy').addEventListener('click', function () {
    var b = $('copy');
    try { navigator.clipboard.writeText(data.link).then(function () { b.textContent = '已复制'; setTimeout(function () { b.textContent = '复制'; }, 1500); }); }
    catch (e) { b.textContent = '请长按链接复制'; }
  });
  document.addEventListener('click', function (ev) {
    var k = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-dl');
    if (!k || !canv[k]) return;
    canv[k].toBlob(function (blob) {
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'kaocivique-' + data.code + '-' + k + '.png';
      document.body.appendChild(a); a.click(); a.remove();
    }, 'image/png');
  });
  $('reload').addEventListener('click', load);
  window.addEventListener('hashchange', function () { key = (location.hash || '').replace(/^#/, ''); load(); });
  load();
})();

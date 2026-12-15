/* Planning : salles, formateurs et sessions sur un seul calendrier, avec détection et résolution des conflits.
   Remplace les tableurs de planification : un double emploi se voit dès qu'il existe et l'écran propose les
   solutions réellement libres. Tout déplacement passe par O.seance.move et laisse sa trace dans le fil. */
(function () {
  'use strict';
  var TR = window.TR, h = TR.html, ui = TR.ui, F = TR.fmt, D = TR.d, R = TR.rules, S = TR.sel, O = TR.ops;

  var SLOTS = ['AM', 'PM'], FAR = '9999-12-31';
  var KINDS = {
    salle: { label: 'Salle réservée deux fois', short: 'Salle en double' },
    formateur: { label: 'Formateur planifié deux fois', short: 'Formateur en double' },
    capacite: { label: 'Salle trop petite pour le groupe', short: 'Salle trop petite' },
    indisponible: { label: 'Formateur indisponible ce jour-là', short: 'Formateur indisponible' }
  };

  /* ---------- État d'écran et petits utilitaires ---------- */
  function state() { return TR.vs('planning', { view: 'semaine', rows: 'salles', day: '', focus: '', seen: '' }); }
  function anchor(vs) { return vs.day || S.focusDay(); }
  function sess(sc) { return TR.get('sessions', sc.sessionId); }
  function progOf(sc) { var s = sess(sc); return s ? TR.get('programmes', s.programmeId) : null; }
  function shortTitle(sc) { var p = progOf(sc); return p ? p.title.replace(/^Cycle\s+/, '') : sc.sessionId; }
  function slotName(slot) { return R.slots[slot].label.toLowerCase(); }
  function hm(t) { return +t.slice(0, 2) + ' h ' + t.slice(3, 5); }
  function hmShort(t) { return hm(t).replace(/ 00$/, ''); }
  function hoursOf(sc) { return hm(sc.start) + ' – ' + hm(sc.end); }
  function dayShort(iso) { return TR.cal.JOURS[D.dow(iso) - 1] + ' ' + F.date(iso, 'court'); }
  function siteName(id) { var s = TR.get('sites', id); return s ? s.name : ''; }
  function physical(r) { return !!r && !r.virtual && !r.external; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function weekNo(monday) { var th = D.add(monday, 3), w1 = D.monday(D.year(th) + '-01-04'); return Math.round(D.diff(monday, w1) / 7) + 1; }
  function between(from, to) { return TR.where('seances', function (x) { return x.date >= from && x.date <= to && S.inScope(sess(x)); }); }

  /* Effectif attendu par session (S.roster), mémorisé le temps d'un rendu ou d'une action :
     une semaine chargée affiche cinquante séances pour une dizaine de sessions. */
  var heads = null;
  function head(sc) {
    if (!heads) { heads = {}; setTimeout(function () { heads = null; }, 0); }
    return heads[sc.sessionId] != null ? heads[sc.sessionId] : (heads[sc.sessionId] = S.roster(sc).length);
  }

  /* ---------- Conflits : doubles réservations (S.conflicts), salle trop petite, formateur indisponible ---------- */
  function issues(from, to) {
    var out = S.conflicts(from, to).map(function (c) {
      return { key: c.kind + '|' + c.date + '|' + c.slot + '|' + c.resourceId, kind: c.kind, date: c.date, slot: c.slot, label: c.label, resourceId: c.resourceId, seances: c.seances };
    });
    TR.all('seances').forEach(function (x) {
      if (x.closed || x.date < from || x.date > to || !S.inScope(sess(x))) return;
      var room = TR.get('rooms', x.roomId), t = TR.get('trainers', x.trainerId);
      if (physical(room) && head(x) > room.capacity) out.push({ key: 'capacite|' + x.id, kind: 'capacite', date: x.date, slot: x.slot, label: room.name, resourceId: room.id, seances: [x] });
      if (t && (t.unavailable || []).indexOf(x.date) !== -1) out.push({ key: 'indisponible|' + x.id, kind: 'indisponible', date: x.date, slot: x.slot, label: t.name, resourceId: t.id, seances: [x] });
    });
    return TR.sortBy(out, function (c) { return c.date + c.slot + c.kind + c.resourceId; });
  }
  function flagMap(list) { var m = {}; list.forEach(function (c) { c.seances.forEach(function (x) { (m[x.id] = m[x.id] || []).push(c.kind); }); }); return m; }
  function findIssue(key) { return issues('0000-01-01', FAR).filter(function (c) { return c.key === key; })[0]; }
  function touching(sc) { return issues(sc.date, sc.date).filter(function (c) { return c.seances.some(function (x) { return x.id === sc.id; }); }); }
  function issueText(c) {
    var x = c.seances[0], when = F.date(c.date, 'long') + ', ' + slotName(c.slot);
    if (c.kind === 'capacite') return c.label + ' compte ' + TR.get('rooms', c.resourceId).capacity + ' places pour ' + F.plural(head(x), 'participant') + ' le ' + when + '.';
    if (c.kind === 'indisponible') return c.label + ' a déclaré une indisponibilité le ' + F.date(c.date, 'long') + ', mais une séance de ' + shortTitle(x) + ' (' + x.sessionId + ') lui est attribuée.';
    return c.label + (c.kind === 'salle' ? ' est réservée deux fois le ' : ' anime deux séances le ') + when + ' : ' + c.seances.map(function (y) { return shortTitle(y) + ' (' + y.sessionId + ')'; }).join(' et ') + '.';
  }

  /* ---------- Disponibilités sur un créneau ---------- */
  function busyAt(date, slot, exceptId) {
    var b = { rooms: {}, trainers: {}, sessions: {} };
    TR.all('seances').forEach(function (x) {
      if (x.date !== date || x.slot !== slot || x.id === exceptId) return;
      (b.rooms[x.roomId] = b.rooms[x.roomId] || []).push(x);
      (b.trainers[x.trainerId] = b.trainers[x.trainerId] || []).push(x);
      b.sessions[x.sessionId] = x;
    });
    return b;
  }
  function otherSession(list, sc) { return (list || []).filter(function (x) { return x.sessionId !== sc.sessionId; })[0] || null; }
  function roomChoices(sc, date, slot) {
    var s = sess(sc), n = head(sc), b = busyAt(date, slot, sc.id);
    return TR.where('rooms', function (r) { return r.virtual || r.external || r.siteId === s.siteId || r.id === sc.roomId; }).map(function (r) {
      var by = physical(r) ? otherSession(b.rooms[r.id], sc) : null, small = physical(r) && n > r.capacity;
      return { room: r, by: by, small: small, free: !by && !small };
    });
  }
  function teaches(t, p) { return t.expertise.some(function (e) { return p.domains.indexOf(e) !== -1; }); }
  function reaches(t, s) { return s.distance ? t.remote : t.siteIds.indexOf(s.siteId) !== -1; }
  function trainerChoices(sc, date, slot) {
    var s = sess(sc), p = progOf(sc), b = busyAt(date, slot, sc.id), ids = s.trainerIds.slice(), list;
    if (ids.indexOf(sc.trainerId) === -1) ids.push(sc.trainerId);
    list = ids.map(function (id) { return { trainer: TR.get('trainers', id), own: s.trainerIds.indexOf(id) !== -1 }; }).filter(function (c) { return c.trainer; });
    TR.all('trainers').forEach(function (t) { if (ids.indexOf(t.id) === -1 && teaches(t, p) && reaches(t, s)) list.push({ trainer: t, own: false }); });
    list.forEach(function (c) {
      c.by = (b.trainers[c.trainer.id] || [])[0] || null;
      c.off = (c.trainer.unavailable || []).indexOf(date) !== -1;
      c.free = !c.by && !c.off;
    });
    return list;
  }
  function offReason(date) {
    return D.isWeekend(date) ? 'Le ' + F.date(date, 'long') + ' tombe un week-end : aucune formation n’y est planifiée.'
      : 'Le ' + F.date(date, 'long') + ' est un jour sans formation (jour férié ou fermeture de l’établissement).';
  }
  /* Ce qui interdit (hard) ou rend conflictuel (warn) le déplacement de sc vers t : { date, slot, roomId, trainerId }.
     Seules les dimensions modifiées sont contrôlées : un conflit déjà présent ne bloque pas un autre réglage. */
  function verdict(sc, t) {
    var s = sess(sc), hard = [], warn = [], moved = t.date !== sc.date || t.slot !== sc.slot, b = busyAt(t.date, t.slot, sc.id);
    var when = F.date(t.date, 'long') + ' (' + slotName(t.slot) + ')', room = TR.get('rooms', t.roomId), tr = TR.get('trainers', t.trainerId), by;
    if (sc.closed) hard.push('La feuille d’émargement de cette séance est clôturée : elle ne peut plus être déplacée.');
    if (moved && R.isOff(t.date)) hard.push(offReason(t.date));
    else if (moved && t.date < D.today()) hard.push('Le ' + F.date(t.date, 'long') + ' est déjà passé : choisissez une date à venir.');
    if (moved && b.sessions[sc.sessionId]) hard.push('Le groupe de la session ' + sc.sessionId + ' a déjà une séance le ' + when + '.');
    if (t.roomId !== sc.roomId && physical(room) && room.siteId !== s.siteId) hard.push(room.name + ' se trouve à ' + siteName(room.siteId) + ', alors que la session ' + s.id + ' se tient à ' + siteName(s.siteId) + '.');
    if (t.trainerId !== sc.trainerId && tr && s.trainerIds.indexOf(tr.id) === -1) {
      if (!teaches(tr, progOf(sc))) hard.push(tr.name + ' n’intervient pas dans ce domaine (expertise : ' + tr.expertise.join(', ').toLowerCase() + ').');
      else if (!reaches(tr, s)) hard.push(tr.name + (s.distance ? ' n’anime pas de classe virtuelle.' : ' n’intervient pas à ' + siteName(s.siteId) + '.'));
    }
    if ((moved || t.roomId !== sc.roomId) && physical(room)) {
      by = otherSession(b.rooms[room.id], sc);
      if (by) warn.push(room.name + ' est déjà réservée le ' + when + ' pour ' + shortTitle(by) + ' (' + by.sessionId + ').');
      if (t.roomId !== sc.roomId && head(sc) > room.capacity) warn.push(room.name + ' compte ' + room.capacity + ' places pour ' + F.plural(head(sc), 'participant') + '.');
    }
    if ((moved || t.trainerId !== sc.trainerId) && tr) {
      by = (b.trainers[tr.id] || [])[0];
      if (by) warn.push(tr.name + ' anime déjà une séance le ' + when + ' : ' + shortTitle(by) + ' (' + by.sessionId + ').');
      if ((tr.unavailable || []).indexOf(t.date) !== -1) warn.push(tr.name + ' a déclaré une indisponibilité le ' + F.date(t.date, 'long') + '.');
    }
    return { hard: hard, warn: warn };
  }
  function target(sc, patch) { return { date: patch.date || sc.date, slot: patch.slot || sc.slot, roomId: patch.roomId || sc.roomId, trainerId: patch.trainerId || sc.trainerId }; }
  function diff(sc, t) { var p = {}; ['date', 'slot', 'roomId', 'trainerId'].forEach(function (k) { if (t[k] && t[k] !== sc[k]) p[k] = t[k]; }); return p; }

  /* ---------- Déplacement ---------- */
  function snapshot(sc) { return { date: sc.date, slot: sc.slot, roomId: sc.roomId, trainerId: sc.trainerId }; }
  function changeText(a, b) {
    var parts = [];
    if (a.date !== b.date || a.slot !== b.slot) parts.push(dayShort(a.date) + ' ' + slotName(a.slot) + ' → ' + dayShort(b.date) + ' ' + slotName(b.slot));
    if (a.roomId !== b.roomId) parts.push(S.roomLabel(a.roomId) + ' → ' + S.roomLabel(b.roomId));
    if (a.trainerId !== b.trainerId) parts.push(S.name('trainers', a.trainerId) + ' → ' + S.name('trainers', b.trainerId));
    return parts.join(' ; ');
  }
  function doMove(sc, patch) {
    var before = snapshot(sc), room = patch.roomId ? TR.get('rooms', patch.roomId) : null, change, log;
    if (room && !!room.virtual !== (sc.mode === 'distanciel')) patch.mode = room.virtual ? 'distanciel' : 'presentiel';
    O.seance.move(sc.id, patch);
    change = changeText(before, sc);
    // La trace écrite par l'opération ne nomme ni la séance ni le formateur : on la précise pour le fil.
    log = TR.all('events')[TR.all('events').length - 1];
    if (log && log.sessionId === sc.sessionId && log.text.indexOf('Séance replanifiée') === 0) TR.update('events', log.id, { seanceId: sc.id, detail: change + ' — agendas et convocations mis à jour' });
    return change;
  }
  /* Déplace, met la séance en évidence et dit ce que le déplacement a changé pour les conflits. */
  function report(sc, patch) {
    var vs = state(), had = touching(sc).map(function (c) { return c.key; }), change = doMove(sc, patch), left = touching(sc);
    // Un conflit « nouveau » est un conflit que la séance ne portait pas avant (même si elle en a quitté un autre).
    var fresh = left.filter(function (c) { return had.indexOf(c.key) === -1; }).length;
    vs.focus = 'seance|' + sc.id; vs.seen = '';
    if (vs.view === 'semaine' && D.monday(sc.date) !== D.monday(anchor(vs))) vs.day = sc.date;
    ui.toast(!left.length && had.length ? 'Conflit résolu' : fresh ? 'Séance déplacée avec un conflit' : 'Séance déplacée', {
      tone: fresh ? 'bad' : left.length ? null : 'good',
      text: shortTitle(sc) + ' (' + sc.sessionId + ') : ' + change + '. ' + (left.length ? 'À traiter : ' + TR.uniq(left.map(function (c) { return KINDS[c.kind].short.toLowerCase(); })).join(', ') + '.' : 'Agendas et convocations mis à jour.')
    });
  }

  /* ---------- Périodes affichées ---------- */
  function weekOf(vs) {
    var monday = D.monday(anchor(vs)), to = D.add(monday, 6), list = between(monday, to), days = [];
    for (var i = 0; i < 7; i++) { var d = D.add(monday, i); if (i < 5 || list.some(function (x) { return x.date === d; })) days.push(d); }
    return { monday: monday, from: monday, to: to, days: days, list: list, no: weekNo(monday) };
  }
  function monthOf(vs) {
    var first = D.monthStart(anchor(vs)), last = D.add(D.addMonths(first, 1), -1), gridFrom = D.monday(first), gridTo = D.add(D.monday(last), 6);
    var grid = between(gridFrom, gridTo), list = grid.filter(function (x) { return x.date >= first && x.date <= last; }), days = [], cols = [1, 2, 3, 4, 5];
    [6, 7].forEach(function (n) { if (grid.some(function (x) { return D.dow(x.date) === n; })) cols.push(n); });
    for (var d = first; d <= last; d = D.add(d, 1)) if (cols.indexOf(D.dow(d)) !== -1) days.push(d);
    return { first: first, from: first, to: last, gridFrom: gridFrom, gridTo: gridTo, grid: grid, list: list, days: days, cols: cols };
  }
  /* Indicateurs de la période : une demi-journée de salle est « occupée » dès qu'une séance s'y tient. */
  function stats(list, days) {
    var rooms = TR.where('rooms', function (r) { return physical(r) && S.inScope(r); }), open = days.filter(function (d) { return !R.isOff(d); });
    var used = {}, perRoom = {}, trainers = {}, total = 0, done = 0, T = D.today();
    list.forEach(function (x) {
      var k = x.roomId + '|' + x.date + '|' + x.slot;
      if (physical(TR.get('rooms', x.roomId)) && !used[k]) { used[k] = 1; perRoom[x.roomId] = (perRoom[x.roomId] || 0) + 1; }
      trainers[x.trainerId] = 1; total += x.hours;
      if (x.closed || x.date < T) done += x.hours;
    });
    var slots = rooms.length * open.length * 2, occupied = Object.keys(used).length, top = TR.sortBy(rooms, function (r) { return -(perRoom[r.id] || 0); })[0];
    return { rooms: rooms, slots: slots, occupied: occupied, rate: slots ? occupied / slots : null, perRoom: perRoom, perRoomMax: open.length * 2, top: top && perRoom[top.id] ? top : null, trainers: Object.keys(trainers).length, hours: total, done: done, seances: list.length };
  }

  /* ---------- Vue semaine ---------- */
  function eventBlock(sc, mode, flags, focused) {
    var room = TR.get('rooms', sc.roomId) || { name: '—' }, n = head(sc), tr = S.name('trainers', sc.trainerId), p = progOf(sc);
    var tone = flags ? ' cal__event--conflict' : room.virtual ? ' cal__event--visio' : room.external ? ' cal__event--ext' : '';
    var count = physical(room) ? n + '/' + room.capacity : n + ' pers.';
    var odd = sc.start !== R.slots[sc.slot].start ? hmShort(sc.start) + ' · ' : ''; // séance hors horaires du créneau (accompagnement en soirée)
    var tip = (p ? p.title : sc.sessionId) + ' — ' + sc.title + '\n' + sc.sessionId + ' · ' + F.date(sc.date, 'long') + ', ' + hoursOf(sc) + '\n' + room.name + ' · ' + tr + '\n' + F.plural(n, 'participant attendu', 'participants attendus') + (physical(room) ? ' pour ' + room.capacity + ' places' : '') + (sc.closed ? '\nFeuille d’émargement clôturée' : '');
    return h`<div class="cal__event pl-event${tone}${sc.closed ? ' is-closed' : ''}${focused ? ' pl-event--focus' : ''}" ${sc.closed ? '' : TR.raw('draggable="true" data-drag="seance"')} data-id="${sc.id}" data-action="planning.open" role="button" tabindex="0" title="${tip}">
      <b>${mode === 'sessions' ? sc.title : shortTitle(sc)}</b>
      ${mode === 'sessions'
        ? h`<span>${odd}${room.name}</span><span class="pl-event__meta"><i>${tr}${sc.closed ? ' · clôturée' : ''}</i><i class="num">${count}</i></span>`
        : h`<span class="pl-event__meta"><i class="pl-event__id">${sc.sessionId}</i><i class="num">${count}</i></span><span>${odd}${mode === 'formateurs' ? room.name : tr}${sc.closed ? ' · clôturée' : ''}</span>`}
      ${flags ? h`<span class="pl-event__flags">${TR.uniq(flags).map(function (k) { return KINDS[k].short; }).join(' · ')}</span>` : ''}</div>`;
  }
  function weekGroups(mode, w, st) {
    var groups = [], hoursBy = {}, extra = [], ids;
    if (mode === 'salles') {
      TR.all('sites').forEach(function (site) {
        if (!S.inScope({ siteId: site.id })) return;
        var rooms = TR.where('rooms', function (r) { return r.siteId === site.id; }), used = TR.sum(rooms, function (r) { return st.perRoom[r.id] || 0; });
        groups.push({ label: site.label, note: st.perRoomMax ? F.pct(used / (rooms.length * st.perRoomMax)) + ' d’occupation' : 'fermé cette semaine', rows: rooms.map(function (r) {
          var n = st.perRoom[r.id] || 0;
          return { id: r.id, title: r.name, sub: r.capacity + ' places', load: st.perRoomMax ? n / st.perRoomMax : null, tip: r.name + ' · ' + r.capacity + ' places' + (r.equip.length ? ' · ' + r.equip.join(', ') : '') + (st.perRoomMax ? ' · ' + n + ' demi-journées occupées sur ' + st.perRoomMax : '') };
        }) });
      });
      groups.push({ label: 'À distance et hors les murs', note: 'sans limite de salle', rows: TR.where('rooms', function (r) { return !physical(r); }).map(function (r) {
        return { id: r.id, title: r.virtual ? 'Classe virtuelle' : 'Lieu extérieur', sub: r.virtual ? 'Teams' : 'client ou hôtel', tip: r.name, cls: r.virtual ? ' pl-rowhead--visio' : ' pl-rowhead--ext' };
      }) });
    } else if (mode === 'formateurs') {
      w.list.forEach(function (x) { hoursBy[x.trainerId] = (hoursBy[x.trainerId] || 0) + x.hours; });
      w.list.forEach(function (x) { sess(x).trainerIds.forEach(function (id) { if (hoursBy[id] == null && extra.indexOf(id) === -1) extra.push(id); }); });
      var row = function (id) { var t = TR.get('trainers', id); return { id: id, title: t.name, sort: t.lastName + t.firstName, sub: t.status + ' · ' + (hoursBy[id] ? F.hours(hoursBy[id]) : 'libre'), tip: t.name + ' · ' + t.expertise.join(', '), off: t.unavailable || [] }; };
      ids = Object.keys(hoursBy).filter(function (id) { return TR.get('trainers', id); });
      if (ids.length) groups.push({ label: 'Planifiés cette semaine', note: F.plural(ids.length, 'formateur'), rows: TR.sortBy(ids.map(row), function (r) { return r.sort; }) });
      if (extra.length) groups.push({ label: 'Autres intervenants des sessions', note: 'remplaçants possibles', rows: TR.sortBy(extra.map(row), function (r) { return r.sort; }) });
    } else {
      ids = TR.uniq(w.list.map(function (x) { return x.sessionId; }));
      TR.all('sites').forEach(function (site) {
        var rows = TR.sortBy(ids.map(function (id) { return TR.get('sessions', id); }).filter(function (s) { return s.siteId === site.id; }), function (s) { return s.start + s.id; });
        if (rows.length) groups.push({ label: site.label, note: F.plural(rows.length, 'session'), rows: rows.map(function (s) {
          var first = TR.find('seances', function (x) { return x.sessionId === s.id; });
          return { id: s.id, title: S.name('programmes', s.programmeId).replace(/^Cycle\s+/, ''), sub: s.id + ' · ' + F.plural(first ? head(first) : 0, 'inscrit'), tip: S.sessionLabel(s) };
        }) });
      });
    }
    return groups;
  }
  function weekGrid(vs, w, st, flags, focusIds) {
    var mode = vs.rows, T = D.today(), cells = {}, perDay = TR.groupBy(w.list, function (x) { return x.date; }), groups = weekGroups(mode, w, st);
    if (!groups.length) {
      var next = TR.sortBy(TR.where('seances', function (x) { return x.date > w.to && S.inScope(sess(x)); }), function (x) { return x.date; })[0];
      var span = F.range(w.days[0], w.days[w.days.length - 1]), shut = w.days.every(function (d) { return R.isOff(d); });
      return ui.card({ body: h`${shut ? ui.empty('Établissement fermé cette semaine', 'Aucune formation n’est planifiée du ' + span + ' : jours fériés ou fermeture de l’établissement.') : ui.empty('Aucune séance cette semaine', mode === 'formateurs' ? 'Aucun formateur n’est planifié sur ce périmètre du ' + span + '.' : 'Aucune session ne se tient sur ce périmètre du ' + span + '.')}${next ? h`<div class="center" style="margin-top:-10px;padding-bottom:14px">${ui.btn('Aller à la prochaine séance, ' + dayShort(next.date), 'planning.goWeek', { day: next.date }, { sm: true })}</div>` : ''}` });
    }
    w.list.forEach(function (x) { var k = (mode === 'salles' ? x.roomId : mode === 'formateurs' ? x.trainerId : x.sessionId) + '|' + x.date + '|' + x.slot; (cells[k] = cells[k] || []).push(x); });
    return h`<div class="cal pl-cal pl-cal--${mode}" style="--pl-days:${w.days.length}">
      <div class="cal__head pl-corner">${mode === 'salles' ? 'Salle' : mode === 'formateurs' ? 'Formateur' : 'Session'}</div>
      ${w.days.map(function (d) {
        var l = perDay[d] || [], off = R.isOff(d);
        return h`<div class="cal__head pl-dayhead${d === T ? ' is-today' : ''}${off ? ' is-off' : ''}"><span>${TR.cal.JOURS_LONG[D.dow(d) - 1]} ${F.date(d, 'court')}</span><small>${off && !l.length ? 'Fermé' : l.length ? F.plural(l.length, 'séance') + ' · ' + F.hours(TR.sum(l, function (x) { return x.hours; })) : 'Aucune séance'}</small></div>`;
      })}
      ${groups.map(function (g) {
        return h`<div class="pl-group"><span>${g.label}</span>${g.note ? h`<small>${g.note}</small>` : ''}</div>${g.rows.map(function (row) {
          return h`<div class="cal__rowhead pl-rowhead${row.cls || ''}" title="${row.tip || row.title}"><b>${row.title}</b><small>${row.sub}</small>${row.load != null ? h`<span class="pl-rowhead__load"><i style="width:${(TR.clamp(row.load, 0, 1) * 100).toFixed(0)}%"></i></span>` : ''}</div>${SLOTS.map(function (slot) {
            return h`<div class="pl-slot pl-slot--${slot.toLowerCase()}">${R.slots[slot].label}</div>${w.days.map(function (d) {
              var away = row.off && row.off.indexOf(d) !== -1, list = cells[row.id + '|' + d + '|' + slot] || [];
              return h`<div class="cal__cell pl-cell pl-cell--${slot.toLowerCase()}${R.isOff(d) || away ? ' is-off' : ''}${d === T ? ' is-today' : ''}" data-drop="planning.drop" data-row="${row.id}" data-date="${d}" data-slot="${slot}">${away && !list.length ? h`<span class="pl-cell__note">Indisponible</span>` : ''}${list.map(function (x) { return eventBlock(x, mode, flags[x.id], focusIds[x.id]); })}</div>`;
            })}`;
          })}`;
        })}`;
      })}
    </div>
    <div class="legend pl-legend"><span><i></i>En salle</span><span><i class="pl-sw--visio"></i>Classe virtuelle</span><span><i class="pl-sw--ext"></i>Lieu extérieur</span><span><i class="pl-sw--conflict"></i>Conflit</span><span><b class="num">7/16</b> participants / places</span><span class="pl-legend__hint">Glissez pour déplacer, cliquez pour le détail.</span></div>`;
  }

  /* ---------- Vue mois ---------- */
  function monthGrid(m, found) {
    var T = D.today(), byDay = TR.groupBy(m.grid, function (x) { return x.date; }), conf = {}, rooms = TR.count('rooms', function (r) { return physical(r) && S.inScope(r); }), weeks = [];
    found.forEach(function (c) { conf[c.date] = (conf[c.date] || 0) + 1; });
    for (var w = m.gridFrom; w <= m.to; w = D.add(w, 7)) weeks.push(w);
    return h`<div class="cal pl-month" style="--pl-days:${m.cols.length}">
      <div class="cal__head pl-month__wk">Sem.</div>${m.cols.map(function (n) { return h`<div class="cal__head pl-dayhead"><span>${TR.cal.JOURS_LONG[n - 1]}</span></div>`; })}
      ${weeks.map(function (monday) {
        return h`<button type="button" class="pl-month__wk" data-action="planning.goWeek" data-day="${monday}" title="Ouvrir la semaine ${weekNo(monday)}">${weekNo(monday)}</button>${m.cols.map(function (n) {
          var d = D.add(monday, n - 1), l = byDay[d] || [], off = R.isOff(d), used = {}, c = conf[d] || 0, rate;
          l.forEach(function (x) { if (physical(TR.get('rooms', x.roomId))) used[x.roomId + x.slot] = 1; });
          rate = rooms ? Object.keys(used).length / (rooms * 2) : 0;
          return h`<button type="button" class="pl-day${d < m.first || d > m.to ? ' is-out' : ''}${off ? ' is-off' : ''}${d === T ? ' is-today' : ''}${c ? ' has-conflict' : ''}" data-action="planning.goWeek" data-day="${d}" title="${cap(F.date(d, 'long'))} — ouvrir la semaine">
            <span class="pl-day__top"><span class="pl-day__n">${+d.slice(8)}</span>${c ? h`<span class="pl-day__conf">${c}<span> ${c > 1 ? 'conflits' : 'conflit'}</span></span>` : ''}</span>
            ${l.length ? h`<span class="pl-day__count"><strong class="num">${l.length}</strong><span> ${l.length > 1 ? 'séances' : 'séance'} · ${F.hours(TR.sum(l, function (x) { return x.hours; }))}</span></span><span class="pl-day__bar"><i style="width:${(TR.clamp(rate, 0, 1) * 100).toFixed(0)}%"></i></span><span class="pl-day__rate num">${F.pct(rate)}<span> des salles</span></span>` : h`<span class="pl-day__none">${off ? 'Fermé' : 'Aucune séance'}</span>`}
          </button>`;
        })}`;
      })}
    </div>
    <div class="legend pl-legend"><span><i></i>Part des demi-journées de salle occupées</span><span><i class="pl-sw--conflict"></i>Jour avec conflit</span><span class="pl-legend__hint">Cliquez sur un jour pour ouvrir sa semaine.</span></div>`;
  }

  /* ---------- Panneau latéral : conflits, indicateurs, fil ---------- */
  function issuesCard(found, vs, week, upcoming) {
    var body;
    if (found.length) {
      body = h`<div class="list">${found.map(function (c) {
        return h`<div class="list__item pl-issue${vs.focus === c.key ? ' is-focus' : ''}" data-action="planning.focus" data-key="${c.key}" title="Voir sur le calendrier">
          <div class="list__main"><div class="list__title">${KINDS[c.kind].short}</div><div class="list__sub">${c.label}</div><div class="list__sub">${dayShort(c.date)} · ${slotName(c.slot)}</div><div class="list__sub pl-issue__ids">${TR.uniq(c.seances.map(function (x) { return x.sessionId; })).join(' · ')}</div></div>
          ${ui.btn('Résoudre', 'planning.resolve', { key: c.key }, { sm: true, tone: 'primary' })}</div>`;
      })}</div>`;
    } else if (upcoming.length) {
      body = h`<div class="empty"><strong>Aucun conflit ${week ? 'cette semaine' : 'ce mois-ci'}</strong>Prochain conflit le ${F.date(upcoming[0].date, 'long')} : ${KINDS[upcoming[0].kind].short.toLowerCase()}, ${upcoming[0].label}.<div style="margin-top:10px">${ui.btn('Voir ce conflit', 'planning.focus', { key: upcoming[0].key }, { sm: true })}</div></div>`;
    } else body = ui.empty('Aucun conflit', 'Salles et formateurs sont disponibles sur toutes les séances à venir.');
    return ui.card({ title: 'Conflits', sub: week ? 'semaine affichée' : 'mois affiché', flush: true, cls: 'pl-issues', actions: ui.pill(String(found.length), found.length ? 'bad' : 'good', true), body: body });
  }
  function tile(o) {
    return h`<div class="kpi${o.tone ? ' kpi--' + o.tone : ''}${o.cls ? ' ' + o.cls : ''}"><div class="kpi__label">${o.label}</div><div class="kpi__value" ${o.title ? TR.raw('title="' + TR.esc(o.title) + '"') : ''}>${o.value}${o.unit ? h`<small>${o.unit}</small>` : ''}</div>${o.bar != null ? ui.progress(o.bar, 1, o.barTone) : ''}${o.sub ? h`<div class="kpi__sub">${o.sub}</div>` : ''}</div>`;
  }
  function kpiTiles(st, n) {
    return h`<div class="pl-kpis">
      ${tile({ label: 'Taux d’occupation', value: F.pct(st.rate), bar: st.rate || 0, sub: st.slots ? st.occupied + ' demi-journées de salle sur ' + F.num(st.slots) : 'aucune journée ouvrée' })}
      ${tile({ label: 'Conflits', value: n, tone: n ? 'bad' : 'good', sub: n ? 'à lever sur la période' : 'aucun double emploi' })}
      ${tile({ label: 'Salle la plus occupée', value: st.top ? st.top.name : '—', title: st.top ? st.top.name : '', cls: 'pl-kpi--wide pl-kpi--text', sub: st.top ? F.plural(st.perRoom[st.top.id], 'demi-journée') + ' sur ' + st.perRoomMax + ' · ' + siteName(st.top.siteId) + ', ' + st.top.capacity + ' places' : 'aucune séance en salle sur la période' })}
      ${tile({ label: 'Formateurs planifiés', value: st.trainers, sub: F.plural(st.seances, 'séance') })}
      ${tile({ label: 'Heures de formation', value: F.hours(st.hours).replace(/\s*(?:h|小时)$/, ''), unit: 'h', sub: st.done ? 'dont ' + F.hours(st.done) + ' réalisées' : 'à venir' })}
    </div>`;
  }
  function moveEvents(filter) {
    var ev = [];
    TR.all('events').forEach(function (x) {
      if (!(x.seanceId || (x.system === 'Scolarité' && x.text.indexOf('Séance replanifiée') === 0)) || !filter(x)) return;
      ev.push({ at: x.at, system: x.system, text: x.text, detail: x.detail, auto: x.auto, live: true, actor: x.actor, sessionId: x.sessionId });
    });
    return TR.sortBy(ev, function (e) { return e.at; }, true);
  }
  function filCard() {
    var ev = moveEvents(function (x) { return S.inScope(TR.get('sessions', x.sessionId)); });
    ev.forEach(function (e) { if (e.sessionId) e.link = ['session', e.sessionId, e.sessionId]; });
    return ui.card({ title: 'Le fil du planning', sub: ev.length ? F.plural(ev.length, 'déplacement') : null, cls: 'card--thread', body: ev.length ? ui.thread(ev, { max: 5 }) : h`<p class="small muted">Chaque déplacement de séance laisse ici sa trace : qui, quand, avant et après. Rien n’a encore été modifié.</p>` });
  }

  /* ---------- Écran ---------- */
  function navBtn(dir, label, icon) { return h`<button type="button" class="btn pl-bar__step" data-action="planning.nav" data-dir="${dir}" aria-label="${label}" title="${label}">${ui.icon(icon)}</button>`; }

  TR.route('planning', {
    title: 'Planning', space: 'bo',
    nav: { group: 'Scolarité', label: 'Planning', icon: 'planning', order: 30, badge: function () { var T = D.today(), n = issues(T, D.add(T, 14)).length; return n ? { n: n, warn: true } : null; } },
    render: function () {
      var vs = state(), week = vs.view !== 'mois', per = week ? weekOf(vs) : monthOf(vs), upcoming = issues(D.today(), FAR);
      var all = issues(week ? per.from : per.gridFrom, week ? per.to : per.gridTo), found = all.filter(function (c) { return c.date >= per.from && c.date <= per.to; });
      var st = stats(per.list, per.days), focusIds = {};
      if (vs.focus.indexOf('seance|') === 0) focusIds[vs.focus.slice(7)] = 1;
      else found.forEach(function (c) { if (c.key === vs.focus) c.seances.forEach(function (x) { focusIds[x.id] = 1; }); });
      return h`${ui.pageHead({
        eyebrow: 'Scolarité', title: 'Planning',
        sub: 'Salles, formateurs et sessions sur un seul calendrier. Un double emploi est signalé dès qu’il apparaît, avec les solutions libres pour le lever ; chaque déplacement met à jour les agendas et les convocations.',
        actions: week ? ui.btn('Exporter la semaine', 'planning.export', null, { icon: 'calendar' }) : ''
      })}
      <div class="pl-bar">
        ${ui.seg('planning', 'view', [{ id: 'semaine', label: 'Semaine' }, { id: 'mois', label: 'Mois' }], week ? 'semaine' : 'mois')}
        ${week ? ui.seg('planning', 'rows', [{ id: 'salles', label: 'Salles' }, { id: 'formateurs', label: 'Formateurs' }, { id: 'sessions', label: 'Sessions' }], vs.rows) : ''}
        <div class="pl-bar__nav">${navBtn(-1, week ? 'Semaine précédente' : 'Mois précédent', 'back')}${ui.btn('Aujourd’hui', 'planning.today')}${navBtn(1, week ? 'Semaine suivante' : 'Mois suivant', 'arrow')}</div>
        <div class="pl-bar__period">${week ? h`Semaine ${per.no}<small>${F.range(per.days[0], per.days[per.days.length - 1])}</small>` : cap(F.date(per.first, 'mois'))}</div>
        <div class="pl-bar__grow"></div>
        ${upcoming.length ? ui.btn('Conflit suivant', 'planning.nextConflict', null, { icon: 'alert', tone: 'danger' }) : ''}
      </div>
      <div class="pl-layout">
        <div class="pl-main">${week ? weekGrid(vs, per, st, flagMap(found), focusIds) : monthGrid(per, all)}</div>
        <div class="pl-alerts">${issuesCard(found, vs, week, upcoming)}</div>
        <div class="pl-extra stack">${kpiTiles(st, found.length)}${filCard()}</div>
      </div>`;
    },
    /* Amène à l'écran la séance mise en évidence (une seule fois par mise en évidence). */
    mount: function (el) {
      var vs = state();
      if (!vs.focus || vs.seen === vs.focus) return;
      vs.seen = vs.focus;
      var node = el.querySelector('.pl-event--focus');
      if (node && node.scrollIntoView) node.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
  });

  /* ---------- Navigation ---------- */
  TR.on('planning.nav', function (d) {
    var vs = state(), a = anchor(vs);
    vs.day = vs.view === 'mois' ? D.addMonths(D.monthStart(a), +d.dir) : D.add(D.monday(a), 7 * +d.dir);
    vs.focus = '';
  });
  TR.on('planning.today', function () { var vs = state(); vs.day = ''; vs.focus = ''; });
  TR.on('planning.goWeek', function (d) { var vs = state(); vs.day = d.day; vs.view = 'semaine'; vs.focus = ''; });
  /* Montre un conflit dans la disposition où il se lit le mieux : par salle ou par formateur. */
  function focusIssue(c) {
    var vs = state();
    vs.view = 'semaine'; vs.day = c.date; vs.focus = c.key; vs.seen = '';
    vs.rows = c.kind === 'formateur' || c.kind === 'indisponible' ? 'formateurs' : 'salles';
  }
  TR.on('planning.focus', function (d) { var c = findIssue(d.key); if (c) focusIssue(c); });
  TR.on('planning.nextConflict', function () {
    var vs = state(), all = issues(D.today(), FAR), monday = D.monday(anchor(vs)), i = -1, next;
    if (!all.length) return ui.toast('Aucun conflit à venir', { tone: 'good' });
    all.forEach(function (c, k) { if (c.key === vs.focus) i = k; });
    if (i !== -1 && vs.view === 'semaine' && D.monday(all[i].date) === monday) next = all[(i + 1) % all.length];
    else next = all.filter(function (c) { return c.date >= monday; })[0] || all[0];
    if (all.length === 1 && i === 0) ui.toast('C’est le seul conflit à venir', { text: KINDS[next.kind].label + ' : ' + next.label + ', ' + dayShort(next.date) + '.' });
    focusIssue(next);
  });

  /* ---------- Fiche d'une séance et formulaire « Déplacer » ---------- */
  function roomOptions(sc, date, slot, cur) {
    return roomChoices(sc, date, slot).map(function (c) {
      var r = c.room, st = r.virtual ? 'à distance' : r.external ? 'hors les murs' : c.by ? 'occupée par ' + c.by.sessionId : c.small ? 'trop petite pour ' + head(sc) + ' participants' : 'libre';
      return h`<option value="${r.id}" ${r.id === cur ? TR.raw('selected') : ''}>${r.name}${physical(r) ? ' · ' + r.capacity + ' places' : ''} — ${st}</option>`;
    });
  }
  function trainerOptions(sc, date, slot, cur) {
    var list = trainerChoices(sc, date, slot);
    function opt(c) { return h`<option value="${c.trainer.id}" ${c.trainer.id === cur ? TR.raw('selected') : ''}>${c.trainer.name} — ${c.off ? 'indisponible ce jour-là' : c.by ? 'déjà en séance (' + c.by.sessionId + ')' : 'disponible'}</option>`; }
    var own = list.filter(function (c) { return c.own; }), other = list.filter(function (c) { return !c.own; });
    return h`<optgroup label="Intervenants de la session">${own.map(opt)}</optgroup>${other.length ? h`<optgroup label="Autres formateurs">${other.map(opt)}</optgroup>` : ''}`;
  }
  function moveStatus(sc, t) {
    if (!t.date) return ui.callout('Indiquez la date de la séance.', 'warn');
    var v = verdict(sc, t), changed = Object.keys(diff(sc, t)).length;
    if (v.hard.length) return ui.callout(v.hard[0], 'bad');
    if (!changed) return ui.callout('Choisissez une autre date, un autre créneau, une autre salle ou un autre formateur : chaque option indique si elle est libre.');
    if (v.warn.length) return ui.callout(h`${v.warn.map(function (x) { return h`<div>${x}</div>`; })}<div class="small" style="margin-top:4px">Le déplacement reste possible ; le conflit sera signalé sur le planning.</div>`, 'warn');
    return ui.callout('Créneau libre : la salle et le formateur sont disponibles.', 'good', 'check');
  }
  function moveLabel(sc, t) { var v = t.date ? verdict(sc, t) : null; return v && !v.hard.length && v.warn.length && Object.keys(diff(sc, t)).length ? 'Déplacer malgré le conflit' : 'Déplacer la séance'; }
  function dayHint(date) { return date ? cap(F.date(date, 'long')) : 'Date à préciser'; }
  function slotHint(sc, slot) { return slot === sc.slot ? hmShort(sc.start) + ' – ' + hmShort(sc.end) : hmShort(R.slots[slot].start) + ' – ' + hmShort(R.slots[slot].end); }
  function moveForm(sc) {
    var t = snapshot(sc);
    return h`<form class="pl-move stack stack--sm" data-submit="planning.move" data-id="${sc.id}">
      <h3>Déplacer la séance</h3>
      <div class="form-grid">
        ${ui.field('Date', h`<input class="input" type="date" name="date" value="${sc.date}" required data-input="planning.probe">`, h`<span class="pl-move__day">${dayHint(sc.date)}</span>`)}
        ${ui.field('Créneau', h`<select class="select" name="slot" data-input="planning.probe">${SLOTS.map(function (k) { return h`<option value="${k}" ${k === sc.slot ? TR.raw('selected') : ''}>${R.slots[k].label}</option>`; })}</select>`, h`<span class="pl-move__hours">${slotHint(sc, sc.slot)}</span>`)}
        ${ui.field('Salle', h`<select class="select" name="roomId" data-input="planning.probe">${roomOptions(sc, sc.date, sc.slot, sc.roomId)}</select>`, null, 'span-2')}
        ${ui.field('Formateur', h`<select class="select" name="trainerId" data-input="planning.probe">${trainerOptions(sc, sc.date, sc.slot, sc.trainerId)}</select>`, null, 'span-2')}
      </div>
      <div class="pl-move__status">${moveStatus(sc, t)}</div>
      <div class="row" style="justify-content:flex-end">${ui.btn('Annuler', 'modal.close')}${ui.btn(moveLabel(sc, t), null, null, { tone: 'primary', submit: true })}</div>
    </form>`;
  }
  function readMove(form) { var e = form.elements; return { date: e.date.value, slot: e.slot.value, roomId: e.roomId.value, trainerId: e.trainerId.value }; }
  /* La fenêtre vit hors du rendu de l'écran : les listes et le message de disponibilité sont réécrits sur place. */
  function refreshMove(form) {
    var sc = TR.get('seances', form.dataset.id), t = readMove(form);
    if (!sc) return;
    if (t.date) {
      form.elements.roomId.innerHTML = TR.join(roomOptions(sc, t.date, t.slot, t.roomId), '').toString();
      form.elements.trainerId.innerHTML = trainerOptions(sc, t.date, t.slot, t.trainerId).toString();
    }
    form.querySelector('.pl-move__day').textContent = dayHint(t.date);
    form.querySelector('.pl-move__hours').textContent = slotHint(sc, t.slot);
    form.querySelector('.pl-move__status').innerHTML = moveStatus(sc, t).toString();
    form.querySelector('button[type=submit]').textContent = moveLabel(sc, t);
  }
  function openSeance(id) {
    var sc = TR.get('seances', id);
    if (!sc) return;
    var s = sess(sc), room = TR.get('rooms', sc.roomId) || { name: '—' }, tr = TR.get('trainers', sc.trainerId), n = head(sc), mine = touching(sc);
    var att = S.attendanceOf(sc.id), signed = Object.keys(att).filter(function (k) { return att[k].signedAt; }).length;
    var ev = moveEvents(function (x) { return x.seanceId === sc.id; });
    if (sc.closed) ev.push({ at: sc.date + 'T' + sc.end, system: 'Scolarité', text: 'Feuille d’émargement clôturée', detail: signed + ' signatures pour ' + F.plural(n, 'participant attendu', 'participants attendus') });
    ev = TR.sortBy(ev, function (e) { return e.at; }, true);
    ui.modal({
      title: shortTitle(sc) + ' · ' + dayShort(sc.date) + ', ' + slotName(sc.slot), size: 'lg',
      body: h`<div class="stack">
        ${mine.map(function (c) { return h`<div class="callout callout--bad">${ui.icon('alert')}<div class="grow"><strong>${KINDS[c.kind].label}.</strong> ${issueText(c)}</div>${sc.closed ? '' : ui.btn('Résoudre', 'planning.resolve', { key: c.key }, { sm: true })}</div>`; })}
        <div class="pl-seance">
          <div class="stack">
            ${ui.dl([
              ['Session', ui.link('session', s.id, s.id + ' — ' + s.label)],
              ['Séance', sc.title],
              ['Date', cap(F.date(sc.date, 'long'))],
              ['Horaires', hoursOf(sc) + ' (' + F.hours(sc.hours) + ')'],
              ['Salle', room.name + (physical(room) ? ' · ' + siteName(room.siteId) + ' · ' + room.capacity + ' places' : '')],
              ['Formateur', tr ? (TR.routes.formateur ? ui.link('formateur', tr.id, tr.name) : tr.name) : '—'],
              ['Modalité', sc.mode === 'distanciel' ? 'À distance' : 'Présentiel'],
              ['Effectif', physical(room) ? ui.meter(n, room.capacity, n + ' / ' + room.capacity, n > room.capacity ? 'bad' : n >= room.capacity * 0.85 ? 'good' : null) : F.plural(n, 'participant attendu', 'participants attendus')],
              ['Émargement', sc.closed ? h`${ui.pill('Feuille clôturée', 'neutral')} <span class="small muted">${signed} / ${n} signatures</span>` : sc.date <= D.today() ? h`${ui.pill('Feuille ouverte', 'info')} <span class="small muted">${signed} / ${n} signatures</span>` : ui.pill('Feuille à venir', 'neutral')]
            ])}
            <div class="row row--wrap row--sm">${ui.linkBtn('Ouvrir la session', 'session', s.id, { icon: 'sessions', sm: true })}${ui.linkBtn('Feuille d’émargement', 'emargement', sc.id, { icon: 'presences', sm: true })}</div>
          </div>
          ${sc.closed ? h`<div class="pl-move">${ui.callout(h`<strong>Séance réalisée.</strong> La feuille d’émargement est clôturée : la date, la salle et le formateur ne peuvent plus être modifiés.`, null, 'lock')}</div>` : moveForm(sc)}
        </div>
        ${ev.length ? h`<div class="pl-fil"><h3>Le fil de la séance</h3>${ui.thread(ev, { max: 6 })}</div>` : h`<p class="small muted">Le fil de la séance : aucun déplacement depuis sa planification.</p>`}
      </div>`
    });
  }
  TR.on('planning.open', function (d) { openSeance(d.id); });
  TR.onInput('planning.probe', function (value, d, el) { if (el.form) refreshMove(el.form); });
  TR.onSubmit('planning.move', function (v, d, form) {
    var sc = TR.get('seances', d.id);
    if (!sc) return ui.closeModal();
    if (!v.date) return ui.toast('Indiquez la date de la séance', { tone: 'bad' });
    var t = { date: v.date, slot: v.slot, roomId: v.roomId, trainerId: v.trainerId }, patch = diff(sc, t), res = verdict(sc, t);
    if (res.hard.length) { refreshMove(form); return ui.toast('Déplacement impossible', { tone: 'bad', text: res.hard[0] }); }
    if (!Object.keys(patch).length) return ui.toast('Aucun changement à enregistrer', { text: 'Modifiez la date, le créneau, la salle ou le formateur.' });
    ui.closeModal();
    report(sc, patch);
  });

  /* ---------- Glisser-déposer : un déplacement sûr, refusé dès qu'il créerait un conflit ---------- */
  TR.on('planning.drop', function (d) {
    var sc = d.dragType === 'seance' ? TR.get('seances', d.dragId) : null, vs = state(), patch = {}, res;
    if (!sc) return;
    if (vs.rows === 'sessions' && d.row !== sc.sessionId) return ui.toast('Déplacement impossible', { tone: 'bad', text: 'Une séance ne change pas de session : déposez-la sur la ligne ' + sc.sessionId + '.' });
    if (d.date !== sc.date) patch.date = d.date;
    if (d.slot !== sc.slot) patch.slot = d.slot;
    if (vs.rows === 'salles' && d.row !== sc.roomId) patch.roomId = d.row;
    if (vs.rows === 'formateurs' && d.row !== sc.trainerId) patch.trainerId = d.row;
    if (!Object.keys(patch).length) return;
    res = verdict(sc, target(sc, patch));
    if (res.hard.length || res.warn.length) return ui.toast('Déplacement impossible', { tone: 'bad', text: res.hard[0] || res.warn[0] });
    report(sc, patch);
  });
  // Les séances s'ouvrent aussi au clavier (Entrée ou Espace) : le formulaire « Déplacer » est l'équivalent du glisser-déposer.
  document.addEventListener('keydown', function (ev) {
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList && ev.target.classList.contains('pl-event')) { ev.preventDefault(); ev.target.click(); }
  });

  /* ---------- Résoudre un conflit : les solutions libres, la plus simple en premier ---------- */
  function resolveModal(key) {
    var c = findIssue(key);
    if (!c) { ui.closeModal(); return ui.toast('Ce conflit est déjà levé', { tone: 'good' }); }
    var byRoom = c.kind === 'salle' || c.kind === 'capacite';
    var blocks = c.seances.filter(function (x) { return !x.closed; }).map(function (sc) {
      var all = byRoom ? roomChoices(sc, sc.date, sc.slot).filter(function (o) { return physical(o.room) && o.room.id !== sc.roomId; }) : trainerChoices(sc, sc.date, sc.slot).filter(function (o) { return o.trainer.id !== sc.trainerId; });
      var opts = all.filter(function (o) { return o.free; });
      if (byRoom) opts = TR.sortBy(opts, function (o) { return o.room.capacity; });
      else opts = opts.filter(function (o) { return o.own; }).concat(opts.filter(function (o) { return !o.own; })).slice(0, 5);
      return { sc: sc, opts: opts, out: all.filter(function (o) { return !o.free; }), guest: sess(sc).trainerIds.indexOf(sc.trainerId) === -1 };
    });
    // En tête : la séance la plus simple à déplacer (le plus petit groupe, ou celle dont le formateur n'est pas un intervenant de la session).
    blocks = TR.sortBy(blocks, function (b) { return (b.opts.length ? '0' : '1') + (byRoom ? String(1000 + head(b.sc)) : b.guest ? '0' : '1'); });
    var best = blocks[0] && blocks[0].opts.length ? blocks[0] : null;
    ui.modal({
      title: 'Résoudre : ' + KINDS[c.kind].label.toLowerCase(), size: 'lg',
      body: h`<div class="stack">
        ${ui.callout(issueText(c), 'bad')}
        ${blocks.length ? '' : ui.callout('Les séances concernées sont clôturées : il n’y a plus rien à déplacer.', null, 'lock')}
        ${blocks.map(function (b) {
          var sc = b.sc, s = sess(sc), p = progOf(sc);
          return h`<section class="pl-res">
            <div class="pl-res__head"><div class="grow"><div class="strong">${shortTitle(sc)} <span class="mono muted">${sc.sessionId}</span></div><div class="small muted">${F.plural(head(sc), 'participant')} · ${byRoom ? 'actuellement en ' + S.roomLabel(sc.roomId) : 'actuellement avec ' + S.name('trainers', sc.trainerId)}</div></div>${ui.btn('Changer de date ou de créneau', 'planning.open', { id: sc.id }, { sm: true, tone: 'ghost' })}</div>
            ${b.opts.length ? h`<div class="list">${b.opts.map(function (o, i) {
              var reco = b === best && i === 0;
              return byRoom
                ? h`<div class="list__item pl-opt"><div class="list__main"><div class="list__title">${o.room.name}${reco ? h` ${ui.pill('Solution conseillée', 'thread', true)}` : ''}</div><div class="list__sub">${o.room.capacity} places pour ${F.plural(head(sc), 'participant')}${o.room.equip.length ? ' · ' + o.room.equip.join(', ') : ''}</div></div>${ui.btn('Choisir', 'planning.apply', { id: sc.id, room: o.room.id }, { sm: true, tone: reco ? 'primary' : null })}</div>`
                : h`<div class="list__item pl-opt">${ui.avatar(o.trainer.name, 'sm')}<div class="list__main"><div class="list__title">${o.trainer.name}${reco ? h` ${ui.pill('Solution conseillée', 'thread', true)}` : ''}</div><div class="list__sub">${o.own ? 'Intervenant de la session' : 'Expertise : ' + o.trainer.expertise.filter(function (e) { return p.domains.indexOf(e) !== -1; }).join(', ').toLowerCase()} · ${o.trainer.status.toLowerCase()} · libre sur ce créneau</div></div>${ui.btn('Choisir', 'planning.apply', { id: sc.id, trainer: o.trainer.id }, { sm: true, tone: reco ? 'primary' : null })}</div>`;
            })}</div>` : h`<div class="callout callout--warn">${ui.icon('alert')}<div class="grow">${byRoom ? 'Aucune autre salle de ' + head(sc) + ' places ou plus n’est libre à ' + siteName(s.siteId) + ' sur ce créneau.' : 'Aucun autre formateur qualifié n’est disponible sur ce créneau.'}</div>${byRoom ? ui.btn('Passer en classe virtuelle', 'planning.apply', { id: sc.id, room: 'VISIO' }, { sm: true }) : ''}</div>`}
            ${b.out.length ? h`<p class="small muted pl-res__out">${byRoom ? 'Salles écartées' : 'Formateurs écartés'} : ${b.out.map(function (o) { return byRoom ? o.room.name + (o.by ? ' (occupée par ' + o.by.sessionId + ')' : ' (' + o.room.capacity + ' places)') : o.trainer.name + (o.off ? ' (indisponible)' : ' (déjà en séance, ' + o.by.sessionId + ')'); }).join(', ')}.</p>` : ''}
          </section>`;
        })}
      </div>`,
      foot: ui.btn('Fermer', 'modal.close')
    });
  }
  TR.on('planning.resolve', function (d) { resolveModal(d.key); });
  TR.on('planning.apply', function (d) {
    var sc = TR.get('seances', d.id), patch = d.room ? { roomId: d.room } : { trainerId: d.trainer }, res;
    if (!sc) return ui.closeModal();
    res = verdict(sc, target(sc, patch));
    if (res.hard.length || res.warn.length) return ui.toast('Cette solution n’est plus disponible', { tone: 'bad', text: res.hard[0] || res.warn[0] });
    ui.closeModal();
    report(sc, patch);
  });

  /* ---------- Export de la semaine : texte et calendrier, à copier ---------- */
  function weekText(w, found) {
    var flags = flagMap(found), site = S.siteId() === 'all' ? 'Tous les sites' : siteName(S.siteId());
    var out = ['Planning de la semaine ' + w.no + ' — ' + F.range(w.days[0], w.days[w.days.length - 1]), TR.db.settings.tenantName + ' · ' + site + ' · ' + F.plural(w.list.length, 'séance') + ' · ' + F.hours(TR.sum(w.list, function (x) { return x.hours; })) + ' de formation'];
    w.days.forEach(function (d) {
      var l = TR.sortBy(w.list.filter(function (x) { return x.date === d; }), function (x) { return x.start + x.sessionId; });
      out.push('', F.date(d, 'long').toUpperCase() + (l.length ? '' : ' — ' + (R.isOff(d) ? 'fermé' : 'aucune séance')));
      l.forEach(function (x) {
        var room = TR.get('rooms', x.roomId) || { name: '—' };
        out.push('  ' + hoursOf(x) + ' · ' + room.name + (physical(room) ? ' (' + siteName(room.siteId) + ')' : '') + ' · ' + shortTitle(x) + ' (' + x.sessionId + ') · ' + S.name('trainers', x.trainerId) + ' · ' + F.plural(head(x), 'participant') + (flags[x.id] ? ' · CONFLIT : ' + TR.uniq(flags[x.id]).map(function (k) { return KINDS[k].short.toLowerCase(); }).join(', ') : ''));
      });
    });
    return out.join('\n');
  }
  function icsEsc(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
  function icsFold(line) { var out = []; while (line.length > 72) { out.push(line.slice(0, 72)); line = ' ' + line.slice(72); } out.push(line); return out.join('\r\n'); }
  function weekIcs(w) {
    var stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//' + TR.db.settings.productName + '//Planning//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + icsEsc('Planning — semaine ' + w.no)];
    TR.sortBy(w.list, function (x) { return x.date + x.start + x.id; }).forEach(function (x) {
      var s = sess(x), p = progOf(x), room = TR.get('rooms', x.roomId) || { name: '' }, tz = s.siteId === 'ABJ' ? 'Africa/Abidjan' : 'Europe/Paris', day = x.date.replace(/-/g, '');
      lines.push('BEGIN:VEVENT', 'UID:' + x.id + '@planning.trame.example', 'DTSTAMP:' + stamp,
        'DTSTART;TZID=' + tz + ':' + day + 'T' + x.start.replace(':', '') + '00', 'DTEND;TZID=' + tz + ':' + day + 'T' + x.end.replace(':', '') + '00',
        'SUMMARY:' + icsEsc((p ? p.title : x.sessionId) + ' — ' + x.title), 'LOCATION:' + icsEsc(room.name + (physical(room) ? ', ' + TR.get('sites', room.siteId).city : '')),
        'DESCRIPTION:' + icsEsc('Session ' + x.sessionId + '\nFormateur : ' + S.name('trainers', x.trainerId) + '\n' + F.plural(head(x), 'participant attendu', 'participants attendus')), 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(icsFold).join('\r\n');
  }
  TR.on('planning.export', function () {
    var w = weekOf(state()), found = issues(w.from, w.to);
    ui.modal({
      title: 'Exporter la semaine ' + w.no, size: 'lg',
      body: h`<div class="stack">
        <p class="muted">${F.plural(w.list.length, 'séance')} du ${F.range(w.days[0], w.days[w.days.length - 1])}, sur le périmètre affiché. Copiez le texte dans un message, ou le calendrier dans un fichier à importer dans un agenda.</p>
        <section><div class="row row--between"><h3>Texte</h3>${ui.btn('Copier le texte', 'planning.copy', { kind: 'texte' }, { sm: true, icon: 'copy' })}</div><pre class="pl-export" id="pl-export-texte" tabindex="0">${weekText(w, found)}</pre></section>
        <section><div class="row row--between"><h3>Calendrier</h3>${ui.btn('Copier le calendrier', 'planning.copy', { kind: 'ics' }, { sm: true, icon: 'copy' })}</div><p class="small muted">Format iCalendar (.ics), lisible par Outlook et les agendas en ligne.</p><pre class="pl-export" id="pl-export-ics" tabindex="0" data-i18n-skip>${weekIcs(w)}</pre></section>
      </div>`,
      foot: ui.btn('Fermer', 'modal.close')
    });
  });
  TR.on('planning.copy', function (d) {
    var w = weekOf(state());
    if (d.kind === 'ics') ui.copy(weekIcs(w), 'Calendrier de la semaine ' + w.no + ' copié');
    else ui.copy(weekText(w, issues(w.from, w.to)), 'Planning de la semaine ' + w.no + ' copié');
  });
})();

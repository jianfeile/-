/* Trame — magasin de données en mémoire, persistance locale et accès par identifiant.

   TR.db           l'état complet (tables = tableaux d'objets avec un champ id)
   TR.get(t, id)   un enregistrement, ou undefined
   TR.all(t)       le tableau (ne pas le modifier en place : passer par insert / update / remove)
   TR.where(t, f)  filtre
   TR.insert(t, o) ajoute (attribue un id si absent) et renvoie l'objet
   TR.update(t, id, patch) fusionne et renvoie l'objet
   TR.remove(t, id)
   Toute écriture déclenche une sauvegarde locale différée et un nouveau rendu de l'écran courant. */
(function () {
  'use strict';
  var TR = window.TR;
  var KEY = 'trame-demo-v1';
  var SCHEMA = 4;
  var idx = {}; // table -> { id -> objet }, reconstruit à la demande

  TR.db = null;

  function invalidate(table) { delete idx[table]; }
  function mapOf(table) {
    var m = idx[table];
    if (!m) {
      m = idx[table] = {};
      var rows = TR.db[table] || [];
      for (var i = 0; i < rows.length; i++) m[rows[i].id] = rows[i];
    }
    return m;
  }

  TR.get = function (table, id) { return id == null ? undefined : mapOf(table)[id]; };
  TR.all = function (table) { return TR.db[table] || []; };
  TR.where = function (table, fn) { return (TR.db[table] || []).filter(fn); };
  TR.find = function (table, fn) { var r = TR.db[table] || []; for (var i = 0; i < r.length; i++) if (fn(r[i])) return r[i]; };
  TR.count = function (table, fn) { var r = TR.db[table] || [], n = 0; for (var i = 0; i < r.length; i++) if (!fn || fn(r[i])) n++; return n; };

  /* Compteurs de numérotation : TR.nextId('FAC-2027-', 4) -> 'FAC-2027-0001' */
  TR.nextId = function (prefix, width) {
    var seq = TR.db.meta.seq;
    seq[prefix] = (seq[prefix] || 0) + 1;
    var n = String(seq[prefix]);
    while (n.length < (width || 4)) n = '0' + n;
    return prefix + n;
  };

  TR.insert = function (table, obj) {
    if (!TR.db[table]) TR.db[table] = [];
    if (obj.id == null) obj.id = TR.nextId(table.slice(0, 3).toUpperCase() + '-', 5);
    TR.db[table].push(obj);
    if (idx[table]) idx[table][obj.id] = obj;
    TR.touch();
    return obj;
  };
  TR.update = function (table, id, patch) {
    var o = TR.get(table, id);
    if (!o) return undefined;
    for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) o[k] = patch[k];
    TR.touch();
    return o;
  };
  TR.remove = function (table, id) {
    var rows = TR.db[table] || [];
    for (var i = 0; i < rows.length; i++) if (rows[i].id === id) { rows.splice(i, 1); break; }
    invalidate(table);
    TR.touch();
  };

  /* ---------- Persistance ---------- */
  var saving = TR.debounce(function () {
    try { localStorage.setItem(KEY, JSON.stringify(TR.db)); TR.store.persisted = true; }
    catch (e) { TR.store.persisted = false; }
  }, 350);

  var dirty = false;
  TR.touch = function () {
    saving();
    if (dirty) return;
    dirty = true;
    (window.requestAnimationFrame || setTimeout)(function () {
      dirty = false;
      if (TR.app && TR.app.render) TR.app.render();
    });
  };

  TR.store = {
    key: KEY,
    schema: SCHEMA,
    persisted: false,
    load: function () {
      try {
        var s = localStorage.getItem(KEY);
        if (!s) return false;
        var d = JSON.parse(s);
        if (!d || !d.meta || d.meta.schema !== SCHEMA) return false;
        // Les données de démo sont datées par rapport au jour de leur création : au-delà de 3 jours, on les régénère.
        if (Math.abs(TR.d.diff(TR.d.today(), d.meta.seededOn)) > 3) return false;
        TR.db = d; idx = {};
        return true;
      } catch (e) { return false; }
    },
    init: function () {
      if (!TR.store.load()) { TR.db = TR.seed.build(SCHEMA); idx = {}; saving(); }
    },
    reset: function () {
      var keep = TR.db && TR.db.settings ? { tenantName: TR.db.settings.tenantName, tenantShort: TR.db.settings.tenantShort, accent: TR.db.settings.accent } : null;
      TR.db = TR.seed.build(SCHEMA); idx = {};
      if (keep) for (var k in keep) TR.db.settings[k] = keep[k];
      TR.touch();
    },
    /* Une autre fenêtre de la même démo a écrit : on recharge (permet de montrer le portail apprenant
       dans une seconde fenêtre et de voir le back-office se mettre à jour). */
    listen: function () {
      window.addEventListener('storage', function (e) {
        if (e.key !== KEY || !e.newValue) return;
        try {
          var d = JSON.parse(e.newValue);
          if (d && d.meta && d.meta.schema === SCHEMA) {
            var ctx = TR.db.ctx; // chaque fenêtre garde son propre espace / rôle
            TR.db = d; TR.db.ctx = ctx; idx = {};
            if (TR.app && TR.app.render) TR.app.render();
          }
        } catch (err) { /* état illisible : on garde le nôtre */ }
      });
    }
  };
})();

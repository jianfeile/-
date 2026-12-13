const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..', 'js', 'core') + path.sep;
const store = {};
const win = { localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } },
  addEventListener() {}, requestAnimationFrame: f => setTimeout(f, 0), location: { hash: '' }, document: { addEventListener() {} }, navigator: {}, self: null, top: null };
win.window = win; win.self = win; win.top = win;
const ctx = vm.createContext(Object.assign(win, { console, setTimeout, clearTimeout, Intl, Date, Math, JSON }));
for (const f of ['util.js', 'store.js', 'rules.js', 'seed.js']) vm.runInContext(fs.readFileSync(root + f, 'utf8'), ctx, { filename: f });
const TR = ctx.TR, D = TR.d, R = TR.rules;
const t0 = Date.now();
const db = TR.seed.build(4);
console.log('build ms', Date.now() - t0, 'today', D.today());
const counts = {}; for (const k of Object.keys(db)) if (Array.isArray(db[k])) counts[k] = db[k].length; console.log(counts);
console.log('json kB', Math.round(JSON.stringify(db).length / 1024));
const idx = t => new Set(db[t].map(x => x.id));
const errs = [];
const chk = (cond, msg) => { if (!cond) errs.push(msg); };
const I = { people: idx('people'), companies: idx('companies'), sessions: idx('sessions'), programmes: idx('programmes'), trainers: idx('trainers'), rooms: idx('rooms'), enrolments: idx('enrolments'), staff: idx('staff'), seances: idx('seances'), opportunities: idx('opportunities'), sites: idx('sites') };
for (const t of Object.keys(counts)) { const s = new Set(); for (const x of db[t]) { if (x.id == null) continue; chk(!s.has(x.id), 'dup id ' + t + ' ' + x.id); s.add(x.id); } }
for (const s of db.sessions) { chk(I.programmes.has(s.programmeId), 'ses prog'); chk(I.staff.has(s.managerId), 'ses mgr'); s.trainerIds.forEach(t => chk(I.trainers.has(t), 'ses trainer')); chk(s.start <= s.end, 'ses dates ' + s.id); chk(s.daysTotal > 0, 'ses no days ' + s.id + ' ' + s.programmeId); }
for (const s of db.seances) { chk(I.sessions.has(s.sessionId), 'sea ses'); chk(I.trainers.has(s.trainerId), 'sea trainer ' + s.trainerId); chk(I.rooms.has(s.roomId), 'sea room ' + s.roomId); chk(!D.isWeekend(s.date), 'weekend ' + s.id + ' ' + s.date); }
for (const e of db.enrolments) { chk(I.people.has(e.personId), 'enr person'); chk(I.sessions.has(e.sessionId), 'enr ses'); chk(!e.companyId || I.companies.has(e.companyId), 'enr comp'); const f = e.funding.reduce((a, b) => a + b.amount, 0); chk(Math.abs(f - e.price) < 0.01, 'funding sum ' + e.id + ' ' + f + ' vs ' + e.price); chk(!e.opportunityId || I.opportunities.has(e.opportunityId), 'enr opp'); }
for (const a of db.attendance) { chk(I.seances.has(a.seanceId), 'att sea'); chk(I.enrolments.has(a.enrolmentId), 'att enr'); }
for (const i of db.invoices) { const s = i.lines.reduce((a, b) => a + b.amount, 0); chk(Math.abs(s - i.subtotal) < 0.02, 'inv sum ' + i.id); chk(i.paid <= i.total + 0.01, 'inv overpaid'); chk(I.sessions.has(i.sessionId), 'inv ses'); i.lines.forEach(l => chk(I.enrolments.has(l.enrolmentId), 'inv line enr')); chk(i.issueDate && i.dueDate, 'inv dates ' + i.id); chk(Number.isFinite(i.total), 'inv NaN ' + i.id); }
for (const o of db.opportunities) { chk(I.people.has(o.personId), 'opp person ' + o.personId); chk(I.staff.has(o.ownerId), 'opp owner'); chk(I.sessions.has(o.sessionId), 'opp ses'); chk(Number.isFinite(o.amount), 'opp NaN'); }
for (const d of db.documents) { chk(I.enrolments.has(d.enrolmentId), 'doc enr'); chk(!!R.docTypes[d.type], 'doc type ' + d.type); chk(!d.title.includes('undefined'), 'doc title ' + d.title); }
for (const c of db.certificates) chk(I.enrolments.has(c.enrolmentId), 'cert enr');
for (const t of db.tasks) chk(I.staff.has(t.ownerId), 'task owner');
chk(I.people.has(db.ctx.apprenantId), 'ctx apprenant'); chk(I.trainers.has(db.ctx.formateurId), 'ctx formateur'); chk(I.companies.has(db.ctx.entrepriseId), 'ctx entreprise');
// status validity
const ok = (list, v) => list.some(x => (x.id || x) === v);
for (const e of db.enrolments) chk(ok(R.enrolStatuses, e.status), 'enr status ' + e.status);
for (const s of db.sessions) chk(ok(R.sessionStatuses, s.status), 'ses status ' + s.status);
for (const i of db.invoices) chk(ok(R.invoiceStatuses, i.status), 'inv status ' + i.status);
for (const o of db.opportunities) chk(ok(R.oppStages, o.stage), 'opp stage ' + o.stage);
for (const d of db.documents) chk(ok(R.docStatuses, d.status), 'doc status ' + d.status);
for (const a of db.attendance) chk(ok(R.attendanceStatuses, a.status), 'att status ' + a.status);
for (const e of db.enrolments) e.funding.forEach(f => chk(ok(R.fundingTypes, f.type) || !!R.fundingTypes[f.type], 'fund type ' + f.type));
const uniqErr = {}; errs.forEach(e => { const k = e.split(' ').slice(0, 2).join(' '); uniqErr[k] = (uniqErr[k] || 0) + 1; });
console.log('ERRORS', errs.length, uniqErr, errs.slice(0, 12));
// distributions
const dist = (arr, f) => arr.reduce((m, x) => { const k = f(x); m[k] = (m[k] || 0) + 1; return m; }, {});
console.log('sessions', dist(db.sessions, s => s.status));
console.log('enrol', dist(db.enrolments, e => e.status));
console.log('inv', dist(db.invoices, i => R.invoiceState(i, D.today())));
console.log('opp', dist(db.opportunities, o => o.stage));
console.log('docs', dist(db.documents, d => d.type + ':' + d.status));
console.log('att', dist(db.attendance, a => a.status));
// conflicts
const T = D.today();
const fut = db.seances.filter(s => s.date >= T && s.date <= D.add(T, 21));
const rc = {}, tc = {};
fut.forEach(s => { if (s.roomId !== 'VISIO' && s.roomId !== 'EXT') (rc[s.date + s.slot + s.roomId] = rc[s.date + s.slot + s.roomId] || new Set()).add(s.sessionId); (tc[s.date + s.slot + s.trainerId] = tc[s.date + s.slot + s.trainerId] || new Set()).add(s.sessionId); });
console.log('room conflicts', Object.entries(rc).filter(([k, v]) => v.size > 1).map(([k, v]) => k + ' ' + [...v]));
console.log('trainer conflicts', Object.entries(tc).filter(([k, v]) => v.size > 1).map(([k, v]) => k + ' ' + [...v]));
console.log('seances today', db.seances.filter(s => s.date === T).length, 'this week', db.seances.filter(s => s.date >= D.monday(T) && s.date <= D.add(D.monday(T), 6)).length);
console.log('sessions detail'); db.sessions.forEach(s => console.log(' ', s.id, s.programmeId, s.siteId, s.start, s.end, s.status, 'days', s.daysDone + '/' + s.daysTotal, 'seats', db.enrolments.filter(e => e.sessionId === s.id && R.seatStatuses.includes(e.status)).length + '/' + s.capacity, s.currency, s.price));
const eur = db.invoices.filter(i => i.currency === 'EUR'), xof = db.invoices.filter(i => i.currency === 'XOF');
const sum = (a, f) => a.reduce((x, y) => x + f(y), 0);
console.log('EUR invoiced', Math.round(sum(eur.filter(i => i.status !== 'prevue'), i => i.total)), 'paid', Math.round(sum(eur, i => i.paid)), 'planned', Math.round(sum(eur.filter(i => i.status === 'prevue'), i => i.total)));
console.log('XOF invoiced', Math.round(sum(xof.filter(i => i.status !== 'prevue'), i => i.total)), 'paid', Math.round(sum(xof, i => i.paid)));
console.log('evals', db.evalForms.length, db.evalResponses.length, 'avg', (sum(db.evalResponses, r => r.avg) / db.evalResponses.length).toFixed(2));
console.log('sample person', JSON.stringify(db.people[60]));
console.log('sample invoice', JSON.stringify(db.invoices.find(i => i.lines.length > 1)).slice(0, 700));
console.log('ctx', JSON.stringify(db.ctx));
// determinism
const db2 = TR.seed.build(4); console.log('deterministic', JSON.stringify(db2) === JSON.stringify(db));

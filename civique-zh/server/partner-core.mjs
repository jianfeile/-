// A referrer's own page: POST /api/partner { view } → how many people came through their link, how far they got,
// how many paid, and what is owed to them. No name, number, email or place of any person is given out.
import { ensure, parisDay } from './store.mjs';
import { paidSales } from './sales-core.mjs';

const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' },
});
const DAY = 86400000;

export async function partner(request, env, fetchImpl = fetch) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const d = await ensure(env);
  if (!d) return json({ error: 'not_configured' }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const view = body && typeof body.view === 'string' ? body.view : '';
  if (!/^[0-9a-f]{24}$/.test(view)) return json({ error: 'not_found' }, 404);
  const ref = await d.prepare('SELECT code, name, pct FROM refs WHERE view = ?1').bind(view).first();
  if (!ref) return json({ error: 'not_found' }, 404);
  const rows = (await d.prepare('SELECT id, created, last_seen, unlocked, level, sum FROM users WHERE ref = ?1 ORDER BY created DESC').bind(ref.code).all()).results || [];
  const now = Date.now(), paid = (u) => u.id.startsWith('b:') || !!u.unlocked;
  const people = rows.map((u) => { let s = {}; try { s = JSON.parse(u.sum || '{}') || {}; } catch { s = {}; } return { u, s }; });
  const days = {};
  for (let i = 29; i >= 0; i--) days[parisDay(now - i * DAY)] = { day: parisDay(now - i * DAY), people: 0, orders: 0 };
  people.forEach(({ u }) => { const k = parisDay(u.created); if (days[k]) days[k].people++; });
  let orders = 0, revenue = 0, salesOk = true;
  if (env.STRIPE_KEY && env.PAYMENT_LINK) {
    const r = await paidSales(env, fetchImpl).catch(() => null);
    if (!r) salesOk = false;
    else r.sales.filter((s) => s.ref === ref.code).forEach((s) => { orders++; revenue += s.amount; const k = parisDay(s.t * 1000); if (days[k]) days[k].orders++; });
  } else salesOk = false;
  return json({
    ok: true,
    name: ref.name, code: ref.code, pct: ref.pct, link: 'https://kaocivique.com/?r=' + ref.code,
    totals: {
      people: people.length,
      tried: people.filter(({ s }) => (s.seen || 0) > 0).length,
      active7: people.filter(({ u }) => u.last_seen > now - 7 * DAY).length,
      signedIn: people.filter(({ u }) => !u.id.startsWith('v:')).length,
      paid: people.filter(({ u }) => paid(u)).length,
      orders, revenue, commission: Math.round(revenue * (ref.pct || 0) / 100), salesOk,
    },
    days: Object.values(days),
    // the last twenty, without anything that says who they are
    recent: people.slice(0, 20).map(({ u, s }) => ({ t: u.created, level: u.level || '', seen: s.seen || 0, paid: paid(u) })),
  });
}

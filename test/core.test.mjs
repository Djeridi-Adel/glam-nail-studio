import test from 'node:test';
import assert from 'node:assert/strict';
import { api, slotsFor, toUtc, ics, parisNow, isDate } from '../src/core.js';
import { memoryStore } from '../src/store-memory.js';
const now = Date.parse('2026-12-27T13:00:00Z'); // dimanche
const S = [{ id: 1, name: 'Pose', category: 'Mains', minutes: 120, price_cents: 4000, active: 1 }, { id: 2, name: 'Pieds', category: 'Pieds', minutes: 40, price_cents: 3000, active: 1 }, { id: 3, name: 'Masquée', category: 'x', minutes: 40, price_cents: 1, active: 0 }];
const H = [1, 2, 3, 4, 5, 6, 7].map(weekday => ({ weekday, start_min: 600, end_min: 1080 }));
const mk = (o = {}) => { let i = 0; const mails = []; const ctx = { store: memoryStore({ services: S, hours: H }), now, pro: false, id: () => String(++i).padStart(32, 'a'), send: async (k, b) => { mails.push([k, b.email]); return 'sent'; }, ...o }; return { ctx, mails, call: (m, p, b, q = {}, x = {}) => api(m, p, q, b, { ...ctx, ...x }) }; };
const B = { services: [1], date: '2026-12-29', start: 600, name: 'Léa Test', email: 'lea@exemple.fr', phone: '06 00 00 00 00' };

test('fenêtre J+2 à J+30', async () => {
  const { call } = mk(), r = await call('GET', '/availability', null, { services: '1' });
  assert.equal(r.body.days[0].date, '2026-12-29'); assert.equal(r.body.days.at(-1).date, '2027-01-26');
  for (const [d, s] of [['2026-12-27', 400], ['2026-12-28', 400], ['2026-12-29', 200], ['2027-01-26', 200], ['2027-01-27', 400]]) assert.equal((await call('POST', '/bookings', { ...B, date: d, email: d + '@a.fr' })).status, s, d);
});
test('minuit à Paris, pas à Londres', () => assert.equal(parisNow(Date.parse('2026-12-27T23:30:00Z')).date, '2026-12-28'));
test('dernier créneau avant la fermeture, durée cumulée', async () => {
  const { call } = mk(), r = await call('GET', '/availability', null, { services: '1,2' });
  assert.equal(r.body.minutes, 160); assert.equal(r.body.price_cents, 7000); assert.equal(r.body.days[0].slots.at(-1), 900);
});
test('pas de double réservation', async () => {
  const { call } = mk(), rs = await Promise.all([call('POST', '/bookings', B), call('POST', '/bookings', { ...B, email: 'b@b.fr' })]);
  assert.deepEqual(rs.map(r => r.status).sort(), [200, 409]);
  assert.equal((await call('POST', '/bookings', { ...B, start: 660 })).status, 409);
  assert.equal((await call('POST', '/bookings', { ...B, start: 720 })).status, 200);
});
test('entrées refusées', async () => {
  const { call } = mk();
  for (const x of [{ email: 'x' }, { email: 'a@b.fr,c@d.fr' }, { phone: '12' }, { name: '' }, { services: [] }, { services: [3] }, { services: [1, 1] }, { services: 'x' }, { date: '2026-13-01' }, { date: null }, { website: 'spam' }]) assert.equal((await call('POST', '/bookings', { ...B, ...x })).status, 400, JSON.stringify(x));
  for (const start of [615, 1020, '600', null]) assert.equal((await call('POST', '/bookings', { ...B, start })).status, 409);
  assert.equal(isDate('2026-02-30'), false);
});
test('emails et annulation par la cliente', async () => {
  const { call, mails, ctx } = mk(); await call('POST', '/bookings', B);
  const t = '1'.padStart(32, 'a');
  assert.equal((await call('POST', `/booking/${t}/cancel`)).body.status, 'cancelled'); await call('POST', `/booking/${t}/cancel`);
  assert.deepEqual(mails.map(m => m[0]), ['confirmed', 'pro_new', 'cancelled', 'pro_cancelled']);
  assert.equal((await call('POST', '/bookings', B)).status, 200);
  assert.equal((await call('POST', `/booking/${'2'.padStart(32, 'a')}/cancel`, null, {}, { now: now + 9 * 864e5 })).status, 400);
});
test('trois rendez-vous à venir au plus par email', async () => {
  const { call } = mk(), st = [];
  for (const date of ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-02']) st.push((await call('POST', '/bookings', { ...B, date })).status);
  assert.deepEqual(st, [200, 200, 200, 429]);
});
test('espace pro fermé sans connexion', async () => {
  const { call } = mk();
  for (const [m, p] of [['GET', '/pro/week'], ['POST', '/pro/bookings'], ['POST', '/pro/blocks'], ['PUT', '/pro/services'], ['PUT', '/pro/hours'], ['DELETE', '/pro/blocks/1']]) assert.equal((await call(m, p, {})).status, 401);
});
test('blocage, ajout pro le lendemain, horaires', async () => {
  const { call } = mk({ pro: true });
  assert.equal((await call('POST', '/pro/bookings', { ...B, date: '2026-12-28', email: '' })).status, 200);
  await call('POST', '/bookings', B);
  assert.equal((await call('POST', '/pro/blocks', { from: '2026-12-29', to: '2026-12-30', start: 0, end: 1440 })).body.conflicts, 1);
  const r = await call('GET', '/availability', null, { services: '2' });
  assert.deepEqual(r.body.days.slice(0, 3).map(d => d.slots.length > 0), [false, false, true]);
  assert.equal((await call('PUT', '/pro/hours', { hours: [{ weekday: 1, start_min: 600, end_min: 800 }, { weekday: 1, start_min: 700, end_min: 900 }] })).status, 400);
});
test('galerie : ordre, conflit, fichiers retirés', async () => {
  const dropped = [], { call } = mk({ pro: true, drop: async l => { dropped.push(...l); } }), u = k => `medias/${String(k).repeat(32)}`;
  assert.deepEqual((await call('GET', '/gallery')).body, { items: null, version: 0 });
  const a = { type: 'photo', src: 'media/été 1.jpg', title: 'A' }, b = { type: 'video', src: u(1) + '.mp4', poster: u(2) + '.jpg', title: '' };
  assert.equal((await call('PUT', '/pro/gallery', { items: [a, b], version: 0 })).body.version, 1);
  assert.equal((await call('PUT', '/pro/gallery', { items: [b], version: 0 })).status, 409);
  assert.deepEqual((await call('PUT', '/pro/gallery', { items: [b, a], version: 1 })).body.items.map(g => g.title), ['', 'A']);
  assert.deepEqual(dropped, []);
  await call('PUT', '/pro/gallery', { items: [a], version: 2 }); assert.deepEqual(dropped, [b.src, b.poster]);
  await call('PUT', '/pro/gallery', { items: [], version: 3 }); assert.deepEqual((await call('GET', '/gallery')).body, { items: [], version: 4 });
  for (const src of ['https://x.fr/a.jpg', 'media/../a.jpg', 'medias/x.jpg', 'media/a".jpg', null]) assert.equal((await call('PUT', '/pro/gallery', { items: [{ ...a, src }], version: 4 })).status, 400);
  assert.equal((await call('PUT', '/pro/gallery', { items: [a], version: 4 }, {}, { pro: false })).status, 401);
});
test('heure d’été et .ics', () => {
  assert.equal(new Date(toUtc('2026-07-01', 600)).toISOString(), '2026-07-01T08:00:00.000Z');
  assert.equal(new Date(toUtc('2026-12-29', 600)).toISOString(), '2026-12-29T09:00:00.000Z');
  assert.equal(new Date(toUtc('2027-03-28', 600)).toISOString(), '2027-03-28T08:00:00.000Z');
  const t = ics([{ uid: 'a', date: '2026-12-29', start_min: 600, end_min: 660, label: 'Gel, é'.repeat(20), name: 'A;B' }], now, { pro: true });
  assert.match(t, /DTSTART:20261229T090000Z/); assert.match(t, /A\\;B/); for (const l of t.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75);
});

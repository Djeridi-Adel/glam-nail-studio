// Règles de réservation et API, sans dépendance à l'hébergeur (utilisé aussi par la démo et les tests).
export const TZ = 'Europe/Paris';
export const RULES = { minDays: 2, maxDays: 30, step: 30, maxServices: 4, maxPerEmail: 3 };

// --- Dates : "AAAA-MM-JJ" et minutes depuis minuit, heure de Paris ---
const pad = n => String(n).padStart(2, '0');
export function parisNow(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(ms).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const weekday = d => new Date(d + 'T00:00:00Z').getUTCDay() || 7; // 1 = lundi
export const isDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d + 'T00:00:00Z')) && addDays(d, 0) === d;
export const hm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
export const frTime = m => `${Math.floor(m / 60)}\u00a0h${m % 60 ? '\u00a0' + pad(m % 60) : ''}`;
export const frDate = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  new Intl.DateTimeFormat('fr-FR', { ...o, timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z'));
export const euros = c => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: c % 100 ? 2 : 0 }) + ' €';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export function toUtc(date, min) {
  const wall = Date.parse(date + 'T00:00:00Z') + min * 6e4;
  const offset = t => { const p = parisNow(t); return Date.parse(p.date + 'T00:00:00Z') + p.min * 6e4 - Math.floor(t / 6e4) * 6e4; };
  return wall - offset(wall - offset(wall));
}

// --- Créneaux ---
const overlaps = (a, s, e) => a.start_min < e && a.end_min > s;
export function slotsFor(date, minutes, hours, busy) {
  const out = [], day = busy.filter(b => b.date === date);
  for (const h of hours.filter(h => h.weekday === weekday(date)))
    for (let s = h.start_min; s + minutes <= h.end_min; s += RULES.step)
      if (!day.some(b => overlaps(b, s, s + minutes))) out.push(s);
  return out.sort((a, b) => a - b);
}

// --- Calendrier (.ics) ---
const icsText = s => String(s ?? '').replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
const icsTime = t => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
const fold = l => { // 75 octets maximum par ligne
  let out = '', n = 0;
  for (const c of l) { const w = new TextEncoder().encode(c).length; if (n + w > 74) { out += '\r\n '; n = 1; } out += c; n += w; }
  return out;
};
export function ics(bookings, now, { pro = false, name = 'Rendez-vous', address = '' } = {}) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//site-rdv//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${icsText(name)}`];
  for (const b of bookings) {
    L.push('BEGIN:VEVENT', `UID:${b.uid}@site-rdv`, `DTSTAMP:${icsTime(now)}`,
      `DTSTART:${icsTime(toUtc(b.date, b.start_min))}`, `DTEND:${icsTime(toUtc(b.date, b.end_min))}`,
      `SUMMARY:${icsText(pro ? `${b.name} : ${b.label}` : `${b.label}, ${name}`)}`);
    if (pro) L.push(`DESCRIPTION:${icsText([b.phone, b.email, b.note].filter(Boolean).join('\n'))}`);
    else if (address) L.push(`LOCATION:${icsText(address)}`);
    L.push('END:VEVENT');
  }
  return [...L, 'END:VCALENDAR', ''].map(fold).join('\r\n');
}

// --- Emails ---
export function mailFor(kind, b, salon) {
  const when = `${frDate(b.date)} à ${frTime(b.start_min)}`;
  const link = `${salon.url}/rdv?t=${b.token}`;
  const rows = [['Prestation', b.label], ['Date', when], ['Durée', b.end_min - b.start_min < 60 ? `${b.end_min - b.start_min} min` : frTime(b.end_min - b.start_min)], ['Prix', euros(b.price_cents)], ['Adresse', salon.address]].filter(r => r[1]);
  const T = {
    confirmed: [`Rendez-vous confirmé : ${when}`, `Bonjour ${b.name}, votre rendez-vous est confirmé.`],
    cancelled: [`Rendez-vous annulé : ${when}`, `Bonjour ${b.name}, votre rendez-vous a été annulé.`],
    pro_new: [`Nouveau rendez-vous : ${b.name}, ${when}`, `${b.name} a réservé. Téléphone : ${b.phone}. ${b.note ? 'Message : ' + b.note : ''}`],
    pro_cancelled: [`Rendez-vous annulé : ${b.name}, ${when}`, `${b.name} a annulé. Le créneau est de nouveau libre.`],
  }[kind];
  const cta = kind === 'confirmed';
  return {
    subject: T[0],
    text: [T[1], '', ...rows.map(r => r.join(' : ')), ...(cta ? ['', `Voir ou annuler : ${link}`] : []), '', salon.name].join('\n'),
    html: `<div style="font:16px/1.5 Arial,sans-serif;color:#2b0712;max-width:520px"><p>${esc(T[1])}</p><table cellpadding="6" style="border-collapse:collapse">${rows.map(r => `<tr><td style="color:#7a4a57">${r[0]}</td><td><strong>${esc(r[1])}</strong></td></tr>`).join('')}</table>${cta ? `<p><a href="${esc(link)}" style="color:#8a0f35">Voir ou annuler mon rendez-vous</a></p>` : ''}<p>${esc(salon.name)}</p></div>`,
  };
}

// --- API ---
class Refus extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const need = (ok, msg, status = 400) => { if (!ok) throw new Refus(status, msg); };
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const mailOk = e => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]{2,}$/.test(e);

// Photos du site (media/…) et fichiers envoyés depuis l'espace pro (medias/…)
const FILE = /^(media\/(?!.*\.\.)[^<>"'\\?#]{1,180}|medias\/[0-9a-f]{32}\.(jpg|mp4|webm))$/;
const uploads = items => (items || []).flatMap(g => [g.src, g.poster]).filter(s => s?.startsWith('medias/'));

/** ctx : { store, drop(fichiers), send(kind, booking) -> 'sent'|'failed'|'off', now, id(), pro } */
export async function api(method, path, query, body, ctx) {
  try { return { status: 200, body: await route(method, path, query, body || {}, ctx) }; }
  catch (e) { if (e instanceof Refus) return { status: e.status, body: { error: e.message } }; throw e; }
}

async function route(method, path, q, body, ctx) {
  const { store } = ctx, now = parisNow(ctx.now), at = `${method} ${path}`;
  const first = addDays(now.date, RULES.minDays), last = addDays(now.date, RULES.maxDays);

  const pick = async ids => {
    need(Array.isArray(ids) && ids.length && ids.length <= RULES.maxServices && new Set(ids).size === ids.length, 'Choisissez une à quatre prestations.');
    const all = (await store.services()).filter(s => s.active);
    const list = ids.map(i => all.find(s => s.id === i));
    need(list.every(Boolean), "Cette prestation n'est plus proposée. Rechargez la page.");
    return { label: list.map(s => s.name).join(' + '), minutes: list.reduce((n, s) => n + s.minutes, 0), price_cents: list.reduce((n, s) => n + s.price_cents, 0) };
  };
  const busy = async (a, b) => { const r = await store.between(a, b); return [...r.bookings, ...r.blocks]; };
  const add = async (b, o) => {
    const id = ctx.id(), row = { uid: id.slice(0, 16), token: id, status: 'confirmed', created_at: new Date(ctx.now).toISOString(), mail: 'off', ...b };
    row.id = await store.book(row);
    need(row.id, 'Ce créneau vient d’être pris. Choisissez-en un autre.', 409);
    if (row.email) { row.mail = await ctx.send('confirmed', row); await store.setMail(row.id, row.mail); }
    if (o.tellPro) await ctx.send('pro_new', row);
    return row;
  };
  const cancel = async (b, kinds) => {
    if (!await store.cancel(b.id)) return b.mail;
    let r = 'off';
    for (const k of kinds) if (k === 'pro_cancelled' || b.email) { const s = await ctx.send(k, b); if (k === 'cancelled') r = s; }
    return r;
  };

  if (at === 'GET /services') return { services: (await store.services()).filter(s => s.active), first, last };

  if (at === 'GET /gallery') return store.gallery();

  if (at === 'GET /availability') {
    const s = await pick(String(q.services || '').split(',').map(Number));
    const [hours, taken] = [await store.hours(), await busy(first, last)], days = [];
    for (let d = first; d <= last; d = addDays(d, 1)) days.push({ date: d, slots: slotsFor(d, s.minutes, hours, taken) });
    return { days, ...s };
  }

  if (at === 'POST /bookings') {
    need(!body.website, 'Demande refusée.');
    const s = await pick(body.services), date = body.date, start = body.start;
    const name = str(body.name, 80), email = str(body.email, 120).toLowerCase(), phone = str(body.phone, 25), note = str(body.note, 500);
    need(name.length >= 2, 'Indiquez votre nom.');
    need(mailOk(email), "L'adresse email n'est pas valide.");
    need(phone.replace(/\D/g, '').length >= 9 && /^[+\d\s().-]+$/.test(phone), "Le numéro de téléphone n'est pas valide.");
    need(isDate(date) && date >= first && date <= last, `Les rendez-vous se prennent du ${frDate(first)} au ${frDate(last)}.`);
    need(slotsFor(date, s.minutes, await store.hours(), await busy(date, date)).includes(start), 'Ce créneau vient d’être pris. Choisissez-en un autre.', 409);
    need(await store.upcoming(email, now.date) < RULES.maxPerEmail, 'Vous avez déjà plusieurs rendez-vous à venir. Contactez le salon pour en ajouter un.', 429);
    const b = await add({ date, start_min: start, end_min: start + s.minutes, label: s.label, price_cents: s.price_cents, name, email, phone, note }, { tellPro: true });
    return view(b, now);
  }

  let m = path.match(/^\/booking\/([\w-]{20,80})(\/cancel)?$/);
  if (m) {
    const b = await store.byToken(m[1]);
    need(b, 'Rendez-vous introuvable.', 404);
    if (method === 'POST' && m[2]) {
      need(!view(b, now).past, 'Ce rendez-vous est déjà passé.');
      if (b.status === 'confirmed') await cancel(b, ['cancelled', 'pro_cancelled']);
      return { ...view(b, now), status: 'cancelled' };
    }
    if (method === 'GET' && !m[2]) return view(b, now);
  }

  need(path.startsWith('/pro/'), 'Page introuvable.', 404);
  need(ctx.pro, 'Connectez-vous.', 401);

  if (at === 'GET /pro/week') {
    need(isDate(q.from), 'Date invalide.');
    const r = await store.between(q.from, addDays(q.from, 6));
    return { ...r, bookings: r.bookings.map(({ token, ...b }) => b), hours: await store.hours(), today: now.date, now: now.min };
  }
  if (at === 'POST /pro/bookings') { // pas de limite J+2 / J+30 pour la professionnelle
    const s = await pick(body.services), email = str(body.email, 120).toLowerCase(), name = str(body.name, 80);
    need(name, 'Indiquez le nom de la cliente.');
    need(!email || mailOk(email), "L'adresse email n'est pas valide.");
    need(isDate(body.date) && body.date >= now.date, 'Choisissez une date à venir.');
    need(int(body.start, 0, 1439) && body.start + s.minutes <= 1440, 'Heure invalide.');
    const b = await add({ date: body.date, start_min: body.start, end_min: body.start + s.minutes, label: s.label, price_cents: s.price_cents, name, email, phone: str(body.phone, 25), note: str(body.note, 500) }, {});
    return { id: b.id, mail: b.mail };
  }
  if ((m = path.match(/^\/pro\/bookings\/(\d+)\/cancel$/)) && method === 'POST') {
    const b = await store.byId(+m[1]);
    need(b && b.status === 'confirmed', 'Rendez-vous introuvable.', 404);
    return { mail: await cancel(b, view(b, now).past ? [] : ['cancelled']) };
  }
  if (at === 'POST /pro/blocks') {
    const { from, start, end } = body, to = body.to || from;
    need(isDate(from) && isDate(to) && to >= from && to <= addDays(from, 60), 'Vérifiez les dates (60 jours maximum).');
    need(int(start, 0, 1439) && int(end, 1, 1440) && end > start, "L'heure de fin doit suivre l'heure de début.");
    const list = [];
    for (let d = from; d <= to; d = addDays(d, 1)) list.push({ date: d, start_min: start, end_min: end, reason: str(body.reason, 80) });
    await store.addBlocks(list);
    const hit = (await store.between(from, to)).bookings.filter(b => overlaps(b, start, end)).length;
    return { conflicts: hit };
  }
  if ((m = path.match(/^\/pro\/blocks\/(\d+)$/)) && method === 'DELETE') { await store.removeBlock(+m[1]); return {}; }
  if (at === 'GET /pro/services') return { services: await store.services() };
  if (at === 'PUT /pro/services') {
    need(Array.isArray(body.services) && body.services.length <= 60, 'Liste invalide.');
    const list = body.services.map((s, i) => {
      const r = { id: int(s.id, 1, 1e9) ? s.id : null, category: str(s.category, 40) || 'Autres', name: str(s.name, 80), minutes: s.minutes, price_cents: s.price_cents, active: s.active ? 1 : 0, position: i };
      need(r.name, 'Chaque prestation doit avoir un nom.');
      need(int(r.minutes, 5, 480), `Durée invalide pour « ${r.name} ».`);
      need(int(r.price_cents, 0, 1e6), `Prix invalide pour « ${r.name} ».`);
      return r;
    });
    await store.saveServices(list);
    return { services: await store.services() };
  }
  if (at === 'PUT /pro/gallery') {
    need(Array.isArray(body.items) && body.items.length <= 200, 'La galerie est limitée à 200 photos et vidéos.');
    const items = body.items.map(g => {
      need(g && ['photo', 'video'].includes(g.type) && FILE.test(g.src) && (!g.poster || FILE.test(g.poster)), 'Fichier invalide.');
      const title = str(g.title, 80);
      return { type: g.type, src: g.src, ...(g.poster ? { poster: g.poster } : {}), title, alt: str(g.alt, 200) || title };
    });
    need(new Set(items.map(g => g.src)).size === items.length, 'Un fichier apparaît deux fois.');
    const old = await store.gallery();
    need(old.version === body.version && await store.saveGallery(items, old.version), 'La galerie a changé entre-temps.', 409);
    const kept = new Set(uploads(items)), gone = uploads(old.items).filter(s => !kept.has(s));
    if (gone.length) await ctx.drop(gone);
    return { items, version: old.version + 1 };
  }
  if (at === 'GET /pro/hours') return { hours: await store.hours() };
  if (at === 'PUT /pro/hours') {
    need(Array.isArray(body.hours) && body.hours.length <= 21, 'Horaires invalides.');
    const list = body.hours.map(h => ({ weekday: h.weekday, start_min: h.start_min, end_min: h.end_min }));
    for (const h of list) need(int(h.weekday, 1, 7) && int(h.start_min, 0, 1439) && int(h.end_min, 1, 1440) && h.end_min > h.start_min, "Chaque heure de fin doit suivre l'heure de début.");
    need(!list.some((a, i) => list.some((b, j) => i < j && a.weekday === b.weekday && overlaps(a, b.start_min, b.end_min))), 'Deux plages se chevauchent le même jour.');
    await store.saveHours(list);
    return { hours: list };
  }
  need(false, 'Page introuvable.', 404);
}

const view = (b, now) => ({
  label: b.label, date: b.date, start: b.start_min, end: b.end_min, price_cents: b.price_cents, name: b.name, status: b.status, mail: b.mail,
  past: b.date < now.date || (b.date === now.date && b.start_min <= now.min),
});

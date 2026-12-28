// Aperçu : les vraies règles de réservation, avec des données en mémoire et aucun envoi.
import { api, mailFor, parisNow, addDays, slotsFor } from './core.js';
import { memoryStore } from './store-memory.js';
import { SEED } from './seed.js';
const store = memoryStore(SEED), salon = { name: 'Glam Nail Studio', address: '', url: 'https://exemple.fr' };
let last = null;
const send = async (kind, b) => { if (!kind.startsWith('pro_')) { last = mailFor(kind, b, salon); } return 'sent'; };
const uid = () => [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
const blobs = {}; // fichiers ajoutés dans l'aperçu : gardés dans la page, jamais envoyés
globalThis.DEMO_UPLOAD = async b => { const s = `medias/${uid()}.${{ 'image/jpeg': 'jpg', 'video/mp4': 'mp4', 'video/webm': 'webm' }[b.type]}`; blobs[s] = URL.createObjectURL(b); return s; };
globalThis.DEMO_URL = s => blobs[s];
globalThis.DEMO_API = async (method, url, body) => {
  if (url === '/pro/logout') { location.hash = 'accueil'; return { status: 200, body: {} }; }
  if (url === '/pro/feed') return { status: 200, body: { url: 'https://exemple.fr/agenda/lien-secret.ics' } };
  const [path, q] = url.split('?');
  const r = await api(method, path, Object.fromEntries(new URLSearchParams(q)), body, { store, send, now: Date.now(), id: uid, pro: true, drop: async l => { for (const s of l) { URL.revokeObjectURL(blobs[s]); delete blobs[s]; } } });
  if (method === 'POST' && path === '/bookings' && r.status === 200) setTimeout(() => {
    const d = document.createElement('details'), s = document.createElement('summary'), p = document.createElement('div');
    s.textContent = 'Voir l’email que la cliente recevrait'; p.innerHTML = `<b></b>${last.html}`; p.firstChild.textContent = last.subject;
    p.onclick = e => e.preventDefault(); d.append(s, p); document.getElementById('done').append(d);
  });
  return r;
};
// Rendez-vous fictifs, posés sur les jours ouverts autour d'aujourd'hui.
const today = parisNow(Date.now()).date, names = ['Camille', 'Inès', 'Sarah', 'Léa', 'Nadia', 'Julie', 'Manon'];
const svc = (await store.services()), hours = await store.hours();
for (let i = -6, k = 0; i < 24; i++) {
  const d = addDays(today, i);
  for (const at of [600, 780, 930]) {
    if ((i * 7 + at) % 4 === 0) continue;
    const s = svc[(k * 5) % svc.length];
    if (!slotsFor(d, s.minutes, hours, []).includes(at)) continue;
    await store.book({ uid: 'x' + k, token: 'demo' + k, date: d, start_min: at, end_min: at + s.minutes, label: s.name, price_cents: s.price_cents, name: names[k % 7] + ' (exemple)', email: 'cliente@exemple.fr', phone: '06 00 00 00 00', note: '', status: 'confirmed', mail: 'sent' });
    k++;
  }
}
const views = { site: document.getElementById('v-site'), pro: document.getElementById('v-pro') };
function show() {
  const pro = location.hash === '#espace-pro';
  views.pro.hidden = !pro; views.site.hidden = pro;
  for (const a of document.querySelectorAll('.demo a')) a.setAttribute('aria-current', (a.hash === '#espace-pro') === pro);
  if (pro) globalThis.openPro();
}
await import('./site.js'); await import('./gestion.js');
addEventListener('hashchange', () => { show(); const t = document.getElementById(location.hash.slice(1)); if (t && location.hash !== '#accueil') t.scrollIntoView(); else scrollTo(0, 0); });
show();

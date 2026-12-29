import { api, ics, mailFor, parisNow, addDays } from './core.js';
import { d1Store } from './store-d1.js';
import { home, robots, sitemap } from './seo.js';

const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function sign(secret, text) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(text)));
}
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i % (b.length || 1)); return !d; };
const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } });
const b64 = s => { let o = ''; for (const c of enc.encode(s)) o += String.fromCharCode(c); return btoa(o); };
const DAYS = 30;
const MAX = 20 * 1024 * 1024; // une valeur KV est limitée à 25 Mio
const TYPES = { jpg: 'image/jpeg', mp4: 'video/mp4', webm: 'video/webm' };
const looksLike = { jpg: b => b[0] === 0xff && b[1] === 0xd8, mp4: b => String.fromCharCode(...b.slice(4, 8)) === 'ftyp', webm: b => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf };

async function media(req, env, key) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('Méthode refusée', { status: 405 });
  const type = TYPES[key.match(/^[0-9a-f]{32}\.(jpg|mp4|webm)$/)?.[1]];
  const data = type && await env.MEDIA.get(key, 'arrayBuffer');
  if (!data) return new Response('Introuvable', { status: 404 });
  const size = data.byteLength, head = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' };
  // Safari ne lit une vidéo que si le serveur sait en envoyer des morceaux.
  const r = req.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/);
  let a = 0, z = size - 1;
  if (r && (r[1] || r[2])) {
    if (r[1]) { a = +r[1]; if (r[2]) z = Math.min(+r[2], z); } else a = Math.max(0, size - +r[2]);
    if (a > z) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    head['content-range'] = `bytes ${a}-${z}/${size}`;
  }
  head['content-length'] = String(z - a + 1);
  return new Response(req.method === 'HEAD' ? null : new Uint8Array(data, a, z - a + 1), { status: head['content-range'] ? 206 : 200, headers: head });
}

function mailer(env, salon) {
  return async (kind, b) => {
    const pro = kind.startsWith('pro_'), to = pro ? env.PRO_EMAIL : b.email;
    if (!env.BREVO_API_KEY || !env.SENDER_EMAIL || !to) return 'off';
    const m = mailFor(kind, b, salon);
    try {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({
          sender: { name: salon.name, email: env.SENDER_EMAIL }, to: [{ email: to }],
          ...(env.PRO_EMAIL && !pro ? { replyTo: { email: env.PRO_EMAIL } } : {}),
          subject: m.subject, htmlContent: m.html, textContent: m.text,
          ...(kind === 'confirmed' ? { attachment: [{ name: 'rendez-vous.ics', content: b64(ics([b], Date.now(), salon)) }] } : {}),
        }),
      });
      if (!r.ok) console.error('Brevo', r.status, await r.text());
      return r.ok ? 'sent' : 'failed';
    } catch (e) { console.error('Brevo', e); return 'failed'; }
  };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), store = d1Store(env.DB), now = Date.now();
    if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32 || !env.PRO_PASSWORD) return json({ error: 'Configuration incomplète.' }, 500);
    const salon = { name: env.SALON_NAME, city: env.SALON_CITY, address: env.SALON_ADDRESS, url: (env.SITE_URL || url.origin).replace(/\/+$/, '') };
    const feed = (await sign(env.SESSION_SECRET, 'agenda')).slice(0, 40);

    if (url.pathname.startsWith('/agenda/')) {
      if (req.method !== 'GET' || !same(url.pathname, `/agenda/${feed}.ics`)) return new Response('Introuvable', { status: 404 });
      const today = parisNow(now).date, r = await store.between(addDays(today, -30), addDays(today, 365));
      return new Response(ics(r.bookings, now, { pro: true, name: salon.name }), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'private, max-age=300' } });
    }
    if (url.pathname === '/robots.txt') return robots(salon);
    if (url.pathname === '/sitemap.xml') return sitemap(salon);
    if (url.pathname === '/') return home(await env.ASSETS.fetch(req), salon, store);
    if (url.pathname.startsWith('/medias/')) return media(req, env, url.pathname.slice(8));
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);

    const upload = url.pathname === '/api/pro/media' && req.method === 'POST';
    if (req.method !== 'GET') {
      if (req.headers.get('origin') !== url.origin) return json({ error: 'Origine refusée.' }, 403);
      if (+req.headers.get('content-length') > (upload ? MAX : 5e4)) return json({ error: 'Demande trop longue.' }, 413);
    }
    let body = {};
    if (!upload && (req.method === 'POST' || req.method === 'PUT')) {
      try { body = await req.json(); } catch { return json({ error: 'Demande illisible.' }, 400); }
      if (!body || typeof body !== 'object') return json({ error: 'Demande illisible.' }, 400);
    }
    const path = url.pathname.slice(4), secure = url.protocol === 'https:' ? '; Secure' : '';
    const cookie = (v, age) => ({ 'set-cookie': `pro=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}` });
    // Le mot de passe entre dans la signature : le changer déconnecte toutes les sessions.
    const seal = until => sign(env.SESSION_SECRET, `pro.${until}.${env.PRO_PASSWORD}`);

    if (path === '/pro/login' && req.method === 'POST') {
      const ip = req.headers.get('cf-connecting-ip') || 'local';
      if (await store.failures(ip, now - 9e5) >= 8) return json({ error: 'Trop d’essais. Réessayez dans 15 minutes.' }, 429);
      if (!same(await sign(env.SESSION_SECRET, String(body.password)), await sign(env.SESSION_SECRET, env.PRO_PASSWORD))) {
        await store.fail(ip, now);
        return json({ error: 'Mot de passe incorrect.' }, 401);
      }
      const until = now + DAYS * 864e5;
      return json({}, 200, cookie(`${until}.${await seal(until)}`, DAYS * 86400));
    }
    if (path === '/pro/logout' && req.method === 'POST') return json({}, 200, cookie('', 0));

    const [until, sig] = (req.headers.get('cookie')?.match(/(?:^|;\s*)pro=([^;]+)/)?.[1] || '').split('.');
    const pro = !!sig && +until > now && same(sig, await seal(until));
    if (pro && path === '/pro/feed' && req.method === 'GET') return json({ url: `${salon.url}/agenda/${feed}.ics` });

    if (upload) {
      if (!pro) return json({ error: 'Connectez-vous.' }, 401);
      const ext = Object.keys(TYPES).find(k => TYPES[k] === req.headers.get('content-type')?.split(';')[0]);
      const data = ext && await req.arrayBuffer();
      if (!ext || !looksLike[ext](new Uint8Array(data, 0, Math.min(12, data.byteLength)))) return json({ error: 'Ce format n’est pas accepté.' }, 400);
      if (data.byteLength > MAX) return json({ error: 'Fichier trop lourd (20 Mo maximum).' }, 413);
      const key = `${crypto.randomUUID().replaceAll('-', '')}.${ext}`;
      try { await env.MEDIA.put(key, data); }
      catch (e) { console.error(e); return json({ error: 'Le fichier n’a pas pu être enregistré. La limite gratuite du jour ou l’espace disponible est peut-être atteint.' }, 507); }
      return json({ src: `medias/${key}` });
    }

    try {
      const r = await api(req.method, path, Object.fromEntries(url.searchParams), body,
        { store, now, pro, drop: l => Promise.all(l.map(s => env.MEDIA.delete(s.slice(7)))), send: mailer(env, salon), id: () => crypto.randomUUID().replaceAll('-', '') });
      return json(r.body, r.status);
    } catch (e) { console.error(e); return json({ error: 'Erreur du serveur. Réessayez dans un instant.' }, 500); }
  },
};

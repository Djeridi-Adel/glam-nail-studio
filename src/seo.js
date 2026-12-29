// Référencement : ce que Google et les réseaux lisent sans attendre le JavaScript de la page.
import { esc, euros, frTime, hm } from './core.js';
import { SALON } from '../public/content.js';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const long = m => (m < 60 ? `${m} min` : frTime(m));

// « Du mardi au samedi, de 10 h à 18 h. »
const DAY = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
export function openText(hours) {
  const of = d => hours.filter(h => h.weekday === d).sort((a, b) => a.start_min - b.start_min).map(h => `de ${frTime(h.start_min)} à ${frTime(h.end_min)}`).join(' et ');
  const runs = [];
  for (let d = 1; d <= 7; d++) {
    const t = of(d), r = runs.at(-1);
    if (t && r?.t === t && r.b === d - 1) r.b = d; else if (t) runs.push({ a: d, b: d, t });
  }
  return runs.map(({ a, b, t }) => { const s = a === b ? `le ${DAY[a - 1]}` : b === a + 1 ? `les ${DAY[a - 1]} et ${DAY[b - 1]}` : `du ${DAY[a - 1]} au ${DAY[b - 1]}`; return `${s[0].toUpperCase()}${s.slice(1)}, ${t}.`; }).join(' ');
}

export function card(salon, services, hours) { // vocabulaire schema.org
  return {
    '@context': 'https://schema.org', '@type': 'NailSalon', '@id': `${salon.url}/#salon`,
    name: salon.name, description: `Prothésiste ongulaire à ${salon.city} : pose d’ongles mains et pieds, gel, capsules et semi-permanent.`,
    url: `${salon.url}/`, image: [`${salon.url}/media/partage.jpg`, `${salon.url}/media/mains-rouge.jpg`], logo: `${salon.url}/media/logo.jpg`,
    address: { '@type': 'PostalAddress', ...(salon.address ? { streetAddress: salon.address } : {}), addressLocality: salon.city, addressCountry: 'FR' },
    areaServed: { '@type': 'City', name: salon.city },
    ...(SALON.phone ? { telephone: SALON.phone } : {}),
    ...(SALON.socials.some(s => s.url) ? { sameAs: SALON.socials.map(s => s.url).filter(Boolean) } : {}),
    openingHoursSpecification: hours.map(h => ({ '@type': 'OpeningHoursSpecification', dayOfWeek: `https://schema.org/${DAYS[h.weekday - 1]}`, opens: hm(h.start_min), closes: h.end_min === 1440 ? '23:59' : hm(h.end_min) })),
    makesOffer: services.map(s => ({ '@type': 'Offer', price: (s.price_cents / 100).toFixed(2), priceCurrency: 'EUR', itemOffered: { '@type': 'Service', name: s.name, category: s.category } })),
  };
}
const list = services => [...new Set(services.map(s => s.category))].map(c => `<fieldset><legend>${esc(c)}</legend>${services.filter(s => s.category === c)
  .map(s => `<div class="svc"><span>${esc(s.name)}<small>${long(s.minutes)}</small></span><b>${euros(s.price_cents)}</b></div>`).join('')}</fieldset>`).join('');

export async function home(res, salon, store) {
  if (res.status !== 200) return res;
  let services, hours;
  try { [services, hours] = [(await store.services()).filter(s => s.active), await store.hours()]; } catch (e) { console.error(e); return res; }
  const abs = a => ({ element(e) { e.setAttribute(a, salon.url + e.getAttribute(a)); } });
  const out = new HTMLRewriter()
    .on('link[rel=canonical]', abs('href')).on('meta[property="og:url"]', abs('content')).on('meta[property="og:image"]', abs('content'))
    .on('head', { element(e) { e.append(`<script type="application/ld+json">${JSON.stringify(card(salon, services, hours)).replace(/</g, '\\u003c')}</script>\n`, { html: true }); } })
    .on('#tarifs', { element(e) { e.setInnerContent(list(services), { html: true }); } })
    .on('#hours', { element(e) { e.setInnerContent(openText(hours)); } })
    .transform(res);
  const h = new Headers(out.headers);
  h.delete('etag'); h.set('cache-control', 'no-cache'); // les prix peuvent changer à tout moment
  return new Response(out.body, { status: 200, headers: h });
}
export const robots = salon => new Response(`User-agent: *\nAllow: /\n\nSitemap: ${salon.url}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
export const sitemap = salon => new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${esc(salon.url)}/</loc></url><url><loc>${esc(salon.url)}/mentions</loc></url></urlset>\n`, { headers: { 'content-type': 'application/xml; charset=utf-8' } });

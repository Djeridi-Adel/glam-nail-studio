import { $, esc, euros, time, long, date, addDays, weekday, call, mediaUrl } from './common.js';
import { SALON } from './content.js';

const SHOWN = 12;
// Galerie enregistrée dans l'espace pro ; à défaut, celle de content.js.
async function gallery() {
  const list = (await call('GET', '/gallery').catch(() => ({}))).items || SALON.gallery;
  $('realisations').hidden = !list.length;
  $('gallery').innerHTML = list.map((g, i) => `<figure${i >= SHOWN ? ' hidden' : ''}>${g.type === 'video'
    ? `<video src="${esc(mediaUrl(g.src))}" ${g.poster ? `poster="${esc(mediaUrl(g.poster))}"` : ''} controls playsinline preload="none" aria-label="${esc(g.alt)}"></video>`
    : `<img src="${esc(mediaUrl(g.src))}" alt="${esc(g.alt)}" loading="lazy">`}<figcaption>${esc(g.title)}</figcaption></figure>`).join('');
  document.querySelector('.more')?.remove();
  if (list.length <= SHOWN) return;
  $('gallery').insertAdjacentHTML('afterend', `<button type="button" class="btn ghost more">Voir les ${list.length} réalisations</button>`);
  const more = $('gallery').nextElementSibling;
  more.onclick = () => { const rest = $('gallery').querySelectorAll('[hidden]'); for (const f of rest) f.hidden = false; more.remove(); rest[0].tabIndex = -1; rest[0].focus({ preventScroll: true }); };
}
globalThis.refreshGallery = gallery;
gallery();
$('socials').innerHTML = SALON.socials.map(s => s.url ? `<a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.name)}</a>` : `<span>${esc(s.name)}<small>lien à venir</small></span>`).join('');
$('contact').textContent = [SALON.address, SALON.phone].filter(Boolean).join(' · ');

let services = [], chosen = new Set(), avail = null, day = null, start = null, asked = 0;
const bounds = {};

async function load() {
  try {
    const r = await call('GET', '/services');
    services = r.services; Object.assign(bounds, r);
    $('rule').textContent = `Réservation en ligne du ${date(r.first)} au ${date(r.last)}.`;
    const groups = [...new Set(services.map(s => s.category))];
    $('tarifs').innerHTML = groups.map(g => `<fieldset><legend>${esc(g)}</legend>${services.filter(s => s.category === g).map(s =>
      `<label class="svc"><input type="checkbox" id="s-${s.id}" value="${s.id}"><span>${esc(s.name)}<small>${long(s.minutes)}</small></span><b>${euros(s.price_cents)}</b></label>`).join('')}</fieldset>`).join('');
    for (const id of chosen) if ($('s-' + id)) $('s-' + id).checked = true; else chosen.delete(id);
  } catch (e) { $('tarifs').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
$('tarifs').addEventListener('change', e => {
  const id = +e.target.value;
  if (e.target.checked) chosen.add(id); else chosen.delete(id);
  for (const c of $('tarifs').querySelectorAll('input')) c.disabled = chosen.size >= 4 && !c.checked;
  refresh();
});

async function refresh() {
  const n = ++asked; start = null;
  $('done').hidden = true; $('book').hidden = false; $('err').textContent = '';
  if (!chosen.size) { avail = null; day = null; $('cal').innerHTML = '<p class="hint">Choisissez une prestation pour voir les jours disponibles.</p>'; return slots(); }
  try {
    const r = await call('GET', '/availability?services=' + [...chosen]);
    if (n !== asked) return;
    avail = r;
    if (!avail.days.find(d => d.date === day)?.slots.length) day = avail.days.find(d => d.slots.length)?.date || null;
    calendar(); slots();
  } catch (e) { if (n === asked) $('cal').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
function calendar() {
  const by = Object.fromEntries(avail.days.map(d => [d.date, d.slots.length]));
  const a = addDays(bounds.first, 1 - weekday(bounds.first)), z = addDays(bounds.last, 7 - weekday(bounds.last));
  let cells = '';
  for (let d = a; d <= z; d = addDays(d, 1)) {
    const free = by[d] > 0, m = d === a || d.endsWith('-01') ? date(d, { month: 'short' }) : '';
    cells += `<button type="button" data-d="${d}" ${free ? '' : 'disabled'} aria-pressed="${d === day}" aria-label="${date(d)}${free ? '' : ', indisponible'}">${m ? `<small>${m}</small>` : ''}${+d.slice(8)}</button>`;
  }
  $('cal').innerHTML = `<p class="sum"><b>${esc(avail.label)}</b><span>${long(avail.minutes)}, ${euros(avail.price_cents)}</span></p><h3>Choisissez un jour</h3><div class="grid" role="group" aria-label="Jours">${['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(x => `<i>${x}</i>`).join('')}${cells}</div>${day ? '' : '<p class="hint">Aucun créneau assez long dans les 30 prochains jours.</p>'}`;
}
$('cal').addEventListener('click', e => {
  const b = e.target.closest('[data-d]'); if (!b) return;
  day = b.dataset.d; start = null; calendar(); slots();
  $('cal').querySelector(`[data-d="${day}"]`).focus();
});
function slots() {
  const s = avail && day && avail.days.find(d => d.date === day)?.slots;
  $('slots').innerHTML = s ? `<h3>${date(day)}</h3><div class="times">${s.map(m => `<button type="button" data-m="${m}" aria-pressed="${m === start}">${time(m)}</button>`).join('')}</div>` : '';
  $('who').hidden = start === null;
  if (start !== null) $('recap').textContent = `${avail.label}, ${date(day)} de ${time(start)} à ${time(start + avail.minutes)}. ${euros(avail.price_cents)}, à régler au salon.`;
}
$('slots').addEventListener('click', e => {
  const b = e.target.closest('[data-m]'); if (!b) return;
  start = +b.dataset.m; $('err').textContent = ''; slots();
  $('slots').querySelector(`[data-m="${start}"]`).focus();
});
$('book').addEventListener('submit', async e => {
  e.preventDefault();
  if (start === null) return;
  $('send').disabled = true; $('err').textContent = '';
  try {
    const b = await call('POST', '/bookings', { services: [...chosen], date: day, start, name: $('b-name').value, email: $('b-email').value, phone: $('b-phone').value, note: $('b-note').value, website: $('b-website').value });
    const email = $('b-email').value.trim();
    $('done').innerHTML = `<h3>Rendez-vous confirmé</h3><p class="big">${date(b.date)}, ${time(b.start)}</p><p>${esc(b.label)}, ${euros(b.price_cents)}</p><p>${b.mail === 'sent'
      ? `Un email de confirmation part à ${esc(email)}. Il contient le lien pour annuler.` : 'L’email de confirmation n’a pas pu partir. Votre rendez-vous est bien enregistré : notez la date et l’heure.'}</p><button type="button" class="btn ghost" id="again">Prendre un autre rendez-vous</button>`;
    chosen.clear(); for (const c of $('tarifs').querySelectorAll('input')) { c.checked = false; c.disabled = false; }
    await refresh(); $('b-note').value = '';
    $('book').hidden = true; $('done').hidden = false; $('done').focus();
    $('done').scrollIntoView({ block: 'center' });
    $('again').onclick = () => { $('done').hidden = true; $('book').hidden = false; $('rdv').scrollIntoView(); };
  } catch (x) {
    if (x.status === 409) { await refresh(); $('cal').insertAdjacentHTML('beforeend', `<p class="err" role="alert">${esc(x.message)}</p>`); }
    else $('err').textContent = x.message;
  } finally { $('send').disabled = false; }
});
load();

// Bulle du menu (ordinateur seulement)
if (matchMedia('(hover: hover)').matches) {
  const menu = document.querySelector('.top');
  const liens = [...menu.querySelectorAll('a')];
  const repos = menu.querySelector('.btn');
  const bulle = document.createElement('span');
  bulle.className = 'bulle';
  menu.append(bulle);

  // Place la bulle derrière un lien
  const placer = lien => {
    const m = menu.getBoundingClientRect(), l = lien.getBoundingClientRect();
    const marge = lien === repos ? 0 : 14, hauteur = 44;
    bulle.style.width = l.width + marge * 2 + 'px';
    bulle.style.height = hauteur + 'px';
    bulle.style.transform = `translate(${l.left - m.left - marge}px, ${l.top - m.top + (l.height - hauteur) / 2}px)`;
    liens.forEach(a => a.classList.toggle('sous-bulle', a === lien));
  };

  liens.forEach(a => a.addEventListener('mouseenter', () => placer(a)));
  menu.addEventListener('mouseleave', () => placer(repos));
  addEventListener('resize', () => placer(repos));
  document.fonts.ready.then(() => placer(repos));
}

// Logos des réseaux
const LOGOS = { Instagram: 'media/instagram.svg', TikTok: 'media/tiktok.svg' };
for (const lien of $('socials').children) {
  const logo = LOGOS[lien.firstChild.textContent.trim()];
  if (!logo) continue;
  const image = new Image(30, 30); // largeur, hauteur
  image.src = logo;
  image.alt = '';
  lien.prepend(image);
}
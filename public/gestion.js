import { loadMedias } from './medias.js';
import { $, esc, euros, time, long, date, addDays, weekday, call } from './common.js';

let from = null, week = null, sel = null, services = [];
const say = (t, bad) => { $('p-msg').textContent = t; $('p-msg').className = bad ? 'bad' : ''; };
const toMin = v => { const m = /^(\d\d):(\d\d)$/.exec(v || ''); return m ? +m[1] * 60 + +m[2] : null; };
const toHM = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const mailText = m => ({ sent: 'Email envoyé à la cliente.', failed: 'L’email n’est pas parti : prévenez la cliente.', off: 'Aucun email envoyé.' })[m];
async function run(f, out) { // affiche les erreurs, revient au mot de passe si la session est finie
  try { return await f(); } catch (e) { if (e.status === 401) { $('p-dlg').close(); login(); } else if (out) out.textContent = e.message; else say(e.message, true); }
}

function login() { $('p-app').hidden = true; $('p-login').hidden = false; }
$('p-loginform').onsubmit = async e => {
  e.preventDefault(); $('p-loginerr').textContent = '';
  try { await call('POST', '/pro/login', { password: $('p-pass').value }); $('p-pass').value = ''; start(); } catch (x) { $('p-loginerr').textContent = x.message; }
};
$('p-logout').onclick = () => run(async () => { await call('POST', '/pro/logout', {}); login(); });

const TABS = { cal: () => loadWeek(), svc: loadServices, hrs: loadHours, med: () => loadMedias(run, say), ics: async () => { $('p-feed').value = (await call('GET', '/pro/feed')).url; } };
function tab(t) {
  for (const k in TABS) { $('p-' + k).hidden = k !== t; $('p-t-' + k).setAttribute('aria-selected', k === t); }
  say(''); run(TABS[t]);
}
document.querySelector('.tabs').onclick = e => e.target.dataset.tab && tab(e.target.dataset.tab);

// --- Semaine ---
async function loadWeek() {
  const f = from || new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const monday = addDays(f, 1 - weekday(f));
  week = await call('GET', '/pro/week?from=' + monday);
  from = monday;
  if (!sel || sel < from || sel > addDays(from, 6)) sel = week.today >= from && week.today <= addDays(from, 6) ? week.today
    : [0, 1, 2, 3, 4, 5, 6].map(i => addDays(from, i)).find(d => week.hours.some(h => h.weekday === weekday(d))) || from; // premier jour ouvert
  draw();
}
function draw() {
  const days = [...Array(7)].map((_, i) => addDays(from, i)), all = [...week.hours, ...week.bookings, ...week.blocks.filter(b => b.end_min - b.start_min < 1440)];
  const a = Math.floor(Math.min(540, ...all.map(x => x.start_min)) / 60), z = Math.ceil(Math.max(1140, ...all.map(x => x.end_min)) / 60);
  const H = 62, y = m => (Math.max(a * 60, Math.min(z * 60, m)) - a * 60) / 60 * H, box = x => `top:${y(x.start_min)}px;height:${Math.max(24, y(x.end_min) - y(x.start_min) - 2)}px`;
  const hours = [...Array(z - a - 1)].map((_, i) => a + i + 1);
  $('p-title').textContent = `${date(from, { day: 'numeric', month: 'long' })} au ${date(days[6], { day: 'numeric', month: 'long', year: 'numeric' })}`;
  $('p-week').innerHTML = `<div class="heads"><i></i>${days.map(d => { const n = week.bookings.filter(b => b.date === d).length; return `<button data-day="${d}" class="${d === week.today ? 'now' : ''} ${d === sel ? 'on' : ''}" aria-label="${date(d)}, ${n} rendez-vous">${date(d, { weekday: 'short' })}<b>${+d.slice(8)}</b><small>${n ? n + ' rdv' : '–'}</small></button>`; }).join('')}</div>
  <div class="body" style="--h:${(z - a) * H}px"><div class="axis">${hours.map(h => `<span style="top:${(h - a) * H}px">${h} h</span>`).join('')}</div>${days.map(d => `<div class="col ${d === sel ? 'on' : ''}" data-col="${d}">
    ${week.hours.filter(h => h.weekday === weekday(d)).map(h => `<div class="open" style="top:${y(h.start_min)}px;height:${y(h.end_min) - y(h.start_min)}px"></div>`).join('')}
    ${hours.map(h => `<div class="line" style="top:${(h - a) * H}px"></div>`).join('')}${d === week.today && week.now > a * 60 && week.now < z * 60 ? `<div class="nowline" style="top:${y(week.now)}px"></div>` : ''}
    ${week.blocks.filter(b => b.date === d).map(b => `<button class="ev blk" data-blk="${b.id}" style="${box(b)}">${esc(b.reason || 'Bloqué')}</button>`).join('')}
    ${week.bookings.filter(b => b.date === d).map(b => `<button class="ev" data-bk="${b.id}" style="${box(b)}"><b>${esc(b.name)}</b><span>${time(b.start_min)}, ${esc(b.label)}</span></button>`).join('')}</div>`).join('')}</div>`;
  $('p-week').dataset.a = a; $('p-week').dataset.h = H;
}
$('p-week').onclick = e => {
  const t = e.target.closest('[data-day],[data-bk],[data-blk],[data-col]'); if (!t) return;
  if (t.dataset.day) { sel = t.dataset.day; draw(); }
  else if (t.dataset.bk) booking(week.bookings.find(b => b.id === +t.dataset.bk));
  else if (t.dataset.blk) block(week.blocks.find(b => b.id === +t.dataset.blk));
  else if (t.dataset.col >= week.today) { // toucher un espace vide propose un rendez-vous à cette heure
    const w = $('p-week').dataset, m = (e.clientY - t.getBoundingClientRect().top) / w.h * 60 + w.a * 60;
    newBooking(t.dataset.col, Math.floor(m / 30) * 30);
  }
};
const go = n => { from = addDays(from, n); sel = null; run(loadWeek); };
$('p-prev').onclick = () => go(-7); $('p-next').onclick = () => go(7);
$('p-today').onclick = () => { from = null; sel = null; run(loadWeek); };

// --- Fenêtre ---
function open(title, html) { $('p-dlgt').textContent = title; $('p-dlgb').innerHTML = html; if (!$('p-dlg').open) $('p-dlg').showModal(); }
$('p-close').onclick = () => $('p-dlg').close();
function twice(btn, label, f) { let ok = false; btn.onclick = async () => { if (!ok) { ok = true; btn.textContent = label; return; } btn.disabled = true; await run(f, $('p-derr')); btn.disabled = false; }; }
async function done(t, bad) { $('p-dlg').close(); await run(loadWeek); say(t, bad); }

function booking(b) {
  open(b.name, `<p class="big">${date(b.date)}, ${time(b.start_min)} à ${time(b.end_min)}</p><dl><dt>Prestation</dt><dd>${esc(b.label)}</dd><dt>Prix</dt><dd>${euros(b.price_cents)}</dd>
  ${b.phone ? `<dt>Téléphone</dt><dd><a href="tel:${esc(b.phone.replace(/[^+\d]/g, ''))}">${esc(b.phone)}</a></dd>` : ''}${b.email ? `<dt>Email</dt><dd><a href="mailto:${esc(b.email)}">${esc(b.email)}</a></dd>` : ''}${b.note ? `<dt>Message</dt><dd>${esc(b.note)}</dd>` : ''}
  <dt>Confirmation</dt><dd>${{ sent: 'Email envoyé', failed: 'Email non parti, prévenez la cliente', off: 'Aucun email' }[b.mail]}</dd></dl><p id="p-derr" class="err" role="alert"></p><button class="btn ghost" id="p-cancel">Annuler ce rendez-vous</button>`);
  twice($('p-cancel'), b.email ? 'Confirmer et prévenir par email' : 'Confirmer l’annulation', async () => { const r = await call('POST', `/pro/bookings/${b.id}/cancel`, {}); await done('Rendez-vous annulé. ' + mailText(r.mail), r.mail === 'failed'); });
}
function block(b) {
  open('Heures bloquées', `<p>${date(b.date)}, ${b.end_min - b.start_min === 1440 ? 'toute la journée' : `${time(b.start_min)} à ${time(b.end_min)}`}</p><p>${esc(b.reason)}</p><p id="p-derr" class="err" role="alert"></p><button class="btn" id="p-free">Débloquer</button>`);
  $('p-free').onclick = () => run(async () => { await call('DELETE', '/pro/blocks/' + b.id); await done('Heures débloquées.'); }, $('p-derr'));
}
async function newBooking(d, m) {
  services = (await call('GET', '/pro/services')).services.filter(s => s.active);
  open('Nouveau rendez-vous', `<form id="p-nf"><label for="p-n-name">Cliente</label><input id="p-n-name" maxlength="80" required>
  <div class="pair"><div><label for="p-n-date">Date</label><input id="p-n-date" type="date" value="${d}" min="${week.today}" required></div><div><label for="p-n-time">Heure</label><input id="p-n-time" type="time" step="300" value="${toHM(m)}" required></div></div>
  <label for="p-n-svc">Prestation</label><select id="p-n-svc">${services.map(s => `<option value="${s.id}">${esc(s.name)} (${long(s.minutes)}, ${euros(s.price_cents)})</option>`).join('')}</select>
  <label for="p-n-svc2">Seconde prestation (facultatif)</label><select id="p-n-svc2"><option value="">Aucune</option>${services.map(s => `<option value="${s.id}">${esc(s.name)} (${long(s.minutes)}, ${euros(s.price_cents)})</option>`).join('')}</select>
  <div class="pair"><div><label for="p-n-phone">Téléphone</label><input id="p-n-phone" type="tel" maxlength="25"></div><div><label for="p-n-email">Email (facultatif)</label><input id="p-n-email" type="email" maxlength="120"></div></div>
  <label for="p-n-note">Note</label><input id="p-n-note" maxlength="500"><p class="hint">Avec un email, la cliente reçoit la confirmation.</p><p id="p-derr" class="err" role="alert"></p><button class="btn">Ajouter</button></form>`);
  $('p-nf').onsubmit = e => {
    e.preventDefault(); const b = e.submitter; b.disabled = true; run(async () => {
      const day = $('p-n-date').value, r = await call('POST', '/pro/bookings', { name: $('p-n-name').value, date: day, start: toMin($('p-n-time').value), services: [$('p-n-svc').value, $('p-n-svc2').value].filter(Boolean).map(Number), phone: $('p-n-phone').value, email: $('p-n-email').value, note: $('p-n-note').value });
      from = day; sel = day; await done('Rendez-vous ajouté. ' + mailText(r.mail), r.mail === 'failed');
    }, $('p-derr')).finally(() => { b.disabled = false; });
  };
}
const def = () => (sel >= week.today ? sel : week.today);
$('p-add').onclick = () => run(() => newBooking(def(), 600));
$('p-block').onclick = () => {
  const d = def();
  open('Bloquer des heures', `<form id="p-bf"><div class="pair"><div><label for="p-b-from">Du</label><input id="p-b-from" type="date" value="${d}" required></div><div><label for="p-b-to">Au</label><input id="p-b-to" type="date" value="${d}" required></div></div>
  <label class="check"><input type="checkbox" id="p-b-all" checked>Toute la journée</label><div class="pair" id="p-b-h" hidden><div><label for="p-b-s">De</label><input id="p-b-s" type="time" value="12:00"></div><div><label for="p-b-e">À</label><input id="p-b-e" type="time" value="14:00"></div></div>
  <label for="p-b-r">Motif, visible par vous seule</label><input id="p-b-r" maxlength="80" placeholder="Congés"><p id="p-derr" class="err" role="alert"></p><button class="btn">Bloquer</button></form>`);
  $('p-b-all').onchange = e => { $('p-b-h').hidden = e.target.checked; };
  $('p-b-from').onchange = e => { if ($('p-b-to').value < e.target.value) $('p-b-to').value = e.target.value; };
  $('p-bf').onsubmit = e => {
    e.preventDefault(); run(async () => {
      const all = $('p-b-all').checked, f = $('p-b-from').value;
      const r = await call('POST', '/pro/blocks', { from: f, to: $('p-b-to').value, start: all ? 0 : toMin($('p-b-s').value), end: all ? 1440 : toMin($('p-b-e').value), reason: $('p-b-r').value });
      from = f; sel = f; await done(r.conflicts ? `Heures bloquées. ${r.conflicts} rendez-vous déjà pris sur cette période : ils restent valables tant que vous ne les annulez pas.` : 'Heures bloquées.', r.conflicts > 0);
    }, $('p-derr'));
  };
};

// --- Prestations ---
async function loadServices() { services = (await call('GET', '/pro/services')).services; drawServices(); }
function drawServices() {
  $('p-svcs').innerHTML = services.map((s, i) => `<div class="srow"><input type="checkbox" id="p-s-a${i}" ${s.active ? 'checked' : ''} aria-label="Afficher sur le site"><div class="n"><label for="p-s-n${i}">Nom</label><input id="p-s-n${i}" value="${esc(s.name)}" maxlength="80"></div><div class="c"><label for="p-s-c${i}">Catégorie</label><input id="p-s-c${i}" value="${esc(s.category)}" maxlength="40"></div><div><label for="p-s-m${i}">Durée</label><input id="p-s-m${i}" type="time" min="00:05" max="08:00" step="300" value="${toHM(s.minutes)}"></div><div><label for="p-s-p${i}">Prix (€)</label><input id="p-s-p${i}" inputmode="decimal" value="${s.price_cents === null ? '' : String(s.price_cents / 100).replace('.', ',')}"></div><button class="link x" data-del="${i}" aria-label="Supprimer ${esc(s.name)}">Supprimer</button></div>`).join('');
}
const readServices = () => services.map((s, i) => { const p = parseFloat($('p-s-p' + i).value.replace(',', '.')); return { id: s.id, active: $('p-s-a' + i).checked, name: $('p-s-n' + i).value, category: $('p-s-c' + i).value, minutes: toMin($('p-s-m' + i).value), price_cents: isNaN(p) ? null : Math.round(p * 100) }; });
$('p-svcs').onclick = e => { const i = e.target.dataset.del; if (i !== undefined) { services = readServices(); services.splice(+i, 1); drawServices(); say('Prestation retirée. Enregistrez pour valider.'); } };
$('p-svcadd').onclick = () => { services = [...readServices(), { active: 1, name: '', category: 'Mains', minutes: 60, price_cents: null }]; drawServices(); $('p-s-n' + (services.length - 1)).focus(); };
$('p-svcsave').onclick = () => run(async () => { services = (await call('PUT', '/pro/services', { services: readServices() })).services; drawServices(); say('Prestations enregistrées. Le site est à jour.'); });

// --- Horaires ---
const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
async function loadHours() {
  const { hours } = await call('GET', '/pro/hours');
  $('p-days').innerHTML = DAYS.map((n, i) => { const r = hours.filter(h => h.weekday === i + 1); return `<div class="hrow"><b>${n}</b>${[0, 1].map(k => ['start_min', 'end_min'].map((f, j) => `<div><label for="p-h-${i}-${k}-${j}">${j ? 'à' : k ? 'puis de' : 'de'}</label><input type="time" step="300" id="p-h-${i}-${k}-${j}" aria-label="${n}, ${k ? 'seconde' : 'première'} plage, ${j ? 'fin' : 'début'}" value="${r[k] ? toHM(r[k][f]) : ''}"></div>`).join('')).join('')}</div>`; }).join('');
}
$('p-hrssave').onclick = () => run(async () => {
  const hours = [];
  for (let i = 0; i < 7; i++) for (const k of [0, 1]) {
    const [a, b] = [0, 1].map(j => toMin($(`p-h-${i}-${k}-${j}`).value));
    if (a === null && b === null) continue;
    if (a === null || b === null) throw new Error(`${DAYS[i]} : indiquez l’heure de début et l’heure de fin.`);
    hours.push({ weekday: i + 1, start_min: a, end_min: b });
  }
  await call('PUT', '/pro/hours', { hours }); say('Horaires enregistrés. Le site est à jour.');
});
$('p-copy').onclick = async () => { try { await navigator.clipboard.writeText($('p-feed').value); say('Lien copié.'); } catch { $('p-feed').select(); say('Lien sélectionné : copiez-le.'); } };

async function start() { try { await loadWeek(); $('p-login').hidden = true; $('p-app').hidden = false; tab('cal'); } catch (e) { login(); if (e.status !== 401) $('p-loginerr').textContent = e.message; } }
globalThis.openPro = start;
if (!globalThis.DEMO_API) start();

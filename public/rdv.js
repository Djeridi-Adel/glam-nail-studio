import { $, esc, euros, time, date, call } from './common.js';
const path = '/booking/' + encodeURIComponent(new URLSearchParams(location.search).get('t') || 'absent');
function show(b) {
  const off = b.status === 'cancelled';
  $('box').innerHTML = `<p class="big">${date(b.date)}, ${time(b.start)}</p><p>${esc(b.label)}, ${euros(b.price_cents)}</p>${off ? '<p>Ce rendez-vous est annulé.</p><a class="btn" href="/#rdv">Reprendre rendez-vous</a>' : b.past ? '<p>Ce rendez-vous est passé.</p>' : '<button class="btn ghost" id="cancel">Annuler ce rendez-vous</button>'}`;
  let sure = false;
  if ($('cancel')) $('cancel').onclick = async e => {
    if (!sure) { sure = true; e.target.textContent = 'Confirmer l’annulation'; return; }
    e.target.disabled = true;
    try { show(await call('POST', path + '/cancel', {})); } catch (x) { $('err').textContent = x.message; e.target.disabled = false; }
  };
}
call('GET', path).then(show, e => { $('box').textContent = ''; $('err').textContent = e.message; });

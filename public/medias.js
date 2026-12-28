// Onglet « Photos et vidéos » de l'espace pro.
import { $, esc, call, mediaUrl, sendFile } from './common.js';
import { SALON } from './content.js';

let items = [], run, say, busy = false, drag = null;
const MAX_SEC = 60, MAX_MB = 20;

async function read() { const g = await call('GET', '/gallery'); return { items: g.items || SALON.gallery, version: g.version }; }
// Repart toujours de la liste enregistrée, pour ne pas écraser un changement fait sur un autre appareil.
async function change(f) {
  for (let again = true; ; again = false) {
    const g = await read(), list = g.items.map(x => ({ ...x }));
    const next = f(list) || list;
    try { items = (await call('PUT', '/pro/gallery', { items: next, version: g.version })).items; break; }
    catch (e) { if (e.status !== 409 || !again) throw e; }
  }
  draw(); globalThis.refreshGallery?.();
}
export async function loadMedias(r, s) { run = r; say = s; items = (await read()).items; draw(); }

function draw() {
  $('p-meds').innerHTML = items.map((g, i) => `<div class="med" draggable="true" data-src="${esc(g.src)}"><div class="pic">${g.type === 'video' && !g.poster ? '<div class="tag">Vidéo</div>' : `<img src="${esc(mediaUrl(g.type === 'video' ? g.poster : g.src))}" alt="${esc(g.alt)}" loading="lazy" draggable="false">${g.type === 'video' ? '<span class="tag">Vidéo</span>' : ''}`}</div>
    <label for="p-m-t${i}">Légende</label><input id="p-m-t${i}" data-title value="${esc(g.title)}" maxlength="80">
    <div class="row"><div><label for="p-m-p${i}">Place</label><select id="p-m-p${i}" data-place>${items.map((_, k) => `<option ${k === i ? 'selected' : ''}>${k + 1}</option>`).join('')}</select></div><button class="link" data-rm aria-label="Supprimer ${esc(g.title)}">Supprimer</button></div></div>`).join('') || '<p class="hint">Aucune photo pour l’instant.</p>';
}
const srcOf = e => e.target.closest('.med')?.dataset.src;
const move = (src, to) => run(async () => { await change(l => { const i = l.findIndex(g => g.src === src); if (i >= 0) l.splice(to, 0, ...l.splice(i, 1)); }); say('Ordre enregistré.'); });

$('p-meds').addEventListener('change', e => {
  const src = srcOf(e), v = e.target.value;
  if ('place' in e.target.dataset) move(src, +v - 1);
  if ('title' in e.target.dataset) run(async () => { await change(l => { const g = l.find(x => x.src === src); if (g) { g.title = v.trim(); g.alt = v.trim(); } }); say('Légende enregistrée.'); });
});
$('p-meds').addEventListener('click', e => {
  const b = e.target.closest('[data-rm]'); if (!b) return;
  if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Confirmer'; return; }
  const src = srcOf(e); b.disabled = true;
  run(async () => { await change(l => l.filter(g => g.src !== src)); say('Supprimé de la galerie.'); }).finally(() => { b.disabled = false; });
});
$('p-meds').addEventListener('dragstart', e => { if (e.target.matches('input')) return; drag = srcOf(e); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); });
$('p-meds').addEventListener('dragover', e => { const m = e.target.closest('.med'); if (!drag || !m) return; e.preventDefault(); for (const x of $('p-meds').querySelectorAll('.over')) x.classList.remove('over'); m.classList.add('over'); });
$('p-meds').addEventListener('dragend', () => { drag = null; for (const x of $('p-meds').querySelectorAll('.over')) x.classList.remove('over'); });
$('p-meds').addEventListener('drop', e => { const to = srcOf(e); if (!drag || !to) return; e.preventDefault(); if (to !== drag) move(drag, items.findIndex(g => g.src === to)); drag = null; });

// --- Ajout : tout est converti ici, dans le navigateur, avant l'envoi ---
$('p-files').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = '';
  if (busy || !files.length) return;
  busy = true; $('p-jobs').innerHTML = ''; let ok = 0;
  const wait = ev => ev.preventDefault(); addEventListener('beforeunload', wait);
  $('p-files').disabled = true;
  for (const [n, f] of files.entries()) {
    const li = document.createElement('li'), tell = t => { li.textContent = `${f.name || 'Fichier'} (${n + 1}/${files.length}) : ${t}`; };
    $('p-jobs').append(li); tell('préparation…');
    try {
      const video = f.type.startsWith('video/') || /\.(mov|mp4|m4v|webm)$/i.test(f.name), item = { type: video ? 'video' : 'photo', title: '', alt: video ? 'Vidéo d’une réalisation' : 'Photo d’une réalisation' };
      if (video) {
        const v = await convertVideo(f, p => tell(`conversion ${p} %. Gardez cette page ouverte.`));
        if (v.file.size > MAX_MB * 1048576) throw new Error('vidéo trop lourde après conversion. Raccourcissez-la.');
        tell('envoi…'); item.poster = await sendFile(v.poster); item.src = await sendFile(v.file);
      } else { const b = await convertPhoto(f); tell('envoi…'); item.src = await sendFile(b); }
      await change(l => [item, ...l]); // les nouveautés arrivent en première place
      ok++; li.remove();
    } catch (x) { if (x.status === 401) { await run(async () => { throw x; }); break; } tell(x.message); li.className = 'bad'; }
  }
  busy = false; $('p-files').disabled = false; removeEventListener('beforeunload', wait);
  if (ok) say(`${ok > 1 ? ok + ' fichiers ajoutés' : 'Fichier ajouté'} au début de la galerie. Vous pouvez écrire une légende.`);
});

const event = (el, ok, ms = 20000) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('lecture impossible sur cet appareil.')), ms);
  el.addEventListener(ok, () => { clearTimeout(t); res(); }, { once: true });
  el.addEventListener('error', () => { clearTimeout(t); rej(new Error('ce format n’est pas lisible par ce navigateur. Essayez depuis votre iPhone.')); }, { once: true });
});
function canvasFor(w, h, max) { const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k / 2) * 2; c.height = Math.round(h * k / 2) * 2; return c; }
const jpeg = c => new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('image illisible.'))), 'image/jpeg', .85));

async function convertPhoto(f) {
  const url = URL.createObjectURL(f), img = new Image();
  try {
    const ready = event(img, 'load'); img.src = url; await ready;
    const c = canvasFor(img.naturalWidth, img.naturalHeight, 1280); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await jpeg(c);
  } finally { URL.revokeObjectURL(url); }
}
async function convertVideo(f, progress) {
  const type = globalThis.MediaRecorder && ['video/mp4;codecs=avc1.4D0028', 'video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  if (!type || !HTMLCanvasElement.prototype.captureStream) throw new Error('ce navigateur ne sait pas convertir les vidéos. Essayez avec Safari ou Chrome à jour.');
  const url = URL.createObjectURL(f), v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:.01;pointer-events:none'; // Safari ne décode pas une vidéo hors de la page
  document.body.append(v);
  try {
    const ready = event(v, 'loadeddata'); v.src = url; v.load(); await ready;
    if (v.duration > MAX_SEC + .5) throw new Error(`vidéo trop longue (${Math.round(v.duration)} s, ${MAX_SEC} s maximum).`);
    if (!v.videoWidth) throw new Error('ce format n’est pas lisible par ce navigateur. Essayez depuis votre iPhone.');
    const c = canvasFor(v.videoWidth, v.videoHeight, 1280), g = c.getContext('2d'), paint = () => g.drawImage(v, 0, 0, c.width, c.height);
    const seek = async t => { const s = event(v, 'seeked'); v.currentTime = t; await s; paint(); };
    await seek(v.duration * .4); const poster = await jpeg(c);
    await seek(0);
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 2.3e6 }), parts = [];
    rec.ondataavailable = e => e.data.size && parts.push(e.data);
    const stopped = new Promise((res, rej) => { rec.onstop = res; rec.onerror = () => rej(new Error('la conversion a échoué.')); });
    let on = true, last = -1, still = performance.now();
    const ended = new Promise((res, rej) => {
      v.onended = res;
      const tick = () => {
        if (!on) return;
        paint(); progress(Math.min(99, Math.round(v.currentTime / v.duration * 100)));
        if (v.currentTime !== last) { last = v.currentTime; still = performance.now(); }
        else if (performance.now() - still > 15000) return rej(new Error('la conversion s’est arrêtée. Gardez la page ouverte et réessayez.'));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    try { rec.start(1000); await v.play(); await ended; } finally { on = false; if (rec.state !== 'inactive') rec.stop(); }
    await stopped;
    const file = new Blob(parts, { type: type.split(';')[0] });
    if (file.size < 1000) throw new Error('la conversion a échoué.');
    return { file, poster };
  } finally { v.remove(); v.removeAttribute('src'); URL.revokeObjectURL(url); }
}

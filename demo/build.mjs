// Assemble l'aperçu (site + espace pro sur une page) dans dist-demo/.
import fs from 'node:fs';
const R = f => fs.readFileSync(f, 'utf8'), cut = (s, k) => s.split(`<!--${k}-->`)[1].split(`<!--/${k}-->`)[0], out = 'dist-demo';
fs.rmSync(out, { recursive: true, force: true }); fs.cpSync('public', out, { recursive: true });
for (const f of ['gestion.html', 'rdv.html', 'rdv.js', 'mentions.html', '_headers']) fs.rmSync(`${out}/${f}`);
for (const f of ['src/core.js', 'src/store-memory.js', 'demo/demo.js']) fs.copyFileSync(f, `${out}/${f.split('/').pop()}`);
const sql = R('migrations/0001_init.sql');
const services = [...sql.matchAll(/\('([^']+)','([^']+)',(\d+),(\d+),(\d+)\)/g)].map((m, i) => ({ id: i + 1, category: m[1], name: m[2], minutes: +m[3], price_cents: +m[4], position: +m[5], active: 1 }));
const hours = [...sql.split('INTO hours')[1].matchAll(/\((\d),(\d+),(\d+)\)/g)].map(m => ({ weekday: +m[1], start_min: +m[2], end_min: +m[3] }));
if (services.length !== 9 || !hours.length) throw new Error('Données initiales illisibles');
fs.writeFileSync(`${out}/seed.js`, `export const SEED = ${JSON.stringify({ services, hours }, null, 1)};\n`);
const site = cut(R('public/index.html'), 'SITE').replace('<a href="mentions">Mentions légales</a>', '<span>Mentions légales : à compléter</span>').replace('href="gestion"', 'href="#espace-pro"');
fs.writeFileSync(`${out}/index.html`, `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Glam Nail Studio</title>
<meta name="claude:search" content="Aperçu du site d'une prothésiste ongulaire : photos de réalisations, prestations avec prix, réservation en ligne par jour et créneau, et espace pro avec calendrier de la semaine. Fond prune presque noir, or rose et rouge vif. Site vitrine, salon d'ongles, prise de rendez-vous.">
<meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="media/icone.png"><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="gestion.css">
<style>.demo{display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center;padding:6px max(3vw,16px);background:#fbe9e1;color:#2a0719;font-size:14px}.demo a{padding:10px 14px;border-radius:99px;font-weight:650;text-decoration:none}.demo [aria-current=true]{background:#2a0719;color:#fbe9e1}#done details{margin-top:20px}#done summary{cursor:pointer;padding:10px 0;color:var(--gold)}#done details div{background:#fff;color:#2b0712;padding:16px;border-radius:12px;overflow-x:auto}#done details div div{padding:0}</style></head><body>
<div class="demo"><a href="#accueil">Vue cliente</a><a href="#espace-pro">Vue pro</a><span>Aperçu : rendez-vous fictifs, aucun email envoyé.</span></div>
<div id="v-site">${site}</div><div id="v-pro" hidden>${cut(R('public/gestion.html'), 'PRO')}</div>
<script type="module" src="demo.js"></script></body></html>`);

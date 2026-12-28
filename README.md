# Glam Nail Studio

Vitrine, prise de rendez-vous et espace pro. Hébergement prévu : Cloudflare Workers et base D1.

## Où modifier quoi

| Quoi | Où |
|---|---|
| **Liens des réseaux**, photos, vidéos, adresse affichée | `public/content.js` (supprimez les réseaux non utilisés) |
| Fichiers photo et vidéo | `public/media/` |
| Prestations, prix, durées, horaires, congés | espace pro du site, page `/gestion` |
| Délais de réservation (J+2, 30 jours) | `RULES` en haut de `src/core.js` |
| Mentions légales, à compléter | `public/mentions.html` |

18 h est la fin de la dernière prestation : une prestation de 2 h commence au plus tard à 16 h.

## Lancer sur son ordinateur

Il faut Node.js 22 ou plus. Dans le terminal de VS Code :

1. Créez un fichier `.dev.vars` à la racine :
   ```
   PRO_PASSWORD="un-mot-de-passe"
   SESSION_SECRET="une-longue-suite-aleatoire-de-32-caracteres-ou-plus"
   ```
2. `npm install`, puis `npm run dev`
3. Ouvrez http://localhost:8787 et http://localhost:8787/gestion

Sans clé Brevo, aucun email ne part. `npm test` vérifie les règles de réservation.

## Mettre en ligne

1. Créez un compte Cloudflare gratuit, puis lancez `npx wrangler login`.
2. `npx wrangler d1 create glam-nail-studio`, puis collez l'identifiant obtenu à la place de `A_REMPLACER` dans `wrangler.jsonc`.
3. Créez un compte Brevo gratuit, validez l'adresse ou le domaine d'envoi et créez une clé API. Un domaine à soi évite que les emails arrivent en indésirables.
4. Dans `wrangler.jsonc`, remplissez `SENDER_EMAIL` (expéditeur validé dans Brevo), `PRO_EMAIL` (reçoit les nouvelles réservations), `SALON_ADDRESS` et `SITE_URL` (ex. `https://exemple.fr`, sans barre finale).
5. `npx wrangler secret put PRO_PASSWORD`, puis de même pour `SESSION_SECRET` et `BREVO_API_KEY`. Choisissez un mot de passe long.
6. `npm run deploy`

## Google Agenda

L'espace pro donne un lien secret à ajouter dans Google Agenda. C'est une lecture seule, que Google rafraîchit à son rythme. Une synchronisation dans les deux sens demanderait un développement en plus.

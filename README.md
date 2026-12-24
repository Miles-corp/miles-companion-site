# Miles Companion — site

Interface du cockpit **Miles Box** : site React servi en local par le Companion
(serveur Python du dépôt principal). Aucune ressource distante, aucune police
en ligne, aucun CDN.

> Ce dépôt est la **source de vérité du site**. Le dépôt `Miles-corp/Milescorp`
> héberge le serveur Companion (Python) et consomme le build `dist/` produit ici.

---

## Stack

| Élément | Version |
|---|---|
| React + React Router | 19 / 7 |
| TypeScript | 5.6 |
| Vite | 6 |
| Tailwind CSS | v4 (`@tailwindcss/vite`) |
| Framer Motion | 12 |
| Icônes | Lucide |
| Polices | Jost 300–800 + JetBrains Mono (auto-hébergées, OFL) |

## Démarrer

```bash
npm install
npm run dev      # http://127.0.0.1:5173, proxy /api vers le Companion sur :8787
```

Le site a besoin d'un Companion en cours d'exécution pour les données
(`miles-companion.service`, port 8787). Sans lui, les pages affichent leurs
états d'erreur — c'est prévu.

## Construire

```bash
npm run build    # tsc --noEmit && vite build → dist/
```

Le build est un **site statique** : `index.html`, `app/*.js|css`, `sw.js`,
`manifest.webmanifest`.

### Intégration dans la box

Le Companion sert `app/interface/companion/dist`. Après un build :

```bash
# depuis ce dépôt
npm run build
# copier le contenu de dist/ vers le dépôt principal
rsync -a --delete dist/ ../Milescorp/app/interface/companion/dist/
```

Puis reconstruire l'ISO (`hardware/packages/usb-installer/build-local.sh`) ou
mettre à jour la box.

## Structure

```
src/
├── App.tsx              routes (lazy) + garde de porte
├── index.css            design system Tailwind v4 (@theme, glass, blobs, bento)
├── styles.css           CSS hérité, isolé dans @layer legacy (en cours de purge)
├── components/          Layout (coque), ui, BootFilm, QrScanner…
├── pages/               17 écrans (accueil, conversation, missions, mémoire,
│                        routines, boîtier, fournisseurs, réglages, réseau,
│                        journal, dev, connexion, porte, appairage, présentation)
├── api.ts               client typé de l'API Companion
├── auth.tsx             session, thème, porte
└── useReveal.ts         apparition au scroll (IntersectionObserver)
```

## Direction visuelle

**« cockpit lumineux »** — un poste de contrôle dense posé sur un fond vivant.

- **Bento** 12 colonnes, cartes `rounded-card` (24 px), boutons pilule.
- **Verre** : `bg-white/65 + backdrop-blur-xl + border-white/10`.
- **Fond** : mesh radial indigo/cyan/corail + 3 blobs `blur(80px)` animés 14-18 s.
- **Typo** : Jost 700/800, `tracking-tight` sur les titres, chiffres tabulaires.
- **Mouvement** : reveal `y:18→0`, hover `-4 px`, sheet mobile en spring.
- **Accessibilité** : contrastes ≥ 4.5:1, focus visible, cibles ≥ 44 px,
  `prefers-reduced-motion` respecté (blobs figés, apparitions instantanées).

## Règles du dépôt

1. Aucune ressource chargée depuis Internet à l'exécution.
2. Un écran doit gérer **vide / chargement / erreur / succès**.
3. Jamais de donnée inventée : un capteur indisponible affiche sa raison.
4. Le secret (jeton, clé, PSK) ne passe jamais par le navigateur.
5. `npm run build` doit rester vert avant tout commit.

## Formulaire de contact (préversion Freebuff)

Sur la préversion (`https://miles-companion-cumkw0-preview.freebuff.site`), les
messages du formulaire sont toujours enregistrés dans la base D1
`contact_messages`. Si le secret Worker `BREVO_API_KEY` est défini, une
notification e-mail part aussi vers `contact.sellisphere@hotmail.com` (Brevo) ;
sinon rien n'est perdu : les messages se relisent avec la commande ci-dessous.
Pour les relire ou les exporter :

```bash
node scripts/read-contact-messages.mjs                    # liste lisible (date, sujet, nom, e-mail, message)
node scripts/read-contact-messages.mjs --out=messages.csv # export CSV pour tableur (UTF-8)
```

Procédure complète, clé de lecture et dépannage :
[`docs/CONTACT_PREVERSION.md`](docs/CONTACT_PREVERSION.md).
Sur Netlify (site public), le formulaire reste pris en charge par Netlify Forms.
La préversion tient aussi un compteur public de partages (`GET/POST /api/share`,
table D1 `shares`), conservé pour compatibilité : la page publique ne l'affiche
plus.

## Page publique : film, 5 plans et votes

- **Page publique** (`/`) : film en 5 plans piloté au défilement, style Apple
  (fond clair `#f5f5f7`, texte `#1d1d1f`, accent unique `#0066cc`, police Plus
  Jakarta Sans auto-hébergée dans `public/assets/fonts/`). Un plan par écran :
  0 accueil, 1 particuliers (« Vos données sortent-elles ? »), 2 maîtrise
  (« Qui décide ? Vous. »), 3 entreprises (« Et pour une équipe ? »), 4 essai
  (« Prêt à essayer ? »). Puis « Ça vous a plu ? » (vote réel), contact replié
  et pied de page. Pas de compte en ligne.
- **Boutons** : « Rejoindre votre box » (plans 0 et 4, barre du haut) ouvre
  `/connexion` (adresse locale ou QR code) ; « Découvrir la box » (plans 0 et 4)
  fait défiler la page jusqu'au plan 1.
- **Boîtier en 3D** : `src/components/BoxStage.tsx` (Three.js + GLTFLoader
  chargés à la demande) affiche `public/assets/models/miles-box.glb` dans une
  scène collée plein écran, derrière le texte des plans. La caméra, la rotation
  et le faisceau lumineux suivent le défilement (`useScroll`, `useTransform`,
  `useSpring`). Le rendu studio `box-hero-light-*.webp` sert d'image d'attente ;
  avec `prefers-reduced-motion`, seule cette image fixe est affichée (aucune
  scène 3D). Les inserts des plans 2 et 3 sont les rendus studio `box-detail`
  et `box-inside`.
- **Retouche du boîtier** : `scripts/build-box-model.py` (Blender 5.3, headless)
  reconstruit le modèle depuis les STL (`Boîte.stl`, `Couvercle.stl`) : matière
  `MilesBlue` (#0a1fd0) mate/satinée légèrement texturée (rugosité 0,42
  modulée, coat 0,06, bump de bruit 220), coins adoucis (biseau 1,2 mm,
  3 segments), monogramme du couvercle conservé en relief. Sorties :
  `renders/miles-box.blend` et `public/assets/models/miles-box.glb`. Voir
  [`docs/RENDER_NOTES_3D.md`](docs/RENDER_NOTES_3D.md). Les trois rendus studio
  `box-{hero,detail,inside}-light-*.webp` et `og-miles-box.jpg` n'ont pas été
  refaits ; aucune photo réelle n'est utilisée.
- **Votes** : `GET/POST /api/vote`. À la première lecture, le serveur (Worker
  Freebuff ou fonction Netlify) remet au navigateur un identifiant aléatoire
  signé dans un cookie `HttpOnly` (`miles_voter`, `SameSite=Lax`, 1 an) : un
  seul vote par navigateur, modifiable à tout moment (`upsert` par visiteur)
  ou retirable en renvoyant `{ "vote": "none" }` (clic à nouveau sur le même
  pouce). La réponse publique vient de la base : `up`, `down`, `total`,
  `myVote`, `myStamp`, `firstVoteAt`, `lastVoteAt` et les 4 derniers votes
  horodatés (`recent`). La page affiche ces horodatages réels (depuis quand les
  votes sont ouverts, dernier vote, derniers votes) et refuse un vote sans
  cookie valide (401). Secret de signature : variable `VOTE_SECRET` si définie,
  sinon une clé aléatoire créée dans D1 (`meta.vote_secret`) ou dans Netlify
  Blobs (`meta/vote-secret`). Un script de test peut lire les totaux avec
  `GET /api/vote` ; il ne peut pas voter sans le cookie signé.
- **Départ à zéro** : aucune donnée de démonstration n'est livrée avec le site.
  Tant qu'aucun vote réel n'existe, la carte affiche « Aucun vote pour l'instant.
  Soyez la première personne à voter. », sans date d'ouverture ni dernier vote
  (pourcentage « — ») ; le compteur de partages affiche « Soyez la première
  personne à partager la page. ».
- **Remise à zéro des compteurs** (avant publication ou après des essais) :
  `node scripts/reset-public-counters.mjs`. La commande appelle
  `POST /api/admin/reset-counters` sur la préversion (clé `CONTACT_READ_KEY`,
  en-tête `Authorization: Bearer …`) et supprime votes, partages, visites de
  parrainage et fenêtres de limitation ; les messages de contact ne sont pas
  touchés. Les données étant en base (D1), la purge reste acquise après un
  redéploiement et la commande peut être relancée à tout moment. Détails :
  [`docs/CONTACT_PREVERSION.md`](docs/CONTACT_PREVERSION.md).
- **Suppression des messages de contact** (nettoyage des essais) :
  `node scripts/delete-contact-messages.mjs`. La commande appelle
  `DELETE /api/contact/messages` sur la préversion (même clé `CONTACT_READ_KEY`)
  et vérifie qu'il reste 0 message ; votes et partages ne sont pas touchés.

## Feuille de route

- [ ] Purger `styles.css` (reste `BootFilm` et `QrScanner`).
- [x] Palette de commandes (Ctrl/⌘+K).
- [x] Squelettes de chargement (tableau de bord).
- [ ] Balayage 390 px + Lighthouse.
- [x] Thème système par défaut (`prefers-color-scheme`).

## Licence

Code propriétaire Miles. Polices Jost, JetBrains Mono et Plus Jakarta Sans sous SIL OFL 1.1.

## Page publique cinématique (2026-12-21)

La vitrine publique (`/`, `/presentation`, `/soutenir`) utilise un thème sombre
cinématographique (noir/bleu/violet, Fraunces, canvas 2D de poussières et rubans,
scène 3D réelle `miles-box.glb`, ouverture automatique MILES puis LANCER).

Variables optionnelles (voir `.env.example`) :

- `VITE_CONTROL_BOX_URL` : URL publique du cockpit pour le bouton « Contrôler la box »
  (si vide, un panneau « bientôt disponible » est affiché).
- `VITE_SUPPORT_DONATION_URL` : lien externe de cagnotte/don.
- `VITE_CONTACT_ENDPOINT` : endpoint POST du formulaire de contact (si vide, aucun
  message n'est envoyé ni stocké).

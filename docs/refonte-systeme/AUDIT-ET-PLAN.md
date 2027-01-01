# Audit du site public MILES et plan — page « Système MILES / sous le capot »

- **Date de l'audit** : 1er janvier 2027 (UTC 15:00–15:35).
- **Périmètre** : site public `C:\Users\StanC\Desktop\miles-companion-site`, preview statique `http://127.0.0.1:4181/` (serveur `e2e/static-server.mjs dist 4181`).
- **Build mesuré** : `dist/` construit avec `VITE_PUBLIC_COPY=1` le **2027-01-01T14:24:25.378Z** (`dist_hash` `ee72dd8690c74fc308059792c34e023c176410ccf51040020a56ddcb98cd6f23`, `source_hash` `61e4fdd83e73c56e69b4a37ca0e90133e78701e217a90c05fa459a397a60789c`), entrée `/app/index-C84SC57v.js`, route `/app/Presentation-B8dYYVm5.js`, CSS `/app/cinematic-DQjYkJOG.css`.
- **Aucun fichier source du site n'a été modifié par cet audit.** Seul le présent rapport a été créé.
- **Note d'état du dépôt** : pendant l'audit, le worktree contenait des modifications non commitées et non incluses dans le build mesuré (`src/pages/Systeme.tsx`, `src/pages/systeme.css`, modifications de `src/App.tsx`, `src/components/PublicChrome.tsx`, `src/pages/Presentation.tsx`, `src/pages/presentation.css`, scripts `e2e/.qa-temp-systeme*.mjs`). Elles n'ont pas été touchées. Une lecture de ce brouillon est faite en §5.8 (sans que le build mesuré en dépende).

---

## 1. Méthode de mesure

### 1.1 Outils et environnement

| Élément | Valeur |
|---|---|
| Node | v26.13.0 |
| Playwright | 1.65.2 (Chromium 159.0.8154.6, `ms-playwright/chromium-1255`) |
| Lighthouse | 13.9.1 (CLI, JSON, catégories performance / accessibilité / best-practices / SEO) |
| Lancement Chromium (Playwright) | headless, flags GPU : `--enable-gpu --ignore-gpu-blocklist --use-angle=d3d11` (NVIDIA GeForce RTX 3050 Ti Laptop, ANGLE D3D11, vérifié via `WEBGL_debug_renderer_info`) |
| Réseau | boucle locale `127.0.0.1` : pas de latence réseau, pas de bridage ; le serveur statique répond `Cache-Control: no-store` et **ne compresse pas** (octets transférés = taille fichier + en-têtes) |
| Contexte | neuf à chaque scénario (cache vide, service worker enregistré normalement comme en première visite) |

**Conséquence à garder en tête** : les tailles « transférées » mesurées sont les tailles réelles non compressées servies par le preview. En production Netlify, `/app/*` est mis en cache 1 an (`immutable`), `/assets/*` 1 h et le texte est compressé (gzip/brotli) ; les médias (vidéo, audio, GLB, images) pèsent le même poids. Les mesures de temps CPU sont faites sur un poste unique, en headless ; elles varient avec la charge de la machine (un autre processus écrivait/compilait dans le dépôt pendant l'audit). Toutes les valeurs ci-dessous sont des **valeurs relevées**, pas des estimations, sauf mention explicite « estimé ».

### 1.2 Scénarios et parcours

- Desktop : viewport **1440×900**, DPR 1.
- Mobile : viewport **390×844**, DPR 3, `isMobile: true`, `hasTouch: true`.
- Mouvement réduit : `reducedMotion: "reduce"` (desktop et mobile) — le site respecte aussi `html[data-motion="reduce"]`.
- Parcours pour `/` : navigation (`load`) → attente de la fin de l'ouverture (`.mc-gate` apparu puis retiré **et** `main.mp` sans `inert`) → stabilisation 1,5–2,5 s → **snapshot « après ouverture »** (1er écran, avant tout défilement) → défilement par paliers (≈ 600–750 px) jusqu'en bas → stabilisation → **snapshot « après scroll »**.
- Parcours pour `/carte`, `/soutenir`, `/partenaires`, `/apercu` : même principe (ces pages n'ont pas d'ouverture plein écran, sauf `/apercu` qui rejoue le rideau dans l'onglet A).
- Mesures embarquées avant les scripts de page :
  - `PerformanceObserver` : `paint` (FCP), `largest-contentful-paint` (toutes les entrées), `layout-shift` (somme des `value` avec `hadRecentInput === false`), `longtask` (> 50 ms).
  - **TBT** = Σ max(0, durée_longue_tâche − 50 ms) sur la fenêtre de chargement (avant toute interaction). Ce n'est pas le TBT Lighthouse simulé ; c'est un TBT observé en conditions réelles locales.
  - `PerformanceResourceTiming` : `transferSize` (octets sur le fil, en-têtes compris), `encodedBodySize`, `initiatorType`, nom.
  - Événements Playwright `request`/`response`/`requestfinished` pour compter les requêtes (doublons compris) et lire `content-length`.
- Lighthouse :
  - Mobile : réglage par défaut (émulation mobile, throttling simulé slow 4G : RTT 150 ms, ↓ 1,47 Mbit/s, CPU ×4), flags `--headless=new --enable-gpu --ignore-gpu-blocklist --use-angle=d3d11`.
  - Desktop : `--preset=desktop` (CPU ×1, ↓ 10 Mbit/s simulé).
  - Les captures Lighthouse s'arrêtent avant le téléchargement complet des médias ; le `total-byte-weight` Lighthouse (≈ 1,3 Mo) **ne représente donc pas** le poids complet de la page — se référer au tracé Playwright complet (15–20 Mo).

### 1.3 Limites

- Une seule machine, pas de mobile physique, pas de réseau 4G réel.
- Les chiffres de temps (gate, FCP, TBT) varient d'un run à l'autre selon la charge (gate desktop mesuré entre 13,9 s et 23,9 s ; les octets, eux, sont stables à l'octet près : 15 128 310 o au 1er écran).
- Lighthouse mobile a basculé sur le **repli texte/WebGL** de l'ouverture (élément LCP `.mc-word-fallback`, « MILES ») ; un second run Lighthouse sans flags GPU a échoué (`performance: null`, TBT 32,6 s). Ces chiffres Lighthouse sont donc à lire comme un signal sur le chemin dégradé, pas comme une vérité terrain.
- Le build mesuré ne contient pas le brouillon `/systeme` en cours : aucun chiffre du présent audit ne concerne cette page (budget et tailles du brouillon sont donnés à part, en §5.8).

---

## 2. Résultats mesurés

### 2.1 Accueil `/` — vue d'ensemble

| Scénario | Contenu utilisable (fin d'ouverture) | FCP | LCP | CLS (après ouverture → après scroll) | TBT (après ouverture → après scroll) | Ressources (ouv. → scroll) | Poids transféré (ouv. → scroll) |
|---|---|---|---|---|---|---|---|
| **Desktop 1440×900** | **15,28 s** (13,9–23,9 s selon charge) | 4,72 s | **14,00 s** (IMG `box-hero-transparent-1600.webp`) | 0,023 → **0,054** | **7 851 ms** (22 longues tâches) → 9 100 ms (43) | 51 → 59 | **15,13 Mo → 20,56 Mo** |
| **Mobile 390×844** | **13,83 s** (13,8–20,6 s) | 3,42 s | 4,52 s (poster vidéo) puis 12,34 s (image boîtier, 2ᵉ relevé) | 0,034 → **0,068** | **4 835 ms** (8) → 5 295 ms (21) | 51 → 59 | **7,31 Mo → 12,28 Mo** |
| **Réduit, desktop** | **8,63 s** | 2,84 s | 3,38 s (SPAN « MILES ») | 0,000 → **0,000** | 2 003 ms (4) → 2 003 ms (4) | 45 → 53 | **3,52 Mo → 7,60 Mo** |
| **Réduit, mobile** | **10,13 s** | 4,56 s | 5,34 s (SPAN « MILES ») | 0,000 → **0,000** | 3 843 ms (7) | 45 → 53 | **3,52 Mo → 5,27 Mo** |

Précisions :

- « Contenu utilisable » = instant où `.mc-gate` est retiré et où `main.mp` n'a plus `inert` (le contenu est auparavant inatteignable au clavier et aux lecteurs d'écran).
- Desktop, LCP : le navigateur enregistre d'abord le lien « Passer l'ouverture » à 5,75 s (petit élément), puis l'image du boîtier à **13,996 s** (élément LCP final).
- Mobile, LCP : le poster de la vidéo est retenu à 4,52 s, puis l'image du boîtier (chargée après le dévoilement) devient LCP à 12,34 s dans le second relevé.
- Mouvement réduit : ni vidéo, ni `three.module`, ni GLB ne sont chargés (économie réelle d'environ 10,9 Mo), **mais** le rideau reste affiché 8,6 s (voir §3.2) et la musique continue de se télécharger (2,19 Mo avant scroll, 6,28 Mo après).
- TBT desktop : les 6 plus grosses longues tâches sont 2 035 ms (t≈1,3 s), 1 762 ms (t≈12,1 s), 1 157 ms (t≈4,1 s), 811 ms (t≈5,8 s), 653 ms (t≈3,4 s), 561 ms (t≈0,8 s).

### 2.2 Accueil `/` — décomposition du poids du 1er écran (desktop, après ouverture, 51 ressources)

| Poste | Requêtes | Octets transférés | Part | Détail |
|---|---:|---:|---:|---|
| Vidéo d'ouverture | 1 | **9 390 127** (9,39 Mo) | **62,1 %** | `miles-intro-v2-1440p.mp4` (fichier 9 389 827 o, 2560×1440, 6,2 s). Le `.webm` 5,44 Mo n'est jamais demandé par Chromium (H.264 choisi en 1er). |
| Audio (musique) | 2 | **3 210 180** (3,21 Mo) | **21,2 %** | Piste d'ouverture `sub_clair-trap-instrumental.mp3` téléchargée par `Soundtrack` dès le montage (2 requêtes Range). |
| JavaScript | 31 | **1 502 902** (1,50 Mo) | 9,9 % | `three.module` 753 397 ; `index` 365 299 ; `Soundtrack` 119 442 ; `FoldText` 79 167 ; `Presentation` 53 109 ; `GLTFLoader` 47 005 ; 25 autres chunks (dont `useFilm` 15,7 Ko, `SupporterCard` 15,2 Ko, `PublicActionGate` 14,8 Ko…). |
| CSS | 4 | **205 127** (205 Ko) | 1,4 % | `cinematic-DQjYkJOG.css` 187 491 (182,8 Ko min, 34,1 Ko gzip) + `FoldText-*.css` 14 849 + 2 petites feuilles. |
| GLB | 2 | **396 960** (397 Ko) | 2,6 % | `miles-box.glb` 198 480 o **demandé deux fois** (deux `BoxStage` : héros + chapitre film). |
| Images | 4 | **204 754** (205 Ko) | 1,4 % | `box-hero-transparent.png` 125 700 (préchargé !), `box-hero-transparent-1600.webp` 64 900, poster vidéo 6 430, logo 7 724. |
| Polices | 5 | **217 300** (217 Ko) | 1,4 % | JetBrains Mono **TTF 112 472 o** ; Fraunces 67 680 ; Plus Jakarta Sans 400/600/700 ≈ 12 K chacun. |
| API | 2 | 960 | <0,1 % | `/api/vote`, `/api/ideas?tri=recent`. |
| **Total 1er écran** | **51** | **15 128 310** (15,13 Mo) | 100 % | **avant tout défilement**. |

**Après défilement complet** (59 ressources, relevé principal) : **20 557 144 o (20,56 Mo)**. L'ajout est presque uniquement de l'audio : `+5,43 Mo` (disco 2,30 Mo, lueur 2,14 Mo, bombinsound 0,98 Mo) ; total audio **8 638 173 o (8,64 Mo)** ; plus `/api/vote` et `/api/ideas` (≈ 0,8 Ko). Un défilement plus rapide a donné 19 869 016 o (certaines pistes déclenchées plus tard) : retenir **≈ 20 Mo**.

**Équivalent compressé (Netlify)** : les médias (vidéo 9,39 + audio 3,21 + GLB 0,40 + images 0,20 Mo) restent à ≈ 13,2 Mo ; le JS passerait d'environ 1,50 Mo brut à ≈ 0,45 Mo gzip (index 121 Ko + three 190 Ko + autres ≈ 140 Ko) et le CSS de 205 Ko à ≈ 40 Ko. Soit **≈ 13,7 Mo au 1er écran même avec compression** (calcul de conversion, non mesuré sur Netlify).

Fichiers sur disque (pour contrôle) :

| Fichier | Taille | Notes |
|---|---:|---|
| `miles-intro-v2-1440p.mp4` | 9 389 827 o (8,95 MiB) | sélectionné si largeur ≥ 900 et paysage |
| `miles-intro-v2-1440p.webm` | 5 567 267 o (5,31 MiB) | repli, jamais chargé dans les tests |
| `miles-intro-v2-720p.mp4` | 1 569 516 o (1,50 MiB) | sélectionné si largeur < 900 ou portrait (mobile : 1,57 Mo transférés) |
| `sub_clair-trap-instrumental.mp3` | 3 242 348 o | piste d'ouverture + récit |
| `sub_clair-disco-instrumental.mp3` | 3 386 348 o | piste section Miles Box |
| `miles-lueur-original.mp3` | 2 305 273 o | piste écosystème |
| `bombinsound-retro-funky-groove-2.mp3` | 1 536 812 o | piste « Construire ensemble » |
| `miles-nuit-douce-original.mp3` | 2 113 470 o | piste outro |
| `miles-box.glb` | 198 180 o (193,5 Ko) | chargé 2× sur l'accueil |
| `box-hero-transparent.png` | 125 400 o | préchargé alors que le héros utilise le WebP 64 600 o |
| `box-hero-transparent-1600.webp` | 64 600 o | élément LCP desktop |

### 2.3 Mobile 390 px

- **Poids** : 7,31 Mo au 1er écran (51 ressources) → 12,28 Mo après scroll (59). La seule économie par rapport au desktop est la vidéo 720p (1,57 Mo au lieu de 9,39 Mo) : **tout le reste est identique** (même JS 1,50 Mo, même CSS 205 Ko, mêmes polices 217 Ko, même GLB ×2 397 Ko, mêmes images, même audio 3,21 Mo → 8,18 Mo).
- **Temps** : ouverture 13,8 s ; FCP 3,4 s ; TBT 4,8 s → 5,3 s (9 → 15 longues tâches au 2ᵉ relevé) ; CLS 0,034 → 0,068.
- **Débordement horizontal** : aucun (`scrollWidth = clientWidth = 390`).
- **Hauteur de page** : **16 945 px**, soit ≈ 20 écrans de 844 px ; desktop 15 332 px (≈ 17 écrans).
- **En-tête à 390 px** : la navigation n'affiche que « Nous soutenir », « Ma carte », « Partenaires » ; **« Le récit » et « La Miles Box » sont masqués**, ainsi que le bouton **« Contrôler la box »** (CTA principal). Les boutons « Animations » et « Son » sont réduits à des icônes de **34×34 px** (sous la cible tactile recommandée de 44×44 px) ; les liens de nav mesurent 34 px de haut.
- **Animations** : 30 animations en cours après l'ouverture (dont 2 `mp-sound-pulse`, `mp-film-grain`, transitions de révélation…), 10 `<canvas>` présents dans le DOM (LiquidChrome 390×844, GlowCursor 390×844, LightRays 390×1026, 2× StarBorder, 2× BoxStage `mp-box-canvas`, ElectricBorder, etc.).
- **Révélations** : 34 éléments `[data-reveal]` au chargement ; 8 restaient en attente et 2 étaient encore à `opacity: 0` après un défilement par paliers de 700 px (rythme du test), ce qui suggère une cascade de révélation qui peut retarder du contenu sur mobile.
- **Réduit mobile** : ouverture **10,13 s** (contre 13,83 s en mouvement normal), pas de vidéo/three/GLB, mais 3,52 Mo → 5,27 Mo (audio compris) et TBT 3,84 s.

### 2.4 `prefers-reduced-motion`

- Le mode réduit coupe bien : vidéo d'ouverture (remplacée par le mot DOM), `three.module`, GLB, WebGL (`html[data-motion="reduce"] .mp-liquid-bg { display:none }`), Lenis/ScrollTrigger. Les canvas `LiquidChrome` et `GlowCursor` sont créés mais en 0×0 ; `star-border` et `light-rays` restent dessinés.
- **Mais** : le contenu n'est libéré qu'à **8,63 s** (desktop) / 10,13 s (mobile). Cause dans `CurtainReveal.tsx` : en mode réduit le `<video>` n'est pas rendu, donc `handleFilmReady` n'est jamais appelé, `filmMode` reste `"loading"` et le minuteur `FILM_WAIT = 4000 ms` laisse passer 4 s avant `bootTimedOut` → démarrage de la timeline réduite (800 ms + fondu 500 ms). C'est **4 secondes d'attente inutile**.
- La musique n'est pas coupée par le mode réduit : 2,19 Mo avant scroll, 6,28 Mo après.
- `prefers-reduced-motion` n'est pas la seule barrière : le bouton manuel « Animations » écrit `miles-motion` puis fait `window.location.reload()` ; comme le rideau n'est pas sauté au rechargement, **changer le mode relance toute l'ouverture** (≈ 15 s en plein mouvement, ≈ 8,6 s en réduit).

### 2.5 Autres pages publiques (desktop 1440×900, sauf mention)

| Page | Ouverture / contenu | FCP | LCP | CLS | TBT observé | Ressources | Poids transféré | Contenu clé |
|---|---|---|---|---:|---:|---:|---:|---|
| `/carte` | 1,40 s | 4,34 s | 4,34 s (IMG forêt) | 0,0001 | 531 ms | 41 | **3,58 Mo** (3,41 MiB) | Forêt image + carte de soutien (avis vérifié → carte PNG). Contient **2,19 Mo d'audio** auto + un chunk JS `use-reduced-motion-*.js` de **120,2 Ko** (en plus de `index` 356 Ko). Mobile : 3,41 Mo, ouverture 1,64 s. |
| `/soutenir` | 0,96 s | 2,30 s | **9,16 s** (SPAN animé « connaître ») | 0,048 | 364 ms | 33 | **2,06 Mo** | Hero + raisons de soutenir + formulaire + FAQ. Audio 1,07 Mo. |
| `/partenaires` | 1,03 s | 2,38 s | **9,51 s** (SPAN animé « partenariat ») | **0,117** | 1 493 ms | 40 | **1,03 Mo** | Hero + offres + feuille de route + kit presse + FAQ + formulaire. Audio non déclenché (300 o). |
| `/apercu` | **12,05 s** (onglet A rejoue le rideau) | 2,04 s | 2,04 s (VIDEO) | 0,0001 | 1 894 ms | 30 | **10,67 Mo** | Page de prévisualisation interne (5 onglets A–E) **publique, dans `sitemap.xml`**, route dans `PUBLIC_PATHS`. L'onglet A rejoue le film 1440p (9,39 Mo) automatiquement. |

Constats sur ces pages :

- Les LCP de `/soutenir` (9,16 s) et `/partenaires` (9,51 s) sont des **titres animés en flou** (`data-split` + blur) : visuellement le texte est là avant, mais le navigateur ne considère le LCP atteint qu'à la fin de l'animation.
- `/carte` charge 2,19 Mo d'audio sans action utilisateur, et un chunk de 120 Ko (`use-reduced-motion-*.js`) qui n'existe pas sur l'accueil.
- `/apercu`, accessible publiquement et indexable, coûte 10,67 Mo pour une page de démonstration interne ; c'est le 2ᵉ plus gros poids du site.
- `Soundtrack` est monté par `PublicHeader` sur **toutes** les pages publiques (`<Soundtrack />` ligne 79 de `PublicChrome.tsx`) avec `useState(true)` : la musique est « activée par défaut », tente l'autoplay et télécharge les pistes même quand le navigateur la bloque (repli muet).

### 2.6 Lighthouse 13.9.1 (résultats complets)

| Métrique | Mobile (défaut, slow 4G simulé, CPU ×4) | Desktop (`--preset=desktop`) |
|---|---:|---:|
| Score Performance | **0,30** | **0,56** |
| FCP | 3,02 s | 0,24 s |
| LCP | **17,84 s** | 2,26 s |
| TBT | **64 876 ms** | 823 ms |
| CLS | 0 | 0 |
| Speed Index | 49,56 s | 2,21 s |
| Time to Interactive | 70,03 s | 2,69 s |
| Poids total (Lighthouse, capture partielle) | 1,29 Mo | 1,32 Mo |
| Travail thread principal | 104,4 s | 2,47 s |
| Bootup JS | 17,0 s | 1,64 s |
| JS inutilisé | 253 Kio (index 44 %, Soundtrack 54 %, FoldText 40 %) | 253 Kio |
| CSS inutilisé | 134 Kio (cinematic 66 %, FoldText 89 %) | 124 Kio |
| Accessibilité / Best-practices / SEO | **1,00 / 1,00 / 1,00** | **1,00 / 1,00 / 1,00** |
| Élément LCP | `.mc-word-fallback` « MILES » (repli, la vidéo n'a pas été retenue) | non détaillé |

**Lecture** : le CPU headless amplifie fortement le coût du WebGL/LiquidChrome sous throttling ×4 (TBT 64,9 s, thread principal 104 s) ; le run mobile a pris le chemin de repli (pas la vidéo 9,39 Mo). Ces chiffres ne doivent pas être opposés tels quels aux 4,8 s de TBT observés sans bridage sur mobile. Ils convergent en revanche sur le diagnostic : **le coût CPU/JS de l'ouverture + du WebGL est hors budget**, et Lighthouse ne voit même pas les 9,39 Mo de vidéo quand le repli se déclenche. Un run sans flags GPU a échoué (`performance: null`, TBT 32,6 s) : ne pas citer de score unique sans préciser l'environnement.

---

## 3. Facteurs de lenteur identifiés

### 3.1 Poids réseau (mesuré)

1. **Film d'ouverture 1440p : 9,39 Mo** (62 % du 1er écran desktop). 6,2 s de vidéo à 2560×1440 pour un rideau de 9,65 s. Le `.webm` 5,44 Mo ne sert que de repli.
2. **Musique automatique : 3,21 Mo dès l'ouverture, 8,64 Mo après scroll** (42 % du poids total). 5 pistes MP3 de 1,5 à 3,4 Mo ; chaque changement de section déclenche un téléchargement (Range 206) puis crossfade. `Soundtrack.tsx` crée `new Audio()` avec `enabled = true` par défaut et `preload = "metadata"`, mais la lecture immédiate tire tout le fichier.
3. **GLB chargé deux fois** (héros + chapitre film) : 2 × 198 Ko.
4. **Préchargement PNG inutile** : `Presentation.tsx` précharge `box-hero-transparent.png` (125 Ko) alors que le rendu utilise `box-hero-transparent-1600.webp` (65 Ko) ; l'image PNG n'est pas utilisée dans le héros mesuré.
5. **Police mono en TTF : 112 Ko** (JetBrains Mono), soit plus que Fraunces (67 Ko) ; les 5 polices pèsent 217 Ko.
6. **`/apercu`** rejoue les 9,39 Mo du film → 10,67 Mo, et figure dans le sitemap.
7. **Toutes les pages publiques** montent `Soundtrack` : `/carte` 2,19 Mo d'audio, `/soutenir` 1,07 Mo.

### 3.2 Blocage de l'information et accessibilité

1. **Le contenu est `inert` + `aria-hidden` pendant toute l'ouverture** (`Presentation.tsx` lignes 334–335, `gateActive`) : 15,3 s desktop, 13,8 s mobile en moyenne, jusqu'à 23,9 s sous charge. Un lecteur d'écran ou un utilisateur clavier n'atteint rien avant la fin ; le seul recours est le lien « Passer l'ouverture » ou « Aller au contenu ».
2. **Attente avant le départ du rideau** : `ready` attend `document.readyState === "complete"`, `document.fonts.ready`, le préchargement de 2 images, 220 ms minimum, puis 2 `requestAnimationFrame` (lignes 133–177). Le FCP n'arrive qu'à 4,7 s (desktop) / 3,4 s (mobile) et le splash « Préparation de votre site… » peut devenir l'élément LCP (observé par Lighthouse mobile au 1er run : `boot-splash-sub`).
3. **`prefers-reduced-motion` : 4 s perdues** dans `FILM_WAIT` (voir §2.4) ; le rideau ne disparaît qu'à 8,6 s.
4. **Bouton « Animations »** : `window.location.reload()` sans mémoriser « ouverture déjà vue » → rejoue le rideau.
5. **Titres animés en flou** (`useFilmEffects` : `[data-split]` + blur) : LCP mesuré à 9,2–9,5 s sur `/soutenir` et `/partenaires` alors que le FCP est à 2,3 s.
6. **Navigation mobile** : liens essentiels et CTA masqués sous 480 px ; boutons 34×34 px.

### 3.3 CPU, JS et animations

1. **`three.module` 753 Ko + `GLTFLoader` 47 Ko + `BoxStage`** : chargés dès le dévoilement (avant la fin du rideau), deux scènes WebGL (`mp-box-canvas` 960×720 et 1240×756) + `LiquidChrome` plein écran (1440×900) + `GlowCursor` + `LightRays` + `ElectricBorder` + 5 `StarBorder` = **10 canvas** dans le DOM, 30 animations actives.
2. **TBT observé 7,9 s (desktop) / 4,8 s (mobile)** ; 22 puis 43 longues tâches ; les deux plus grosses (2,0 s vers 1,3 s ; 1,8 s vers 12,1 s) correspondent à l'initialisation du script d'entrée + du rendu WebGL (LiquidChrome/BoxStage) — coût GPU/compilation de shaders.
3. **Bundle d'entrée** `index-*.js` : 356 Ko brut (121 Ko gzip), 44 % inutilisé par Lighthouse. `Soundtrack` (119 Ko), `FoldText` (79 Ko), `Presentation` (53 Ko) sont des chunks séparés mais préchargés/chargés tôt (modulepreload route + composants utilisés dès le héros).
4. **CSS** : `presentation.css` (8 516 lignes, 189 Ko source) + `cinematic.css` (3 207 lignes, 73,5 Ko source) → **182,8 Ko minifiés** (34,1 Ko gzip) et **66 % inutilisé** (124–134 Kio). `presentation.css` contient d'abord un thème clair (~38 Ko, lignes 1–1779) entièrement surchargé par le thème sombre cinématique à partir de la ligne 1780, puis de nombreux blocs de surcharges.
5. **Effets JS lourds** : `useFilmEffects` ajoute un écouteur `pointermove` sur toute la page qui appelle `getBoundingClientRect()` à chaque mouvement pour spotlight/magnétisme ; Lenis + GSAP ScrollTrigger + `BoxFilm` (rAF au scroll) + révélations IntersectionObserver (34 éléments) + `ThirdCardReveal` + `IdeaBoard` (`/api/vote` appelé 3 fois par chargement complet).
6. **Chunk `use-reduced-motion-*.js` de 120 Ko** chargé sur `/carte` et `/apercu` (absent de l'accueil).

### 3.4 Ce qui marche déjà bien (à préserver)

- Lighthouse : **Accessibilité, Best-practices et SEO à 100** sur l'accueil (desktop et mobile).
- Aucun débordement horizontal à 390 px ; CLS initial faible (0,023 desktop) ; `prefers-reduced-motion` désactive bien WebGL/vidéo/Lenis ; pas de dépendance réseau tierce ; polices auto-hébergées ; largeur d'écran correctement gérée ; design cinématique cohérent et reconnaissable.

---

## 4. Contenu existant et faits autorisés

### 4.1 Ce que le site public raconte aujourd'hui (`Presentation.tsx`, `PublicChrome.tsx`, pages)

- **Header** (`PublicChrome.tsx`) : logo MILES, nav « Le récit » (`/#recit`), « La Miles Box » (`/#miles-box`), « Nous soutenir », « Ma carte », « Partenaires » ; à droite bouton « Animations » (bascule + reload), bouton « Son » (Soundtrack), CTA « Contrôler la box » (modale). Footer : mêmes liens + Confidentialité, e-mail, code du site (GitHub), haut de page.
- **Accueil `/` et `/presentation`** (même composant `PresentationPage`, route lazy) :
  - Ouverture `CurtainReveal` : film 1440p (desktop) / 720p (mobile) 6,2 s + timeline GSAP 9,65 s, miniature du site qui grandit.
  - Héros : « Deux idées. Une ambition commune. » + lead (intelligence locale, boîtier physique, interface de contrôle, Stan et Adam, en construction) + 3 CTA (Découvrir le récit / Contrôler la box / Obtenir ma carte) + `BoxStage` 3D + LightRays.
  - `ScrollMarquee`.
  - 01 Deux idées (Stan, Adam, concours, écosystème).
  - 02 Deux créateurs (Stan = intelligence + site ; Adam = conception et construction physique de la Miles Box) + citation épinglée.
  - 03 La Miles Box : prototype fonctionnel (mémorise, interagit), évolution vers actions sur l'ordinateur ; boîtier conçu en 3D et imprimé, mises à jour successives ; **chapitre film** `BoxFilm` (3D pilotée au scroll, 3 légendes : boîtier fermé, couvercle, coque ouverte) ; **architecture PC + ESP32** (PC : intelligence, mémoire, traitement, tâches ; ESP32 : capteurs/composants → PC) ; « Vos données restent chez vous » ; matériel : boîtier imprimé 3D + monogramme, architecture PC + ESP32 en place, évolutions (boutons, LED, micro, haut-parleur, caméra, capteurs de proximité).
  - 04 L'écosystème MILES : 3 cartes (MILES « Prototype fonctionnel : échanges textuels et mémoire ; actions sur l'ordinateur annoncées » ; Miles Box « Mises à jour à venir » ; Miles Companion « En construction ») ; panneau ElectricBorder « Cockpit Miles Companion » (cockpit fonctionne sur la box via accès privé Tailscale, URL publique à venir) ; statut projet : Aujourd'hui (échanges textuels + mémoire), En cours (assemblage box + Companion), Prochainement (actions sur l'ordinateur), Pas encore (fonctions vocales non commencées ; caméra et actions physiques non opérationnelles).
  - 05 Construire la suite ensemble : texte soutien, `ThirdCardReveal` (cartes Stan/Adam + carte visiteur), `SupportCta`, `IdeaBoard` (idées), concours INNOVÉZ, cartes contribuer (particuliers / entreprises / passionnés), CTA carte de soutien, partage, note « aucun paiement en ligne ».
- **`/carte`** : « Votre avis sur MILES. Votre carte en plus. » (avis vérifié, carte de soutien PNG).
- **`/soutenir`** : « Soutenir MILES. » (avis vérifié, financement prototype, partenariats, « Ce que nous ne proposons pas encore », contact, FAQ).
- **`/partenaires`** : « Construire MILES avec vous. » (partenariats, paliers, feuille de route, kit presse, FAQ, formulaire).
- **`/apercu`** : page d'aperçus détachés (onglets A rideau, B box & légendes, C cartes créateurs, D bande-son, E effets React Bits / LiquidChrome / GlassSurface / PixelCard / FoldText / ModelViewer).

### 4.2 Base de faits autorisée : `C:\Users\StanC\Desktop\Milescorp\docs\CAPACITES_MILES.md` (état au 2026-12-20)

Statuts définis par le document : **Validée** (confirmé en conditions réelles), **Testée** (test pertinent exécuté), **Partielle**, **Prévue**, **À vérifier**, **Non commencée**. Preuve de référence : **1 222 tests passés, 13 ignorés, 0 échec le 2026-12-20** (commit `54ef850`), compléments ciblés `test_tailscale_setup.py` (2 passed) et `test_box_apply_system_update.py` (1 passed). Dernières validations réelles box : 1.2.0 slot A, 8 services actifs, Ollama `qwen2.5:3b`, réponse « Paris » en 17,8 s (`DEC-058`), Tailscale `miles-box` `100.78.98.16` + SSH par clé (empreinte `SHA256:3Hr6xwbOcU56icULFazS10yw31ip2UVEPQF7cNkCnGQ`, 2026-12-20).

| Domaine | Faits autorisés (et statut) | À ne pas affirmer |
|---|---|---|
| **Conversation / IA** | Interface CLI validée (`miles.py`, `app/interface/cli.py`) ; fournisseur distant testé (`remote.py`, `anthropic.py`, `gemini.py`) ; sélection `--provider remote\|local` testée ; historique conservé en session + persistance disque (`ConversationTranscript`) ; erreurs de connexion claires ; **local validé : Ollama 0.40.25 + `qwen2.5:3b`, réponse « Paris » en 17,8 s à chaud** (`DEC-058`) ; fournisseur distant réel « à vérifier » (adaptateurs testés hors ligne). | Que le cloud est actif par défaut ou validé en réel ; que la réponse est toujours rapide (17,8 s est une mesure à chaud donnée). |
| **Modèle cible** | Cible 2026-12-24 (`DEC-080`) : remplacement prévu par `bonsai-2:9b` (3,2 Go Ollama, 262k contexte, tools/thinking/vision, Apache 2.0) **à installer et qualifier sur la box — aucune installation sur la box physique n'a été faite** ; replis `granite4.2:3b` (2,2 Go) ou `qwen3.5:4b` (3,3 Go). Côté PC Nexus (RTX 3050 4 Go, 15,6 Go RAM) : cible Bonsai 2.5 27B via `llama-server` PrismML, téléchargé/chargé dans le conteneur Ollama de test, pas sur la box. | Présenter Bonsai comme le modèle actuel de la box. |
| **Voix** | Vosk `vosk-model-small-fr-0.22` installé sur la box (`/var/lib/miles-data/miles/voice`) ; route `POST /api/companion/voice/transcribe` validée par HTTP Tailscale (test Piper→Vosk « bonjour je suis mille ») ; Piper `fr_FR-siwis-medium` installé ; route `POST /api/companion/voice/synthesize` validée (WAV 22,05 kHz, 75 820 octets) ; replis Web Speech API / `speechSynthesis` ; **capture micro réelle à tester, sortie audio box à tester, conversation vocale complète partielle**. | « Voix fonctionnelle de bout en bout », « Hey MILES » (prévu, non commencé). |
| **Mémoire** | `/remember`, `/memory`, `/forget <id>`, `/clear` testés ; persistance après fermeture/redémarrage testée ; mémoire avancée v3 (`DEC-025`) ; `/memory-search` + injection de contexte testées, **qualité en usage réel à évaluer** ; `/contradictions`, `/confirmer` ; `/fait`, `/hypothèse` ; personnalisation durable testée (validation réelle sur box à faire). | Une mémoire « parfaite » ou une pertinence mesurée en usage réel. |
| **Orchestrateur / missions** | Présent et testé (`app/orchestration/` : planner, executor, runner, observer, progress, store, report) ; objectif décomposé ; tâches complexes planifiées ; actions successives ; résultats vérifiés ; erreurs/retries ; reprise après interruption ; état conservé après redémarrage ; **confirmation avant actions sensibles** (`MissionAuthorizationError`, `/actions/prepare` + `/actions/execute`) ; rapport fidèle. | Que les missions tournent en autonomie sans confirmation. |
| **Outils** | Lecture/écriture de fichiers, commandes système autorisées, scripts/programmes contrôlés (politiques `policy.py`, `grants.py`), plusieurs outils dans une tâche, permissions vérifiées avant action (`fail-closed`), actions/résultats dans journaux d'audit (`audit.py`), diagnostic d'erreurs. Tous **testés**. | Qu'il n'y a aucune limite ou que tout est validé en usage réel sur la box. |
| **Sécurité / fiabilité** | `/status`, `/provider` ; conversation préservée après échec fournisseur ; filtrage des clés secrètes (`redaction.py`) ; protection contre instructions malveillantes testée ; permissions avant actions système ; durée/étapes/boucles bornées ; **coûts IA : partiel — budget d'étapes/temps dans l'orchestrateur, pas de plafond monétaire par fournisseur distant** ; persistance sans perte injustifiée ; diagnostic automatique (`/status`, diagnostics fournisseurs, `scripts/box_preflight.py`). | « Impossible de fuiter », « coûts plafonnés », « auto-réparation » (le diagnostic avancé est partiel, pas d'auto-réparation). |
| **Box — système** | Debian 13, box 1.2.0 slot A, services actifs (`miles.service`, `miles-companion`, `rauc`, `miles-ab-*`, Ollama) ; démarrage auto validé ; OTA A/B 1.2.0 validée + « Version déjà à jour » ; Tailscale + SSH par clé validés. Matériel observé le 2026-12-20 : **HP ProDesk 405 G4 Desktop Mini** (carte 8626, BIOS R24 02.09.00), **AMD Athlon PRO 200GE** (2 cœurs/4 threads, 3,2 GHz), 6,7 Gio RAM utilisables, NVMe 119,2 Go — **pas le Lenovo ThinkCentre M75q Tiny annoncé** (écart à confirmer). Santé SMART à vérifier (partiel). Refroidissement/endurance : **à vérifier, aucune campagne**. Schéma preseed `DEC-081` (ESP 512 Mo, BIOS 1 Mo, swap 4 Go, racines A/B 21 Go, MILES_DATA 10 Go, MILES_AI 12 Go, MILES_SITE 2 Go, MILES_MEDIA reste ≥ 8 Go) **à valider en QEMU avant tout déploiement**. | Nommer le modèle exact de la box ; parler du preseed comme déployé. |
| **Audio / électronique** | Micros : `CyberTrack H6` USB (carte 0) et `CX20632 Analog` (carte 2) détectés, **capture non testée** ; sorties HDMI 0/1/2 et `CX20632 Analog` détectées, **aucun haut-parleur externe détecté, lecture non testée** ; mode muet TTS prévu (pas de coupure micro matérielle) ; ESP32-S3 : paquet `hardware/packages/esp32-s3` présent, **intégration box non validée** ; télémétrie boîtier partielle ; LEDs, bouton physique, volume : **non commencés** ; caméra : `/dev/video0` et `/dev/video1` présents, **capture volontairement désactivée**, cadrage `docs/specs/CAMERA_PRIVACY_V1.md` (opt-in, LED, rétention 3 jours, clips locaux, accès tunnel) ; LG WK7 : aucune trace de compatibilité ; capteurs/extensions non testés. | « Micro et haut-parleur fonctionnent », « caméra active », « ESP32 intégré », « Maison connectée / Roomba / LG WK7 compatible ». |
| **Synthèse §11 du document** | **Validé réel** : Debian 13 + A/B 1.2.0, démarrage auto, IA locale Ollama `qwen2.5:3b`, OTA A/B 1.2.0, « Version déjà à jour », Tailscale + SSH clé, publication/app 3.5.5. **Testé auto** : conversation, mémoire, orchestrateur, outils, sécurité, commandes CLI, intégration. **Partiel** : voix navigateur, coûts IA, SSD/SMART, microphone, ESP32, preuves brutes archivées, diagnostic avancé. **Prévu / non commencé** : voix hors ligne box, haut-parleur/volume/muet matériel, LEDs/bouton, LG WK7, caméra, wake word, endurance/refroidissement. **Défauts ouverts** : `app/voice/base.py` = stub CLI ; pas de plafond monétaire distant ; revue indépendante Agent B des derniers commits (`54ef850` → `638e06b`) à demander. | — |

### 4.3 Points de vigilance éditoriale (site actuel vs faits autorisés)

1. **Contradiction de statut sur l'accueil** : le site écrit « Prochainement : actions sur l'ordinateur, annoncées pour une prochaine mise à jour » et « Pas encore : fonctions vocales non commencées » ; `CAPACITES_MILES.md` documente des **outils et un orchestrateur testés** (lecture/écriture de fichiers, commandes autorisées, scripts encadrés, confirmations, journal d'audit) et des **briques voix Vosk/Piper installées et validées par HTTP Tailscale** (micro/haut-parleur réels non testés). Il faut harmoniser ces libellés (page Système + section statut de l'accueil) pour ne pas se contredire d'une page à l'autre.
2. **Modèle** : ne parler que de `qwen2.5:3b` comme modèle validé sur la box ; Bonsai 2 9B = « à l'étude / pas encore installé ».
3. **Box** : dire « la box », « un mini-PC sous Debian 13 » ; ne pas nommer Lenovo M75q (écart matériel constaté) ni HP ProDesk comme définitif.
4. **Données** : éviter « rien ne sort jamais ». Le mode distant est sélectionnable et testé ; les affirmations autorisées sont : fonctionnement local validé sur la box, mémoire/journaux persistés localement, filtrage des secrets dans les journaux (testé), permissions et confirmations. Ne pas promettre une étanchéité cloud non démontrée.
5. **Coûts IA** : mentionner la limite « pas de plafond monétaire par fournisseur distant » si on parle de fournisseur distant.
6. **Voix / caméra / matériel** : statuts exacts ci-dessus ; ne pas citer LG WK7 ni Roomba (absents de `CAPACITES_MILES.md` ; « maison connectée » n'est qu'une cible d'architecture dans d'autres documents).
7. **Date et preuve** : afficher « Vérifié le 20 décembre 2026 » et citer les 1 222 tests / 13 ignorés avec le commit si on parle de tests.

---

## 5. Proposition : page « Système MILES / sous le capot »

### 5.1 Décision d'architecture

**Route dédiée `/systeme`, lazy-loadée, publique** (hors porte d'authentification), plutôt qu'une section de plus sur l'accueil.

- L'accueil mesure déjà **15 332 px** de haut (≈ 17 écrans) et 15–20 Mo : y ajouter le système épaissirait un parcours déjà long et partagerait le même LCP/TBT.
- Une route séparée permet un chargement à la demande (`lazy(() => import("./pages/Systeme"))`), un budget propre, et n'ajoute **rien** au chunk d'entrée ni au poids de `/`.
- Un **lien textuel discret** est ajouté dans la section architecture de l'accueil (« Voir le système MILES sous le capot → ») et dans le footer ; la page renvoie vers le récit, la box et le soutien.
- `/presentation` reste l'alias de l'accueil ; `/systeme` a son propre `title`, `description`, `canonical` et figure dans `sitemap.xml`.

Exception acceptable si le propriétaire préfère « dans le récit » : un encart de 3 puces (≤ 2 Ko HTML/CSS, sans JS) dans la section 03 après le diagramme PC + ESP32, pointant vers `/systeme`. Ne pas dupliquer le contenu détaillé sur l'accueil.

### 5.2 Architecture d'information (wireframe)

```
/systeme  (Route lazy, publique, hors ouverture film)
├─ En-tête public (variante « system », sans Soundtrack auto)
├─ #sys-hero         — H1 + lead 2 phrases + 4 chips + 2 CTA + schéma logique (HTML/SVG, 0 canvas)
├─ #sys-essentiel    — « En 30 secondes » : 3 cartes = résumé lisible en < 30 s
├─ #sys-parcours     — « De votre message à la réponse » : 5 étapes + <details> « Approfondir »
├─ #sys-briques      — « Sous le capot » : 6 cartes, chacune avec <details> natif (texte long replié)
├─ #sys-frontiere    — « Ce qui reste sur la box / ce que vous choisissez » : 2 colonnes
├─ #sys-etat         — « État réel au 20 décembre 2026 » : 3 colonnes Validé / Testé / Partiel-à venir
├─ #sys-faq          — 6 questions en <details>
├─ CTA final         — Revoir le récit · La Miles Box · Soutenir le projet
└─ Pied de page public
```

- Longueur cible : **6–8 écrans desktop / 8–10 écrans mobile**, pas plus de 300–400 nœuds DOM, titre lisible sans scroll sur 390 px (H1 ≤ 3 lignes).
- Divulgation progressive : tout ce qui dépasse le résumé tient dans des `<details>` natifs (accessibles clavier, sans JS, indexables) ; les 3 cartes « En 30 secondes » + les 5 titres d'étapes suffisent à comprendre le système.
- Ordre de lecture pour un lecteur qui vient de Reddit : promesse → résumé 30 s → trajet d'une demande → briques → frontière → état honnête → FAQ.

### 5.3 Textes prêts à intégrer (français)

> Les textes ci-dessous n'affirment rien hors de `CAPACITES_MILES.md` et de la copie existante du site. Les crochets `{…}` signalent un choix éditorial à valider.

#### A. Héros (`#sys-hero`)

- **Eyebrow** : `Le système MILES`
- **H1** : `Sous le boîtier, un système qui reste chez vous.`
- **Lead** : `MILES n'est pas seulement un dialogue : c'est une chaîne complète qui tourne sur une box Debian. La conversation, la mémoire, les missions et les journaux y restent ; l'IA locale y répond. Un fournisseur distant peut être choisi, avec le même cadre.`
- **Chips** : `IA locale sur la box` · `Mémoire persistante` · `Outils encadrés` · `Voix & caméra : en cours`
- **CTA** : `Lire l'essentiel — 30 s` (ancre `#sys-essentiel`) · `Voir la Miles Box` (`/#miles-box`)
- **Schéma « Vue logique de la box »** (4 couches, HTML/SVG, `aria-label` sur un groupe + liste équivalente lisible) :
  - `01 — Miles Companion` : interface de contrôle et de personnalisation ; accès privé à la box via Tailscale. Badge `en place`.
  - `02 — MILES` : identité, permissions, mémoire, missions ; l'assistant qui encadre chaque demande. Badge `en place`.
  - `03 — Moteur IA` : Ollama + `qwen2.5:3b` en local (validé) ; fournisseur distant optionnel (adaptateurs testés). Badge `local validé`.
  - `04 — Système & appareils` : Debian 13, mises à jour A/B, ESP32 (intégration en cours), voix. Badge `en cours`.
  - **Note** : `Schéma logique simplifié, pas un plan de câblage. Dernière vérification : 20 décembre 2026.`

#### B. « En 30 secondes » (`#sys-essentiel`)

- **Eyebrow** : `En 30 secondes`
- **H2** : `Trois repères, puis le détail.`
- **Carte 01 — Tout part de la box** : `Le prototype tourne sur une box sous Debian : IA locale, mémoire, missions et journaux. Le site public n'ouvre aucun accès à la box.`
- **Carte 02 — MILES encadre avant le modèle** : `Votre demande passe d'abord par MILES : permissions, souvenirs utiles, confirmation si l'action est sensible. Le modèle ne décide pas seul.`
- **Carte 03 — Le local d'abord** : `Ollama et qwen2.5:3b répondent sur la box (validé en réel). Un fournisseur distant peut être sélectionné ; les clés sont filtrées des journaux.`
- **Note** : `Ces trois repères suffisent. Le détail technique est replié dans les sections suivantes.`

#### C. « De votre message à la réponse » (`#sys-parcours`)

- **Eyebrow** : `Le trajet d'une demande`
- **H2** : `De votre message à la réponse.`
- **Intro** : `Cinq étapes, toujours dans le même ordre. Le détail technique reste replié pour ne pas ralentir la lecture.`
- **Étapes** (`<ol>` + rail SVG décoratif) :
  1. `Vous écrivez` — `En ligne de commande ou depuis Miles Companion, via un accès privé à la box.`
  2. `MILES encadre` — `Le fournisseur (local ou distant), les permissions, la mémoire pertinente et les limites sont posés avant l'appel au modèle.`
  3. `Le modèle répond` — `Par défaut, le modèle local installé sur la box : Ollama + qwen2.5:3b (réponse « Paris » en 17,8 s à chaud).`
  4. `Les outils agissent` — `Fichiers, commandes autorisées, scripts encadrés : le droit est vérifié avant l'action ; les actions sensibles demandent confirmation.`
  5. `MILES rend compte` — `Ce qui a été fait, ce qui a échoué et ce qui reste à faire ; les actions sont journalisées sans secret.`
- **`<details>` : `Approfondir : ce que le cadre garde en main`**
  - `Permissions vérifiées avant action ; refus par défaut (fail-closed).`
  - `Confirmation obligatoire avant une action sensible ; durée, étapes et boucles bornées.`
  - `Erreurs et reprises gérées ; mission interrompue reprise au redémarrage.`
  - `Clés et secrets masqués dans les journaux et en-têtes (testé).`
  - `Limite connue : pas de plafond monétaire par fournisseur distant.`

#### D. « Sous le capot » — 6 cartes (`#sys-briques`)

- **Eyebrow** : `Sous le capot`
- **H2** : `Six briques, un seul système.`
- **Intro** : `Chaque carte dit ce qui est validé, testé ou encore à venir. Ouvrez « En savoir plus » pour le détail.`

1. **Architecture locale & box** — `Une box Debian 13, des services relancés au démarrage, des mises à jour A/B testées.`
   - `<details>` `En savoir plus` :
     - `Debian 13, version 1.2.0 en slot A ; services miles.service, miles-companion, rauc, Ollama actifs au démarrage (validé).`
     - `Mise à jour A/B 1.2.0 validée, y compris le cas « Version déjà à jour ».`
     - `Accès distant privé par Tailscale (miles-box) et SSH par clé, validés le 20 décembre 2026.`
     - `Schéma de stockage cible à valider en QEMU : racines A/B, données, IA, site, médias à rétention courte.`
     - `Encore à vérifier : santé SMART du SSD, tenue thermique en usage prolongé.`
2. **IA locale** — `Ollama 0.40.25 avec qwen2.5:3b : le modèle local validé sur la box.`
   - `<details>` :
     - `Réponse « Paris » en 17,8 s à chaud (mesure du 20 décembre 2026).`
     - `Un fournisseur distant peut être sélectionné au lancement (--provider remote|local) ; adaptateurs Anthropic et Gemini testés hors ligne.`
     - `Évolution à l'étude : Bonsai 2 9B (3,2 Go), pas encore installé sur la box ; replis prévus : granite4.2:3b ou qwen3.5:4b.`
3. **Mémoire** — `Une mémoire qui survit à la fermeture, avec des règles pour distinguer le sûr du supposé.`
   - `<details>` :
     - `/remember, /memory, /forget, /clear testés ; mémoire conservée après redémarrage (testée).`
     - `Mémoire structurée v3 : recherche (/memory-search) et injection de contexte testées ; la pertinence en usage réel reste à évaluer.`
     - `Contradictions signalées (/contradictions, /confirmer) ; faits et hypothèses séparés (/fait, /hypothèse).`
4. **Outils & missions** — `MILES peut lire, écrire, lancer des commandes autorisées et mener une mission en plusieurs étapes.`
   - `<details>` :
     - `Outils testés : lecture et écriture de fichiers, commandes système autorisées, scripts contrôlés.`
     - `Orchestrateur : plan, exécution, observation, reprise après interruption, gestion des erreurs, rapport fidèle.`
     - `Chaque outil vérifie ses permissions avant d'agir ; actions et résultats sont consignés dans un journal d'audit.`
5. **Identité & sécurité** — `Le même MILES, que le moteur soit local ou distant : mêmes règles, mêmes refus, mêmes limites.`
   - `<details>` :
     - `Sélection local / distant testée ; conversation préservée si le fournisseur échoue.`
     - `Protection contre les instructions malveillantes testée ; clés filtrées des journaux.`
     - `Diagnostics /status et préflight box ; pas d'auto-réparation.`
     - `Limites : pas de plafond monétaire distant ; revue indépendante des derniers lots en cours.`
6. **Appareils, voix & caméra** — `Le PC porte l'intelligence ; l'ESP32 est prévu pour le matériel. La voix progresse par briques testées.`
   - `<details>` :
     - `Architecture PC + ESP32 ; paquet ESP32-S3 présent, intégration à la box non validée.`
     - `Voix : Vosk (transcription) et Piper (synthèse) installés ; routes testées via HTTP Tailscale ; replis Web Speech / speechSynthesis.`
     - `Micros et sorties détectés, mais capture micro et sortie haut-parleur réelles pas encore testées.`
     - `Caméra présente mais désactivée ; principe opt-in prévu (LED, rétention courte) — pas opérationnelle.`
     - `Boutons, LED, volume et réveil « Hey MILES » : pas commencés.`

#### E. Frontière (`#sys-frontiere`)

- **Eyebrow** : `Frontière de confiance`
- **H2** : `Ce qui reste sur la box, ce que vous choisissez d'envoyer.`
- **Intro** : `Le fonctionnement local est la voie validée en réel. Un fournisseur distant peut être choisi explicitement ; dans ce cas, la tâche et son contexte lui sont transmis.`
- **Colonne gauche — `Sur la box, par défaut`** :
  - `Conversation, mémoire et résumé de session`
  - `Missions, journaux et résultats d'outils`
  - `Réglages, clés de configuration et accès Tailscale`
  - `État et diagnostics de la box`
- **Colonne droite — `Si vous activez un fournisseur distant`** :
  - `La tâche et le contexte nécessaire à la réponse`
  - `Des clés stockées et utilisées côté box, masquées dans les journaux (testé)`
  - `Vous gardez le choix : le mode local reste la voie validée`
- **Note** : `Cette page ne promet pas « zéro donnée sortante » : elle décrit un local validé et un distant optionnel, avec les mêmes permissions et le même journal.`

#### F. État réel (`#sys-etat`)

- **Eyebrow** : `État réel`
- **H2** : `Ce qui tourne aujourd'hui, ce qui vient.`
- **Date** : `Dernière vérification : 20 décembre 2026 — nous préférons dire ce qui existe vraiment.`
- **Colonne 1 — `Validé en réel sur la box`** :
  - `Debian 13 et mises à jour A/B 1.2.0`
  - `Démarrage automatique des services MILES`
  - `IA locale : Ollama + qwen2.5:3b`
  - `Mise à jour A/B et « Version déjà à jour »`
  - `Accès privé Tailscale + SSH par clé`
- **Colonne 2 — `Testé en automatique (code et tests)`** :
  - `Conversation et fournisseurs (local / distant)`
  - `Mémoire et persistance`
  - `Orchestrateur et missions`
  - `Outils, permissions et journal d'audit`
  - `Sécurité et filtrage des secrets`
  - `1 222 tests passés, 13 ignorés — 20 décembre 2026`
- **Colonne 3 — `Partiel / à venir`** :
  - `Voix de bout en bout : briques installées, micro et haut-parleur à valider`
  - `Caméra opt-in (désactivée aujourd'hui)`
  - `Intégration ESP32, LED, bouton`
  - `Plafond de coûts IA distants`
  - `Endurance, refroidissement et santé SMART du SSD`
  - `Box non commercialisée`

#### G. FAQ (`#sys-faq`)

1. **`MILES fonctionne-t-il sans Internet ?`** — `Le prototype local (conversation, mémoire, outils, IA sur la box) ne dépend pas d'un serveur distant. Internet reste utile pour les mises à jour, l'installation et, si vous l'activez, un fournisseur distant.`
2. **`Où sont mes données ?`** — `Sur la box : mémoire, historique de conversation, missions, journaux et réglages. Le site public ne donne aucun accès à la box.`
3. **`Puis-je brancher une autre IA ?`** — `Oui : un fournisseur distant peut être sélectionné au lancement. Les adaptateurs testés sont Anthropic et Gemini ; un autre modèle local reste à qualifier sur la box.`
4. **`Que se passe-t-il avant une action sensible ?`** — `MILES demande une autorisation explicite, vérifie les permissions de l'outil et journalise l'action et son résultat sans secret.`
5. **`La voix et la caméra fonctionnent-elles ?`** — `Pas encore de bout en bout : Vosk et Piper sont installés et testés par HTTP, mais le micro et le haut-parleur de la box restent à valider. La caméra est volontairement désactivée ; son cadre opt-in est prévu.`
6. **`La box est-elle en vente ?`** — `Non. MILES est un prototype en développement ; le site ne vend aucun produit.`

#### H. CTA final

- **H2** : `Continuer la visite.`
- `Revoir le récit` (`/#recit`) · `La Miles Box` (`/#miles-box`) · `Soutenir le projet` (`/soutenir`)

### 5.4 Navigation et liens

- **En-tête** : ajouter un lien `Le système` entre `La Miles Box` et `Nous soutenir` ; `aria-current="page"` sur `/systeme` ; variante d'en-tête `system`.
- **Mobile 390 px** — le problème existant (5 liens + 2 boutons + CTA déjà à l'étroit : 2 liens et le CTA masqués) ne doit pas empirer :
  - Raccourcir les libellés sur petit écran : `Récit`, `Box`, `Système`, `Soutenir`, `Carte`, `Partenaires` et masquer `Partenaires` (déjà dans le footer) sous 620 px plutôt que les liens du récit/box.
  - **Ne pas masquer le CTA « Contrôler la box »** sans remplaçant : le déplacer dans le menu/footer ou le garder en icône 44×44.
  - Cibles tactiles ≥ 44×44 px pour tous les boutons d'en-tête (Animations, Son, menu).
- **Footer** : ajouter `Le système MILES` dans la colonne des liens.
- **Accueil** : lien inline `Voir le système MILES sous le capot →` après le diagramme PC + ESP32 (la section 03 existante), avant « Le matériel aujourd'hui. ».
- **Bouton « Animations »** : idéalement ne plus recharger la page (basculer `data-motion` et relancer/arrêter GSAP/Lenis ; sinon, au minimum, mémoriser `openingSeen` pour ne pas rejouer le rideau).
- `PUBLIC_PATHS` (`App.tsx`) : ajouter `"/systeme"` pour que le chargement de route n'affiche pas le splash de session et que `RemixiconStyles` ne charge pas l'icône-font (public).
- `sitemap.xml` : ajouter `https://miles-companion.netlify.app/systeme`.
- `/systeme` ne monte **pas** `Soundtrack` : si le header partagé le contient, passer une prop `soundtrack={false}` pour cette page, sinon la page téléchargerait 1–3 Mo de musique dès l'arrivée.

### 5.5 Interactions cinématiques légères (0 nouveau gros média)

| Effet | Implémentation | Coût | Réduit / sans JS |
|---|---|---|---|
| Fond « aura » du héros | 2 pseudo-éléments `radial-gradient` en `position:absolute`, `transform: translate3d()` en boucle 22–26 s `alternate`, `pointer-events:none` | 0 Ko média, 0 JS | `@media (prefers-reduced-motion: reduce)` et `html[data-motion="reduce"]` → `animation: none` ; visible sans JS |
| Grille technique | `repeating-linear-gradient` CSS ou `<svg>` inline en data URI (≤ 1 Ko), `mask-image` linéaire | < 1 Ko | statique |
| Grain | réutiliser `/textures/grain.svg` (442 o, déjà sur le site, cache) en `opacity: .18–.3` | 0 nouveau fichier | statique |
| Révélation au scroll | **un** `IntersectionObserver` (`rootMargin: "0px 0px -8%"`, `threshold: 0.08`) qui ajoute `.is-visible` à `[data-sys-reveal]` puis `unobserve` | ~0,3 Ko JS | État masqué **uniquement** si JS a posé `data-sys-motion="on"` **et** `prefers-reduced-motion: no-preference` **et** `html[data-motion] !== "reduce"` ; sinon tout est visible (pas de `opacity:0` global) |
| Rail du parcours | SVG inline (ligne + 5 points) ; `stroke-dashoffset` animé en CSS quand la section devient `.is-visible` ; pastille unique qui avance de 0 à 100 % | ~0,5 Ko SVG | statique (ligne pleine) en mouvement réduit |
| Cartes & pile | cartes HTML/CSS, `border`, `backdrop-filter` limité (ou aucun), LEDs pulsées via `box-shadow`/`opacity` (1 animation 3,2 s), pas de canvas | 0 JS | statique |
| `<details>` | natifs ; marqueur `+`/`−` en CSS ; aucune animation de hauteur | 0 Ko | natif sans JS |
| Curseur / spotlight | **aucun** écouteur `pointermove` sur cette page (contrairement à l'accueil) | 0 | — |
| `content-visibility` | optionnel : `content-visibility: auto; contain-intrinsic-size: auto 600px` sur les sections sous la ligne de flottaison | 0 | — |

Principes : pas de canvas, pas de WebGL, pas de GSAP/Lenis/framer-motion, pas de vidéo/audio/GLB, pas de nouvelle police, pas de nouvelle image bitmap. Seuls assets éventuellement ajoutés : le SVG inline du rail et 4 icônes `lucide-react` déjà dans le projet.

### 5.6 Accessibilité

- Structure : `<main id="mp-contenu" class="mp mp--systeme">`, un seul `<h1>`, un `<h2>` par section, `<nav aria-label>`, `<ol>` pour les 5 étapes, `<details>/<summary>` natifs pour la divulgation.
- Lien d'évitement `Aller au contenu` (`#sys-hero` ou `#sys-essentiel`) ; pas de focus volé au chargement.
- Schémas : le schéma de la box et la frontière sont **d'abord du texte HTML** (listes, titres) ; l'SVG de liaison est `aria-hidden="true"` ; si un SVG porte du sens, il a `role="img"` + `<title>`/`<desc>`.
- Contrastes de la palette pressentie (calculés) : texte `#f0f4ec` sur fond `#04100d` = 17,4:1 ; secondaire `#b6c8bb` = 11,0:1 ; tertiaire `#8da394` = 7,2:1 ; menthe `#a8d68c` = 11,7:1 ; ambre `#e6c17a` = 11,3:1 — tous ≥ AA (4,5:1), la plupart AAA.
- Cibles tactiles ≥ 44×44 px (header, summaries, CTA) ; focus visible `:focus-visible` avec `outline` 2 px + offset 3 px (déjà le cas dans `presentation.css`).
- Mouvement : `prefers-reduced-motion: reduce` **et** `html[data-motion="reduce"]` (bouton manuel) → animations CSS coupées, pas de révélation masquée, aucune animation déclenchée par le scroll.
- Pas de contenu masqué par défaut sans JS (contrairement au brouillon actuel, cf. §5.8).
- Vérification : `@axe-core/playwright` (déjà en devDependency) 0 violation sur `/systeme` desktop + mobile + réduit ; test clavier des `<details>` ; test avec `javaScriptEnabled: false` pour vérifier que tout le texte reste visible.

### 5.7 Plan technique (fichiers, route, CSS, tests)

**Fichiers (à créer / modifier plus tard, hors de cet audit) :**

| Fichier | Rôle |
|---|---|
| `src/content/systeme.ts` | Données typées : `ESSENTIAL`, `FLOW`, `BRICKS`, `BOUNDARY`, `STATUS`, `FAQ`, `META` (title/description/canonical). Testable unitairement. |
| `src/pages/Systeme.tsx` | Composant `SystemePage` : rendu sémantique, `useSystemeReveal` (1 IntersectionObserver), `applySeo`. Aucun import de three/gsap/lenis/framer-motion. Importe `presentation.css` (ou un futur `public-base.css`) et `systeme.css`. |
| `src/pages/systeme.css` | Styles scopés `.mp--systeme` (thème nuit + accents menthe/ambre ou palette bleu MILES), animations CSS sous garde mouvement. |
| `src/App.tsx` | `const SystemePage = lazy(() => import("./pages/Systeme")…)` ; ajouter `"/systeme"` à `PUBLIC_PATHS` ; `<Route path="/systeme" element={<SystemePage />} />` avec les routes publiques. |
| `src/components/PublicChrome.tsx` | Variante `system` (lien actif), lien `Le système`, lien footer, prop pour ne pas monter `Soundtrack` sur `/systeme`. |
| `src/pages/Presentation.tsx` | Lien inline après le diagramme PC + ESP32. |
| `public/sitemap.xml` | Ajouter `/systeme`. |
| `src/content/content.test.ts` (ou `systeme.test.ts`) | Vérifie que les statuts/publications contiennent les faits attendus (qwen2.5:3b, 20 décembre 2026, 1 222 tests…) et aucun terme interdit (Bonsai actif, Roomba, LG WK7, « jamais »). |
| `e2e/systeme.spec.ts` | Smoke desktop/mobile/réduit : titre, 0 requête média/GLB, nb requêtes ≤ 45, 0 canvas, tout le texte visible sans JS, axe 0 violation, navigation clavier des `<details>`, pas de débordement à 390 px. |

**Logique de révélation (à implémenter ainsi) :**

```ts
// Systeme.tsx — 1 seul observer, aucun listener de scroll
useEffect(() => {
  const root = document.querySelector<HTMLElement>(".mp--systeme");
  if (!root) return;
  const reduce = document.documentElement.dataset.motion === "reduce"
    || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !("IntersectionObserver" in window)) return; // rien n'est masqué
  root.dataset.sysMotion = "on"; // le CSS ne masque que sous [data-sys-motion="on"]
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("is-visible");
      io.unobserve(e.target);
    }
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  root.querySelectorAll("[data-sys-reveal]").forEach((el) => io.observe(el));
  return () => { io.disconnect(); delete root.dataset.sysMotion; };
}, []);
```

```css
/* systeme.css — garde mouvement : aucun masquage par défaut */
.mp--systeme[data-sys-motion="on"] [data-sys-reveal] {
  opacity: 0;
  transform: translateY(14px);
  transition: opacity .6s ease, transform .6s cubic-bezier(.22, .61, .36, 1);
}
.mp--systeme[data-sys-motion="on"] [data-sys-reveal].is-visible {
  opacity: 1;
  transform: none;
}
@media (prefers-reduced-motion: reduce) {
  .mp--systeme [data-sys-reveal] { opacity: 1 !important; transform: none !important; transition: none !important; }
  .mp--systeme .sys-orb, .mp--systeme .sys-led, .mp--systeme .sys-rail path { animation: none !important; }
}
html[data-motion="reduce"] .mp--systeme [data-sys-reveal] { opacity: 1 !important; transform: none !important; transition: none !important; }
html[data-motion="reduce"] .mp--systeme .sys-orb, html[data-motion="reduce"] .mp--systeme .sys-led { animation: none !important; }
```

**Budget performance de la nouvelle page :**

| Poste | Budget (plafond) | Cible | Vérification |
|---|---:|---:|---|
| JS additionnel (chunk route `Systeme-*.js`, gzip) | **≤ 8 Ko** | ≤ 5 Ko | `gzip -c dist/app/Systeme-*.js` ; taille du chunk dans `dist/app` |
| delta sur le chunk d'entrée `index-*.js` | **0 Ko** | 0 | diff des tailles de `dist/app/index-*.js` avant/après |
| CSS additionnel (`systeme.css`, gzip) | **≤ 10 Ko** | ≤ 6 Ko | `gzip -c dist/app/Systeme-*.css` ; ne pas embarquer `cinematic.css` |
| Médias ajoutés (vidéo/audio/image/GLB/police) | **0 Ko** | 0 | test e2e : aucune requête `media`, `fetch` GLB, image > 10 Ko, font nouvelle |
| WebGL / canvas | **0** | 0 | test e2e : `document.querySelectorAll("canvas").length === 0` |
| Requêtes réseau au chargement direct | ≤ 45 | ≤ 38 | Playwright `request` |
| Poids total visite directe `/systeme` sans cache (gzip, sans média, polices/CSS existants) | **≤ 450 Ko** | ≤ 400 Ko | Playwright avec compression ou calcul gzip |
| Coût marginal depuis l'accueil (route JS+CSS) | **≤ 20 Ko gzip** | ≤ 12 Ko | comparaison de bundles |
| LCP (desktop, loopback, Playwright) | **≤ 1,5 s** | ≤ 1,0 s | script d'audit |
| LCP (Lighthouse mobile slow 4G) | **≤ 2,5 s** | ≤ 2,0 s | Lighthouse |
| CLS | **≤ 0,02** | 0 | PerformanceObserver |
| TBT observé (local, non bridé) desktop / mobile | **≤ 100 ms / ≤ 200 ms** | 0 / ≤ 50 ms | PerformanceObserver longtask |
| Longues tâches > 50 ms au chargement | **0** | 0 | idem |
| INP (interaction `<details>`) | **≤ 200 ms** | ≤ 50 ms | Playwright CDP / Web Vitals |
| Nœuds DOM | ≤ 450 | ≤ 300 | `document.querySelectorAll("*").length` |
| Hauteur page | ≤ 8 écrans desktop | 6–8 | `scrollHeight / innerHeight` |
| Accessibilité | axe 0 violation | 0 | `@axe-core/playwright` + clavier + réduit |
| Impact sur `/` | **0** ajout au chemin critique de `/` | lien HTML seul | audit `/` avant/après : octets 1er écran inchangés |

**Budget « non-régression » du site existant (après optimisations §6)** : accueil 1er écran ≤ 4,5 Mo (contre 15,13 aujourd'hui, sans musique auto et avec film allégé) ; LCP Lighthouse mobile ≤ 2,5 s ; TBT Lighthouse mobile ≤ 300 ms ; contenu utilisable ≤ 3 s ; accessibilité ≥ 100.

**Plan de mise en œuvre (étapes) :**

1. Créer le contenu typé + tests de contenu (faits sourcés).
2. Créer `Systeme.tsx` / `systeme.css` (aucun média, aucun import lourd), route lazy + `PUBLIC_PATHS` + sitemap.
3. Ajouter liens header/footer + lien accueil ; gérer le mobile 390 px (libellés courts, cibles 44 px, CTA conservé).
4. Désactiver `Soundtrack` sur `/systeme` (et idéalement en faire une option opt-in globale, §6.1).
5. Tests : `vitest` contenu, e2e smoke 3 variantes (desktop, mobile 390, reduced), axe, no-JS, budget de bundle.
6. Vérifier Lighthouse mobile + desktop sur `/systeme` et Playwright (LCP/CLS/TBT/requêtes), consigner les chiffres réels dans ce dossier.
7. Mettre à jour les statuts de l'accueil pour cohérence (§4.3).

### 5.8 Note sur le brouillon `/systeme` présent dans le worktree (lecture seule, non construit)

Au moment de l'audit, le worktree contient déjà un brouillon cohérent avec la cible : `src/pages/Systeme.tsx` (19,7 Ko source, ~5,2 Ko gzip estimé), `src/pages/systeme.css` (19 Ko source, ~4,2 Ko gzip estimé), route `/systeme` lazy dans `App.tsx`, lien « Le système » dans `PublicChrome.tsx`, lien inline dans `Presentation.tsx`. Il implémente déjà : hero + vue logique de la box, « En 30 secondes », trajet en 5 étapes avec `<details>`, 4 couches, frontière, état, FAQ, CTA ; aucun média, aucun canvas, aucune dépendance lourde importée ; palette vert profond/menthe/ambre avec contrastes vérifiés (voir §5.6) ; 1 IntersectionObserver ; `prefers-reduced-motion` et `data-motion` gérés.

Points à corriger avant publication (si ce brouillon est repris) :

1. **Contenu invisible sans JavaScript** : `.mp--systeme [data-sys-reveal] { opacity: 0; … }` est appliqué sans garde ; sans JS (ou si l'hydratation échoue) tout le contenu révélé reste masqué. Appliquer la garde `[data-sys-motion="on"]` du §5.7.
2. **Faits à sourcer ou retirer** (absents de `CAPACITES_MILES.md`) : « 2 administrateurs au maximum », « comptes admin et utilisateur », « aucun compte public » comme fait technique, « clés API dans le coffre », « tests anti-fuite déployés progressivement », « Roomba / maison connectée », « passerelle d'outils déployée progressivement », « chat sans compte cloud » dans la FAQ. Ils existent peut-être dans `DECISIONS.md` / `MILES_IDENTITY_AND_TRUST_V1.md` (grep : « maximum 2 administrateurs » dans `PROMPT-ACCES-COMPANION-POTE.md`, « Roomba » dans `MILES_IDENTITY_AND_TRUST_V1.md`, « coffre » dans `DECISIONS.md`), mais la base autorisée de cette mission est `CAPACITES_MILES.md` : soit les ajouter à la base de faits avec preuve, soit les retirer de la page publique.
3. **Contradiction de statut** : le brouillon classe « Actions sur l'ordinateur annoncées pour une prochaine mise à jour » dans « Pas encore » alors que `CAPACITES_MILES.md` documente les outils/l'orchestrateur comme testés (et la voix comme partielle, pas « pas commencée »). Aligner avec le §4.3.
4. **Poids CSS** : le brouillon importe `presentation.css` entier (189 Ko source / 183 Ko min / 34 Ko gzip) pour header/footer/hero ; acceptable en cache, mais c'est le principal poste de poids d'une visite directe. Prévoir à terme un `public-base.css` partagé (header/footer/typo/boutons) ou vérifier que le chunk CSS de `/systeme` reste ≤ 40 Ko gzip.
5. **Détails** : `will-change: transform` permanent sur les orbes (à retirer, les animations `transform` sont déjà composées) ; vérifier le titre `Le système MILES - Sous le boîtier` (tiret et casse) ; les libellés « Cour MILES » / « cour local » ne figurent pas dans `CAPACITES_MILES.md` (le document parle de MILES, orchestrateur, mémoire, permissions) — à valider ou reformuler ; la « maison connectée » et le « cloud » doivent être présentés comme cibles/options, pas comme fonctions actives.
6. Le brouillon ne semble pas encore avoir été construit ni testé dans `dist/` (build mesuré antérieur) : les chiffres réels restent à relever après build.

---

## 6. Recommandations d'optimisation du site existant (sans casser le design)

Les gains sont classés par impact. **Mesuré** = chiffre issu de l'audit ; **estimé** = calcul par différence, à confirmer après mise en œuvre.

### 6.1 Priorité 0 — gros gains, design inchangé

1. **Musique opt-in (ne rien charger avant le clic « Son »)**
   - `Soundtrack.tsx` : `useState(false)` pour `enabled`, ne créer aucun `new Audio()` ni lancer `load()/play()` avant activation ; au clic, charger la piste de la section courante puis les suivantes à l'approche. Le bandeau d'invitation existant (`blocked`/bouton Son) peut rester.
   - **Gain mesuré potentiel** : −3,21 Mo au 1er écran de l'accueil, −5,43 Mo au scroll (−8,64 Mo au total) ; −2,19 Mo sur `/carte` ; −1,07 Mo sur `/soutenir` ; plus de musique non désirée à l'arrivée. **Effort** : faible (`Soundtrack.tsx` + prop dans `PublicHeader`). **Risque design** : nul (bouton inchangé).
2. **Ouverture : ne plus bloquer le contenu, raccourcir, et réparer le mode réduit**
   - `CurtainReveal.tsx` : en mode réduit, ne pas attendre `FILM_WAIT` (marquer `wordReady = true` ou sauter le rideau) → **gain mesuré 4 s** (8,6 s → ≈ 2–3 s).
   - `Presentation.tsx` : ne plus mettre `main` en `inert`/`aria-hidden` pendant 10–15 s (ou permettre un accès immédiat via le lien « Passer l'ouverture » visible et focalisable dès le premier rendu) ; réduire `OPENING_TIMES.finishAt` de 9,65 s à ≤ 5 s ; ne pas rejouer le rideau pour un visiteur qui l'a déjà vu (`sessionStorage`/`localStorage`).
   - **Gain mesuré/estimé** : contenu utilisable de **15,3 s → ≤ 2 s** (ou ≤ 5 s avec rideau court) ; TBT en forte baisse ; accessibilité restaurée. **Effort** : moyen. **Risque design** : maîtrisé si la chorégraphie est conservée en version courte.
3. **Alléger le film d'ouverture**
   - Réencoder `miles-intro-v2-1440p.mp4` (6,2 s) en 1080p H.264 de qualité équivalente : cible **≤ 2,5 Mo** (aujourd'hui 9,39 Mo) ; garder 1440p seulement en `<source media="(min-width: 1600px)">` si nécessaire ; sur mobile, remplacer le 720p (1,57 Mo) par une ouverture CSS/SVG ou un fichier ≤ 0,8 Mo. Ajouter `poster` (déjà 6 Ko) et ne lancer le téléchargement qu'après décision (pas de `preload="auto"` avant `ready`).
   - **Gain mesuré potentiel** : −6,9 Mo sur le 1er écran desktop (9,39 → 2,5 Mo), −0,8 Mo mobile ; sur 4G réel (1,47 Mbit/s simulé), le film passerait d'environ 50 s de téléchargement à ~12 s. **Effort** : faible (encodage) à moyen (choix produit). **Risque design** : léger (netteté), à valider visuellement.
4. **Ne charger le GLB qu'une fois et différer la 3D**
   - Partager le même chargement/cache GLB entre `BoxStage` héros et film (ou charger le film à l'approche de la section) ; `BoxFilm` ne doit créer son `BoxStage` (`three.module` 753 Ko + GLTFLoader + canvas) qu'à `IntersectionObserver` avec `rootMargin: "300px"` ; sur mobile ou appareils modestes, garder le poster studio jusqu'à interaction ou utiliser `quality=static`.
   - **Gain** : −198 Ko (2ᵉ GLB) et sortir ~800 Ko de JS + une scène WebGL du chemin critique de l'ouverture ; moins de longues tâches (la tâche de 1,76 s à t≈12 s est au dévoilement de la 3D). **Effort** : moyen. **Risque design** : faible (le poster studio est déjà le repli).
5. **Retirer le préchargement PNG inutile**
   - `Presentation.tsx` précharge `box-hero-transparent.png` (125 Ko) ; le héros utilise `box-hero-transparent-1600.webp` (65 Ko). Supprimer ce préchargement (ou pointer sur le WebP), ajouter `fetchpriority="high"` sur l'image LCP et `width/height`.
   - **Gain mesuré potentiel** : −125 Ko et LCP plus précoce. **Effort** : trivial. **Risque design** : nul.

### 6.2 Priorité 1 — structurel, à faire par vagues

6. **Convertir JetBrains Mono TTF (112 Ko) en WOFF2 sous-ensemble** (~25–35 Ko) ; ne précharger que Fraunces + Jakarta 400/700. **Gain** : ≈ −75 Ko et un aller-retour en moins avant le premier texte.
7. **Purger le CSS mort** : retirer le thème clair de `presentation.css` (lignes 1–1779, ≈ 38 Ko source surchargés plus bas) et les règles inutilisées ; viser **≤ 100 Ko minifiés** pour l'accueil (contre 183 Ko) et ≤ 40 Ko gzip. Extraire un socle commun header/footer/typo/boutons pour `/systeme`. **Gain mesuré/Lighthouse** : 124–134 Kio de CSS inutilisé actuel.
8. **Alléger le JS d'entrée** (`index-*.js` 356 Ko, 44 % inutilisé) : différer `PublicActionGate` (14,8 Ko) et `Soundtrack` (119 Ko) après interaction/idle ; sortir `FoldText` (79 Ko) du préchargement ; vérifier `use-reduced-motion-*.js` (120 Ko sur `/carte`) pour éviter de charger framer-motion sur les pages publiques.
9. **Réduire le nombre de canvas et les animations permanentes** : remplacer les `StarBorder` (4–5 canvas) et `ElectricBorder` par des bordures CSS/SVG ou ne les monter que visibles ; passer `LiquidChrome` en `maxDevicePixelRatio: 1` sur mobile et l'arrêter hors écran (IntersectionObserver + `document.hidden`) ; supprimer les canvas 1×1 persistants. **Gain** : −8 canvas, moins de travail GPU/main-thread ; **TBT observé** devrait chuter nettement sous 1 s.
10. **Alléger les effets de scroll** : `pointermove` de `useFilmEffects` → limiter à `matchMedia("(pointer: fine)")` et throttle `requestAnimationFrame` (ou supprimer le spotlight sur cartes pour les pages autre que l'accueil) ; remplacer les LCP animés en flou (`data-split`) par une animation qui ne retarde pas le LCP (garder le texte peint, animer `opacity/transform` sans `filter: blur` sur le H1/H2) → LCP `/soutenir` et `/partenaires` de 9,2–9,5 s à ≈ 2–3 s.
11. **`/apercu`** : le retirer du `sitemap.xml` (ou le passer en `noindex`), ne pas lancer le film tant que l'utilisateur ne clique pas « Lire » / ne choisit pas l'onglet A → **10,67 Mo → ≈ 1,1 Mo**. Si cette page est vraiment interne, la protéger ou la retirer des routes publiques.
12. **Compresser les pistes audio** (si conservées) : Opus/AAC ~96–128 kbit/s → ≈ 1–1,5 Mo par piste au lieu de 2,1–3,4 Mo ; ne télécharger la piste suivante qu'à l'approche de sa section ; `/assets/*` en `Cache-Control: public, max-age=604800` pour les médias versionnés (`?v=`) au lieu de 1 h.

### 6.3 Priorité 2 — finitions

13. **Navigation mobile** : libellés courts, cibles 44 px, garder l'accès au récit, à la box et au CTA ; menu déroulant si nécessaire.
14. **Bouton « Animations »** : basculer sans `location.reload()` (ou mémoriser l'ouverture déjà vue) ; synchroniser avec GSAP/Lenis sans recharger.
15. **Révélations** : vérifier que les 2 éléments `[data-reveal]` restés à `opacity: 0` au test mobile venaient du rythme de scroll du test et non d'un bug ; ajouter un fallback `setTimeout`/`pageshow`.
16. **CLS** : réserver la hauteur des blocs révélés et du chapitre film (0,054 → < 0,02).
17. **Mesure continue** : script Playwright d'audit (celui de cet audit) en CI ou avant publication + Lighthouse CI avec un `budget.json` (poids, requêtes, LCP, CLS, TBT) sur `/`, `/systeme`, `/carte`.

### 6.4 Synthèse des gains (avant/après cible, hors refonte éditoriale)

| Indicateur accueil `/` | Mesuré aujourd'hui | Cible après P0 | Base |
|---|---:|---:|---|
| Poids 1er écran desktop | **15,13 Mo** | **≤ 4,5 Mo** | −3,21 audio auto, −6,9 film, −0,2 GLB doublon, −0,125 PNG (estimé) |
| Poids total après scroll | **20,56 Mo** | **≤ 5 Mo sans musique** (≤ 7,5 Mo avec musique activée, pistes compressées) | −8,64 audio auto, −6,9 film (estimé) |
| Contenu utilisable | **15,28 s** | **≤ 3 s** (rideau court) ou **≤ 1 s** (sans rideau au retour) | corrige `inert` + `FILM_WAIT` + timeline |
| Mode réduit : contenu utilisable | **8,63 s** | **≤ 2 s** | corrige `FILM_WAIT` 4 s |
| TBT observé desktop | **7,85 s** | **< 1 s** | moins de JS/WebGL au chemin critique |
| LCP desktop (Playwright) | **14,0 s** | **≤ 2,5 s** | contenu non bloqué + image LCP WebP précoce |
| Lighthouse mobile (score / LCP / TBT) | **0,30 / 17,8 s / 64,9 s** | **≥ 0,75 / ≤ 2,5 s / ≤ 300 ms** | à re-mesurer après P0 (headless) |
| Accessibilité / BP / SEO | 100 / 100 / 100 | ≥ 100 | préserver |

---

## 7. Annexes

### 7.1 Commandes de reproduction

Lighthouse (installé dans un dossier temporaire hors dépôt) :

```powershell
$env:CHROME_PATH = "$env:LOCALAPPDATA\ms-playwright\chromium-1255\chrome-win64\chrome.exe"
node <tmp>\lh\node_modules\lighthouse\cli\index.js "http://127.0.0.1:4181/" `
  --only-categories=performance,accessibility,best-practices,seo `
  --output=json --output-path="<tmp>\lh-mobile-home.json" `
  --chrome-flags="--headless=new --no-sandbox --disable-dev-shm-usage --enable-gpu --ignore-gpu-blocklist --use-angle=d3d11" --quiet
# desktop : ajouter --preset=desktop
```

Squelette Playwright utilisé (Node, `createRequire` vers `node_modules` du dépôt) :

```js
const browser = await chromium.launch({ headless: true,
  args: ["--enable-gpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1, reducedMotion: "no-preference" }); // mobile : 390x844, DPR 3, isMobile, hasTouch
const page = await ctx.newPage();
await page.addInitScript(() => {
  window.__a = { lcp: [], cls: 0, lt: [], paints: {} };
  new PerformanceObserver(l => { for (const e of l.getEntries())
    window.__a.lcp.push({ t: Math.round(e.startTime), tag: e.element?.tagName, url: e.url }); })
    .observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries())
    if (!e.hadRecentInput) window.__a.cls += e.value; })
    .observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries())
    if (e.duration > 50) window.__a.lt.push(Math.round(e.duration)); })
    .observe({ type: "longtask", buffered: true });
  new PerformanceObserver(l => { for (const e of l.getEntries())
    window.__a.paints[e.name] = Math.round(e.startTime); })
    .observe({ type: "paint", buffered: true });
});
await page.goto("http://127.0.0.1:4181/", { waitUntil: "load" });
await page.waitForFunction(() => !!document.querySelector("main.mp"));
const hadGate = await page.waitForSelector(".mc-gate", { timeout: 6000 }).then(() => true).catch(() => false);
if (hadGate) await page.waitForFunction(() =>
  !document.querySelector(".mc-gate") && !document.querySelector("main.mp")?.hasAttribute("inert"), { timeout: 28000 });
await page.waitForTimeout(1500);
// snapshot "après ouverture" : performance.getEntriesByType("resource") + window.__a
// puis défilement par paliers jusqu'à scrollHeight, puis snapshot "après scroll"
```

Mesures ponctuelles : `document.fonts`, `document.getAnimations()`, `getBoundingClientRect()` des liens/boutons de `.mp-nav`/`.mp-top-actions`, `document.documentElement.scrollWidth/clientWidth`, `document.querySelectorAll("canvas")`.

### 7.2 Fichiers consultés

- `C:\Users\StanC\Desktop\miles-companion-site\src\App.tsx` (routes, `PUBLIC_PATHS` ligne 47, `Protected` 93–108, `GuardedRoutes` 143–193, `Suspense` 236–238)
- `src\pages\Presentation.tsx` (statuts 46–67 ; préchargement 133–177 ; héros 342–421 ; récit 425–568 ; écosystème 570–656 ; participation 658–790 ; `inert`/`aria-hidden` 334–335 ; `CurtainReveal` 802–808)
- `src\pages\presentation.css` (8 516 lignes, 188 867 o avant les ajouts du worktree ; thème clair lignes 1–1779 ; thème sombre à partir de 1780 ; 55 `@media` ; 42 occurrences `prefers-reduced-motion`/`data-motion`)
- `src\pages\cinematic.css` (3 207 lignes, 73 569 o ; en-tête « couche cinématique v3 » ; mouvement réduit §10 lignes 1667+, responsive 1724+, mode réduit manuel 2064+)
- `src\components\PublicChrome.tsx` (header/nav 12–86 ; `MotionToggle` 90–125 avec `window.location.reload()` 108 ; footer 127–161 ; `Soundtrack` ligne 79)
- `src\components\opening\CurtainReveal.tsx` (constantes 24–29 ; film/ready 155–204 ; `prefersReducedMotion` 236–243 ; timeline 249–458 ; rendu vidéo/fallback 514–549)
- `src\components\opening\CurtainWord3D.tsx` (`OPENING_TIMES` : `finishAt: 9.65`, `revealAt: 6.1`, `gateFadeAt: 6.18`)
- `src\components\BoxFilm.tsx`, `src\components\BoxStage.tsx` (`MODEL_URL`, `POSTER`, chargement `three` + `GLTFLoader`, `MODEL_URL` chargé dans le loader 696–700)
- `src\components\cinematic\FilmAtmosphere.tsx`, `Soundtrack.tsx` (`enabled=true` ligne 123 ; `preload="metadata"` ; `runTransition`), `src\lib\openingFilm.ts` (`pickOpeningFilmSources`), `src\lib\motion.ts`, `src\lib\useFilm.ts`, `src\lib\film.ts`, `src\lib\motionOverride.ts`, `src\main.tsx`, `index.html`, `vite.config.ts`, `netlify.toml`, `public\fonts.css`, `public\sw.js`, `public\sitemap.xml`
- `src\pages\Home.tsx`, `Support.tsx`, `Card.tsx`, `Partners.tsx`, `Apercu.tsx`, `src\content\support.ts`, `src\content\presentation.ts`
- `C:\Users\StanC\Desktop\Milescorp\docs\CAPACITES_MILES.md` (194 lignes, état 2026-12-20) ; vérifications ponctuelles de vocabulaire dans `C:\Users\StanC\Desktop\Milescorp\docs` (`DECISIONS.md`, `MILES_IDENTITY_AND_TRUST_V1.md`, `ROOMBA_ONBOARDING.md`, `PROMPT-ACCES-COMPANION-POTE.md`)
- Brouillon en lecture seule : `src\pages\Systeme.tsx` (19 729 o), `src\pages\systeme.css` (18 995 o), diffs non commités de `App.tsx`, `PublicChrome.tsx`, `Presentation.tsx`, `presentation.css` (état au 2027-01-01 ~16:20, hors build mesuré).

### 7.3 Tailles et gzip des bundles mesurés

| Fichier | Brut | Gzip |
|---|---:|---:|
| `dist/app/index-C84SC57v.js` | 364 999 o (356,4 Ko) | 124 050 o (121,1 Ko) |
| `dist/app/three.module-BSl5bHS9.js` | 753 097 o (735,4 Ko) | 194 450 o (189,9 Ko) |
| `dist/app/Presentation-B8dYYVm5.js` | 52 809 o (51,6 Ko) | 15 370 o (15,0 Ko) |
| `dist/app/Soundtrack-CLcDLu3e.js` | 119 142 o (116,3 Ko) | non mesuré (≈ 54 % inutilisé selon Lighthouse) |
| `dist/app/cinematic-DQjYkJOG.css` | 187 191 o (182,8 Ko) | 34 900 o (34,1 Ko) |
| `src/pages/Systeme.tsx` (brouillon, source) | 19 729 o | ≈ 5,3 Ko (estimation gzip) |
| `src/pages/systeme.css` (brouillon, source) | 18 995 o | ≈ 4,3 Ko (estimation gzip) |

### 7.4 Shots et logs

Les captures et JSON bruts produits durant l'audit étaient stockés dans le dossier temporaire de la session (`%TEMP%\opencode\…`), nettoyé en cours de route par l'environnement. Les valeurs du présent rapport sont celles imprimées par les scripts au moment des mesures ; le script de reproduction du §7.1 permet de les refaire. Aucun fichier de preuve n'a été ajouté au dépôt (hors ce rapport), conformément à la consigne.

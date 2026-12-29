# MILES — Refonte de l’expérience de soutien et de participation
## Phase 1 — Analyse, audit et conception (aucune modification de source, aucun déploiement, aucune migration)

- **Date** : 2026-12-28
- **Auteur** : Agent A
- **Périmètre** : site public `miles-companion-site` uniquement. Aucun fichier source existant modifié, aucun déploiement, aucune migration de données.
- **Livrables joints** :
  - ce document ;
  - `maquette-carte-soutien.html` (maquette interactive de la carte personnelle) ;
  - `maquette-participation.html` (maquette de la section de participation, soutien simplifié + idées + INNOVEZ).
- **Décision attendue avant Phase 2** : validation de la direction artistique et fonctionnelle, et réponses aux questions listées au § 14.

---

## 1. Résumé exécutif

Le site public actuel remplit correctement sa mission de récit cinématographique : ouverture, cinq séquences, cartes des créateurs, film 3D de la Miles Box, écosystème. Le nouveau dispositif doit s’y greffer sans le refondre ni créer de marque secondaire.

Trois constats structurent la proposition :

1. **Le soutien actuel est trop administratif** : pour voter, le visiteur doit créer un compte avec mot de passe ou passer par un e-mail dont la confirmation renvoie une page générique, sans remerciement personnalisé ni carte. La vérification par compte est contraire à l’objectif de simplification.
2. **La participation au développement n’existe pas encore** : la section « Construire la suite, ensemble » invite à contribuer mais ne permet ni de proposer une idée, ni d’en soutenir, ni de suivre leur statut. Le concours INNOVEZ n’est mentionné que par une phrase vague.
3. **La carte du visiteur est l’occasion de réutiliser exactement le langage graphique des cartes de Stan et Adam** (`FounderCard`, `SpotlightCard`, palette bleu/violet, bordures lumineuses, typographies), en créant une troisième carte qui raconte la même histoire : deux idées, deux créateurs, puis la personne qui soutient le projet.

La Phase 2 peut être développée et testée **en local sans dépenser un seul crédit Netlify**. La publication est bloquée par les crédits Netlify jusqu’au **mardi 12 janvier 2027 vers 09:00 (heure de Paris)** (détail et preuves au § 2). Le plan est donc : développement et validations locales jusqu’au 11 janvier, puis **un seul déploiement de production** le 12 janvier après le reset, contrôles et éventuel correctif unique.

---

## 2. Publication Netlify : calendrier précis, variables et sécurité

### 2.1 État constaté (API Netlify, CLI connectée, 2026-12-28)

| Élément | Valeur constatée |
|---|---|
| Compte / équipe | `starcrasher372’s team` (`credit-free`, plan **Free**, 300 crédits) |
| Projet | `miles-companion` (`c38898dd-410d-4f4d-98d6-f0b85c693fc7`) |
| Dernière publication réussie | **2026-12-20 20:27:15 UTC** (21:27 Paris), build du 2026-12-20 20:24:44 UTC |
| Version en ligne | ancienne version du 20/12 (`/api/vote` renvoie l’ancien format `up/down/total/myVote/myStamp/...`, sans vérification e-mail) |
| Déploiements en erreur | 26 au total ; tous les essais depuis le 20/12 : `Skipped due to account credit usage exceeded` |
| Essai du jour | `netlify deploy --build --prod` → **403 Forbidden** (même cause) |
| Début de période d’usage | `2026-12-12T00:00:00-08:00` (09:00 Paris) |
| **Prochain reset des crédits** | **`2027-01-12T00:00:00-08:00` = mardi 12 janvier 2027, 08:00 UTC, 09:00 heure de Paris** |
| Crédits | 300 / période, non reportables (`credit_rollover: false`), auto-recharge désactivée |
| Coût d’un déploiement de production | **15 crédits** (tarif public Netlify 2026) |

**Calcul important** : le cycle n’est pas « 30 jours après la dernière publication ». Le compte a été créé le 12/01/2026 et la facturation Netlify est mensuelle, calée sur le 12 du mois. 30 jours après le 20/12 donneraient le 19/01, mais le reset réel est le **12/01/2027 à 09:00 Paris**, soit **15 jours avant** (≈ 14 jours et ~15 h à l’heure de ce rapport). Aucun déploiement de production ne réussira avant ce reset sans acheter des crédits, ce qui est exclu par la contrainte 0 €.

Depuis le 12/12, la liste des déploiements montre 25 déploiements publiés (dont 1 le 20/12) ; à 15 crédits le déploiement, cela dépasse déjà les 300 crédits inclus (un top-up de grâce de 400 crédits a été accordé le 16/12 et a été consommé lui aussi). Le blocage est donc bien un épuisement de crédits, pas un problème de code.

### 2.2 Fenêtre de publication recommandée
- **Maintenant → 11/01/2027** : Phase 2 en local uniquement (`npm run build`, `node e2e/static-server.mjs dist 4181`, `npm test`, Playwright local). Aucun `netlify deploy` (même un draft/preview consomme des crédits).
- **Mardi 12/01/2027 après 09:00 Paris** : pré-vol (sauvegarde Blobs, variables, build propre, `git status` propre), **1 déploiement production** (15 crédits). Vérifier immédiatement : `/`, `/soutenir`, `/api/vote`, envoi réel d’un e-mail de vote vers `milescorp.contact@gmail.com`, clic de confirmation, carte, mobile, `/admin` idées.
- **Budget prévisionnel** : 300 crédits/mois = 20 déploiements théoriques **mais** les fonctions (10 crédits/GB-h), la bande passante (20 crédits/Go) et les requêtes (2 crédits/10 000) consomment aussi. Viser **3 à 5 déploiements de production par mois maximum** (45–75 crédits), soit un déploiement initial + 1 à 2 correctifs. Tout le reste doit être validé en local avant.

### 2.3 Variables Netlify : existantes et à prévoir

Existantes (vérifiées via CLI, valeurs non affichées) :
- `BREVO_API_KEY` : présente (89 caractères, identique à la clé Brevo de travail) ;
- `BREVO_FROM_EMAIL` : `milescorp.contact@gmail.com` (expéditeur actif vérifié dans Brevo) ;
- `BREVO_FROM_NAME` : `MILES` ;
- `PUBLIC_SITE_URL` : `https://miles-companion.netlify.app` ;
- `NODE_VERSION` : `22` ; `VITE_PUBLIC_COPY` : `1`.

À ajouter avant le déploiement (nouvelles, valeurs générées localement, jamais commitées) :
- `ADMIN_MODERATION_TOKEN` : jeton aléatoire ≥ 32 octets (hex), exigé en `Authorization: Bearer …` sur les routes `/api/admin/*` (modération des idées, réponses officielles, changement de statut). Comparaison à temps constant, jamais journalisé, jamais dans le bundle. Rotation possible en changeant la variable.
- `CARD_NUMBER_SECRET` : poivre HMAC (≥ 32 octets) pour dériver les numéros permanents de carte sans stocker d’e-mail ni race de compteur (voir § 10). Peut par défaut réutiliser `VOTE_SECRET` si absent.
- `VOTE_SECRET` : optionnel mais recommandé (≥ 32 caractères) ; le code actuel utilise d’abord `meta/vote-secret` du store, puis la variable ; ne pas casser les cookies existants. On peut conserver la génération auto du store pour compatibilité.
- `EMAIL_DAILY_LIMIT` : garde-fou applicatif (proposé **250** e-mails/jour) sous le quota Brevo de 300/jour, compté dans `meta/email-day/<AAAA-MM-JJ>` ; `EMAIL_ENABLED=1` (kill switch à 0 pour couper l’envoi sans redéployer).
- Optionnels Google (seulement si validé plus tard) : `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` ; rien n’est requis pour le cœur.

Brevo — point de vigilance : le domaine `miles-companion.netlify.app` ajouté dans Brevo est **non authentifié et non vérifié** (contrôlé via l’API Brevo). Ce sous-domaine appartient à Netlify : il est impossible d’y créer les enregistrements DNS SPF/DKIM/DMARC demandés. Il faut **annuler/supprimer ce domaine dans Brevo** et continuer avec l’expéditeur Gmail validé, déjà configuré. Un vrai domaine (ex. `milescorp.fr`) acheté chez un registrar serait nécessaire pour une meilleure délivrabilité et des liens « marque » ; coût externe, hors 0 €, donc à décider séparément.

### 2.4 Sécurité à verrouiller avant publication
- **En-têtes** (`netlify.toml`) : CSP déjà stricte (`script-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'`) ; ajouter `Strict-Transport-Security: max-age=31536000; includeSubDomains` (après validation HTTPS), vérifier que la page de confirmation HTML n’utilise **aucun script inline** (script externe `/assets/...` autorisé par `script-src 'self'`), styles inline déjà autorisés.
- **API** : JSON strict borné (4 Kio aujourd’hui ; prévoir 8 Kio pour les idées), `Content-Type: application/json` obligatoire, contrôle `Origin`/`Referer` même-site sur toutes les écritures, 405 + `Allow`, erreurs génériques sans détail interne, aucun secret/e-mail dans les logs.
- **Identité et cookies** : `miles_verified` HttpOnly, SameSite=Lax, Secure en HTTPS ; jetons de confirmation aléatoires 24 octets, **stockés hachés** (SHA-256) dans Blobs pour les nouveaux jetons, usage unique, TTL 30 min ; conservation de la lecture des anciens jetons `pending-vote/<token>` en clair pour compatibilité ; ne jamais exposer l’e-mail dans les réponses publiques (seulement dans la réponse privée de l’identité vérifiée, ou masqué).
- **Anti-abus** : conserver les limites par IP (lecture/écriture/e-mail), le délai de 30 s par e-mail, ajouter limites par intention (idées : 3 propositions/24 h par identité, 1 soutien par idée et par identité), quotas e-mail globaux, validation stricte des tailles et caractères, échappement HTML de toute valeur injectée dans la page de confirmation (pseudo compris).
- **Administration** : page `/admin` non indexée (`X-Robots-Tag: noindex, nofollow`), jeton saisi manuellement et conservé en `sessionStorage` uniquement (pas de cookie, pas de bundle), routes `/api/admin/*` séparées, 401 générique, rate-limit, journal d’audit minimal (`audit-admin/<horodatage>-<id>`) sans secret.
- **Données** : aucune donnée personnelle dans les blobs publics ; seuls hash d’e-mail (SHA-256), pseudo optionnel, textes d’idées ; pas de stockage d’IP en clair (hachée) ; sauvegarde avant déploiement.

---

## 3. Audit du parcours actuel

### 3.1 Parcours public existant
1. **Ouverture cinématographique** (`OpeningCurtain`/`CurtainReveal`, `LancerBar`, rideau, logo MILES 3D, bande-son) avec bouton « Passer l’ouverture ».
2. **Héros** : titre « Deux idées. Une ambition commune. », texte de présentation, boutons « Découvrir le récit » (visite guidée), « Contrôler la box », « Nous soutenir », scène 3D `BoxStage` (Miles Box), indicateur de défilement.
3. **Récit en 5 séquences** : 01 Deux idées (cartes idées Stan/Adam), 02 Deux créateurs (cartes rôles + citation épinglée), 03 La Miles Box (texte, `BoxFilm` plein écran, architecture PC+ESP32, légende matériel), 04 L’écosystème MILES (3 cartes + panneau Companion + statuts projet), 05 « Construire la suite, ensemble » (3 cartes d’audience + boutons).
4. **Pied de page** : bloc « Vote officiel · Votre avis / Ça vous a plu ? » avec `LikeCard`, liens, mention « sans compte, sans traceur et sans service extérieur » (à mettre à jour : il y a désormais un service e-mail/Brevo).
5. **Pages** : `/soutenir` (3 audiences, financement, partenariats, contact, partage), `/partenaires`, `/apercu` (revue interne), pages privées du cockpit (hors périmètre).
6. **Rendu réel contrôlé** sur `http://127.0.0.1:4181/` (build public `VITE_PUBLIC_COPY=1`) : carte créateur ≈ **503 × 281 px** à 1100 px de large, rayon 24 px, carte `SpotlightCard` avec bordure lumineuse, monogramme carré 86 px, tags, légende bleu/violet ; bloc `LikeCard` ≈ 466 × 143 px dans une carte 1100 px ; tout est lisible, la scène et les animations fonctionnent ; 72 tests unitaires Vitest passent ; aucun test composant/E2E dédié au vote public n’existe.

### 3.2 Parcours de soutien / vote actuel (code `en ligne` = version 24–25/12 du dépôt, non déployée)
- `LikeCard` charge `GET /api/vote` (totaux officiels, `verified`, `method`, `email`, `myVote`, `myStamp`).
- Clic sur « J’aime » ou « J’aime pas » :
  - si identité non vérifiée : ouverture d’une modale avec **deux onglets obligatoires** : « Par e-mail » ou « Mon compte » ;
  - « Par e-mail » : saisie e-mail → `POST /api/vote/request {email, vote}` → Brevo envoie un lien `GET /api/vote/confirm?token=…` valable 30 min → la page de confirmation est un **HTML générique** « Vote officiel confirmé, retournez sur le site » ; elle pose le cookie `miles_verified` mais **n’affiche ni remerciement personnalisé ni carte** ;
  - « Mon compte » : création de compte (e-mail + mot de passe ≥ 8) ou connexion → `POST /api/vote` ; c’est une **obligation de compte classique** que la mission demande de supprimer ;
- Si vérifié : re-cliquer sur le même pouce retire le vote (`{vote:"none"}`) ; l’autre pouce change d’avis ; un seul vote actif par hash d’e-mail.
- Stockage : Netlify Blobs `miles-public-v2` ; événements immuables `official/<sha256(email)>/<horodatage>-<aléa>-<u|d>`, dernier événement gagnant, `clearOfficialVotes` supprime l’historique du hash avant d’écrire un nouveau vote ; `pending-vote/<token>`, `account/<hash>`, `rate/…`, `vote-throttle/<hash>`, `meta/vote-secret`, `visit/<code>/<visiteur>`.
- API actuelle : `/api/vote` (GET/POST), `/api/vote/request`, `/api/vote/confirm`, `/api/account/register|login|logout|me`, `/api/ref`, `/api/contest` dans `netlify/functions/api.mjs` (842 lignes) ; `e2e/static-server.mjs` reproduit le contrat en local (fichier JSON temporaire, lien de confirmation affiché à la place de l’e-mail).
- **Problèmes constatés** :
  - obligation de compte/mot de passe non conforme à la mission ;
  - la confirmation e-mail n’affiche pas l’expérience de remerciement + carte ;
  - pas de récupération de carte sur un autre appareil ;
  - pas de carte personnelle, pas de numéro, pas de date, pas de PNG ;
  - pas de section idées, pas de statuts, pas de réponses officielles, pas de modération ;
  - pas de mention INNOVEZ cadrée ;
  - le site en ligne (20/12) ne contient même pas le vote officiel actuel (ancien format) : la future publication apportera à la fois le vote vérifié, la refonte et les idées ;
  - `npm run dev` (Vite) redirige `/assets` vers `127.0.0.1:8787` (Companion) : en local sans Companion, des assets publics 404 ; le chemin d’aperçu fiable est `VITE_PUBLIC_COPY=1 npm run build` + `node e2e/static-server.mjs dist 4181` (documenté et utilisé pour cet audit).

### 3.3 Points forts à conserver
- Identité visuelle cohérente : fonds soie animés, grain, palette bleu `#5aa7ff` / violet `#a78bfa` / cyan `#00d1ff`, typographies Jost/Plus Jakarta Sans + serif, cartes sombres en verre avec bordure lumineuse.
- Accessibilité déjà amorcée : lien d’évitement, `prefers-reduced-motion` + bascule « Animations », `aria-live` dans `LikeCard`, fermeture Échap de la modale, focus visible sur `SpotlightCard`.
- Architecture simple : React + Vite + une seule fonction Netlify + Netlify Blobs + Brevo ; aucune dépendance payante.

---

## 4. Inventaire des composants réutilisables

| Fichier / composant | Rôle | Décision Phase 2 |
|---|---|---|
| `components/opening/*`, `CurtainReveal`, `BootFilm` | Ouverture cinématographique | **Intacts** |
| `components/BoxStage.tsx`, `BoxFilm.tsx`, `BoxFilm`, `BoxCalloutLayer` | Scène 3D et film Miles Box | **Intacts** |
| `components/cinematic/*` (`FilmAtmosphere`, `SilkBackdrop`, `GlowCursor`, `Soundtrack`, `ScrollMarquee`, `FilmGrain`) | Atmosphère, bande-son | **Intacts** (aucun nouveau son imposé) |
| `components/fx/SpotlightCard/*` | Carte interactive avec halo et bordure lumineuse | **Réutilisé** pour la carte personnelle (mêmes props, mêmes effets, focus clavier) |
| `components/fx/ElectricBorder`, `StarBorder`, `FoldText`, `LightRays` | Bordures, CTA, titres | **Réutilisés** ponctuellement (CTA, transition, titre) |
| `components/FounderCard.tsx`, `content/founders.ts`, styles `.mp-founder*` dans `pages/cinematic.css` | Cartes Stan/Adam, légende, code couleur | **Référence graphique** ; ne pas modifier leur rendu ; nouvelles classes `.mp-supporter*` partageant les variables `--founder`/tokens |
| `components/PublicChrome.tsx` (`PublicHeader`, `PublicFooter`, `ShareButton`) | En-tête, pied de page, bloc vote | **Modifié** : pied de page / bloc soutien, textes, partage sans pression |
| `components/LikeCard.tsx` | Vote actuel + modale + comptes | **Remplacé/refactoré** par le panneau de soutien simplifié (email seul + carte), suppression de l’onglet compte |
| `lib/publicApi.ts` | Client HTTP des API publiques | **Étendu** : types carte, idées, vérification, récupération ; fonctions comptes retirées de l’UI (API legacy conservée pour compatibilité) |
| `pages/Presentation.tsx` | Récit en 5 séquences | **Modifié** : transition troisième carte dans `#ensemble`, textes participation + INNOVEZ, ancrage soutien |
| `pages/Support.tsx`, `pages/Partners.tsx` | Soutien, partenaires | **Retouches légères** : cohérence du vocabulaire « carte de soutien », lien vers la participation ; partenaires inchangés sur le fond |
| `pages/presentation.css`, `pages/cinematic.css` | Styles publics | **Ajouts ciblés** de styles scoped ; pas de refonte des styles existants |
| `lib/motion.ts`, `motionTokens.ts`, `guidedScroll.ts`, `motionOverride.ts`, `quality.ts` | Animations, mouvement réduit, qualité | **Réutilisés** ; chaque nouvelle animation a un repli mouvement réduit |
| `lib/publicApi.ts` (`getVisitorId`, partage, `referral.ts`) | Visiteur anonyme, code de partage | Conservé ; le parrainage reste indépendant |
| `netlify/functions/api.mjs` | API publique Netlify | **Étendu** + extraction de helpers (stockage, e-mail, crypto, HTTP) ; routes compte conservées en lecture legacy, plus mises en avant |
| `e2e/static-server.mjs` | Serveur d’aperçu local | **Étendu** au même contrat (vote/carte/idées/admin simulés) |
| `netlify.toml` | Build, redirections, en-têtes/CSP | **Ajusté** (HSTS, éventuel script carte externe déjà couvert par `self`) |
| `docs/VOTE_OFFICIEL.md`, `README.md` | Documentation | Mis à jour en fin de Phase 2 (pas maintenant) |
| `auth.tsx`, pages cockpit privées | Session du cockpit | **Hors périmètre — intacts** |
| `content/presentation.ts`, `content/content.test.ts` | SEO, textes, tests | Ajouts de constants/copy ; tests adaptés |
| Tests existants Vitest (`src/**/*.test.ts`) | 72 tests | À préserver ; nouveaux tests unitaires + E2E Playwright |

---

## 5. Proposition narrative complète

**Slogan conservé : « Deux idées. Une ambition commune. »** — aucune marque secondaire, aucun vocabulaire VIP/fondateur/membre.

### 5.1 Fil conducteur
1. **MILES d’abord comme intelligence personnelle** (héros et séquence 01-02) : l’assistant, la mémoire, le contrôle par l’utilisateur.
2. **Puis sa matérialisation** (séquence 03-04) : la Miles Box et Miles Companion.
3. **Enfin le visiteur** (séquence 05 enrichie) : après « Deux idées » et « Deux créateurs », la **troisième carte** matérialise la personne qui soutient. Le soutien n’est pas un like en l’air : c’est une voix vérifiée qui compte et qui reçoit un souvenir personnel durable.
4. **Construire la suite** : deux gestes distincts et complémentaires — *soutenir MILES* (avis positif ou négatif, compté une fois par identité vérifiée, avec carte) et *proposer une idée* (modérée avant publication, suivie, avec réponses officielles).

### 5.2 Textes proposés (à valider)

**Transition vers la troisième carte** (sous la paire de créateurs / en ouverture de `#ensemble`) :
> « Deux idées ont grandi. Deux personnes les ont portées. Aujourd’hui, une troisième carte peut rejoindre les leurs : la vôtre. »
> CTA : « Découvrir ma carte de soutien » (ancre vers la section soutien, pas d’ouverture automatique de fenêtre).

**Bloc soutien** (remplace « Ça vous a plu ? ») :
> **Soutenez MILES.**
> Un assistant personnel local, un boîtier qui prend forme, une aventure encore ouverte. Votre soutien vérifié mesure l’intérêt pour le projet et nous aide à savoir ce qui compte pour vous.
> Avantages affichés **avant** le champ e-mail :
> - une voix comptée une seule fois par adresse e-mail vérifiée ;
> - une carte personnelle numérotée, téléchargeable en PNG, récupérable sur un autre appareil ;
> - la possibilité de modifier ou retirer votre soutien à tout moment ;
> - un avis positif **ou négatif** : les deux sont utiles et affichés séparément.
> Boutons : « J’aime » / « J’aime pas » (compteurs officiels vérifiés). Sous le bloc : « Vous pouvez voter pour mesurer notre travail, ou nous écrire pour aller plus loin. »

**Modale de vérification (une seule étape, sans compte)** :
> « Pour compter votre soutien une seule fois, confirmez simplement votre adresse e-mail. Aucun mot de passe, aucun compte à créer. Vous recevrez un lien à usage unique valable 30 minutes. »
> Champs : e-mail obligatoire ; prénom ou pseudonyme **facultatif** (affiché sur la carte, 2–24 caractères, jamais l’e-mail).
> Après envoi : « Regardez dans votre boîte mail. Un clic suffit : votre carte de soutien s’affichera directement. Pensez aux spams. » + bouton « Renvoyer l’e-mail » / « Modifier l’adresse ».

**Page de confirmation (après clic dans l’e-mail)** :
> Titre : « Merci, votre voix est enregistrée. »
> Sous-titre : « Votre carte de soutien est prête. Elle porte votre numéro permanent ; gardez-la, téléchargez-la ou retrouvez-la plus tard avec votre e-mail. »
> Carte personnelle affichée directement ; bouton « Télécharger ma carte (PNG) » ; lien « Continuer vers le site » ; lien « Modifier ou retirer mon soutien » (retour à `/#nous-soutenir`).
> Cas avalés sans jargon : lien expiré (« Demandez un nouveau lien depuis le site »), lien déjà utilisé (« Votre vote est déjà confirmé » + bouton récupérer ma carte), soutien déjà confirmé (retourne directement la carte).

**Section idées — « Construire la suite, ensemble »** :
> « Une idée pour MILES ? Proposez-la. Nous lisons tout, nous publions ce qui est utile, et nous vous disons où ça en est. »
> Explication des statuts et de la modération : « Chaque proposition est relue avant publication. Vous pouvez soutenir les idées des autres ; ce vote est indépendant du soutien général à MILES. »
> État vide honnête : « Aucune proposition publiée pour l’instant. La première peut venir de vous. »
> Statuts affichés : **À l’étude**, **Retenue**, **En développement**, **Intégrée**, **Non retenue**.

**Encadré INNOVEZ (proche de la participation)** :
> « MILES est imaginé pour le concours **INNOVEZ** de *Science & Vie Junior*. Les soutiens enregistrés sur ce site mesurent l’intérêt porté au projet ; les suggestions aident à faire évoluer MILES. Ce sont des indicateurs de notre démarche, pas des votes officiels du concours, et ils n’influencent pas son classement. »

---

## 6. Storyboard des nouvelles animations

Toutes les animations respectent `prefers-reduced-motion` et la bascule « Animations » (`data-motion="reduce"`), sans boucle infinie décorative, et se déclenchent au plus une fois par entrée en vue (`IntersectionObserver`).

| # | Moment / déclencheur | Animation | Durée / courbe | Repli mouvement réduit |
|---|---|---|---|---|
| 1 | Entrée dans `#ensemble` / après la paire de cartes créateurs | Les cartes Stan (bleu) et Adam (violet) s’écartent légèrement (translateX ∓16 px, opacité des bords), un filet lumineux bleu→violet converge au centre et la **troisième carte** se dévoile (opacity 0→1, translateY 24 px→0, scale 0.96→1) avec un halo `SpotlightCard` bref | 850 ms, `cubic-bezier(0.16, 1, 0.3, 1)` ; stagger 120 ms | Apparition immédiate, sans translation ni halo animé |
| 2 | Clic sur la troisième carte / défilement vers le bloc soutien | La carte se soulève (translateY -6 px) et la bordure lumineuse suit le pointeur ; CTA focalisé clavier déclenche le halo | 280 ms | Aucune transformation ; focus visible statique |
| 3 | Clic « J’aime / J’aime pas » non vérifié | Ouverture de la modale (fade + scale 0.96→1), focus piégé dans la modale, fond assombri ; aucun compte demandé | 220–300 ms | Apparition instantanée |
| 4 | Envoi e-mail réussi | Bascule de l’étape 1→2→3 (étapes numérotées), coche animée sur l’e-mail envoyé, bouton « Renvoyer » activé après 30 s | 250 ms | Sans animation, mêmes états |
| 5 | Retour sur l’onglet / polling pendant l’attente | Mise à jour discrète en `aria-live` ; si confirmé dans un autre onglet, fermeture de la modale et apparition de la carte | 300 ms | Idem sans transition |
| 6 | Page de confirmation e-mail (GET `/api/vote/confirm`) | Entrée de la carte (scale 0.96→1, halo bleu/violet une seule fois 1,2 s), coche de succès, bouton « Télécharger ma carte » ; aucune pluie de confettis | 700 ms + halo 1,2 s | Affichage statique immédiat |
| 7 | Survol/clic de la carte personnelle | Même comportement `SpotlightCard` que les cartes créateurs : spotlight couleur combinée, flare au clic, inclinaison désactivée sur tactile | Continu au pointeur | Halo statique au focus uniquement |
| 8 | Section idées : apparition des cartes | Stagger 60 ms, translation 12 px, opacité ; badge de statut en fondu | 420 ms | Apparition immédiate |
| 9 | Soutien d’une idée | Cœur/pouce qui se remplit (scale 1→1,08→1), compteur qui roule, message `aria-live` | 260 ms | Changement immédiat |
| 10 | Statut de projet mis à jour par la modération | Transition douce de la puce de statut, sans flash | 250 ms | Changement immédiat |

---

## 7. Maquette de la carte personnelle

Fichier de démonstration : **`maquette-carte-soutien.html`** (ouvrir dans un navigateur ; aucune ressource externe).

### 7.1 Spécification visuelle
- **Format** : carte paysage ratio ≈ 16:9 (référence 1000 × 560 px ; export PNG **1600 × 900 px**), rayon 24 px, padding 22–24 px, même verre sombre + `backdrop-filter: blur(14px)` + trame technique 28 px que les cartes créateurs.
- **Matériaux / couleurs** : dégradé de fond et bordure combinant **bleu Stan `#5aa7ff`** et **violet Adam `#a78bfa`** ; le mélange (angle du dégradé, proportion et position du halo) dérive d’une **graine = numéro de carte** ; variantes discrètes (3 familles de motifs) mais toujours dans la même palette, pas de nouvelle marque.
- **Contenu (jamais d’e-mail)** :
  - en-tête monospace : `CARTE DE SOUTIEN · N° M-7K4P-92QX` ; pastille `SOUTIEN VÉRIFIÉ` (ou `AVIS EXPRIMÉ` selon arbitrage) ;
  - monogramme carré 86 px avec le **monogramme MILES** (mark existant `miles-box-mark` / logo MILES monochrome, pas une initiale de personne) ;
  - kicker : « Votre voix dans le projet » ; titre : le **prénom/pseudonyme** s’il a été fourni (ex. « Camille ») sinon « Soutien MILES » ; description : « Merci d’avoir pris part à l’aventure MILES. Votre regard accompagne un assistant personnel local, utile et maîtrisé par son utilisateur. » ;
  - date de confirmation : « Confirmé le 12 janvier 2027 » ;
  - pied : tags discrets (`Assistant local`, `Miles Box`, `Communauté` remplacés par `Avis vérifié`, `Carte n° …`, date) et signature « MILES · Carte personnelle ».
  - **Interdits** : « fondateur », « propriétaire », « membre officiel », e-mail, adresse, numéro de vote, données personnelles non fournies.
- **Interactions** : `SpotlightCard` (halo, flare au clic/pression, bordure lumineuse qui suit le pointeur et le focus clavier) ; pas de tilt 3D agressif sur mobile.
- **Téléchargement PNG** : bouton « Télécharger ma carte (PNG) » ; dessin sur `<canvas>` 1600 × 900 aux mêmes coordonnées/couleurs/textes (police de repli Georgia / système si la police n’est pas embarquée dans le canvas ; possibilité de charger Fraunces/Jost via `@font-face` puis `document.fonts.ready` avant dessin). Nom de fichier : `miles-carte-M-7K4P-92QX.png`. Le rendu téléchargé est statique et identique à la variante de la carte à l’écran (halo figé au centre).
- **Accessibilité** : image/carte décorative accompagnée d’un texte alternatif équivalent ; boutons ≥ 44 px ; contraste texte ≥ 4,5:1 ; informations essentielles aussi dans le DOM ; focus visible.

### 7.2 Variante « carte de participation » et avis négatif
La mission demande la carte de soutien et conserve l’avis négatif. Proposition par défaut (à valider) : **toute identité vérifiée qui s’exprime (J’aime ou J’aime pas) reçoit sa carte** ; la carte reste neutre (« Carte de soutien », « Votre voix dans le projet ») et n’affiche pas le choix. Sinon une personne qui vote négativement n’aurait pas de carte, ce qui serait perçu comme une punition. Ce point est une **question de validation** (§ 14, Q1).

---

## 8. Maquette de la section de participation

Fichier de démonstration : **`maquette-participation.html`**.

### 8.1 Structure de la section (dans `#ensemble`, après la transition troisième carte)
1. **Intro narrative** courte (2–3 lignes) et transition depuis les créateurs.
2. **Bloc « Soutenir MILES »** :
   - compteurs officiels `J’aime` / `J’aime pas` (chiffres venant du serveur, jamais inventés) et message honnête si vide ;
   - liste des avantages **avant** le champ e-mail ;
   - boutons d’avis ; clic non vérifié → **modale unique e-mail** (e-mail + pseudo facultatif, aucun mot de passe), mentions confidentialité (e-mail jamais affiché publiquement, utilisé seulement pour vérifier et récupérer la carte) ;
   - une fois vérifié : état « Votre soutien est confirmé » avec miniature de la carte, bouton « Voir / télécharger ma carte », « Récupérer sur un autre appareil » (renvoi d’un lien par e-mail), modification/retrait possible par re-clic ou bouton dédié ;
   - si l’utilisateur est déjà vérifié (cookie d’une visite précédente/confirmation e-mail) : pas de modale, action directe.
3. **Bloc « Proposer une idée »** :
   - formulaire : titre (5–120 caractères), description (20–2 000 caractères), pseudo facultatif, e-mail pour vérifier (si non déjà vérifié) ; cases d’information : relecture avant publication, pas de publication automatique, aucune donnée personnelle publique ;
   - liste publique des idées **publiées** uniquement : titre, texte, pseudo ou « Visiteur vérifié », date, compteur de soutiens, bouton « Soutenir / Retirer mon soutien » (identité vérifiée requise), badge de statut parmi les 5, bloc « Réponse officielle de Milescorp » si publiée ; filtres par statut ; tri simple (récentes / plus soutenues) ;
   - aucun exemple en production ; en local/maquette seulement, cartes marquées « exemple de maquette » ;
   - pagination/limite (ex. 30 idées par page) pour tenir dans Blobs/fonction.
4. **Encadré INNOVEZ** honnête (texte § 5.2), sans confusion votes du site / votes du concours.
5. **Partage** : bouton discret existant conservé, jamais obligatoire.

### 8.2 Modération et administration (concept)
- Page `/admin` dédiée, absente de la navigation, `noindex`.
- Authentification : jeton `ADMIN_MODERATION_TOKEN` saisi une fois (stocké `sessionStorage`), envoyé en `Authorization: Bearer` sur `/api/admin/*` ; aucune session cookie admin, aucun jeton dans le JS buildé.
- File « En attente » : liste des idées non publiées, avec date, contenu, pseudo, actions **Publier** (statut initial « À l’étude »), **Refuser** (motif facultatif interne), **Modifier** (titre/texte sanitizé).
- Idées publiées : changement de statut parmi les 5 valeurs, publication/mise à jour d’une **réponse officielle** (texte borné, date, signature « Milescorp »), possibilité de masquer/dépublier.
- Journal d’audit minimal (action, id, date) ; rate-limit ; aucune donnée personnelle sensible affichée (seulement pseudo et hash tronqué éventuel, jamais l’e-mail).

---

## 9. Simplification de la vérification

### 9.1 Principe : un seul geste, l’e-mail
- **Plus aucun compte ni mot de passe** dans le parcours public. Les routes `/api/account/*` et les blobs `account/` existants ne sont pas supprimés (compatibilité ascendante, aucune migration) mais ne sont plus utilisés ni présentés dans l’interface. `readVerifiedIdentity` continue d’accepter un ancien cookie `miles_account` pour ne pas déconnecter les visiteurs existants.
- **Vérification par e-mail** : jeton aléatoire 24 octets (192 bits), stocké **haché** (SHA-256) dans Blobs (`pending-vote/<sha256(token)>`, `identity-pending/<sha256(token)>`, `card-recover/<sha256(token)>`), usage unique, expiration 30 min, comparaison à temps constant. Les anciennes clés `pending-vote/<token>` en clair restent lues pour ne pas invalider un lien en circulation au moment du déploiement.
- **Cookie d’identité** : `miles_verified` signé HMAC (secret existant `meta/vote-secret` ou `VOTE_SECRET`), HttpOnly, SameSite=Lax, Secure en HTTPS, 1 an ; contient `{ e: emailHash, m: email }` (comme aujourd’hui) ou une version minimisée `{ e, exp }` avec e-mail stocké côté serveur ? Pour l’instant conserver le format existant pour compatibilité ; ne jamais exposer l’e-mail dans les réponses publiques autres que la réponse privée `GET /api/vote` de l’identité vérifiée (ou la masquer).
- **Trois cas d’usage couverts par le même mécanisme** :
  1. *Soutenir MILES* : `POST /api/vote/request { email, vote, pseudo? }` → e-mail avec lien `GET /api/vote/confirm?token=` ; le clic confirme le vote et **affiche directement la page de remerciement + la carte personnelle** (pas de « retournez sur le site »).
  2. *Agir sur les idées* (proposer, soutenir) : si pas encore vérifié, `POST /api/identity/request { email, next? }` envoie un lien de vérification ; `GET /api/identity/confirm?token=` pose le cookie et renvoie vers l’action/`/soutenir#participer`. Un seul clic, même cookie réutilisé ensuite.
  3. *Récupérer sa carte sur un autre appareil* : `POST /api/card/recover { email }` → réponse toujours identique (anti-énumération) ; si un soutien existe, e-mail avec lien `GET /api/card/recover?token=` valable 30 min, usage unique ; le clic pose le cookie et affiche la carte (ou redirige vers `/#ma-carte`). Si aucun soutien n’existe pour cet e-mail, l’e-mail explique comment participer (ou aucun e-mail n’est envoyé mais la réponse reste identique — à trancher : recommandé d’envoyer un e-mail explicatif pour ne pas bloquer, sous réserve quota).
- **Erreurs et cas limites gérés** : jeton absent/invalide (400), expiré (410 + bouton « redemander un lien »), déjà utilisé (410/200 avec message « déjà confirmé » + récupération carte), confirmation déjà effectuée (affiche la carte/état actuel), changement d’appareil (cookie absent → récupération par e-mail), e-mail invalide (400), quota/429 (message + délai), Brevo indisponible (502 + proposition de réessayer), tentative avec un autre e-mail (identité du cookie ≠ e-mail demandé → traiter la nouvelle identité, pas de fusion automatique).

### 9.2 Google (facultatif) — étude
- Techniquement possible à coût 0 € (Google Cloud OAuth consent screen en mode test/production, client ID/secret, PKCE, `state` signé) ; le compte Google fournit un e-mail vérifié → même `emailHash`, même cookie, donc aucune duplication.
- **Recommandation** : **ne pas implémenter en Phase 2 initiale** ; le magic link e-mail est suffisant, plus simple, sans dépendance Google ni écran de consentement. Prévoir l’architecture (identité = e-mail vérifié) pour l’ajouter plus tard derrière `GOOGLE_CLIENT_ID` sans refonte. À valider par l’utilisateur (§ 14, Q3).

### 9.3 Doublons et abus
- Un seul soutien actif par identité vérifiée (hash d’e-mail) : modification/retrait libres ; non-affirmation d’unicité physique (une personne peut avoir plusieurs e-mails) — formulation honnête sur le site.
- Limites conservées : `read` 120/min–1200/h par IP, `write` 30/min–300/h, `email` 5/min–25/h, 30 s par e-mail ; ajout quotas idées (ex. 3/24 h par hash, 10/24 h par IP) et quota e-mail global quotidien (250/jour).
- Aucun comptage avant confirmation serveur : les totaux ne lisent que `official/` ; un clic non confirmé ne crée aucun événement officiel.

---

## 10. Architecture technique et modèle de données

### 10.1 Vue d’ensemble
- **Frontend** : React 19 + Vite (existant). Ajout de composants et pages lazy ; aucune nouvelle dépendance npm nécessaire. PNG généré côté navigateur via Canvas 2D (pas de bibliothèque lourde).
- **Backend** : fonction unique Netlify `netlify/functions/api.mjs` sur `/api/*` (existante), à organiser en modules internes (`netlify/functions/lib/{http,store,crypto,email,card,ideas}.mjs`) pour la lisibilité ; `@netlify/blobs` et `node:crypto` uniquement.
- **Stockage** : **même store Netlify Blobs `miles-public-v2`**, aucune nouvelle base, aucune migration ; nouveaux préfixes uniquement. Écritures conditionnelles `onlyIfNew` / `onlyIfMatch` (ETag) disponibles dans `@netlify/blobs` pour éviter les courses (numéros, soutiens d’idées, quotas).
- **E-mail** : API Brevo existante, expéditeur `milescorp.contact@gmail.com`, quota 300/jour ; toutes les réponses sont en français, sans HTML inline risqué, échappement systématique.
- **Admin** : page React `/admin` (lazy, noindex) + routes `/api/admin/*` protégées par jeton Bearer en variable d’environnement.
- **Serveur local** : `e2e/static-server.mjs` étendu pour reproduire tout le contrat (stockage JSON local, lien de confirmation renvoyé dans la réponse, aucun e-mail réel).

### 10.2 Modèle de données (Netlify Blobs `miles-public-v2`)

| Préfixe / clé | Statut | Contenu | Notes |
|---|---|---|---|
| `official/<emailHash>/<stamp>-<rand>-<u|d>` | **existant, conservé tel quel** | événement immuable de soutien | lecture inchangée ; `emailHash = sha256(email normalisé)` ; dernier événement gagnant ; retrait = suppression des événements du hash (comportement actuel conservé) |
| `pending-vote/<token>` | **existant, legacy** | `{emailHash, email, choice, exp, createdAt}` | lu encore si présent ; nouveaux jetons écrits sous `pending-vote/<sha256(token)>` avec `v:2` et `pseudo?` |
| `pending-vote/<sha256(token)>` | **nouveau** | `{v:2, emailHash, email, choice, pseudo?, exp, createdAt}` | suppression après confirmation/expiration |
| `card/<emailHash>` | **nouveau** | `{ number: "M-XXXX-XXXX", pseudo: string|null, confirmedAt: epoch ms, updatedAt, active: true, firstChoice: "up"|"down" }` | **aucun e-mail en clair** ; `number` dérivé HMAC + stocké pour permanence ; `pseudo` nettoyé 2–24 caractères (ou vide) ; conservé même si `none` (statut « retiré ») |
| `identity-pending/<sha256(token)>` | **nouveau** | `{ emailHash, exp, next?, createdAt }` | vérification générique pour idées/actions |
| `card-recover/<sha256(token)>` | **nouveau** | `{ emailHash, exp, createdAt }` | récupération de carte sur un autre appareil |
| `ideas/<id>` | **nouveau** | `{ id, title, body, pseudo, status, published, createdAt, updatedAt, publishedAt, officialResponse: {text, at}|null, authorHash? }` | `id` = 12 octets aléatoires base64url ; statuts : `a_letude`, `retenue`, `en_developpement`, `integree`, `non_retenue` ; publication par admin uniquement ; jamais d’e-mail |
| `idea-support/<ideaId>/<emailHash>` | **nouveau** | `"1"` | soutien actif = présence de la clé (set/delete idempotent) ; compteur = somme des clés du préfixe (indépendant de `official/`) |
| `rate/<scope>/<ipHash>/<hourBucket>/...` | existant, étendu | compteurs de débit | mêmes mécaniques pour les nouvelles routes (`scope` : read/write/email/ideas/admin) |
| `vote-throttle/<emailHash>` | existant, étendu | horodatage dernier e-mail | aussi pour `idea-throttle`/`recover-throttle` par hash |
| `meta/vote-secret` | existant, conservé | secret HMAC des cookies | ne pas le régénérer ; lecture prioritaire existante |
| `meta/card-counter` / `CARD_NUMBER_SECRET` | **nouveau** | numéro dérivé HMAC-SHA256(secret, "card:"+emailHash) → base32 8 caractères `M-XXXX-XXXX` | déterministe, permanent, aucune course ; collision négligeable (2^40) ; pas de compteur séquentiel |
| `meta/email-day/<YYYY-MM-DD>` | **nouveau** | compteur d’e-mails envoyés | garde-fou 250/jour ; réinitialisation implicite par date (UTC ou Paris) |
| `visit/<code>/<visiteur>` | existant, conservé | parrainage/concours (visites) | intact ; distinct des votes et idées |
| `account/<emailHash>` | existant, conservé | comptes legacy (hash mot de passe) | plus utilisé par l’UI ; pas supprimé (aucune migration/destruction) |
| `meta/audit-admin/...` | **nouveau (option)** | trace actions admin minimale | sans secret ni e-mail |

### 10.3 Contrat d’API (existant + nouveau)

Existants conservés :
- `GET /api/vote` → totaux officiels + identité courante (`verified`, `method`, `email` privé) + **nouveaux champs** `card: { number, pseudo, confirmedAt, active } | null` (aucun e-mail dans `card`) ; le schéma historique reste lisible par l’ancien front.
- `POST /api/vote { vote: "up"|"down"|"none" }` → identité vérifiée requise (cookie e-mail ou legacy compte).
- `POST /api/vote/request { email, vote, pseudo? }` → envoie le lien de confirmation ; limite 30 s/e-mail + limites IP + quota quotidien.
- `GET /api/vote/confirm?token=` → consomme le jeton, crée/met à jour `official/` et `card/<hash>`, pose le cookie, **retourne une page HTML autonome de remerciement + carte + bouton PNG** (script externe self).
- `/api/account/*`, `/api/ref`, `/api/contest` : conservés à l’identique (legacy).

Nouveaux :
- `POST /api/identity/request { email, next? }` → envoie un lien de vérification d’identité (usage : soutenir une idée, proposer une idée) ; réponse générique identique que l’e-mail existe ou non.
- `GET /api/identity/confirm?token=` → consomme, pose `miles_verified`, redirige vers `next` sûr (chemin interne uniquement, ex. `/soutenir#participer`) ou page de confirmation.
- `POST /api/card/recover { email }` → réponse générique ; envoie le lien si un soutien/carte existe.
- `GET /api/card/recover?token=` → consomme, pose le cookie, affiche la carte (même page HTML autonome réutilisée).
- `GET /api/card` → carte de l’identité vérifiée (cookie requis), sans e-mail.
- `GET /api/ideas?statut=&page=&tri=` → idées publiées uniquement (contenu borné, statut, compteur de soutiens, réponse officielle, `supportedByMe` si cookie), pagination 30 ; aucune idée non publiée.
- `POST /api/ideas { title, body, pseudo?, email? }` → si cookie vérifié : crée `ideas/<id>` non publié (en attente de modération) ; sinon exige `email`, crée un brouillon en attente de vérification + envoie le lien `identity/confirm` avec `next=/api/ideas/verify?token=…` (ou stocke le brouillon `idea-pending/<tokenHash>` et ne crée l’idée qu’après clic) ; réponse « envoyée à la modération » sans publier.
- `GET /api/ideas/verify?token=` → confirme l’e-mail, crée l’idée en attente, pose le cookie, page de confirmation.
- `POST /api/ideas/<id>/support { support: boolean }` → identité vérifiée requise ; `set`/`delete` de `idea-support/<id>/<hash>` ; retourne compteur et état.
- `GET /api/admin/ideas?etat=en_attente|publiees|toutes` (Bearer) → file de modération.
- `POST /api/admin/ideas/<id>` (Bearer) `{ action: "publier"|"refuser"|"modifier"|"statut"|"reponse"|"depublier", ... }` → applique l’action, borne/échappe les textes, met à jour `updatedAt`, journalise.
- Codes et erreurs : 400/401/403/404/405/409/410/413/415/429/502/503 cohérents ; `Retry-After` sur 429 ; jamais de détail interne dans les réponses.

### 10.4 Page de confirmation autonome et PNG
- Route `GET /api/vote/confirm` et `GET /api/card/recover` renvoient un HTML minimal (pas le bundle React) référençant uniquement des fichiers statiques du site : `/assets/supporter-card.css` et `/assets/supporter-card-export.js` (à créer dans `public/assets/…` ; CSP `script-src 'self'` et `style-src 'self' 'unsafe-inline'` déjà compatibles).
- Les données de carte sont passées par attributs `data-*` échappés (jamais en script inline).
- `supporter-card-export.js` lit le DOM, dessine la carte sur un `<canvas>` 1600×900, gère `document.fonts.ready`, puis déclenche `canvas.toBlob` → lien de téléchargement `miles-carte-<numéro>.png` ; si Canvas indisponible, bouton masqué et message honnête.
- La même fonction de dessin (mêmes constantes/seed) est partagée conceptuellement avec le composant React ; tester la parité visuelle (snapshot PNG vs capture DOM).

### 10.5 Serveur local (`e2e/static-server.mjs`)
- Étendre le contrat existant (vote vérifié, comptes legacy simulés) avec : `identity/request|confirm`, `card/recover`, `ideas`, `ideas/<id>/support`, `ideas/verify`, `api/admin/ideas*`.
- Stockage : fichier JSON temporaire `miles-local-votes.json` (même fichier ou `miles-local-participation.json`), mot de passe inchangé pour les comptes legacy de test.
- Les réponses e-mail locales contiennent les liens (`localConfirmUrl`, `localVerifyUrl`, `localRecoverUrl`) et n’envoient aucun e-mail réel ; l’interface d’aperçu les affiche comme aujourd’hui.

---

## 11. Estimation des coûts et limites gratuites

| Service | Offre actuelle | Limites / coûts | Impact du projet |
|---|---|---|---|
| **Netlify** (site + fonction + Blobs) | Free, 0 € | **300 crédits/mois** ; déploiement production **15 crédits** ; fonctions 10 crédits/GB-h ; bande passante 20 crédits/Go ; requêtes 2 crédits/10 000 ; 1 build concurrent ; reset le 12 du mois | Bloqué jusqu’au 12/01/2027 09:00 Paris ; prévoir **≤ 3–5 déploiements/mois** ; fonction légère et bornée ; éviter les `list()` massifs à chaque requête |
| **Netlify Blobs** | inclus | clé ≤ 600 octets, objet ≤ 5 Go, pages de 1 000 entrées ; cohérence forte possible ; écritures conditionnelles `onlyIfNew`/`onlyIfMatch` ; pas de transaction multi-clés | Largement suffisant pour votes/cartes/idées (quelques Ko par entrée, quelques centaines d’entrées) ; surveiller les opérations de liste (compteurs) |
| **Brevo** (e-mail transactionnel) | Free, 0 € | **300 e-mails/jour** (crédits d’envoi), 1 expéditeur validé `milescorp.contact@gmail.com` ; pas de domaine authentifié (`netlify.app` impossible) | Suffisant pour le lancement ; plafond applicatif 250/jour ; délivrabilité perfectible sans domaine réel |
| **Frontend / PNG** | 0 € | Canvas natif, aucune librairie supplémentaire | Aucun coût, bundle maîtrisé |
| **Google OAuth (option)** | 0 € | Projet Google Cloud gratuit, écran de consentement, client ID/secret | Non nécessaire ; à éviter en Phase 2 initiale |
| **Freebuff préversion** | existant | Worker + D1, déploiement manuel, ne connaît pas le vote officiel | Repli de secours seulement ; pas la cible de production |
| **Dépendances npm** | — | **aucune nouvelle dépendance** | 0 €, surface de sécurité inchangée |

---

## 12. Plan de conservation des données existantes

1. **Constat** : le site en ligne (déploiement du 20/12) utilise l’ancien système de votes par cookie navigateur (`vote/…` dans `miles-public-v2` théoriquement) ; interrogé aujourd’hui, `https://miles-companion.netlify.app/api/vote` renvoie `{"up":0,"down":0,"total":0,...}` et la préversion Freebuff renvoie aussi 0. Le système officiel actuel (`official/…`) n’est pas encore en ligne (code du 24–25/12 non déployé).
2. **Avant tout déploiement** (janvier) : inventorier et sauvegarder le store `miles-public-v2` via l’interface Netlify (Data & Storage > Blobs) ou la CLI (`netlify blobs:get` / export JSON) : lister les préfixes `official/`, `vote/`, `visit/`, `account/`, `pending-vote/`, `rate/`, `meta/` ; conserver l’export hors dépôt.
3. **Aucune suppression, aucun renommage** : on garde `miles-public-v2`, `official/`, `visit/`, `account/`, `pending-vote/`, `meta/vote-secret`. Les nouveaux préfixes (`card/`, `ideas/`, `idea-support/`, `identity-pending/`, `card-recover/`, `meta/email-day/`) sont ajoutés à côté.
4. **Compatibilité des votes existants** : `computeVotes` continue de lire `official/` exactement comme aujourd’hui ; un vote existant reste modifiable/retirable par son identité vérifiée (cookie ou nouveau lien e-mail) ; les cartes des votants existants sont créées à la demande (numéro déterministe, date = date de l’événement officiel).
5. **Anciens comptes** : les blobs `account/` ne sont pas supprimés ; un cookie `miles_account` encore valide reste accepté par `readVerifiedIdentity`, mais l’interface ne propose plus de créer un compte. Aucune migration de mot de passe.
6. **Anciens votes navigateur `vote/`** : à ne pas convertir automatiquement en votes officiels (non vérifiés par e-mail, contraires à la règle « un soutien n’est compté qu’après confirmation »). Décision à valider (Q5) : les laisser intacts et non comptés, ou les afficher séparément comme « historique » si l’inventaire montre des données non nulles.
7. **Jetons en circulation** : les liens `pending-vote/<token>` non expirés au moment du déploiement restent valables via la lecture legacy (double lecture clair/haché).
8. **Sauvegarde post-déploiement** : refaire un export du store après les premiers votes/idées réels et le conserver ; documenter la procédure de restauration (écriture des clés exportées via CLI/UI).

---

## 13. Plan de tests fonctionnels et visuels

### 13.1 Tests unitaires (Vitest, sans nouvelle dépendance)
- Helpers cartes : dérivation numéro/seed déterministe, format `M-XXXX-XXXX`, date, nettoyage pseudo (longueur, caractères, XSS), variante (angle/couleur), jamais d’e-mail dans le modèle public.
- Helpers idées : validation titre/texte/pseudo, tailles, statuts autorisés, transitions de statut, mapping libellés, pagination/tri.
- Client API (`publicApi.ts`) : types, erreurs serveur, `cache: no-store`, gestion 401/403/410/429.
- Tests fonction serveur (`netlify/functions/api.mjs` ou modules extraits) avec faux Blobs en mémoire et faux `fetch` Brevo : vote request/confirm (succès, expiré, déjà utilisé, déjà confirmé, jeton altéré), changement/retrait, cookie legacy compte, carte (création, permanence, absence d’e-mail), récupération autre appareil, idées (soumission vérifiée/non vérifiée, vérification e-mail, statuts, réponse officielle, soutien/retrait, indépendance des totaux), admin (sans jeton 401, mauvais jeton 401, actions, rate-limit), limites de taille/JSON/origine, quota e-mail, non-fuite d’e-mail dans les réponses publiques.

### 13.2 Tests de contrat et parité local/production
- Même batterie de scénarios exécutée contre `e2e/static-server.mjs` (aperçu local) et contre la fonction (mock) ; vérifier que les réponses JSON, codes HTTP et pages HTML de confirmation sont identiques en structure.
- Vérifier `npm run typecheck`, `npm test` (72 tests existants à préserver + nouveaux), `npm run build` avec `VITE_PUBLIC_COPY=1`.

### 13.3 Tests E2E et visuels (Playwright, local uniquement)
- Parcours soutien desktop 1440×900 et mobile 375×812 : clic J’aime non vérifié → modale sans compte → e-mail → lien local → page de remerciement + carte directement affichée → téléchargement PNG (vérifier fichier non vide et dimensions 1600×900) → retour site → vote modifié → retiré.
- Récupération carte sur un autre contexte navigateur (cookies vides) via lien de récupération.
- Idées : proposer (vérification e-mail), admin (jeton) publier + réponse officielle + statut, visiteur voir/soutenir/retirer, état vide honnête, idée non publiée invisible.
- Accessibilité : axe-core sans violation critique, navigation clavier complète (skip link, cartes, modale focus piégé + Échap, formulaire idées, admin), `prefers-reduced-motion` et bascule « Animations » (aucune animation bloquante), contraste texte, `aria-live`.
- Responsive : pas de débordement horizontal à 320/375/768/1024/1440 ; cartes lisibles.
- Visuel : captures de référence (hero inchangé, cartes créateurs inchangées pour non-régression, transition troisième carte, bloc soutien, idées, modale, page confirmation, carte PNG) ; comparaison manuelle/visuelle assistée ; vérifier qu’aucune image/vidéo du film n’est dégradée.
- Performance : pas de hausse majeure du bundle (nouveaux composants lazy), pas de requêtes réseau supplémentaires au chargement initial de la page publique (chargement paresseux des idées/carte).

### 13.4 Tests post-déploiement (12/01 après 09:00 Paris)
- Smoke tests HTTP : `/`, `/soutenir`, `/api/vote`, `/api/ideas` ; en-têtes de sécurité ; redirections.
- Vote réel avec une adresse de test (`milescorp.contact@gmail.com`) : réception, clic, carte, téléchargement PNG, modification/retrait, récupération.
- Conservation : compteurs avant/après identiques, aucune perte de clés Blobs.
- Rollback prêt : redéploiement de l’ancien déploiement Netlify ou correctif unique (budget crédits).

---

## 14. Liste précise des fichiers à modifier / créer (Phase 2 — après validation)

### Fichiers existants à modifier
- `src/pages/Presentation.tsx` — transition troisième carte dans `#ensemble`, textes participation et INNOVEZ, ancres.
- `src/components/LikeCard.tsx` — refonte en panneau de soutien simplifié (email seul, plus de compte/mot de passe ; état carte).
- `src/lib/publicApi.ts` — types/fonctions carte, vérification d’identité, récupération, idées, admin ; retrait des appels de compte de l’UI (API legacy conservée).
- `src/components/PublicChrome.tsx` — pied de page, textes honnêtes (service e-mail Brevo), bloc soutien.
- `src/pages/Support.tsx` — vocabulaire/carte de soutien, lien vers `#participer` ; `src/pages/Partners.tsx` — mention INNOVEZ si pertinente (sinon inchangée).
- `src/App.tsx` — route `/admin` (lazy) ; éventuelle route de confirmation si page React (sinon HTML serveur).
- `netlify/functions/api.mjs` — nouveaux endpoints, compatibilité legacy, extraction éventuelle de helpers sous `netlify/functions/lib/`.
- `e2e/static-server.mjs` — même contrat en local.
- `netlify.toml` — HSTS, vérification CSP (scripts externes self), en-tête noindex `/admin`.
- `src/pages/presentation.css`, `src/pages/cinematic.css` — styles scoped `.mp-supporter*`, section idées, transition, page admin.
- `src/content/presentation.ts`, `src/content/content.test.ts` — textes/constantes et tests.
- `docs/VOTE_OFFICIEL.md`, `README.md` — documentation mise à jour (en fin de Phase 2 uniquement).

### Nouveaux fichiers à créer
- `src/components/SupporterCard.tsx` — carte personnelle interactive.
- `src/components/SupportPanel.tsx` — panneau soutien + modale e-mail unique + états carte.
- `src/components/IdeaBoard.tsx`, `src/components/IdeaCard.tsx`, `src/components/IdeaForm.tsx` — section participation.
- `src/pages/AdminIdeas.tsx` — modération admin.
- `src/content/support.ts` — copy validée, statuts, libellés.
- `src/lib/supporterCard.ts` — types, seed/variante, formatage, helpers (testable).
- `src/lib/exportCard.ts` — dessin Canvas PNG (côté app).
- `public/assets/supporter-card.css`, `public/assets/supporter-card-export.js` — page de confirmation autonome.
- `netlify/functions/lib/*.mjs` — helpers HTTP/store/crypto/email/card/ideas (si extraction).
- Tests : `src/lib/supporterCard.test.ts`, `src/lib/ideas.test.ts` (ou équivalents), `tests/api-public.test.mjs` (à placer selon convention), `e2e/public-support.spec.ts`, `e2e/admin-ideas.spec.ts`, captures de référence.
- `docs/REFONTE_SOUTIEN_PHASE2.md` (journal d’implémentation, plus tard).

### Fichiers à ne pas toucher
- `src/auth.tsx`, pages du cockpit privé (`Home`, `Chat`, `Device`, `Missions`, `Memory`, `Routines`, `Plans`, `Providers`, `Camera`, `Network`, `Settings`, `Journal`, `Dev`, `Pair`, `Gate`, `Login` selon mode public) ; firmware, box, assistant.
- Composants d’ouverture, film 3D, bande-son, cartes créateurs (sauf ajout de styles nouveaux sans modifier leur rendu).

---

## 15. Risques, compromis et incohérences à arbitrer

1. **Crédits Netlify épuisés** : aucune publication ni préversion Netlify avant le 12/01 09:00 Paris. Risque de découvrir un bug en production sans staging ; atténuation = parité locale, tests E2E, sauvegarde Blobs, budget de 1–2 déploiements correctifs.
2. **Quota Brevo 300/jour + délivrabilité** : un pic de demandes de vote peut épuiser le quota ; garde-fou 250/jour, messages clairs, pas de boucle de renvoi ; l’absence de domaine authentifié peut envoyer certains e-mails en spam (limite externe, non résolue par `netlify.app`).
3. **Coût des fonctions/Blobs** : `computeVotes` liste tous les événements `official/` à chaque GET ; acceptable à petite échelle mais à surveiller ; ne pas ajouter de listes massives pour les idées (pagination, compteurs par préfixe) ; seuil d’optimisation à documenter.
4. **Concurrence Blobs** : pas de transaction multi-clés ; utiliser `onlyIfNew`/`onlyIfMatch` pour l’unicité (idées, suppressions) et accepter « dernier écrivain gagne » pour les données de profil ; numéro de carte déterministe sans compteur.
5. **Ambiguïté carte / avis négatif** : faut-il une carte pour un « J’aime pas » ? (Recommandation : oui, carte neutre.) À valider.
6. **« Un seul soutien actif par identité vérifiée »** : ne garantit pas une personne physique unique (plusieurs e-mails possibles) ; ne pas écrire le contraire sur le site.
7. **Conservation des votes** : les votes officiels `official/` sont conservés ; les anciens votes navigateur `vote/` (non vérifiés) ne doivent pas être promus en votes officiels sans décision ; l’API en ligne renvoie 0 aujourd’hui mais l’inventaire Blobs reste à faire avant déploiement.
8. **Modération** : une file non publiée peut contenir des propos hors sujet ; l’admin doit pouvoir refuser sans publier de motif ; pas de publication automatique ; pas de promesse de réponse à toutes les idées.
9. **Google OAuth** : facultatif, non retenu pour la Phase 2 initiale (complexité, consentement, dépendance externe) ; peut être ajouté derrière variable plus tard.
10. **Contradiction apparente « site sans service extérieur »** : le pied de page actuel affirme « sans service extérieur » alors que Brevo est utilisé pour le vote ; mettre à jour cette mention de façon honnête (« sans traceur publicitaire ; e-mails envoyés via Brevo pour la vérification »).
11. **Développement local** : `npm run dev` proxy `/assets` vers Companion 8787 pose problème sans Companion ; utiliser le build + `e2e/static-server.mjs dist 4181` pour l’aperçu public (à documenter, sans casser le flux de dev du cockpit).
12. **Concours INNOVEZ** : ne jamais laisser entendre que les votes du site sont des votes officiels ni n’influencent le classement ; texte de l’encadré à valider (nom exact du concours et orthographe).

---

## 16. Questions de validation avant Phase 2

- **Q1 — Carte et avis négatif** : donner la carte de soutien aussi aux visiteurs qui votent « J’aime pas » (carte neutre, sans afficher le choix) ? *Recommandé : oui.*
- **Q2 — Pseudo** : facultatif, 2–24 caractères, affiché uniquement sur la carte (et jamais l’e-mail) ; modération simple (caractères imprimables, pas de liens) ? *Recommandé : oui.*
- **Q3 — Google** : on garde uniquement l’e-mail magique pour la Phase 2, Google en option plus tard ? *Recommandé : oui.*
- **Q4 — Récupération de carte** : envoyer un e-mail même si aucun soutien n’existe pour l’adresse (message générique côté site, e-mail explicatif) ? *Recommandé : non, réponse générique sans e-mail si aucun soutien, pour économiser le quota Brevo ; l’utilisateur qui n’a pas voté voit le même message et peut voter.*
- **Q5 — Anciens votes navigateur `vote/`** : les ignorer (non officiels) et les laisser intacts, ou les afficher comme historique séparé si l’inventaire en trouve ? *Recommandé : les laisser intacts non comptés, sauf données non nulles découvertes.*
- **Q6 — Validation narrative/DA** : valider les textes du § 5.2, la carte du § 7 et la section du § 8 (ou demander des ajustements) avant tout code.
- **Q7 — Domaine** : rester sur `miles-companion.netlify.app` + expéditeur Gmail validé pour l’instant (0 €), ou prévoir un vrai domaine plus tard ? *Recommandé : attendre ; ne pas utiliser `netlify.app` dans Brevo.*

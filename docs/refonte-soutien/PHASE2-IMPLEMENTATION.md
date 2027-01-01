# Refonte soutien & participation — Phase 2 implémentée (2026-12-28)

- **Auteur** : Agent A (sous-agents backend + frontend, intégration et vérifications Agent A).
- **État** : implémentation locale complète, revue indépendante traitée, **aucun déploiement**. Commits Agent A poussés sur `main` : `d50463a` (site Phase 2) et `3fb8d34` (film v3 audio/reprise). Publication Netlify prévue le **mardi 12 janvier 2027 après 09:00 (Paris)** (reset des crédits) — voir `PUBLICATION-20270112.md`.
- **Décisions** : voir `DECISIONS-VALIDEES.md`.

## 1. Ce qui est livré

### API (production + local, même cœur)
- `netlify/functions/lib/api-core.mjs` : cœur partagé (contrat JSON).
- `netlify/functions/api.mjs` : adaptateur Netlify Blobs (`miles-public-v2`, store conservé).
- `e2e/static-server.mjs` : aperçu local avec le même contrat, stockage JSON temporaire (`MILES_LOCAL_STATE`), aucun e-mail réel, liens locaux renvoyés (`?confirmation=`, `?recuperation=`, `?verification=`).
- Routes : vote (`GET/POST /api/vote`, `/api/vote/request`, `POST /api/vote/confirm`, `GET /api/vote/confirm` → 302 vers `/soutenir?confirmation=`), carte (`GET /api/card`, `POST /api/card/pseudo|recover|recover/confirm`), identité (`POST /api/identity/request|confirm`), idées (`GET/POST /api/ideas`, `POST /api/ideas/<id>/support`), admin (`GET/POST /api/admin/ideas[/<id>]` avec Bearer), legacy `/api/account/*`, `/api/ref`, `/api/contest`.
- Sécurité : jetons 24 octets stockés hachés SHA-256, TTL 30 min, usage unique ; jetons legacy en clair encore lus ; comparaison à temps constant ; same-site sur POST ; JSON borné (4 Kio / 8 Kio idées-admin) ; rate-limits IP + throttle 30 s/e-mail + quota e-mail quotidien 250 (`EMAIL_DAILY_LIMIT`, `EMAIL_ENABLED`) ; aucun e-mail dans les cartes/idées publiques/logs ; admin Bearer `ADMIN_MODERATION_TOKEN` ; journal `audit-admin/`.
- Conservation : `official/` inchangé ; anciens `vote/`, `account/`, `visit/`, `pending-vote/`, `meta/vote-secret` non supprimés/renommés ; backfill carte pour votants officiels legacy ; aucune migration.
- Vérification Google optionnelle (2026-12-30, inactive sans `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`) : `GET /api/auth/google/status|start|callback`, cookie signé `miles_verified` + retour `/carte?google=ok|error`, boutons masqués si non configuré — détail, variables et étapes Google Cloud dans `GOOGLE-LOGIN.md`.

### Frontend public
- `src/components/SupporterCard.tsx` + `src/lib/supporterCard.ts` + `src/lib/exportCard.ts` : carte personnelle neutre (bleu Stan + violet Adam, monogramme MILES, n° `M-XXXX-XXXX`, date, pseudo facultatif, repli « Soutien MILES »), variante déterministe par numéro, halo `SpotlightCard`, **téléchargement PNG 1600×900** via Canvas 2D, bouton « Modifier mon pseudo » (popup).
- `src/components/SupportPanel.tsx` (remplace LikeCard, ré-export de compatibilité) : avantages avant le champ e-mail, J’aime / J’aime pas + compteurs, modale e-mail + pseudo facultatif **sans compte ni mot de passe**, étapes d’attente, renvoi (30 s), polling 2,5 s + focus, carte + récupération sur un autre appareil + modification/retrait de l’avis.
- `src/components/PublicActionGate.tsx` + `PublicModal.tsx` : monté globalement dans `App.tsx` ; lit `?confirmation=`, `?recuperation=`, `?verification=`, nettoie l’URL, appelle l’API JSON et affiche **une popup modale sur le site** (remerciement + carte + PNG + modifier pseudo / récupération / vérification + rejeu d’un soutien d’idée en attente), états expiré/déjà utilisé/invalide/429, aucune page de validation séparée.
- `src/components/ThirdCardReveal.tsx` : transition « deux cartes créateurs → troisième carte » dans `#ensemble` (respecte mouvement réduit).
- `src/components/IdeaBoard.tsx`, `IdeaCard.tsx`, `IdeaForm.tsx` + `src/lib/ideas.ts` : « Proposer une idée » (titre 5–120, texte 20–2 000, pseudo facultatif, e-mail seulement si non vérifié), vérification e-mail → envoi en relecture, liste publiée uniquement (filtres 5 statuts, tri récent/soutenues, pagination 30, état vide honnête, réponse officielle), soutien/retrait par identité vérifiée, aucune donnée fictive.
- `src/pages/AdminIdeas.tsx` (route `/admin`, lazy, noindex client + en-tête Netlify) : jeton en `sessionStorage`, onglets En attente / Publiées / Toutes, publier (À l’étude), refuser, modifier, statut, réponse officielle, dépublier.
- `src/pages/Presentation.tsx`, `Support.tsx`, `PublicChrome.tsx`, `src/content/support.ts` : narration retravaillée MILES, section `#participer` / `#ensemble`, encadré INNOVEZ honnête, footer sans LikeCard (lien discret `/#participer`), mention Brevo ; récit, cartes créateurs, ouverture et film 3D intacts.
- `src/pages/presentation.css` : styles scoped (carte, popups, trio, soutien, idées, admin), responsive, focus visible, `prefers-reduced-motion` + `html[data-motion="reduce"]`.
- `netlify.toml` : HSTS + `X-Robots-Tag: noindex, nofollow` / no-store sur `/admin` et `/admin/*`.
- `package.json` : script `test:api` (tests backend `node --test`), aucune dépendance ajoutée.

## 2. Vérifications exécutées (2026-12-28)
- `npm test` : **90 tests / 13 fichiers OK** (72 existants + 18 nouveaux).
- `npm run test:api` : **32/32 OK** (29 cœur API + 3 serveur local).
- `npx tsc --noEmit` : OK.
- `VITE_PUBLIC_COPY=1 npm run build` : OK (156 fichiers).
- Smoke Playwright local réel (serveur `e2e/static-server.mjs` sur `:4181`) :
  - `/soutenir` : J’aime → modale sans champ mot de passe → e-mail + pseudo → lien local → `/soutenir?confirmation=…` → **popup** « Merci, votre voix est enregistrée », carte avec numéro `M-…`, pseudo, URL nettoyée, **PNG téléchargé 1600×900** (2,08 Mo), modification du pseudo en popup OK ;
  - idée : formulaire → lien `/soutenir?verification=…` → popup vérification + envoi en relecture → `/admin` jeton `local-admin-token` → publication → idée visible sur le site avec statut « À l’étude » → clic Soutenir non vérifié → popup de vérification e-mail ; aucune erreur console.
- Revue indépendante (2026-12-28) : **APPROUVÉ AVEC RÉSERVES** (aucun bloquant). Réserves traitées le 2026-12-29 :
  - carte : le champ pseudo n'est plus prérempli avec « Soutien MILES » quand le pseudo est vide (seul le placeholder reste) ;
  - idées : la proposition n'est déclarée transmise que si la confirmation a réellement créé l'idée (marqueur partagé entre onglets `miles.ideaSubmitted.v1` + événement `ideaSubmitted`), plus déduction depuis le seul cookie `verified` ;
  - `PublicActionGate` : le jeton reste dans l'URL pendant l'appel (F5 possible en cas d'échec réseau), nettoyage différé au succès / erreur définitive / fermeture ;
  - backend : refus précoce `Content-Length` > limite dans `readJson`, rate-limit sur `/api/account/me` et `/api/account/logout`, nouveau vote écrit avant suppression des anciens événements `official/` (pas de trou en cas d'interruption) ;
  - séparation des commits : film (`tools/intro-film/v3/{auto.py,audio.py,test_audio.py,film_spec.json}`) dans un commit distinct du site ;
  - limites résiduelles acceptées : consommation des jetons non atomique (lecture puis suppression Blobs), timing de `/api/card/recover` légèrement discriminant malgré la réponse générique, quota 24 h par identité pour les idées non implémenté, pas de test de concurrence réel Blobs.
- Après correctifs : `npm test` **90/90**, `npm run test:api` **32/32**, `tsc --noEmit` OK, build OK (156 fichiers).

## 3. Variables Netlify (déjà en place, valeurs non affichées)
- Existantes : `BREVO_API_KEY`, `BREVO_FROM_EMAIL=milescorp.contact@gmail.com`, `BREVO_FROM_NAME=MILES`, `PUBLIC_SITE_URL=https://miles-companion.netlify.app`, `NODE_VERSION=22`, `VITE_PUBLIC_COPY=1`.
- Ajoutées : `ADMIN_MODERATION_TOKEN`, `CARD_NUMBER_SECRET`, `VOTE_SECRET`, `EMAIL_DAILY_LIMIT=250`, `EMAIL_ENABLED=1`.
- Copie locale des secrets : `C:\Users\StanC\.config\opencode\miles-site-secrets.json` (hors dépôt).

## 4. Limites / points de suite
- Publication Netlify bloquée jusqu’au 12/01/2027 09:00 Paris (crédits) ; aucun déploiement de préversion possible avant.
- Brevo : domaine `miles-companion.netlify.app` non authentifiable → à supprimer dans Brevo ; expéditeur Gmail validé utilisé ; quota 300 e-mails/jour, plafond applicatif 250/jour.
- Quota 24 h par identite pour les idees : implemente (cle `idea-quota/<hash>/<timestamp>`, une idee par identite verifiee toutes les 24 h, reponse 429 `idea_quota` avec `Retry-After` ; couvre le parcours cookie verifie et le parcours e-mail `identity/request` + `identity/confirm`).
- `email` privé null dans `GET /api/vote` après récupération de carte (cookie minimisé `{e, v:2}`) : le front n’affiche pas l’e-mail de toute façon.
- Anciens styles `.mp-like-*`/`.mp-footer-like` conservés dans le CSS (inoffensifs).
- Tests Playwright publics non ajoutés au dépôt (smokes exécutés manuellement) ; les tests E2E existants ciblent le Companion.
- Après publication : surveiller les crédits Netlify, tester un vote réel avec `milescorp.contact@gmail.com`, contrôler Blobs, puis mettre à jour `docs/VOTE_OFFICIEL.md`.

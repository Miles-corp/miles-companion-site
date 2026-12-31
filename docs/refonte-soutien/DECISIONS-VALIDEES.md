# Refonte soutien & participation — décisions validées (2026-12-28)

- **Auteur** : Agent A (Phase 1 validée par l’utilisateur le 2026-12-28).
- **Référence** : `docs/refonte-soutien/PHASE1-ANALYSE-CONCEPTION.md` + maquettes `maquette-carte-soutien.html`, `maquette-participation.html`.

## Réponses validées
1. **Carte neutre pour les deux avis** : toute identité vérifiée qui vote « J’aime » ou « J’aime pas » reçoit sa carte personnelle. La carte n’affiche pas le choix (neutre : « Carte de soutien », « Votre voix dans le projet »).
2. **Pseudo facultatif** : 2–24 caractères, jamais obligatoire ; modifiable après coup via une **popup** (« Modifier mon pseudo »), vide autorisé (affichage de repli « Soutien MILES »). L’e-mail n’est jamais affiché sur la carte ni publiquement.
3. **Google OAuth** : optionnel, implémenté (commit `877ae2b`) et configuré côté Google Cloud + Netlify le 30/12/2026 ; la vérification par lien e-mail reste le parcours par défaut. Actif en production après le déploiement validé du 12/01/2027.
4. **Récupération de carte** : `POST /api/card/recover` répond toujours de façon générique ; n’envoie un e-mail que si un soutien/carte existe pour l’adresse (économie quota Brevo).
5. **Anciens votes `vote/`** : laissés intacts, non comptés, non convertis. Seul `official/` compte. Aucune suppression/renommage des données existantes ; `account/`, `visit/`, `pending-vote/`, `meta/vote-secret` conservés.
6. **Validation du vote dans une popup sur le site (pas sur une autre page)** : les liens e-mail arrivent sur le site avec un jeton en query et le frontend ouvre une **popup modale** :
   - `${PUBLIC_SITE_URL}/soutenir?confirmation=<token>` → popup remerciement + carte + téléchargement PNG + modifier pseudo ;
   - `${PUBLIC_SITE_URL}/soutenir?recuperation=<token>` → popup carte ;
   - `${PUBLIC_SITE_URL}/soutenir?verification=<token>` → popup vérification e-mail / envoi d’idée.
   Le backend expose des endpoints JSON ; plus aucune page HTML de confirmation autonome. L’ancien `GET /api/vote/confirm?token=` redirige (302) vers `/soutenir?confirmation=<token>` pour compatibilité.
7. **Direction narrative** : le prompt initial (ChatGPT) manquait de contexte ; la narration est retouchée par l’agent pour garder l’identité MILES (assistant personnel local d’abord, puis Miles Box ; slogan « Deux idées. Une ambition commune. » conservé ; aucune marque secondaire ni vocabulaire VIP/fondateur/membre ; encadré INNOVEZ séparé et honnête : les soutiens du site ne sont pas des votes officiels du concours et n’influencent pas son classement ; MILES garde son identité au-delà du concours).

## Publication Netlify (rappel)
- Dernière publication : 2026-12-20 20:27:15 UTC.
- Crédits gratuits épuisés ; reset : **mardi 12 janvier 2027 à 09:00 heure de Paris** (cycle mensuel du 12, pas 30 jours après la dernière publication).
- Développement/tests locaux uniquement avant cette date ; publication prévue le 12/01 après 09:00 (1 déploiement de production = 15 crédits ; viser 3–5 déploiements/mois max).
- Variables à mettre en place avant publication : `ADMIN_MODERATION_TOKEN`, `CARD_NUMBER_SECRET`, `VOTE_SECRET` (recommandé), `EMAIL_DAILY_LIMIT=250`, `EMAIL_ENABLED=1` (en plus des variables existantes `BREVO_API_KEY`, `BREVO_FROM_EMAIL`, `BREVO_FROM_NAME`, `PUBLIC_SITE_URL`, `NODE_VERSION=22`, `VITE_PUBLIC_COPY=1`).
- Brevo : ne pas utiliser `miles-companion.netlify.app` comme domaine (appartient à Netlify, non authentifiable) ; annuler/supprimer ce domaine dans Brevo, garder l’expéditeur Gmail validé.

## Chantiers lancés en parallèle (2026-12-28)
- Backend API publique + serveur local (`netlify/functions/api.mjs`, `e2e/static-server.mjs`) ;
- Frontend React/CSS (carte, popup, soutien simplifié, idées, admin) ;
- Film v3 : rendu final 4K 32 spp du plan 3 en arrière-plan (PC1, sorties E:) ;
- Film v3 : bande-son inédite 32 s (script `v3/audio.py`, sorties E:\MILES-film-v3\audio).

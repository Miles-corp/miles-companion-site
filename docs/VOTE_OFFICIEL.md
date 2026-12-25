# Vote officiel vérifié — MILES

- **Auteur** : Agent A
- **Date** : 2026-12-24
- **Objet** : vote officiel du site public MILES, réservé aux identités vérifiées (e-mail confirmé ou compte du site).

## Principe

Un vote (J'aime / J'aime pas) n'est compté dans les totaux officiels que si l'identité est vérifiée :

1. **Par e-mail** : l'utilisateur choisit son vote, saisit son adresse e-mail, reçoit un e-mail avec un bouton **« Confirmer mon vote »** (lien à usage unique, valable 30 minutes). Le clic enregistre le vote officiel et installe un cookie de vérification `miles_verified` (HttpOnly, SameSite=Lax).
2. **Par compte du site** : l'utilisateur crée un compte (e-mail + mot de passe de 8 caractères minimum) ou se connecte, puis vote directement. Le cookie de session `miles_account` (signé HMAC, HttpOnly, SameSite=Lax, 30 jours) identifie le compte.

Un même e-mail (qu'il vienne d'une confirmation e-mail ou d'un compte) ne dispose que d'un seul vote officiel, modifiable ou retirable à tout moment. Les votes sont stockés comme événements immuables `official/<sha256(email)>/<horodatage>-<aléa>-<u|d>` dans Netlify Blobs (`miles-public-v2`), comme les anciens compteurs.

## API (`netlify/functions/api.mjs`)

- `GET /api/vote` : totaux officiels + `verified`, `method` (`email`/`account`), `email`, `myVote`.
- `POST /api/vote` `{ "vote": "up" | "down" | "none" }` : exige une identité vérifiée (401/403 sinon).
- `POST /api/vote/request` `{ "vote": "up" | "down", "email": "..." }` : crée un jeton de confirmation et envoie l'e-mail (Brevo).
- `GET /api/vote/confirm?token=...` : confirme le vote (page HTML) et pose le cookie `miles_verified`.
- `POST /api/account/register` `{ "email", "password" }` : crée le compte et ouvre la session.
- `POST /api/account/login` `{ "email", "password" }` : ouvre la session.
- `POST /api/account/logout` : ferme la session.
- `GET /api/account/me` : compte connecté ou `null`.

Mots de passe : `scrypt` (sel aléatoire 16 octets, 64 octets dérivés), comparaison à temps constant. Jetons de confirmation : 24 octets aléatoires, usage unique, expiration 30 min.

## Variables d'environnement Netlify

- `BREVO_API_KEY` : clé API Brevo (envoi d'e-mails de confirmation). **Sans cette clé**, la voie e-mail répond 503 avec un message clair et la voie « compte » reste disponible.
- `BREVO_FROM_EMAIL` : expéditeur vérifié dans Brevo (par défaut `contact.sellisphere@hotmail.com`).
- `BREVO_FROM_NAME` (optionnel, défaut `MILES`).
- `PUBLIC_SITE_URL` (optionnel, défaut l'origine de la requête, attendu `https://miles-companion.netlify.app`).
- `VOTE_SECRET` (optionnel) : secret de signature des cookies, sinon généré et stocké dans `meta/vote-secret`.

## Aperçu local (`e2e/static-server.mjs`)

Le serveur local implémente le même contrat sans Netlify :

- **E-mail** : aucun e-mail réel n'est envoyé ; la réponse contient `localConfirmUrl` et l'interface affiche un bouton **« Confirmer mon vote (aperçu local) »**. Le clic confirme le vote et pose le cookie.
- **Compte** : création/connexion réelles en local (stockage `miles-local-votes.json` dans le dossier temporaire système, mots de passe hachés `scrypt`).

Commandes de test :

```powershell
npm run build   # avec VITE_PUBLIC_COPY=1
node e2e/static-server.mjs dist 4181
# ouvrir http://127.0.0.1:4181/soutenir ou /partenaires
```

## Mise à jour du 25/12/2026 — anti-spam, rapidité, redirection boîte mail, pop-up

- **Pop-up** : la vérification s'ouvre dans une fenêtre modale (portal dans `body`) avec étapes
  visuelles 1-2-3 et message explicite « un seul clic sur le bouton dans l'e-mail reçu suffit ».
- **Redirection boîte mail** : à l'envoi réussi (production), un onglet s'ouvre directement sur
  la boîte du fournisseur détecté (Gmail, Outlook/Hotmail, Yahoo, iCloud, Orange, Free, La Poste,
  Proton) ; l'onglet du site reste ouvert et se met à jour automatiquement au retour.
  En aperçu local, aucun e-mail réel n'est envoyé : un bouton « Confirmer mon vote (aperçu local) »
  est affiché à la place.
- **Anti-spam / vitesse** : limitation dédiée `email` (5/min, 25/h par IP) en plus de la limite
  générale, délai de 30 s par adresse e-mail (`vote-throttle/<hash>`), jeton aléatoire 24 octets
  à usage unique valable 30 min, appel Brevo direct avec délai maximal de 9 s. Bouton
  « Renvoyer l'e-mail » et « Modifier l'adresse » dans l'attente.

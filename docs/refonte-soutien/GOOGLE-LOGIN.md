# Vérification d'identité avec Google (optionnelle)

- **Date** : 2026-12-30
- **État** : implémenté, configuré côté Google Cloud et Netlify le 30/12/2026, testé en local contre le vrai Google ; **pas encore déployé** (publication Netlify prévue le 12/01/2027 après validation utilisateur).
- **Portée** : vérification d'adresse e-mail via Google OAuth 2.0 / OpenID Connect, en alternative au lien e-mail, pour voter (J'aime / J'aime pas) et recevoir sa carte, proposer une idée et soutenir une idée.

## 1. Variables d'environnement

À créer dans Netlify (Site configuration → Environment variables) **et** dans l'environnement local pour l'aperçu :

| Variable | Obligatoire pour activer | Rôle |
| --- | --- | --- |
| `GOOGLE_CLIENT_ID` | oui | Identifiant client OAuth « Web » (public, envoyé dans l'URL d'autorisation). |
| `GOOGLE_CLIENT_SECRET` | oui | Secret client Google, **strictement serveur**, jamais exposé au navigateur ni journalisé. À stocker comme secret Netlify (ne jamais le committer ni l'afficher). |
| `GOOGLE_REDIRECT_URI` | non | URI de retour exacte. Défaut : `https://miles-companion.netlify.app/api/auth/google/callback`. Surchargeable pour le local : `http://127.0.0.1:4181/api/auth/google/callback`. |

- Aucune variable préfixée `VITE_` : le secret ne doit jamais entrer dans le bundle client.
- Sans `GOOGLE_CLIENT_ID` **ou** sans `GOOGLE_CLIENT_SECRET` (ou avec une `GOOGLE_REDIRECT_URI` invalide), la fonctionnalité est **entièrement inactive** :
  - `GET /api/vote` renvoie `googleAuth: false` ;
  - `GET /api/auth/google/status` renvoie `{ "googleAuth": false }` ;
  - `GET /api/auth/google/start` et `/api/auth/google/callback` renvoient `503` JSON `{ error, code: "google_unavailable" }`, sans redirection ni cookie ;
  - aucun bouton Google n'est rendu dans `SupportPanel` (`VoteRequestModal`), `IdeaForm` ou `IdeaBoard` (`SupportVerifyModal`) ;
  - aucun appel réseau vers Google n'est effectué.
- Après ajout/modification des variables dans Netlify, un redéploiement est nécessaire pour que la fonction les lise.

## 2. Configuration Google Cloud Console — réalisée le 30/12/2026

- Projet Google Cloud : `miles-491020`.
- Client OAuth 2.0 de type **Application Web** nommé `MILES Site Web` (créé le 30/12/2026) :
  - origines JavaScript autorisées : `https://miles-companion.netlify.app`, `http://127.0.0.1:4181` ;
  - URI de redirection autorisés : `https://miles-companion.netlify.app/api/auth/google/callback`, `http://127.0.0.1:4181/api/auth/google/callback`.
- Écran de consentement (Google Auth Platform) : type **Externe**, état de publication **En production** depuis le 30/12/2026 ; scopes de base `openid`, `email`, `profile` uniquement (aucun scope sensible).
- Page Branding complétée : nom `Miles`, e-mail d'assistance, page d'accueil `https://miles-companion.netlify.app/`, politique de confidentialité `https://miles-companion.netlify.app/confidentialite`, domaine autorisé `miles-companion.netlify.app`.
- Page publique **Politique de confidentialité** ajoutée au site : `public/confidentialite/index.html` (servie à `/confidentialite`, lien « Confidentialité » dans le pied de page, rewrite Netlify). Elle décrit les données traitées (vote/carte, idées, connexion Google facultative), les cookies, la conservation, les prestataires et les droits RGPD.
- Variables Netlify ajoutées (contexte production, valeurs jamais affichées ni committées) : `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (secret), `GOOGLE_REDIRECT_URI=https://miles-companion.netlify.app/api/auth/google/callback`. Un redéploiement reste nécessaire pour qu'elles soient lues en production.

### Procédure de référence (pour mémoire)

1. Ouvrir la Google Cloud Console, créer (ou choisir) un projet dédié au site.
2. **APIs & Services → OAuth consent screen** :
   - User type : **External** ;
   - nom de l'application : `MILES` ; e-mail de support et e-mail du développeur ;
   - scopes : `openid`, `email`, `profile` uniquement ;
   - tant que l'application est en mode **Testing**, seuls les comptes de test ajoutés peuvent se connecter ; pour les visiteurs publics, publier l'écran de consentement (le statut « In production » peut suffire pour ces scopes de base, sinon suivre la vérification demandée par Google).
3. **APIs & Services → Credentials → Create credentials → OAuth client ID** :
   - Application type : **Web application** ;
   - Authorized JavaScript origins : `https://miles-companion.netlify.app` (et `http://127.0.0.1:4181` pour l'aperçu local) ;
   - Authorized redirect URIs (correspondance exacte, pas de joker) :
     - `https://miles-companion.netlify.app/api/auth/google/callback`
     - `http://127.0.0.1:4181/api/auth/google/callback` (local, facultatif)
4. Copier le **Client ID** et le **Client secret** dans Netlify (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) et, si besoin, définir `GOOGLE_REDIRECT_URI` à l'identique de l'URI déclarée. Ne jamais coller ces valeurs dans un document, un message ou le dépôt.

## 3. Routes et sécurité

| Route | Comportement |
| --- | --- |
| `GET /api/auth/google/status` | `{ googleAuth: boolean }` (lu depuis l'environnement à chaque requête). |
| `GET /api/auth/google/start?next=vote\|idea` | Si configuré : génère un `state` aléatoire de 24 octets (48 hex), le stocke **haché** dans Blobs `pending-action/oauth-google/<sha256(state)>` avec `{ next, exp }` (TTL 10 min, usage unique), pose le cookie `miles_oauth_state` (`HttpOnly; SameSite=Lax; Path=/; Max-Age=600`, `Secure` en HTTPS), puis redirige en 302 vers `https://accounts.google.com/o/oauth2/v2/auth` avec `client_id`, `redirect_uri`, `response_type=code`, `scope=openid email profile`, `state`, `prompt=select_account`. `next` absent vaut `vote` ; toute autre valeur que `vote`/`idea` est refusée en 400 (aucune redirection ouverte). |
| `GET /api/auth/google/callback?code=&state=` | Vérifie que `state` (format 48 hex) correspond au cookie `miles_oauth_state` (comparaison à temps constant) et à l'enregistrement Blobs non expiré ; consomme le `state` avant tout appel externe. Gère l'erreur Google (`access_denied` → `denied`). Échange le code via `POST https://oauth2.googleapis.com/token` (form-urlencoded, timeout 9 s), récupère le profil via `GET https://openidconnect.googleapis.com/v1/userinfo` (Bearer). Refuse si `email_verified !== true` (strictement booléen `true`) ou e-mail invalide. Normalise l'e-mail (minuscules, trim) comme le flux e-mail existant, calcule son hash SHA-256 et pose le cookie signé `miles_verified` (même mécanisme et même TTL que `/api/identity/confirm`, aucune nouvelle identité stockée), efface `miles_oauth_state`, puis redirige en 302 vers `/carte?google=ok`. |

- **Erreurs** : le callback redirige toujours vers une popup légère `/carte?google=error&reason=<state|denied|unverified|invalid|exchange>` (cookie de state effacé, aucun cookie `miles_verified`), sans détail technique ni e-mail.
- **Rate-limit** : `start` et `callback` partagent un quota par IP (`20/min`, `120/h`, compteurs Blobs `rate/google/...`) → `429` avec `Retry-After` au-delà. `status` utilise le rate-limit lecture existant.
- **Journalisation** : seuls des messages génériques et des codes HTTP sont journalisés ; aucun `access_token`, code d'autorisation, e-mail, `state`, `GOOGLE_CLIENT_SECRET` ni `GOOGLE_CLIENT_ID` n'apparaît dans les logs, les URL de redirection ou les réponses.
- **Pas de stockage de tokens Google** : ni access token ni refresh token en Blobs ou cookie ; seul le cookie de session `miles_verified` (déjà utilisé pour le flux e-mail) est émis.
- **Méthodes** : `GET` uniquement (405 sinon).

## 4. Choix d'implémentation : cookie vérifié + `?google=ok` (pas de second jeton)

Le callback vérifie l'identité **côté serveur** et pose directement le cookie signé `miles_verified` (même helper `verifiedCookieHeader` que `/api/identity/confirm` et `/api/vote/confirm`), puis redirige vers `/carte?google=ok`. Ce choix évite un second jeton one-shot et un aller-retour POST supplémentaire ; le cookie est posé pendant la navigation de retour Google (first-party) et l'identité est immédiatement exploitable par `/api/vote`, `/api/card`, `/api/ideas`.

Au retour, `PublicActionGate` reconnaît `?google=ok` (ou `?google=error&reason=…`), nettoie l'URL (`history.replaceState`), appelle `GET /api/vote` pour vérifier que l'identité est réellement vérifiée (un `?google=ok` forgé sans cookie affiche une erreur, pas un succès), puis :

- rejoue automatiquement le vote choisi avant la redirection (`localStorage` `miles.pendingVote.v1`, TTL 20 min, pseudo facultatif validé puis appliqué via `/api/card/pseudo`) et affiche la popup de succès avec la carte ;
- ou rejoue le soutien d'idée en attente (`miles.pendingIdeaSupport.v1`) ;
- sinon affiche la popup « adresse e-mail vérifiée » avec la carte existante si l'identité avait déjà voté, et propose « Continuer vers la participation ».

Côté interface :

- `VoteRequestModal` (`SupportPanel`) : bouton « Continuer avec Google » sous le formulaire e-mail, uniquement si `googleAuth === true` ; le parcours e-mail reste inchangé.
- `IdeaForm` : bouton « Continuer avec Google » quand l'identité n'est pas vérifiée et `googleAuth` vrai ; le brouillon (titre, texte, pseudo) est conservé dans `localStorage` (`miles.ideaDraft.v1`, TTL 45 min) et restauré au retour.
- `SupportVerifyModal` (`IdeaBoard`) : bouton Google pour soutenir une idée ; le soutien est mis en attente puis rejoué au retour.
- Navigation plein page (`<a href="/api/auth/google/start?next=vote|idea">`), pas de `fetch` ; logo « G » inline en SVG (aucun CDN) ; focus clavier et libellés français ; la popup existante reste utilisée.

## 5. Aperçu local (optionnel, sans secret réel dans le dépôt)

```powershell
$env:GOOGLE_CLIENT_ID = "<client-id-de-test>"
$env:GOOGLE_CLIENT_SECRET = "<secret-de-test>"
$env:GOOGLE_REDIRECT_URI = "http://127.0.0.1:4181/api/auth/google/callback"
node e2e/static-server.mjs dist 4181
```

L'URI locale doit être déclarée dans le client OAuth Google Cloud. En local (HTTP), le cookie `miles_oauth_state` n'a pas l'attribut `Secure` ; en production HTTPS il l'a toujours.

## 6. Tests exécutés (2026-12-30)

- `node --test tests/api-google-oauth.test.mjs` : **7/7 OK** (fetch Google mocké : inactivité sans variables, `start` + cookie/state + `next` validé, callback OK + cookie + vote/carte, identité existante retrouvée, state absent/invalide/expiré/réutilisé/corrompu refusé, e-mail non vérifié et échecs d'échange gérés, rate-limit et absence de fuite de secret).
- `npm run test:api` : **40/40 OK** (32 tests existants + 7 Google + 1 test serveur local Google inactif/actif/callback sans réseau).
- `npm test` : **90/90 OK** (13 fichiers, inchangé).
- `npx tsc --noEmit` : **OK**.
- `dist/` non reconstruit (mission sans rebuild) ; aucun commit, aucun push, aucun déploiement.

## 7. Limites et points de vigilance

- Test réel contre le vrai Google réalisé le 30/12/2026 en local (`http://127.0.0.1:4181`) : consentement « Miles » affiché avec les seuls scopes nom/photo + e-mail, retour sur `/carte?google=ok`, cookie `miles_verified` posé, `GET /api/vote` → `verified: true`, `googleAuth: true`, popup « adresse e-mail vérifiée ». Reste à refaire une première fois en production après le déploiement du 12/01.
- Page `/confidentialite` : présente dans le dépôt et testée en local ; en ligne, elle ne sera servie par le vrai fichier statique qu'après le déploiement (d'ici là l'URL renvoie 200 via le fallback SPA de l'ancien déploiement).
- Écran de consentement Google en mode « Testing » : limiter aux comptes de test tant que l'application n'est pas publiée.
- La consommation du `state` (lecture puis suppression Blobs) n'est pas atomique, comme les jetons existants : une course très étroite reste théoriquement possible.
- Le cookie `miles_verified` contient l'e-mail normalisé (comme le flux e-mail existant) et reste valable 1 an ; aucun compte Google, nom ou jeton Google n'est stocké.
- Pas de liste de révocation Google ni de déconnexion globale : le cookie se comporte comme celui du lien e-mail.
- Le quota e-mail (`EMAIL_ENABLED`, `EMAIL_DAILY_LIMIT`, Brevo) reste inchangé ; Google n'utilise ni Brevo ni le quota quotidien d'e-mails.
- Une erreur de configuration (`redirect_uri` différent de Google Cloud, client supprimé, secret rotationné) se traduit par une erreur Google côté consentement ou par `?google=error&reason=exchange` ; corriger les variables Netlify puis redéployer.

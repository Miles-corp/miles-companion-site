# Formulaire de contact de la préversion — lire et exporter les messages

La préversion Freebuff Sites du site Miles Companion est publiée à l'adresse
<https://miles-companion-cumkw0-preview.freebuff.site>. Son formulaire de contact
enregistre chaque message dans la base D1 de la préversion (table
`contact_messages`). Une notification e-mail peut aussi partir vers
contact.sellisphere@hotmail.com si le secret Worker `BREVO_API_KEY` est défini
(voir « Notification par e-mail (Brevo) » ci-dessous) ; sinon, les développeurs
relisent et exportent les messages avec la commande décrite dans ce document.

## Ce que voit le visiteur

- Le formulaire exige un nom, une adresse e-mail valide, un message de 10 à
  2 500 caractères et le consentement d'être recontacté·e. Sinon, il affiche une
  erreur et **rien n'est enregistré**. Le champ message affiche un compteur de
  caractères ; un texte de plus de 2 500 caractères n'est ni tronqué ni envoyé :
  le formulaire demande de le raccourcir.
- Après un envoi valide, le visiteur lit « Message enregistré. Merci. » et
  « Nous vous répondons par e-mail dès que possible. » : le message est bien
  enregistré en base, et la réponse se fait à l'adresse e-mail laissée par le
  visiteur, une fois le message lu ci-dessous (ou reçu par e-mail).
- Le site public Netlify (`https://miles-companion.netlify.app`), quand il sera
  réactivé, utilise le même formulaire mais passe par **Netlify Forms** : l'envoi
  est enregistré dans le tableau de bord Netlify et la notification e-mail
  configurée part automatiquement. Le texte affiché au visiteur reste exact dans
  les deux cas.

## Notification par e-mail (Brevo)

Le message est **toujours enregistré dans D1** avant toute tentative d'envoi.
Si le secret Worker `BREVO_API_KEY` est défini, le Worker envoie aussi une
notification à `contact.sellisphere@hotmail.com` via l'API Brevo :

- objet : `[Miles Box] <sujet> — <nom>` ;
- contenu : nom, adresse e-mail, sujet, date et message ;
- réponse : l'en-tête Reply-To pointe sur l'adresse du visiteur, donc
  « Répondre » écrit directement à la personne.

Variables facultatives (secrets ou variables du Worker) : `CONTACT_TO_EMAIL`
remplace le destinataire (`contact.sellisphere@hotmail.com` par défaut) et
`CONTACT_FROM_EMAIL` remplace l'expéditeur (par défaut le destinataire). Si la
clé manque, ou si Brevo refuse l'envoi (réseau, quota, adresse non validée),
**le message reste enregistré** et lisible avec la commande : le visiteur voit
toujours « Message enregistré. Merci. » et rien n'est perdu.

Mise en service (une fois, environ 5 minutes) :

1. Créer un compte Brevo (offre gratuite) sur <https://www.brevo.com/>.
2. Dans Brevo : *Expéditeurs, domaines et IP* → ajouter et vérifier l'adresse
   `contact.sellisphere@hotmail.com` (un code de confirmation arrive par
   e-mail). Sans cette vérification, Brevo refuse l'envoi.
3. Dans Brevo : *SMTP et API* → créer une clé API (droits d'envoi e-mail).
4. Poser la clé comme secret Worker `BREVO_API_KEY` sur l'environnement
   `preview` de Freebuff Sites, puis redéployer la préversion. La clé ne doit
   jamais être commitée ni collée dans un fichier du dépôt.
5. Envoyer un message depuis un navigateur pour vérifier : l'e-mail arrive sur
   la boîte, et le message figure aussi dans la commande de lecture.

## Lire les messages (commande)

Depuis la racine du dépôt, avec Node.js 22 ou plus :

```bash
node scripts/read-contact-messages.mjs
```

La commande interroge la préversion et affiche, du plus récent au plus ancien :
la date, le sujet, le nom, l'adresse e-mail et le message de chaque envoi.

Export pour un tableur (CSV, séparateur `;`, UTF-8 avec BOM) :

```bash
node scripts/read-contact-messages.mjs --out=messages.csv
```

Options : `--csv` (écrit le CSV sur la sortie standard ; `> messages.csv`
fonctionne en bash), `--out=<fichier>` (écrit le CSV dans ce fichier en UTF-8,
recommandé sous PowerShell dont l'opérateur `>` encode en UTF-16),
`--url=<adresse>`, `--key-file=<chemin>`, `--help`.

Par défaut, la commande lit l'adresse de la préversion dans `freebuff/site.json`
(`previewUrl`), sinon `https://miles-companion-cumkw0-preview.freebuff.site`.
La variable `MILES_PREVIEW_URL` ou l'option `--url=` permettent de viser une
autre base.

## Accès des développeurs (clé de lecture)

La lecture passe par `GET /api/contact/messages` sur la préversion, protégé par
une clé secrète (en-tête `Authorization: Bearer <clé>`). Le Worker compare cette
clé au secret `CONTACT_READ_KEY` de l'environnement `preview` (Freebuff Sites →
Secrets).

La commande lit la clé :

1. dans la variable d'environnement `MILES_CONTACT_READ_KEY` si elle est définie ;
2. sinon dans le fichier `~/.miles-contact-read-key` (une seule ligne, sans
   guillemets ; sous Windows : `C:\Users\<vous>\.miles-contact-read-key`).

**La clé ne doit jamais être commitée ni collée dans un ticket.** Le fichier local
et les exports CSV sont déjà ignorés par Git (`.miles-contact-read-key`,
`messages.csv`, `messages-*.csv`). Sur le PC principal, la clé est déjà dans
`~/.miles-contact-read-key` ; pour le second développeur, transmettez-la hors Git
(message privé) et faites-le créer le même fichier.

Messages d'erreur utiles :

- `401` / « Clé de lecture refusée » : la clé locale ne correspond pas au secret
  `CONTACT_READ_KEY` de la préversion.
- `503` / « Lecture indisponible » : le secret `CONTACT_READ_KEY` n'est pas
  défini côté Worker, ou le Worker n'a pas été redéployé après l'ajout du secret.
  Le message renvoyé par le Worker reste volontairement générique.
- `429` : trop de requêtes de lecture (120 par minute et par adresse IP) ;
  réessayez un instant plus tard.

Pour changer la clé : définir un nouveau secret `CONTACT_READ_KEY` dans Freebuff
Sites (environnement `preview`), redéployer la préversion, puis remettre la même
valeur dans `~/.miles-contact-read-key`.

## Compteur de partages (préversion)

La page de présentation propose de faire connaître le projet. Le compteur
public est porté par le Worker et la table D1 `shares` (un partage compté par
visiteur, sans donnée personnelle) :

- `GET /api/share` → `{ "count": <nombre total de partages> }` ;
- `POST /api/share` avec `{ "visitor": "<identifiant>" }` → enregistre le
  partage (une seule fois par visiteur) et renvoie
  `{ "count": <total>, "shared": true }`.

Mêmes protections que les autres écritures : origine du site exigée (403 sinon)
et limitation de débit par adresse IP. Tant que personne n'a partagé la page, le
compteur affiche 0 et le message « Soyez la première personne à partager la
page. ».

## Remise à zéro des compteurs (votes, partages, visites)

Pour repartir de zéro (0 vote, 0 partage) avant publication ou après des votes
et partages de test :

```bash
node scripts/reset-public-counters.mjs
```

La commande utilise la même clé que la lecture des messages
(`MILES_CONTACT_READ_KEY` ou `~/.miles-contact-read-key`) et appelle
`POST /api/admin/reset-counters` sur la préversion avec l'en-tête
`Authorization: Bearer <clé>` (secret `CONTACT_READ_KEY`). Le Worker supprime :

- les votes (table D1 `votes`, likes et dislikes) ;
- les partages (table D1 `shares`) ;
- les visites de parrainage (table D1 `visits`, compteur « visites par lien ») ;
- les fenêtres de limitation de débit (table D1 `rate_events`).

Les messages de contact (`contact_messages`) ne sont **pas** supprimés. La
commande vérifie ensuite `GET /api/vote` et `GET /api/share` : elle échoue si un
compteur n'est pas à zéro.

À savoir :

- **Avant publication** : lancer la commande pour que le site public démarre à
  0 vote et 0 partage. Elle reste valable après chaque redéploiement : les
données sont supprimées dans la base D1 de la préversion, pas dans le build ;
  un redéploiement ne les recrée pas.
- **Après des essais** (votes, partages, tests automatiques) : relancer la
  commande. Les navigateurs qui avaient déjà voté gardent leur cookie, mais
  leur vote n'existe plus dans la base : à leur prochaine visite, la page
  affiche 0 et ils peuvent voter à nouveau.
- **Options** : `--url=<adresse>` (défaut : `freebuff/site.json`, ou
  `MILES_PREVIEW_URL`), `--key-file=<chemin>`, `--help`. Elle ne supprime rien
  sur le site Netlify (production), qui n'est pas concerné tant que la
  publication n'a pas été autorisée.
- **Erreurs** : `401` clé refusée ; `503` secret `CONTACT_READ_KEY` absent ou
  Worker pas encore redéployé ; `404` Worker sans le point d'entrée
  `/api/admin/reset-counters` ; `429` trop de requêtes (réessayer un instant
  plus tard).

État à zéro affiché par la page : « Aucun vote pour l'instant. Soyez la
première personne à voter. », pourcentage « — », aucune date d'ouverture ni
« dernier vote » ; « Soyez la première personne à partager la page. » pour les
partages. Dès le premier vote réel, la carte affiche le total, le pourcentage,
la date d'ouverture, le dernier vote et l'heure exacte du vote du visiteur.

## Supprimer les messages de test

Pour vider la table `contact_messages` (nettoyage des messages de test) sans
toucher aux votes ni aux partages :

```bash
node scripts/delete-contact-messages.mjs
```

La commande appelle `DELETE /api/contact/messages` sur la préversion avec la
même clé (`MILES_CONTACT_READ_KEY` ou `~/.miles-contact-read-key`), puis vérifie
que `GET /api/contact/messages` renvoie 0 message. Options : `--url=<adresse>`,
`--key-file=<chemin>`, `--help`. Elle ne touche pas au site Netlify.

## Limites connues

- La commande de lecture renvoie au plus les **500 messages les plus récents**.
  Pour vider la table, utiliser `node scripts/delete-contact-messages.mjs`
  (section « Supprimer les messages de test »).
- Sans secret `BREVO_API_KEY` (ou si Brevo échoue), aucun e-mail n'est envoyé
  depuis la préversion : le message reste enregistré dans D1 et lisible avec la
  commande. Un message validé est toujours enregistré ; si la base est
  indisponible, le visiteur voit une erreur et son texte reste dans le
  formulaire. Si l'enregistrement échoue, l'accusé « Message enregistré » n'est
  jamais affiché.
- Les messages de la préversion sont distincts de ceux du site Netlify.
- Les messages contiennent des données personnelles (nom, e-mail) : ne pas
  partager les exports publiquement.

## Redéployer la préversion (rappel)

```bash
VITE_PUBLIC_COPY=1 npm run build
```

Le déploiement utilise `freebuff/manifest.json` (Worker `freebuff/worker.mjs` +
`dist/`, environnement `preview`) et le secret `CONTACT_READ_KEY` ; voir
`freebuff/site.json`. Ne pas publier l'environnement `production` de Freebuff
Sites : la production du site reste sur Netlify.

# Publication Netlify de la Phase 2 — préparation et exécution (mardi 12 janvier 2027)

- **Date cible** : mardi 12 janvier 2027, après **09:00 heure de Paris** (reset des crédits Netlify ; `2027-01-12T00:00:00-08:00`).
- **Compte** : `starcrasher372’s team` (plan Free, 300 crédits/mois, 15 crédits par déploiement de production).
- **Dernière publication en ligne** : 2026-12-20 20:27 UTC (ancienne version) — le déploiement du 12/01 publiera la Phase 2 complète (vote officiel, carte, popups, idées, admin).
- **Référence locale** : `C:\Users\StanC\Desktop\miles-companion-site` (branche `main`, HEAD doit contenir `d50463a` + le commit end-card/plan 10 le cas échéant).

## 1. À vérifier avant le déploiement (peut être fait le 11/01 ou le 12/01 avant 09:00)

- [ ] `git status --short` propre ; `git log -3` attendu.
- [ ] `npm test` (attendu 90+ tests), `npm run test:api` (32+ tests), `npx tsc --noEmit` OK, `VITE_PUBLIC_COPY=1 npm run build` OK.
- [ ] Variables Netlify présentes (via `netlify env:list --json`, sans imprimer les valeurs) :
      `BREVO_API_KEY`, `BREVO_FROM_EMAIL=milescorp.contact@gmail.com`, `BREVO_FROM_NAME=MILES`, `PUBLIC_SITE_URL=https://miles-companion.netlify.app`, `NODE_VERSION=22`, `VITE_PUBLIC_COPY=1`, `ADMIN_MODERATION_TOKEN`, `CARD_NUMBER_SECRET`, `VOTE_SECRET`, `EMAIL_DAILY_LIMIT=250`, `EMAIL_ENABLED=1`.
- [ ] Brevo : aucun domaine `miles-companion.netlify.app` (supprimé le 2026-12-29 ; `GET /v3/senders/domains` → `domains: []`) ; expéditeur `milescorp.contact@gmail.com` actif ; quota 300/jour.
- [ ] Sauvegarde du store Netlify Blobs `miles-public-v2` avant déploiement (export depuis l'UI Netlify Data & Storage → Blobs, ou `netlify blobs` CLI) ; conserver l'export hors dépôt. Vérifier compteurs `official/` et absence de `vote/` inattendus.
- [ ] `netlify status` OK (utilisateur connecté, projet `miles-companion`).
- [ ] Local : `node e2e/static-server.mjs dist 4181` + smoke support/idées/admin OK (déjà fait le 2026-12-28/29).

## 2. Déploiement (12/01 après 09:00 Paris)

```powershell
cd C:\Users\StanC\Desktop\miles-companion-site
$env:VITE_PUBLIC_COPY = "1"
netlify deploy --build --prod -m "Refonte soutien & participation (Phase 2) + vote verifie/carte/idees"
```

- Si `Forbidden` / « credit usage exceeded » persiste : vérifier l'heure de reset dans l'API compte (`getAccount` → `next_usage_period_start`) et attendre ; ne pas acheter de crédits.
- Noter l'ID du déploiement publié et l'heure.

## 3. Vérifications post-déploiement (immédiat)

- [ ] `GET https://miles-companion.netlify.app/` 200 ; `build-info.json` correspond au nouveau build.
- [ ] `/api/vote` → JSON avec `card` (nouveau schéma) ; `/api/ideas` → `{ideas:[],...}` ; en-têtes HSTS + CSP + noindex `/admin`.
- [ ] `/soutenir` : cliquer J’aime → popup sans mot de passe → recevoir l’e-mail sur `milescorp.contact@gmail.com` (vérifier événement Brevo `delivered`) → cliquer le lien → la popup sur le site affiche remerciement + carte + télécharger PNG → modifier pseudo.
- [ ] `/admin` : jeton `ADMIN_MODERATION_TOKEN` (fichier local `C:\Users\StanC\.config\opencode\miles-site-secrets.json`, ne jamais l’afficher) → publier une idée test, vérifier liste publique, puis la dépublier/refuser si test.
- [ ] Vérifier que les anciens compteurs/votes `official/` n’ont pas été modifiés (sauvegarde avant/après).
- [ ] Refaire une sauvegarde Blobs post-premiers tests.

## 4. En cas de problème

- **Rollback déploiement** : dans l'UI Netlify (Deploys → déploiement précédent → Publish deploy) ou `netlify api restoreSiteDeploy` avec le `deploy_id` précédent (`3cbb309` / ancien déploiement publié). Les données Blobs ne sont pas modifiées par un rollback de code ; ne supprimer aucun blob.
- **E-mails** : si Brevo échoue, la voie compte legacy reste disponible ; vérifier `brevo_list_events` et les logs de la fonction Netlify (sans secrets).
- **Administration** : si le jeton est suspecté compromis, changer `ADMIN_MODERATION_TOKEN` dans Netlify et redéployer `netlify env:set ADMIN_MODERATION_TOKEN <nouveau>`, puis `netlify deploy --build --prod` (coûte 15 crédits).

## 5. Besoins humains éventuels

- Aucun besoin pour le déploiement lui-même si la session agent est active le 12/01 après 09:00 et que `netlify` CLI est connecté.
- Si tu préfères valider le rendu final avant mise en ligne : ouvrir `http://127.0.0.1:4181/` et `/admin` la veille et donner le feu vert.
- Optionnel plus tard : acheter un vrai domaine (ex. `milescorp.fr`) pour authentifier Brevo et obtenir de meilleurs liens/délivrabilité (coût externe, hors 0 €).

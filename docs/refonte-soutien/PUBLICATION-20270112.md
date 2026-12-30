# Publication Netlify — préparation et exécution (mardi 12 janvier 2027)

- **Date cible** : mardi 12 janvier 2027, après **09:00 heure de Paris** (reset des crédits Netlify confirmé par l'API : `next_usage_period_start = 2027-01-12T09:00:00+01:00`).
- **Compte / projet** : `starcrasher372’s team` (plan Free, 300 crédits/mois, 15 crédits par déploiement de production), projet `miles-companion`, URL `https://miles-companion.netlify.app`.
- **Décision utilisateur (30/12/2026)** : **ne pas publier automatiquement** — attendre la validation explicite de l'utilisateur le 12/01 avant de lancer le déploiement.
- **Dernier déploiement publié** : `6b2839ab7fb0f051d9a08109` (ancienne version, 20/12/2026 20:27 UTC). Déploiement de production `ready` antérieur : `6b22f1c4c7d44f139815ca98` (16/12/2026).
- **Référence locale** : `C:\Users\StanC\Desktop\miles-companion-site`, branche `main` — HEAD minimum **`c40739d`** (Phase 2 + page `/carte` ; ou commit validé ultérieur, ex. Google OAuth si fusionné).
- **Google OAuth (30/12/2026)** : client OAuth « MILES Site Web » créé dans le projet Google Cloud `miles-491020`, application publiée **En production** (type Externe, scopes `openid email profile`), page Branding complétée avec la politique de confidentialité `https://miles-companion.netlify.app/confidentialite`. Variables Netlify `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (secret) et `GOOGLE_REDIRECT_URI` déjà ajoutées (contexte production). Parcours réel testé en local (consentement → retour `/carte?google=ok` → `verified: true`). Le code et la page `/confidentialite` seront actifs en production après le déploiement du 12/01.

> ⚠️ L'intégration GitHub crée un déploiement automatique à chaque push. **Ne rien pousser sur `main` après 09:00 le 12/01 sans intention de publier** (risque de double déploiement / 15 crédits). Ne pas se fier à `capabilities.credits.used` (incohérent) : le seul test fiable est le déploiement lui-même.

## 1. À vérifier avant le déploiement (11/01 ou 12/01 avant 09:00)

- [ ] `git status --short` propre ; `git log -3` ; `origin/main` aligné.
- [ ] `npm test` (attendu 90/90 ou plus), `npm run test:api` (32/32 ou plus), `npx tsc --noEmit` OK, `VITE_PUBLIC_COPY=1 npm run build` OK.
- [ ] Variables Netlify présentes (`netlify env:list --json --context production`, **ne jamais afficher les valeurs**) : `BREVO_API_KEY`, `BREVO_FROM_EMAIL=milescorp.contact@gmail.com`, `BREVO_FROM_NAME=MILES`, `PUBLIC_SITE_URL=https://miles-companion.netlify.app`, `NODE_VERSION=22`, `VITE_PUBLIC_COPY=1`, `ADMIN_MODERATION_TOKEN`, `CARD_NUMBER_SECRET`, `VOTE_SECRET`, `EMAIL_DAILY_LIMIT=250`, `EMAIL_ENABLED=1` ; **déjà ajoutées le 30/12/2026** : `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (secret), `GOOGLE_REDIRECT_URI=https://miles-companion.netlify.app/api/auth/google/callback`.
- [ ] Brevo (clé locale `C:\Users\StanC\.config\opencode\brevo-api-key.txt` : JSON base64 à décoder en mémoire, ne jamais l'afficher) : `GET /v3/senders/domains` → `domains: []` ; expéditeur `milescorp.contact@gmail.com` actif ; plan Free 300/jour.
- [ ] `netlify status` OK (projet `miles-companion`).
- [ ] Smoke local desktop + mobile : `/`, `/carte`, `/soutenir`, `/admin` (`node e2e/static-server.mjs dist 4181`, état local temporaire).
- [ ] **Sauvegarde Blobs PRE** (voir §5) — store actuellement quasi vide (`meta/vote-secret` + quelques `rate/read/` ; 0 `official/`, `vote/`, `card/`, `ideas/`).

## 2. Déploiement (12/01 après 09:00 Paris, **seulement après feu vert utilisateur**)

```powershell
cd C:\Users\StanC\Desktop\miles-companion-site
$env:VITE_PUBLIC_COPY = "1"
netlify deploy --build --prod -m "Refonte soutien & participation (Phase 2) + page carte + vote verifie/idees"
```

- Si `Forbidden` / « credit usage exceeded » persiste : vérifier `getAccount → next_usage_period_start` et attendre ; **ne pas acheter de crédits**, ne pas réessayer en boucle.
- Noter l'ID du déploiement publié et l'heure ; coût attendu 15 crédits.

## 3. Vérifications post-déploiement (immédiat)

- [ ] `GET https://miles-companion.netlify.app/` 200 ; `build-info.json` correspond au nouveau build (`source_files=158+`, `dist_files=181+`).
- [ ] `/api/vote` → JSON avec `card` (nouveau schéma) ; `/api/ideas` → `{ideas:[],...}` ; en-têtes HSTS + CSP + `X-Robots-Tag: noindex, nofollow` / `Cache-Control: no-store` sur `/admin`.
- [ ] **Nouveau parcours `/carte`** : ouvrir `/carte`, cliquer « J’aime » → popup sans mot de passe → saisir `milescorp.contact@gmail.com` → recevoir l’e-mail (vérifier événement Brevo `delivered`) → cliquer le lien (`/soutenir?confirmation=...` redirigé vers `/carte?confirmation=...` par le front) → popup remerciement + carte + télécharger PNG 1600×900 → modifier le pseudo. Tester aussi `/carte?recuperation=` et `/soutenir` (bandeau CTA vers `/carte`).
- [ ] **Google OAuth en production** : `/carte` affiche « Continuer avec Google » ; cliquer → consentement Google « Miles » → retour `/carte?google=ok` → popup adresse vérifiée → voter. Vérifier aussi `GET /api/auth/google/status` → `{ "googleAuth": true }` et `GET /api/vote` → `googleAuth: true`.
- [ ] **Page `/confidentialite`** : `GET https://miles-companion.netlify.app/confidentialite` → 200, titre « Politique de confidentialité — MILES », lien « Confidentialité » présent dans le pied de page.
- [ ] `/admin` : jeton `ADMIN_MODERATION_TOKEN` (fichier local `C:\Users\StanC\.config\opencode\miles-site-secrets.json`, ne jamais l'afficher) → publier une idée test, vérifier liste publique, puis la dépublier/refuser si test.
- [ ] Vérifier les Blobs (`official/`, `card/`, `ideas/` attendus selon tests ; aucun ancien `official/` à préserver car 0 actuellement), puis **sauvegarde Blobs POST**.
- [ ] Mettre à jour `docs/VOTE_OFFICIEL.md` (très ancien) et `docs/refonte-soutien/PHASE2-IMPLEMENTATION.md` après publication.

## 4. En cas de problème

- **Rollback déploiement** : UI Netlify (Deploys → déploiement précédent → Publish deploy) ou `netlify api restoreSiteDeploy` avec le `deploy_id` **`6b2839ab7fb0f051d9a08109`** (ne pas utiliser `3cbb309` : c'est un hash de commit Git, pas un deploy ID). Les Blobs ne sont pas modifiés par un rollback de code ; ne supprimer aucun blob.
- **E-mails** : si Brevo échoue, vérifier `brevo_list_events` et les logs de la fonction Netlify (sans secrets) ; la vérification Google OAuth (si activée) reste une alternative.
- **Administration** : si le jeton est suspecté compromis, changer `ADMIN_MODERATION_TOKEN` dans Netlify (`netlify env:set`) puis redéployer (15 crédits).

## 5. Sauvegarde Blobs `miles-public-v2` (procédure validée en lecture)

```powershell
$backup = "$env:USERPROFILE\.config\opencode\backups\blobs-miles-public-v2-20270112-pre"
New-Item -ItemType Directory -Force -Path $backup | Out-Null
$indexJson = netlify blobs:list miles-public-v2 --json 2>$null | Out-String
Set-Content -Path "$backup\_index.json" -Value $indexJson -Encoding utf8
$keys = ($indexJson | ConvertFrom-Json).blobs | ForEach-Object { $_.key }
"KEYS_COUNT=$($keys.Count)"
foreach ($k in $keys) {
  $file = Join-Path $backup (($k -replace '[\\/:*?"<>|]', '_'))
  netlify blobs:get miles-public-v2 "$k" --output $file
  if ($LASTEXITCODE -ne 0) { throw "Echec backup blob: $k" }
}
$backupFiles = Get-ChildItem $backup -File | Where-Object { $_.Name -notin @('_index.json') }
"BACKUP_FILES=$($backupFiles.Count) (attendu $($keys.Count))"
git -C C:\Users\StanC\Desktop\miles-companion-site status --short
```

- Le backup contient `meta/vote-secret` (sensible) : rester **hors dépôt**, ne jamais l'afficher ni le committer. Refaire la même sauvegarde avec le suffixe `-post` après les tests réels.

## 6. Besoins humains

- **Validation explicite de l'utilisateur** le 12/01 après 09:00 Paris avant tout déploiement.
- Optionnel plus tard : domaine payant (`milescorp.fr`…) pour Brevo/liens ; Google OAuth nécessite un client OAuth Google Cloud (Client ID + Secret + redirect URI) à créer par l'utilisateur.

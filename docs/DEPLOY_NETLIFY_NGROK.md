# Publication du site (Netlify) + backend réel via ngrok

Le site public ne contient **aucune donnée fictive** : il interroge le
Companion de la box à travers un tunnel HTTPS. Si la box est éteinte, le site
affiche une erreur explicite — il n'invente rien.

```
Navigateur ──HTTPS──> miles-companion.netlify.app (statique)
       │
       └──HTTPS──> <domaine>.ngrok-free.app ──> 127.0.0.1:8787 (Companion)
                                                   └──> 127.0.0.1:8080 (MILES)
```

## 1. Côté box — tunnel ngrok

L'ISO d'installation embarque déjà :

- le helper privilégié `miles-tunnel-helper` (root, socket Unix) ;
- le service `miles-tunnel.service` (utilisateur système `miles-tunnel`) ;
- le binaire officiel `ngrok`.

Aucune installation manuelle n'est nécessaire ; il reste à réserver un domaine
et à saisir le jeton.

1. Créer un compte ngrok (gratuit) et **réserver un domaine statique**
   (`Dashboard → Domains → New Domain`), par exemple
   `miles-box.ngrok-free.app`.
2. Ouvrir le site du Companion, se connecter en **administrateur**, puis
   **Réseau → Tunnel public (ngrok)** : saisir le domaine et l'`authtoken`,
   enregistrer. Les boutons **Démarrer / Redémarrer / Arrêter** pilotent le
   service.

   - Le jeton est écrit dans `/etc/miles-tunnel/ngrok.yml` (`0600 root`) ;
   - il n'est jamais renvoyé au navigateur ni écrit dans le journal ;
   - le helper valide le domaine et refuse toute commande inconnue.

3. Vérifier sur la box :

   ```bash
   systemctl status miles-tunnel-helper miles-tunnel
   journalctl -u miles-tunnel -n 30 --no-pager
   ```

4. Le drop-in `20-tunnel.conf`, posé par l'installateur, ajoute :

   ```ini
   [Service]
   SupplementaryGroups=miles-tunnel
   Environment=COMPANION_ALLOWED_ORIGINS=https://miles-companion.netlify.app
   ```

   - seule l'origine Netlify reçoit les en-têtes CORS ; toute autre est refusée ;
   - les cookies `SameSite=None; Secure` sont déduits de `X-Forwarded-Proto`
     (HTTPS fourni par ngrok), ce qui préserve l'accès LAN en HTTP ;
   - le Companion n'est pas exposé directement : ngrok est le seul point
     d'entrée depuis Internet.

> Sans l'ISO à jour, installer ngrok manuellement puis poser les fichiers du
> helper (`hardware/packages/usb-installer/`) avant de recharger systemd. Le
> site affiche « ngrok n'est pas installé » tant que le binaire manque.

## 2. Côté Netlify

1. Connecter le dépôt `Miles-corp/miles-companion-site` (build : `npm run build`,
   publish : `dist` — déjà dans `netlify.toml`).
2. `Site settings → Environment variables` :

   | Clé | Valeur |
   |---|---|
   | `VITE_API_BASE` | `https://miles-box.ngrok-free.app` |
   | `VITE_BOX_URL` | `https://miles-box.ngrok-free.app` |

   `VITE_API_BASE` permet au site Netlify d'interroger le Companion ; `VITE_BOX_URL`
   déclenche la bascule vers la box dès qu'elle répond (voir § 5).

3. Redéployer (`Deploys → Trigger deploy`). Sans ces variables, le site parle
   au Companion local (`/api/companion`) et n'affiche rien de distant.

## 3. Vérifier

```bash
# depuis n'importe où
curl -s -o /dev/null -w '%{http_code}\n' \
  -H 'Origin: https://miles-companion.netlify.app' \
  https://miles-box.ngrok-free.app/api/companion/health
# attendu : 200 (ou 401 si une session est requise)

curl -s -D - -o /dev/null -H 'Origin: https://miles-companion.netlify.app' \
  https://miles-box.ngrok-free.app/api/companion/me | grep -i access-control
# attendu : Access-Control-Allow-Origin: https://miles-companion.netlify.app
```

## 4. Limites assumées

- **Box éteinte = site indisponible** : le navigateur reçoit une erreur réseau ;
  l'interface l'affiche (pas de fausses données).
- Le tunnel expose le Companion à Internet : la porte (code de box) et les
  comptes restent obligatoires, HTTPS est fourni par ngrok, et l'origine est
  limitée à Netlify. Décision consignée (`DEC-038`), revue Agent B à faire.
- ngrok gratuit ajoute une page d'avertissement pour les requêtes navigateur :
  l'en-tête `ngrok-skip-browser-warning` est envoyé par le site.
- Le domaine ngrok change si tu changes d'offre : mettre à jour `VITE_API_BASE`.

## 5. Basculer l'hébergement sur la box (sans badge Netlify)

Netlify reste un **repli** : dès que la box répond, la page s'ouvre depuis la box.

Variable Netlify supplémentaire :

| Clé | Valeur |
|---|---|
| `VITE_BOX_URL` | `https://miles-box.ngrok-free.app` |

Au chargement, le site sonde `VITE_BOX_URL/api/companion/health` (2,5 s) :

- **box joignable** → voile « Ouverture depuis la box… » (320 ms) puis redirection
  vers la même page servie par le Companion : plus aucun hébergement Netlify ;
- **box absente** → le site reste sur Netlify et affiche « Box introuvable ».

⚠️ ngrok gratuit intercale sa propre page d'avertissement à la première visite
navigateur. Pour une expérience sans aucune page intermédiaire, utiliser
**Cloudflare Tunnel** (gratuit, sans page de garde) : le même réglage
`VITE_BOX_URL` fonctionne, seul le service de tunnel change.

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

1. Créer un compte ngrok (gratuit) et **réserver un domaine statique**
   (`Dashboard → Domains → New Domain`), par exemple
   `miles-box.ngrok-free.app`.
2. Installer l'agent sur la box :

   ```bash
   curl -sSL https://ngrok-agent.s3.amazonaws.com/ngrok.asc \
     | sudo tee /etc/apt/trusted.gpg.d/ngrok.asc >/dev/null
   echo "deb https://ngrok-agent.s3.amazonaws.com buster main" \
     | sudo tee /etc/apt/sources.list.d/ngrok.list
   sudo apt update && sudo apt install -y ngrok
   ngrok config add-authtoken <TON_TOKEN>
   ```

   Le jeton est un secret : il reste dans `~/.config/ngrok/ngrok.yml` (0600),
   jamais dans Git.

3. Service systemd (redémarre avec la box) :

   ```ini
   # /etc/systemd/system/miles-tunnel.service
   [Unit]
   Description=Tunnel ngrok vers Miles Companion
   After=network-online.target miles-companion.service
   Wants=network-online.target

   [Service]
   User=miles
   ExecStart=/usr/bin/ngrok http 8787 --domain=miles-box.ngrok-free.app --log=stdout
   Restart=always
   RestartSec=5
   NoNewPrivileges=true

   [Install]
   WantedBy=multi-user.target
   ```

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now miles-tunnel
   ```

4. Variables du Companion (`/etc/systemd/system/miles-companion.service` ou
   drop-in) :

   ```ini
   [Service]
   Environment=COMPANION_CROSS_SITE=1
   Environment=COMPANION_ALLOWED_ORIGINS=https://miles-companion.netlify.app
   ```

   ```bash
   sudo systemctl daemon-reload && sudo systemctl restart miles-companion
   ```

   - `COMPANION_CROSS_SITE=1` → cookies `SameSite=None; Secure` (HTTPS obligatoire,
     fourni par ngrok).
   - `COMPANION_ALLOWED_ORIGINS` → seule cette origine reçoit les en-têtes CORS ;
     toute autre origine reste refusée.
   - Le Companion **reste sur 127.0.0.1** : ngrok est le seul point d'entrée.

## 2. Côté Netlify

1. Connecter le dépôt `Miles-corp/miles-companion-site` (build : `npm run build`,
   publish : `dist` — déjà dans `netlify.toml`).
2. `Site settings → Environment variables` :

   | Clé | Valeur |
   |---|---|
   | `VITE_API_BASE` | `https://miles-box.ngrok-free.app` |

3. Redéployer (`Deploys → Trigger deploy`). Sans cette variable, le site parle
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

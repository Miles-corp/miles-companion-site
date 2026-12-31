# Système complet des cartes de soutien MILES

- **Date** : 31/12/2026
- **Périmètre** : site public `miles-companion-site`, page `/carte` et API `/api/*`.
- **Principe directeur** : un système cohérent, original, sobre et vérifiable — pas une collection de widgets.

## 1. Intention

Faire de chaque avis vérifié un **geste visible et durable** :

1. la personne donne un avis honnête (« J'aime » ou « J'aime pas »), sans compte ni mot de passe ;
2. elle reçoit une **carte de soutien** personnelle, numérotée et téléchargeable en PNG ;
3. sa carte rejoint **l'arborescence publique** des cartes de soutien, dont Stan et Adam sont les racines ;
4. le système repose sur des mécanismes documentés (économie du don, autonomie, appropriation) et refuse les leviers manipulatoires.

Le site ne vend rien, ne revend aucune donnée et n'utilise aucun traceur publicitaire.

## 2. Parcours en trois actes (`/carte`)

L'arbre est un **fond pré-rendu plein écran permanent** (forêt photo-réaliste nuit/jour, **0 WebGL**,
  hybride images + DOM) derrière les trois actes ; la parallaxe CSS suit le défilement.

| Acte | Section | Rôle |
|---|---|---|
| 1. Promesse | Hero `#mp-hero` | Un avis vérifié → une carte numérotée en PNG. Aperçu de carte, garanties courtes, CTA « Créer ma carte » et « Voir l'arbre ». L'arbre et la forêt sont visibles derrière les panneaux en verre. |
| 2. Arbre + preuves | `#arborescence` (+ ancre `#fondements`) | Arborescence réelle (tronc/racines photographiques, cartes fondatrices Stan 01 et Adam 02, cartes de soutien en feuilles), compteur réel, état vide honnête, sources scientifiques DOI, code GitHub, méthode publique, signature Stan & Adam. |
| 3. Passage à l'acte | `#avis` | Panneau de vote/carte (J'aime / J'aime pas), confirmation e-mail ou Google, carte immédiate, pseudo facultatif, récupération, modification/retrait. **Dès que la carte du visiteur existe, la forêt passe de la nuit au jour** (transition lumières/ciel/brume ~4 s). |

Navigation : « Ma carte » dans l'en-tête et le pied de page ; `/soutenir` allégé renvoie vers `/carte`.

## 3. La carte

- **Numéro permanent** `M-XXXX-XXXX` dérivé de façon déterministe (HMAC) de l'identité vérifiée ; jamais de numéro inventé.
- **Pseudo facultatif** 2–24 caractères, modifiable en popup ; e-mail et choix d'avis ne figurent jamais sur la carte ni dans l'arborescence publique.
- **PNG** 1600×900 généré côté navigateur, téléchargeable immédiatement.
- **Récupération** sur un autre appareil par e-mail, sans compte.
- **Modification / retrait** de l'avis à tout moment ; le retrait retire le vote, la carte reste un souvenir neutre.

## 4. L'arborescence

- **Source** : `GET /api/cards` renvoie `{ total, cards }` trié par date de confirmation croissante, plafonné à 300 cartes ; seuls `number`, `pseudo`, `confirmedAt`, `active` sont exposés — jamais l'e-mail, le hash ou le choix d'avis.
- **Fond pré-rendu plein écran (hybride 0 WebGL)** : images WebP `public/forest/forest-night.webp` (2400×1500, 469 Ko ; déclinaison `-sm` 137 Ko pour mobile) et `forest-day.webp` (615 Ko ; `-sm` 197 Ko), dérivées de la scène forêt MILES (textures Poly Haven CC0, HDRIs nuit/jour). Aucun Three.js ni WebGL chargé sur `/carte` ; une seule image initiale, la version jour n'est téléchargée qu'au moment où la carte du visiteur existe. Parallaxe CSS légère au scroll (`--mp-tree-progress`, désactivée en `prefers-reduced-motion`), repli dégradé sombre si l'image échoue.
- **Cartes en DOM** : cartes fondatrices Stan/Adam + 5 dernières cartes réelles (ou emplacement « Votre carte ») en cartes de verre HTML positionnées autour de l'arbre quand l'acte 2 est visible (décoratives `aria-hidden`) ; compteur réel et légende complète restent en HTML accessible dans `CardTreeInfo`.
- **Jour/nuit** : au chargement la forêt est de nuit ; dès que la carte personnelle de l'identité vérifiée existe (`onCardReady` du `SupportPanel`, y compris carte déjà créée), la couche jour se charge et se fond en CSS (~2,8 s, `data-day="true"`).
- **Échelle** : le compteur affiche le total réel ; les 24 dernières cartes sont listées en HTML accessible ; 5 cartes flottantes décoratives + les 2 fondatrices.
- **États** : chargement, erreur (« cartes momentanément indisponibles »), vide honnête (aucune fausse carte).
- **Accessibilité** : compteur `aria-live`, légende HTML, `aria-hidden` sur le fond et les cartes flottantes, `prefers-reduced-motion` respecté (pas de parallaxe ni transition), lien d'évitement ciblant `#mp-hero` focusable.
- **Mise à jour** : abonnement aux événements `miles:vote` / `miles:identity` pour rafraîchir les cartes ; la transition jour est déclenchée par la présence de `card` vérifiée.

## 5. Preuves et éthique

Sources citées avec DOI (vérifiées via Crossref le 30/12/2026) :

- **Andreoni (1990)** — *Impure Altruism and Donations to Public Goods* — https://doi.org/10.2307/2234133
- **Dunn, Aknin & Norton (2008)** — *Spending Money on Others Promotes Happiness* — https://doi.org/10.1126/science.1150952
- **Deci & Ryan (2000)** — *The "What" and "Why" of Goal Pursuits* — https://doi.org/10.1207/S15327965PLI1104_01
- **Norton, Mochon & Ariely (2012)** — *The IKEA Effect* — https://doi.org/10.1016/j.jcps.2011.08.002
- **Kivetz, Urminsky & Zheng (2006)** — *The Goal-Gradient Hypothesis Resurrected* — https://doi.org/10.1509/jmkr.43.1.39

Ce que le système refuse explicitement : faux témoignages, faux compteurs, fausse rareté, compte à rebours, culpabilisation, partage forcé, spam, revente de données. La méthode complète est dans `PSYCHOLOGIE-SOUTIEN.md` (GitHub public).

## 6. Données et confidentialité

- Stockage Netlify Blobs : comptes (hash), cartes (`card/<hash>`), votes (`official/<hash>/...`), idées, jetons temporaires.
- `/api/cards` n'expose que des données publiques de carte : numéro, pseudo facultatif, date de confirmation.
- La politique `/confidentialite` mentionne la présence publique du numéro et du pseudo dans l'arborescence, ainsi que le formulaire de contact (Netlify Forms, 12 mois).
- Aucun e-mail ni choix d'avis n'est public.

## 7. Performance et sécurité

- `/carte` ne charge plus Three.js/WebGL : fond en 2 images WebP locales (≈ 0,14 Mo sur mobile + 0,2 Mo pour le jour seulement après création de carte), zéro CDN, zéro dépendance réseau tierce. `netlify.toml` sert `/forest/*` avec cache 30 jours et 404 HTML dédié ; CSP inchangée (`img-src 'self' data:`). Parallaxe CSS via `requestAnimationFrame` passif, désactivée en mouvement réduit ; aucun canvas animé en continu.
- API : rate-limit lecture, validation stricte, réponses sans secret ; tests front 90/90 et API 40/40 avant déploiement.
- CSP Netlify : `worker-src 'self' blob:`, `script-src 'self' 'wasm-unsafe-eval'` (fallback WebGL Draco).

## 8. Évolutions cohérentes (après mise en ligne)

- Si le nombre de cartes dépasse quelques centaines : pagination/« voir toutes les cartes » et mise en cache de `/api/cards`.
- Mise en avant de la dernière carte créée (halo/position) et de la carte du visiteur connecté.
- Pré-rendu SEO par route et image Open Graph dédiée à `/carte`.
- Purge planifiée des jetons Blobs expirés (alignement avec la politique).

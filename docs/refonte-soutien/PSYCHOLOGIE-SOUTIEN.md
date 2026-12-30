# Page dédiée aux cartes de soutien — psychologie éthique et preuves

- **Date** : 30/12/2026
- **Objet** : désencombrer la page `/soutenir` (devenue dense) en créant une page dédiée `/carte` pour obtenir sa carte de soutien, et mettre en place des boutons d'accès depuis tout le site avec des leviers psychologiques **éthiques, vérifiés et honnêtes**.
- **Périmètre** : `miles-companion-site` uniquement. Aucun déploiement (crédits Netlify jusqu'au 12/01/2027 09:00 Paris). Aucune donnée fictive.

## 1. Sources vérifiées (Crossref, 30/12/2026)

| Référence | DOI vérifié | Idée utile |
|---|---|---|
| Andreoni, J. (1990), *Impure Altruism and Donations to Public Goods: A Theory of Warm-Glow Giving*, The Economic Journal 100(401) | [10.2307/2234133](https://doi.org/10.2307/2234133) | Une action prosociale procure une satisfaction morale (« warm glow ») même sans contrepartie matérielle |
| Dunn, E. W., Aknin, L. B. & Norton, M. I. (2008), *Spending Money on Others Promotes Happiness*, Science 319(5870) | [10.1126/science.1150952](https://doi.org/10.1126/science.1150952) | Donner/aider augmente le bien-être déclaré du donneur |
| Deci, E. L. & Ryan, R. M. (2000), *The "What" and "Why" of Goal Pursuits*, Psychological Inquiry 11(4) | [10.1207/S15327965PLI1104_01](https://doi.org/10.1207/S15327965PLI1104_01) | Autonomie, compétence et lien social soutiennent la motivation durable |
| Kivetz, R., Urminsky, O. & Zheng, Y. (2006), *The Goal-Gradient Hypothesis Resurrected*, Journal of Marketing Research 43(1) | [10.1509/jmkr.43.1.39](https://doi.org/10.1509/jmkr.43.1.39) | L'effort s'accélère quand on voit un objectif accessible et une progression |
| Cialdini, R. B., *Influence: The Psychology of Persuasion* (1984/2021) | ouvrage (pas de DOI) | Réciprocité, engagement/cohérence, preuve sociale, autorité, sympathie, rareté — à n'utiliser que si les signaux sont **vrais** |
| Thaler, R. H. & Sunstein, C. R. (2008), *Nudge* | ouvrage | Architecture du choix : rendre l'action utile visible et simple, sans forcer |
| Norton, M. I., Mochon, D. & Ariely, D. (2012), *The IKEA Effect*, Journal of Consumer Psychology 22(3) | [10.1016/j.jcps.2011.08.002](https://doi.org/10.1016/j.jcps.2011.08.002) | S'approprier un objet personnalisé (pseudo, numéro) renforce l'attachement |

Note : la recherche web intégrée de cet environnement est payante/indisponible ; les références ci-dessus ont été vérifiées par l'API Crossref (métadonnées exactes) et complétées par des principes classiques de psychologie sociale. Aucune affirmation médicale ou financière n'est utilisée dans le site.

## 2. Principes retenus et application concrète

| Principe | Application dans le site | Garde-fou éthique |
|---|---|---|
| **Réciprocité** | La carte personnelle numérotée (PNG immédiat, sans engagement) est offerte dès l'avis vérifié ; hero `/carte`, étapes 1-2-3, CTA | Cadeau réel, gratuit, sans obligation de partager ni de payer ; aucun don demandé sur `/carte` |
| **Autonomie (SDT)** | « J'aime » et « J'aime pas » présentés symétriquement ; sans compte ni mot de passe ; avis modifiable/retirable à tout moment ; pseudo facultatif | Pas d'option précochée, pas de langage culpabilisant, pas de compte caché |
| **Warm glow / sens** | Copy « Votre voix compte », « Un petit geste, une trace qui reste », rappel que l'avis guide la suite du projet ; accusé de réception immédiat et carte souvenir | Aucune promesse de bonheur, de santé ou de contrepartie financière ; pas de don implicite |
| **Identité et appropriation** | Numéro permanent, pseudo optionnel, carte à télécharger, bouton « Ma carte » dans la navigation ; si une carte existe déjà sur l'appareil, le CTA devient « Voir ma carte » | La carte n'affiche jamais le choix d'avis ni l'e-mail ; l'utilisateur peut tout modifier ou retirer |
| **Preuve sociale honnête** | Compteurs branchés sur l'API réelle (`up`, `down`, `total`) dans `SupportCta` et `SupportPanel` ; état zéro « Aucun avis vérifié pour l'instant » | **Jamais** de chiffre inventé, faux témoignage, « X personnes consultent », ni pression « tout le monde le fait » |
| **Progression / objectif** | Parcours en 3 étapes affiché sur `/carte` ; feedback de succès clair | Pas de fausse barre de progression chiffrée ni d'objectif artificiel |
| **Engagement et cohérence** | Après la carte, trois micro-actions **toutes optionnelles** : proposer une idée, aider autrement, partager | Rien n'est imposé ; pas de boucle de partage ; le bouton de partage reste sans compteur |
| **Règle du pic de fin** | La confirmation affiche immédiatement la carte (« Votre carte est prête ») et un message de remerciement ; mouvement respectant `prefers-reduced-motion` | Pas de confetti intrusif ni de blocage ; fermeture possible et focus géré |
| **Architecture du choix (nudge)** | CTA visibles dans l'en-tête (« Ma carte »), le hero d'accueil (« Obtenir ma carte »), la section `#participer`, la page `/carte`, la page `/soutenir` et le pied de page ; formulaire réduit à e-mail + pseudo facultatif | Opt-in explicite, pas de case précochée, bouton principal unique et clair |
| **Transparence / confiance** | Mention honnête INNOVEZ (« pas un vote officiel du concours »), explication de l'e-mail, Brevo, aucun traceur publicitaire | Pas de fausse autorité ni de labels « officiel » abusifs ; les limites sont écrites |

## 3. Dark patterns explicitement bannis
- Fausse rareté / compte à rebours artificiel (« plus que X places »).
- Faux témoignages, faux compteurs, fausses promesses de résultat.
- Culpabilisation (« si vous n'aidez pas, le projet échouera »).
- Partage forcé pour obtenir la carte, opt-out caché, cases précochées.
- E-mail ou choix d'avis affiché publiquement sur la carte.
- Messages anxiogènes ou pression sociale négative.

## 4. Changements d'architecture
- **Nouvelle page `/carte`** (`src/pages/Card.tsx`) : hero, aperçu de carte (exemple explicitement étiqueté), bénéfices, section `#avis` avec `SupportPanel`, étapes, actions optionnelles, lien vers `/soutenir`.
- **`/soutenir` allégée** : le panneau de vote/carte est remplacé par `SupportCta` qui redirige vers `/carte` ; les sections contribuer/financer/partenaires/honnête/contact/partage restent.
- **Accueil** : le `SupportPanel` de `#participer` devient `SupportCta` (le bloc idées reste) ; le bouton du hero et le CTA final pointent vers `/carte`.
- **Navigation** : lien « Ma carte » dans l'en-tête public, « Ma carte de soutien » dans le pied de page.
- **Liens historiques** : `/soutenir?confirmation=`, `?recuperation=`, `?verification=` (liens e-mail et anciens emails) redirigent vers `/carte` en conservant la query ; la popup globale `PublicActionGate` reste maîtresse du jeton. Le backend n'est pas modifié (les tests API restent valides).
- **Page publique** : `/carte` ajoutée à `PUBLIC_PATHS` (accessible sans compte, cache le bandeau « Copie publique » sur Netlify comme les autres pages publiques).

## 5. Vérifications prévues
- `npm test`, `npm run test:api`, `npx tsc --noEmit`, `VITE_PUBLIC_COPY=1 npm run build`.
- Inspection navigateur local de `/carte` (desktop + mobile) et test du parcours vote → popup → carte → PNG.

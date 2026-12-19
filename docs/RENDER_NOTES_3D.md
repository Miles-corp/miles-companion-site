# Miles Box — rendus clairs et modèle 3D

Date : 2026-12-17.

## Sources

- `Boîte.stl` : boîte 207 × 205 × 64 mm (32 sommets).
- `Couvercle.stl` : couvercle 184,5 × 193,75 × 20 mm (908 sommets), assemblé
  dans le renfoncement du boîtier.
- Échelle mm → m, Z vers le haut dans Blender, export GLB en Y vers le haut.
- Les STL ne sont pas versionnés dans ce dépôt ; le script les lit dans
  `MILES_STL_DIR` (défaut : `~/Downloads`).

## Script

`scripts/render-box-assets.py` (Blender 5.3, headless, Cycles CPU) :

```bash
blender -b --python scripts/render-box-assets.py -- preview   # 800 × 533, 24 samples
blender -b --python scripts/render-box-assets.py -- final     # 1800 × 1200, 96 samples + GLB
```

- Matériau bleu `#0a1fd0` (rugosité 0,34), fond `#f5f5f7`, sol en capteur
  d'ombre, éclairage par trois grandes surfaces (key, fill, rim) + monde clair.
- Vue Standard, exposition −0,95, denoise OpenImageDenoise.
- Trois variantes : `hero` (trois quarts, capot fermé), `detail` (capot et
  monogramme), `inside` (coque et capot côte à côte).
- Mode `final` : exporte aussi `miles-box.glb` (boîte + couvercle, sans sol ni
  lumières, biseaux appliqués), copié dans `public/assets/models/miles-box.glb`.

## Retouche du modèle (2026-12-19)

`scripts/build-box-model.py` (Blender 5.3, headless) reconstruit le boîtier et
le couvercle depuis les STL, applique la finition et enregistre les deux
fichiers livrés :

```bash
blender -b --factory-startup --python scripts/build-box-model.py
blender -b --factory-startup --python scripts/build-box-model.py -- --preview /tmp/apercu.png
```

- Matière `MilesBlue` : base `#0a1fd0`, rugosité 0,42 (plage 0,36–0,50),
  clearcoat 0,06, bump de bruit (échelle 220) : finition mate/satinée
  légèrement texturée qui accroche le faisceau lumineux sur fond clair.
- Coins adoucis : biseau 1,2 mm, 3 segments.
- Logo : le monogramme déjà en relief dans `Couvercle.stl` est conservé.
- Sorties : `renders/miles-box.blend` et `public/assets/models/miles-box.glb`
  (GLB sans nœud procédural : rugosité 0,42, clearcoat, specular, IOR).
- Ne pas exporter ni enregistrer depuis la session Blender graphique : un
  export glTF lancé via MCP a fait planter Blender 5.3
  (`EXCEPTION_ACCESS_VIOLATION` dans `BKE_base_eval_flags`). Le script
  headless est la méthode fiable et reproductible.
- Les trois rendus studio ne sont pas régénérés par ce script : la scène de
  rendu reste `scripts/render-box-assets.py`.

## Conversions site

- `miles-box-{hero,detail,inside}.png` (RGBA) sont composés sur `#f5f5f7` puis
  convertis en WebP : `public/assets/img/box-{hero,detail,inside}-light-{480,960,1600}.webp`.
- `public/assets/img/og-miles-box.jpg` (1200 × 630) reprend la vue `hero` avec
  le titre « Miles Box » et la mention du concours.
- `public/assets/img/box-hero-light-960.webp` sert aussi d'image de repli à la
  visionneuse 3D et d'affiche au film de démarrage (`BootFilm`).

## Limites

- Le modèle ne représente ni les pieds, ni les vis, ni les étiquettes, ni le
  contenu interne : seuls les volumes des deux STL sont montrés.
- Le monogramme M du capot est celui du STL ; il peut différer légèrement du
  logo vectoriel `miles.svg` utilisé par l'interface.
- Le rendu est un éclairage de studio sur fond clair ; il ne prétend pas
  reproduire la matière exacte d'une coque imprimée.

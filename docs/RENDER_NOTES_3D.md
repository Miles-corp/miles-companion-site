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

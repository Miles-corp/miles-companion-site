# Film d'ouverture MILES v2 — pipeline photoréaliste (Blender Cycles + post linéaire)

Ouverture **hybride** du site : un film pré-rendu de **6,2 s à 60 fps**
(1440p, 372 images) remplace la scène WebGL du mot MILES, puis le site reprend
la main sur le flash blanc, le cadre fin et la miniature qui grandit
(`CurtainReveal.tsx`). En cas d'échec de chargement de la vidéo, la scène
WebGL `CurtainWord3D` sert de repli automatique.

La v2 reprend la méthode de la référence *Squirrel View* (rendu EXR linéaire,
post en linéaire, LUT AgX OpenColorIO, glare PSF, grain filmique) et un studio
HDRI dédié à l'acier brossé bleu nuit MILES.

## Contenu

| Fichier | Rôle |
|---|---|
| `miles_intro_film.py` | Scène Blender 5.3 headless : lettres `miles-text.glb`, acier brossé PBR (cartes 4096², anisotropie, rugosité 0,016–0,135), studio HDRI `miles_studio_2k.hdr`, sol miroir sombre + cyclorama mat, boîte frontale animée pendant le tour, barre de lumière à émission graduée, caméra 45→50 mm / f/2,1→f/2,8 (DOF, motion blur), animation image par image, rendu **EXR linéaire 16 bits** (Cycles OptiX). |
| `post.py` | Post-traitement linéaire (OpenCV/NumPy + OpenEXR) : halo bleu nuit, poussière lumineuse, glare PSF 1/r² + bloom multi-échelle, streak anamorphique, vignette, franges chromatiques, tone map **AgX Medium High Contrast par LUT 3D 65³** (`assets/agx.npz`), étalonnage hauts froids/ombres bleu nuit, grain filmique par tuiles, pulse de bloom à l'embrasement (4,985 s), fondu au blanc (5,98→6,15 s). Sortie PNG 8 bits. Mode dossier parallèle. |
| `auto.py` | **Automatiseur** : rendu par lots avec reprise, post 4 workers, encodage MP4 H.264 + WebM VP9 + 720p + poster WebP, QA ffprobe/luminosité. Journal : `build/pipeline.log`. |
| `qa-site.mjs` | QA Playwright de l'ouverture hybride sur le site (WebM/MP4 1440p, lecture réelle, skip, mobile 720p contenu, repli WebGL). |
| `make_tex.py`, `make_miles_hdri.py`, `export_lut.py` | Régénération des assets : cartes de brossage, HDRI studio MILES (à partir du HDRI CC0 Poly Haven `studio_small_09`, dans `assets/source/`), LUT AgX depuis OpenColorIO de Blender. |
| `assets/` | `miles_studio_2k.hdr`, `brush_rough.png` / `brush_height.png` (4096², 8 bits normalisés), `agx.npz`, `source/studio_small_09_2k.hdr`. |
| `build/` | Intermédiaires (ignoré par Git) : `build/v2/{preview,animatic,frames_exr,graded,final}`, logs. |

## Chiffres clés

- 372 images (0–371) à 60 fps = 6,2 s ; résolution finale **2560×1440**.
- Repères (v2.1 fluide) : convergence 0–2,35 s (durées d'entrée raccourcies,
  easing sinus) ; tour complet **2,35–4,30 s** (easing sinus + 15 % linéaire,
  vitesse angulaire max ~4,6°/image sans long ralenti) ; sortie M/I/E/S
  **4,30–5,05 s** (p^1,65 au lieu de p^2,4) ; le L se couche 4,30–4,98 s avec
  pré-incandescence 4,86–4,98 s ; à **4,98 s** la barre émettrice (même
  section que la tige, dégradé bleu → blanc-cyan avec cœur chaud) s'allume ;
  largeur pleine 5,42 s (ease-out cubic) ; hauteur pleine 5,90 s (sinus
  fluide) ; sol/cyc masqués 5,46 s ; blanc final 5,98–6,15 s.
- **Caméra** : spline de Hermite/Catmull-Rom non uniforme (vitesse continue
  aux clés, 0,45–1,38 u/s sans arrêt sec) au lieu d'un smootherstep par
  segment qui marquait un temps d'arrêt à chaque repère.
- Rendu mesuré (RTX 3050 Ti 4 Go, OptiX, i7-12650H, 16 Go) :
  - 1280×720, 32–48 spp EXR : ~1,5–2,5 s/image
  - 2560×1440, OIDN : 64 spp ~14 s/image (heros) ; 32 spp ~7 s/image (final : 37 min pour 372 images)
  - Post : 1440p ~5 s/image/processus (4 workers, 710 s pour 372 images) ; 640×360 ~0,6 s/image
  - `auto.py preview` complet (24 clés 720p + 2 heros 1440p + animatique 640p
    de 372 images) : ~4 min 10 s mesuré
- Aucun asset 3D téléchargé : géométrie du GLB du projet, matériaux/lumières
  procéduraux + HDRI dérivé CC0 Poly Haven (voir `THIRD_PARTY_NOTICES.md`).

## Prérequis

- Blender 5.3 (GPU OptiX/CUDA conseillé, CPU possible via `--cpu`).
- Python 3.12 (hors Blender) : `numpy`, `opencv-python`, `Pillow`, `OpenEXR`
  (`pip install OpenEXR opencv-python numpy pillow`).
- ffmpeg / ffprobe 9.x dans le PATH (ou WinGet).
- Node + `@playwright/test` pour `qa-site.mjs`.

## Utilisation

```powershell
# Aperçus : 24 images clés 720p + heros 1440p (pose + barre) + animatique 640p
python auto.py preview

# Rendu final 1440p60 (EXR 32 spp + OIDN) + post + encodage + QA
python auto.py final

# Reprendre post + encode sans re-rendre
python auto.py final --skip-render

# Ré-encoder seuls des images déjà post-traitées
python auto.py encode

python auto.py status
```

Sorties finales (dépôt site) :

- `public/assets/video/miles-intro-v2-1440p.mp4` (H.264 High@L5.1, yuv420p, CRF 17, faststart)
- `public/assets/video/miles-intro-v2-1440p.webm` (VP9, CRF 24)
- `public/assets/video/miles-intro-v2-720p.mp4` (mobile / portrait)
- `public/assets/img/miles-intro-v2-poster.webp`

## Notes techniques (leçons de la v1 → v2)

- **Bump = piège** : un bump fin trop fort (0,22) sur la carte de brossage
  transformait tous les reflets en scintillement mat, quelle que soit la
  rugosité. Bump quasi nul (0,02 / distance 0,0001) + rugosité basse
  (0,016–0,135, moyenne ~0,05) + anisotropie 0,65 → reflets nets et grain
  brossé visible.
- **HDRI art-dirigé** : les faces planes réfléchissent une petite zone
  précise de l'environnement. Coordonnées de réflexion (pose) : M u≈0,821
  v≈0,514–0,544, I u≈0,739 v≈0,472–0,502, L u≈0,738 v≈0,510–0,542,
  E u≈0,768 v≈0,464–0,495, S u≈0,691 v≈0,516–0,547 (u = (−atan2(y,x)/2π+0,5)
  mod 1, v = 0,5 − asin(z)/π). Chaque lettre a ses panneaux/dégradés
  (M argent froid, E bleu électrique, S violet-argent, I/L acier bleu avec
  éclats horizontaux fins), complétés par des rims dos/cyan/violet et une
  couverture zénith/nadir pour le tour complet.
- **Sol/cyc** : sol diélectrique très sombre (rugosité 0,135) + toile de fond
  mate bleu nuit derrière les lettres : supprime la ligne d'horizon et le
  reflet blanc du HDRI.
- **Barre** : émetteur pur (pas de reflets parasites), ColorRamp le long de X
  (bleu → blanc → bleu) × profil en Y (cœur chaud ×1,55) × gain `GlowGain`
  animé (3,2 à l'allumage → ~13 en fin).
- **Débruitage** : OpenImageDenoise (passe RGB + albedo + normal, prefilter ACCURATE, GPU) ; OptiX laissait un grain résiduel sur l'acier anisotrope à 32 spp. Grain filmique du post réduit à 0,32× (amplitude de base 0,0011–0,0056) : la référence à 1,0× ajoutait un grain très visible sur les lettres et le fond.
- **Post** : calqué sur la référence (`post.py`/`lut.py` de
  `squirrel-view-opus-5-6`, MIT) : PSF 1/r² avec rayons irréguliers + bloom
  multi-échelle, AgX MHC 65³, franges ±0,055 %, grain en tuiles prégaussées
  d'amplitude dépendant de la luminance.
- **Reading** : MILES reste lisible à la pose (offsets adoucis) ; le I et le S
  ne sont plus coupés par le sol (sol à z = −0,70, bas du S vers −0,52).

## QA (v2 — 26/12/2026)

`auto.py final` écrit `build/v2/final/qa.json` : **FINAL v2 TERMINÉ : OK**.

- Rendu (v2.1 fluide) : 372/372 EXR 2560×1440, 32 spp, OIDN, 35 min 32 s (14:15→14:51).
- Post : 372/372 PNG, 4 workers, 788 s (13 min 08 s).
- Encodage (auto.py, ffmpeg 9) :
  - `public/assets/video/miles-intro-v2-1440p.mp4` — **8,95 Mo**, H.264 High@L5.1, 2560×1440, 60/1, 372 images, 6,2 s (CRF 17) — **source prioritaire du navigateur** (décodage matériel, netteté Laplacien 1,81 vs 1,79 pour l'image étalonnée)
  - `public/assets/video/miles-intro-v2-1440p.webm` — **5,31 Mo**, VP9, 2560×1440, 60/1, 6,2 s (CRF 24) — repli (netteté Laplacien 1,21, plus mou que le MP4)
  - `public/assets/video/miles-intro-v2-720p.mp4` — **1,50 Mo**, H.264, 1280×720, 60/1, 372 images (CRF 20)
  - `public/assets/img/miles-intro-v2-poster.webp` — 6 Ko, 1600×900
  - 0 échantillon sombre sur les images.
- `node tools/intro-film/qa-site.mjs` : **QA SITE OK** (0 erreur console) —
  desktop 1440×900 **MP4 1440p** (currentSrc `.mp4`) 2560×1440, lecture réelle
  (currentTime 3,95 s), ouverture terminée en **12,94 s**, portail retiré,
  héros affiché ; skip OK ;
  mobile 390×844 source 720p `contain` ; repli WebGL OK (vidéos bloquées) ;
  aperçu inline `/apercu` vérifié (film v2 en lecture, 0 erreur).
- Build public `fc75220c696979cc` (139 fichiers) ; `tsc` OK ; `npm test` 72/72.
- Fluidité : caméra spline Hermite continue (0,45–1,38 u/s), spin 2,35–4,30 s
  (easing sinus + 15 % linéaire), sortie p^1,65 ; recalage lecture > 300 ms.

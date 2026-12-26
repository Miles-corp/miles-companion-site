# Film d'ouverture MILES — pipeline photoréaliste (Blender Cycles)

Ouverture **hybride** du site : un film pré-rendu de **6,2 s à 60 fps**
(1440p, 372 images) remplace la scène WebGL du mot MILES, puis le site reprend
la main sur le flash blanc, le cadre fin et la miniature qui grandit
(`CurtainReveal.tsx`). En cas d'échec de chargement de la vidéo, la scène
WebGL `CurtainWord3D` sert de repli automatique.

## Contenu

| Fichier | Rôle |
|---|---|
| `miles_intro_film.py` | Scène Blender 5.3 headless : lettres `miles-text.glb`, acier brossé PBR, sol miroir, studio de lumières bleu/cyan/violet, anneau, néons bokeh, caméra cinématographique (focale/f-stop variables, DOF, motion blur), animation image par image, rendu Cycles OptiX. |
| `post.py` | Post-traitement cinéma (OpenCV/NumPy) : bloom multi-échelle, streak anamorphique, halo bleu nuit, poussière, **éclat de bascule L → barre à 4,95 s**, aberration chromatique, vignette, étalonnage bleu nuit `#020308`, grain animé, **fondu au blanc 6,00 → 6,17 s**. |
| `auto.py` | **L'automatiseur** : rendu par lots avec reprise, post-traitement parallèle, encodage MP4 H.264 + WebM VP9 + 720p + poster WebP, contrôle QA (ffprobe, dimensions, cadence, durée, luminosité). Journal : `build/pipeline.log`. |
| `build/` | Intermédiaires (ignoré par Git) : images brutes, images étalonnées, aperçus, logs. |

## Chiffres clés

- 372 images (0–371) à 60 fps = 6,2 s ; résolution finale **2560×1440**.
- Repères synchronisés avec `OPENING_TIMES` du site : convergence 0–2,35 s,
  tour complet 2,75–4,45 s, sortie M/I/E/S 4,45–4,95 s, bascule L → barre
  propre à **4,95 s** (masquée par le flare de post), barre pleine largeur à
  5,2 s, barre qui remplit l'écran et vire au blanc bleuté jusqu'à 6,15 s.
- Rendu mesuré sur ce PC (RTX 3050 Ti 4 Go, OptiX, i7-12650H, 16 Go) :
  - 960×540, 12 spp : ~0,8–1 s/image
  - 1280×720, 24 spp : ~1,4 s/image
  - 2560×1440, 32 spp : ~4,3 s/image
  - 2560×1440, 48 spp : ~6,1 s/image
- Post-traitement 1440p : ~1–2 s/image/processus (4 workers).
- Rendu final 48 spp (adaptive 0,012) : **~35 min** mesuré (22:07→22:42, ≈5,5 s/image) ;
  post-traitement 4 workers : 299 s ; encodage MP4 24 s / WebM VP9 71 s / 720p 7 s.
  Relançable (reprise par lots).

## Utilisation

```powershell
# 1) Aperçus de contrôle : 18 images clés 720p + animatique 360p 60 fps
python auto.py preview

# 2) Rendu final 1440p60 + post + encodage + QA
python auto.py final

# Reprendre uniquement post + encode si les images sont déjà rendues
python auto.py final --skip-render

# État d'avancement
python auto.py status
```

Sorties finales (dans le dépôt site) :

- `public/assets/video/miles-intro-1440p.mp4` (H.264 High@L5.1, yuv420p, faststart)
- `public/assets/video/miles-intro-1440p.webm` (VP9)
- `public/assets/video/miles-intro-720p.mp4` (mobile / portrait)
- `public/assets/img/miles-intro-poster.webp` (image 0, avant lecture)

## Notes techniques

- **Acier brossé** : Principled BSDF métallique 1.0, anisotropie 0,68, UV
  planaires XZ par lettre (tangente horizontale), bruit de brossage étiré
  (mapping 0,32×1,2×130), rugosité 0,12–0,225, bump 0,025 / 0,002, clearcoat
  0,26 teinté bleu.
- **Sol** : diélectrique bleu nuit très sombre, rugosité 0,15–0,25, coat 0,60 :
  reflets nets mais doux ; masqué à partir de 4,95 s pour laisser la barre
  grandir sans traverser le plan.
- **Lumières** : lames/panneaux Area en réflexion (key blanc froid, cyan,
  bleu, violet), rim cyan arrière, sheen balayé pendant la pose, éclat de
  bascule calculé en post (le point light 3D a été retiré car il créait une
  bille blanche sur le sol).
- **Barre** : le glyphe L se couche et grossit jusqu'à 1,8× ; à 4,95 s une
  barre acier biseautée propre (même matériau, mêmes dimensions que la tige)
  prend le relais sans discontinuité visuelle, aidée par le flare de post.
- **Encodage** : ffmpeg 9.0.2 ; H.264 CRF 20 (1440p et 720p), VP9 CRF 34.
  Tailles finales : MP4 22,02 Mo (2560×1440, 60/1, 372 images, 6,2 s),
  WebM 13,30 Mo, 720p 2,54 Mo, poster 35 Ko. H.264 CRF 16 donnait 142 Mo
  (le grain est coûteux) : CRF 20 est le bon compromis qualité/poids.
- Aucun asset externe : géométrie du GLB du projet, matériaux et lumières
  100 % procéduraux, post 100 % code.

## QA

`auto.py final` écrit `build/final/qa.json` et vérifie :

- MP4 1440p : largeur 2560, hauteur 1440, cadence 60/1, durée 5,9–6,5 s ;
- présence et taille des 4 livrables (MP4, WebM, 720p, poster) ;
- 372 images brutes et 372 images étalonnées ;
- échantillon de luminosité moyenne des images (détection de frames noires).

### QA navigateur (ouverture hybride)

```powershell
node e2e/static-server.mjs dist 4181      # sert le build public
node tools/intro-film/qa-site.mjs         # rapport : build/site-qa/report.json
```

Vérifié le 2026-12-26 (**QA SITE OK**, 0 erreur console) :
- desktop 1440×900 : WebM 1440p (2560×1440) chargé en mode film, lecture
  réelle (currentTime avance, pause non), ouverture terminée en 12,47 s
  (préchargement + film + miniature + révélation), portail retiré, héros
  affiché, styles d'ouverture nettoyés ;
- bouton « Passer l'ouverture » opérationnel ;
- mobile 390×844 : source 720p MP4, `object-fit: contain` (mot non rogné),
  captures pose/bascule/barre OK ;
- repli WebGL : en bloquant `/assets/video/miles-intro-*`, la scène
  `CurtainWord3D` prend le relais (canvas présent, mode film désactivé) ;
- aperçu inline `/apercu` : le film se charge et se lit aussi (détection
  native `loadeddata`/`canplay` + sondage `readyState`), sans repli
  intempestif vers WebGL.

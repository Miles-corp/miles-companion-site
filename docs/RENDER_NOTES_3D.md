# MILES Box — rendus 3D du modèle réel

Date : 2026-12-13.

## Source

- `source/box.stl` : boîte 207 × 205 × 64 mm (32 sommets après nettoyage).
- `source/couvercle.stl` : couvercle 184,5 × 193,75 × 20 mm (908 sommets).
- Échelle mm → m, Z vers le haut. Le couvercle est assemblé dans le renfoncement,
  décalé de +0,15 mm pour éviter les faces confondues.

## Ce qui est modélisé

- Coque et couvercle réels, avec un micro-biseau sur les arêtes.
- Détails ajoutés et assumés : grille perforée sur la face avant, grille
  symétrique à l'arrière, grille supérieure, bouton d'alimentation avec anneau
  lumineux cyan, LED d'état, liseré cyan dans la rainure de base, logo M en
  relief sur le capot.
- **Aucun port USB-C, DC 12 V, Ethernet ou HDMI, et aucun objectif frontal** :
  ces éléments ne figurent pas dans les STL. Les visuels du site ne les
  montrent plus et le texte a été adapté en conséquence.

## Rendu

- Blender 5.3, Cycles CPU, 2000 × 1600, 128 samples, denoise
  OpenImageDenoise, vue AgX « Punchy ».
- Caméras : `CAM_Hero`, `CAM_Detail`, `CAM_Back`.
- Fichiers source : `frames/final_hero.png`, `frames/final_detail.png`,
  `frames/final_back.png`.
- Conversions site : `miles-box-hero.webp` / `.jpg` et
  `miles-box-detail.webp` / `.jpg` (WebP q90, JPG q90).
- Le film et son poster sont une animation de logo, pas une vue du boîtier ;
  le film a reçu une bande-son originale (voir `AUDIO_CREDITS.md`).

## Limites

- La vue arrière montre une grille de ventilation, pas de connecteurs
  (absents du STL).
- Le modèle ne représente ni les pieds, ni les vis, ni les étiquettes, ni le
  contenu interne.
- Le logo M du capot est celui du STL ; il peut différer légèrement du logo
  vectoriel `miles.svg` utilisé par l'interface.
- Le rendu est un éclairage studio ; il ne prétend pas reproduire la matière
  exacte de la coque.

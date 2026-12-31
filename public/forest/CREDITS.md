# Ressources forêt — /carte (photo immersive animée, 0 WebGL)

- Photographie source : **`misty_pines`** — Poly Haven (https://polyhaven.com/a/misty_pines), licence **CC0**.
  Photo panoramique réelle (forêt de pins brumeuse) recadrée en 16:10 puis déclinée :
  - `forest-day.webp` / `forest-day-sm.webp` : version jour naturelle légèrement réchauffée (2400×1500 ; 1280×800).
  - `forest-night.webp` / `forest-night-sm.webp` : étalonnage nuit lunaire bleue dérivé de la même photo (2400×1500 ; 1280×800).
- L'animation est faite en CSS/DOM (Ken Burns lent, brume et rayons dérivants, poussières/lucioles, couche de profondeur floue en parallaxe inverse) : aucun WebGL, aucun Three.js.
- La version jour n'est chargée qu'au moment où la carte du visiteur est créée.

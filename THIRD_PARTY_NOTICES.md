# Third-party notices

## React Bits — inspirations et réimplémentations

Le site MILES s'inspire de composants et d'effets de **React Bits** (David Haz,
https://reactbits.dev, dépôt https://github.com/DavidHDev/react-bits, `main` consulté
le 22 décembre 2026, commit `7fe3934`) :

- **SpotlightCard** (halo et bordure lumineuse suivant le pointeur, proximité,
  lissage, flare au clic) → `src/components/FounderCard.tsx` et styles `.mp-founder*`
  dans `src/pages/cinematic.css` ;
- **TiltedCard** (inclinaison 3D légère et reflet) → mêmes fichiers ;
- **ShinyText** (balayage lumineux sur le nom des cartes) → `.mp-founder-copy h3` ;
- **GlareHover** (reflet diagonal au survol) → `.mp-founder-glare` ;
- **Magnet / ClickSpark** (idées de micro-interactions) → boutons de la page
  d'aperçu (`/apercu`).

Les cartes créateurs (`FounderCard`) utilisent le composant **SpotlightCard** de
React Bits, complété par les styles MILES (monogramme, tags, nom à balayage
lumineux, légende colorée).

Les composants suivants ont été **copiés depuis React Bits** (commit `7fe3934`,
licence ci-dessous, notice de copyright conservée en tête de chaque fichier) et
intégrés dans `src/components/fx/` pour être utilisés dans le site et ses aperçus :
`SpotlightCard` (utilisé pour les cartes créateurs), `LiquidChrome`, `ElectricBorder`, `StarBorder`, `GhostComplete`,
`GlassSurface`, `ModelViewer` (adapté pour utiliser un environnement Three.js
procédural local, sans HDRI/CDN), `PixelCard`, `DepthText`, `FoldText`.
Conformément à la licence, ces composants ne sont ni vendus, ni sous-licenciés, ni
redistribués seuls ou comme bibliothèque : ils font partie intégrante du site MILES.

### Licence React Bits

MIT + Commons Clause License Condition v1.0

Copyright (c) 2026 David Haz

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, and distribute the Software **as part of an application, website, or product**, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

## Commons Clause Restriction

You may use this Software, including for any commercial purpose, **so long as you do not sell, sublicense, or redistribute the components themselves-whether alone, in a bundle, or as a ported version.**

The same restriction covers the React Bits tools (Background Studio, Texture Lab, Shape Magic, Center Stage, Sound Lab and any tools added later) and the sounds in the sound library. **You may not sell, sublicense, or redistribute the tools or the sounds themselves, or offer the tools or a substantially similar copy of them as a hosted service-whether alone, in a bundle, or as a ported version.**

What you make with the tools is yours to use. You can use exported code, images, videos, and audio files in any personal or commercial application, website, or product, including paid ones. **You may not sell or redistribute the exports on their own, either individually or as the product itself, such as a sound, texture, background, or template pack.**

## No Warranty

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Modèles 3D

- **`public/assets/models/desk-lectern.glb`** — « Desk (lectern) » par
  **Maxime66410** (https://sketchfab.com/Maxime66410), source
  https://sketchfab.com/3d-models/desk-lectern-07955d9a40394076927deda3c347b1cc,
  licence **Creative Commons Attribution 4.0 International (CC-BY-4.0)**
  (https://creativecommons.org/licenses/by/4.0/). Utilisé comme pupitre en
  marbre dans la séquence d'ouverture du site. Aucune modification du modèle
  source (mise à l'échelle et éclairage à l'affichage uniquement).
- **`public/assets/models/miles-text.glb`** — modèle 3D du mot « MILES »
  fourni par les fondateurs (généré avec Meshy AI), utilisé pour le texte 3D
  de l'ouverture du site. Usage interne au site MILES.
- **`public/assets/models/miles-box.glb`** — modèle 3D de la Miles Box créé
  pour le projet MILES.

## Bande-son libre du site (Pixabay Content License)

- `public/assets/audio/sub_clair-trap-instrumental.mp3` — **Trap Instrumental**,
  Sub_Clair (Pixabay, identifiant 629686, 2:15), utilisé pour l'ouverture et le
  récit.
- `public/assets/audio/sub_clair-disco-instrumental.mp3` — **Disco Instrumental**,
  Sub_Clair (Pixabay, identifiant 626296, 2:21), utilisé pour la Miles Box et
  l'écosystème.
- `public/assets/audio/bombinsound-retro-funky-groove-2.mp3` — **Retro Funky
  Groove (Version 2 — Lightweight Funk)**, Bombinsound (Pixabay, identifiant
  622860, 1:04), utilisé pour « Construire ensemble ».
- `public/assets/audio/miles-lueur-original.mp3` — **Lueur**, composition
  originale Milescorp (synthèse NumPy/SciPy, 96 s, 90 BPM), utilisée pour
  « L'écosystème ».
- `public/assets/audio/miles-nuit-douce-original.mp3` — **Nuit douce**,
  composition originale Milescorp (synthèse NumPy/SciPy, 88 s, 72 BPM),
  utilisée pour l'outro et `/soutenir`.
- Ces trois morceaux sont publiés sous **Pixabay Content License** (usage
  commercial et modification autorisés, attribution non obligatoire, revente du
  fichier seul interdite). Sources téléchargées depuis Pixabay Music, puis
  normalisées localement à -15,2 LUFS (MP3 192 kbit/s, 48 kHz, stéréo).
- Les trois titres commerciaux précédemment testés (Onizuka, Scherp, Sleeping
  City) ne sont plus servis par le site et ne figurent plus dans
  `public/assets/audio/`.

## Poly Haven — HDRI « Studio Small 09 » (CC0)

L'ouverture 3D du site (`tools/intro-film/`, film `miles-intro-v2-*.mp4/.webm`)
utilise un environnement studio dérivé du HDRI **Studio Small 09** de
**Sergej Majboroda**, publié par Poly Haven sous licence **CC0 1.0
(domaine public)** : https://polyhaven.com/a/studio_small_09

- Fichier source conservé pour reproductibilité :
  `tools/intro-film/assets/source/studio_small_09_2k.hdr` (Radiance HDR 2048×1024).
- Le HDRI de rendu `tools/intro-film/assets/miles_studio_2k.hdr` est une
  transformation procédurale de ce fichier (assombrissement des murs, recoloration
  des sources, ajout de panneaux lumineux et de dégradés MILES) réalisée par
  `tools/intro-film/make_miles_hdri.py`.
- Licence CC0 : https://creativecommons.org/publicdomain/zero/1.0/
- Les cartes d'acier brossé (`assets/brush_*.png`), la LUT AgX (`assets/agx.npz`,
  générée depuis la configuration OpenColorIO de Blender) et le post-traitement
  sont produits par les scripts du dossier.

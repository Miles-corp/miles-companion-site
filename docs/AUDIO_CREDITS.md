# Bande-son du film MILES — crédits

Date : 2026-12-13. Durée : 14 s. Format : H.264 1920 × 1080 + AAC 192 kbit/s.

## Composition

Œuvre originale composée pour le film de marque MILES : 120 BPM, 14 s,
progression Am–F–C–G–Am–F–Am. Aucun morceau commercial, aucun extrait de
catalogue ou de plateforme de streaming n'a été utilisé.

## Instruments

- **FluidR3 GM SoundFont** de Frank Wen, distribué sous licence MIT
  (`COPYING` du projet Fluid). Cordes, violoncelle, chœur, piano, cor,
  cloches tubulaires, harpe, timbales et cuivres sont rendus depuis ce
  SoundFont avec **FluidSynth 2.6.4**.
- Sub-bass, kick, bruit de riser et échos : synthèse originale
  NumPy/SciPy, aucun sample tiers.

## Effets sonores

Effets issus de la bibliothèque **Pixabay** fournie avec l'outillage média,
sous **Pixabay Content License** (usage commercial, modification et
redistribution autorisés, attribution non requise) :

- `impact-bass-1`, `impact-bass-2`
- `riser`
- `whoosh-cinematic`, `whoosh-short`
- `sparkle`
- `glitch-3`

## Mixage et mastering

- Mixage : Python / NumPy / SciPy (EQ, panoramique, réverbération par
  convolution, sidechain du sub).
- Mastering : ffmpeg `loudnorm` deux passes + `alimiter`.
- Mesures : **-16,6 LUFS** intégrés, **-2,4 dBTP**, LRA 9,5 LU.
- Le film de démarrage (`BootFilm`) est joué **muet** ; seule la section
  « Le film » de la présentation joue la bande-son, après un clic.

## Fichiers

- `public/assets/miles-film-sound.mp4` — vidéo + AAC, servie par le site.
- `C:\Users\StanC\AppData\Local\Temp\opencode\miles-sound\out\miles-film-master.wav` — master 48 kHz / 16 bits.
- `C:\Users\StanC\AppData\Local\Temp\opencode\miles-sound\out\miles-film-master.mp3` — écoute rapide 320 kbit/s.
- `C:\Users\StanC\AppData\Local\Temp\opencode\miles-sound\out\miles-film-mix.wav` — mix avant mastering.

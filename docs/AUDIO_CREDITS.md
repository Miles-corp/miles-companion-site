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

---

---

# Bande-son de la page publique MILES (aperçus v3.1, révision du 22/12/2026)

Date : 2026-12-22. Durée : **4 min 36 s** (276 s). Format : MP3 160 kbit/s,
44,1 kHz, stéréo, 5,5 Mo (`public/assets/audio/miles-score.mp3`).

## Composition

Piste originale continue : 80 BPM, 92 mesures, ré mineur avec lift final en
ré majeur, 8 sections alignées sur les repères de la page (0:00, 0:24, 1:12,
1:48, 2:00, 3:00, 3:36, 4:24). Grille harmonique à **un accord par mesure**
(avec cadences V7→i, V→VI, bVI–bVII–I), thèmes mélodiques dédiés (motif MILES,
thème « Deux créateurs », thème « Box film », montée, motif « Éco », lift
majeur, outro) et arrangement évolutif : **piano acoustique doux** (mélodies et arpèges) + nappes **Warm Pad**,
**Electric Piano** et chœurs (aucun célesta/glockenspiel/marimba),
basse et batterie légère dans « Deux idées », violoncelle/cordes/cors dans
« Deux créateurs », build synthétique dans la Box, tutti cordes/cuivres/chœur
et batterie cinématique dans le film, groove aéré dans l'écosystème, climax
tutti puis outro piano seul. Aucun accord tenu 3–8 mesures, aucune nappe
omniprésente.

## Instruments et licences

- **FluidR3_GM.sf2** (Frank Wen, licence **MIT**) : piano acoustique (programme 0), nappes Warm Pad (89/91), Electric Piano (4), chœurs (52),
  glockenspiel, marimba, cordes, violoncelle, alto, violon, pizzicato, chœur,
  cors, cuivres, trompette, timbales, basses, pads et kit de batterie GM.
  Rendu hors ligne avec **tinysoundfont 0.3.7** (licence **MIT**,
  https://github.com/schellingb/TinySoundFont). Le SoundFont n'est utilisé
  qu'au moment de la génération (hors dépôt, non servi par le site).
- **Synthèse NumPy/SciPy originale** : kick/sub, shakers, risers, reverse
  cymbals, impacts, sidechain, réverbération à convolution, mixage.
- Aucun morceau commercial, aucun sample tiers, aucune ressource distante à
  l'exécution du site.

## Mixage et mastering

- Étalonnage RMS des pupitres, EQ passe-haut/passe-bas, sidechain sous le kick,
  réverbération en envoi (hall synthétique 2,6 s), limiteur doux.
- Mesure avant mastering : crête 2,4 ; loudness cible `loudnorm` I=-15,
  TP=-1,5, LRA=9 (deux passes, `linear=true`).
- Mesure finale du MP3 (`ebur128`) : **-15,4 LUFS intégrés**, **LRA 6,9 LU**,
  **true peak -1,2 dBFS**, durée exacte 276,000 s.
- Dynamique par section : ~11 LU d'écart entre l'intro et le climax (sortie détaillée du générateur).
- Repères de sections : `public/assets/audio/miles-score.json`, repris dans
  `src/lib/soundtrack.ts` (test de cohérence `src/lib/soundtrack.test.ts`).

## Fichiers

- `public/assets/audio/miles-score.mp3` — piste servie par le site.
- `public/assets/audio/miles-score.json` — repères de sections.
- `scripts/generate-score.py` — générateur reproductible (SoundFont + NumPy).
- Volume de lecture par défaut du site : **0,30** (réduit après retour « trop fort »).
- Master WAV temporaire (hors dépôt) : `%TEMP%/miles-score/miles-score-master.wav`.

## Références d'ambiance (itérations 7-8, 22/12/2026)

La bande-son reste une **composition originale** (aucun échantillon ni piste
tierce) ; seules les références d'ambiance transmises par les fondateurs ont
guidé l'arrangement :

- **onizuka - instrumental** (no/vox / karaokey, reprise instrumentale PNL) :
  piano mélancolique, nappes, 808, trap feutré.
- **Scherp - Instrumental** (Ashafar, Kevin) : groove trap sombre et piano.
- **Sleeping city - Slowed** (EZ TUNZ) : partie « Nous soutenir / Construire
  ensemble » plus calme, rêveuse et ralentie (pads chaleureux, piano en
  arpèges, 808 doux, batterie feutrée).

Arrangement : intro avec impact à la mesure 1 (≈3 s, ouverture du rideau),
808 synthétisés (attaque douce, glissandos), batteries trap (kick, caisse
claire/clap, charleys avec rouleaux), piano acoustique et nappes ; sections
« Construire ensemble » et « Outro » volontairement plus douces.

---

---

---

# Bande-son mixée du site (23/12/2026)

Les morceaux fournis par les fondateurs reprennent leur place dans le site.
Les fichiers source locaux (`C:\Users\StanC\Downloads\`) ont été remasterisés
et mixés pour une écoute continue, avec des niveaux homogènes :

- `onizuka-instrumental.mp3` — « Onizuka — instrumental », source
  `onizuka - instrumental_www.spotmelo.com.mp3`, 246,6 s. Point d'entrée du
  site : 0:35 (après l'intro parlée/musicale). Utilisé pour l'ouverture, le
  récit et les créateurs.
- `scherp-instrumental.mp3` — « Scherp — instrumental », source
  `Scherp - Instrumental_www.spotmelo.com.mp3`, 167,1 s. Point d'entrée :
  0:10. Utilisé pour la Miles Box, le film de la box, l'écosystème et
  `/partenaires`.
- `sleeping-city-slowed.mp3` — « Sleeping City — slowed », source
  `Sleeping city - Slowed_www.spotmelo.com.mp3`, 165,6 s. Point d'entrée :
  0:36. Utilisé pour « Construire ensemble », l'outro et `/soutenir`.

## Remastering et mixage

- Normalisation deux passes `ffmpeg loudnorm` vers **-15 LUFS** intégrés,
  crête limite **-1,2 dBTP** (mesures finales : Onizuka -15,3 LUFS / -1,1 dBTP,
  Scherp -15,4 LUFS / -0,8 dBTP, Sleeping City -15,0 LUFS / -1,6 dBTP).
  Les crêtes très élevées des sources (jusqu'à +4,7 dBFS sur Scherp) sont
  écrêtées proprement, ce qui supprime la distorsion et homogénéise le volume
  entre les trois morceaux.
- Encodage final MP3 160 kbit/s, 44,1 kHz, stéréo.
- Enchaînements en page : **transition séquentielle** entre les morceaux —
  fondu de sortie (0,9 s), court silence (0,24 s), changement de piste sur le
  repère de phrase défini dans `src/lib/soundtrack.ts`, puis fondu d'entrée
  (1,5 s). Une seule piste joue à la fois : aucun chevauchement d'accords. Le
  changement de section est amorti (anti-rebond de 0,45 s) ; volume site 0,28 ;
  fondu d'introduction 4,2 s ; pause à la visibilité.
- Répartition : accueil `Onizuka → Scherp → Sleeping City` au fil des
  sections ; `/partenaires` : Scherp ; `/soutenir` : Sleeping City ;
  playlist des autres pages : les trois morceaux.

## Droits

Ces trois morceaux sont des œuvres tierces fournies par les fondateurs pour
le projet ; ils ne sont pas des compositions originales Milescorp. Leur
diffusion publique (site en ligne, réseaux, supports promotionnels) reste
soumise aux autorisations des ayants droit. Les anciennes pistes générées
localement ne sont plus utilisées par le site.

---

# Bande-son libre du site (24/12/2026) — décision utilisateur

Les trois morceaux commerciaux précédents (Onizuka, Scherp, Sleeping City) sont
**retirés du site** et ne figurent plus dans `public/assets/audio/` (ils restent
uniquement dans les Downloads d'origine, hors projet et hors publication). Le site n'utilise plus que des morceaux libres sous **Pixabay
Content License** :

- `sub_clair-trap-instrumental.mp3` — **Trap Instrumental**, Sub_Clair (Pixabay
  `629686`, 135,05 s, ~163 BPM). Source : `sub_clair-trap-instrumental-629686.mp3`.
  Utilisé pour l'ouverture, « Deux idées » et « Deux créateurs » (repères 0:00,
  0:40, 1:24). L'intro calme de 11 s puis le drop vers 0:12 accompagnent
  l'ouverture ralentie.
- `sub_clair-disco-instrumental.mp3` — **Disco Instrumental**, Sub_Clair (Pixabay
  `626296`, 141,05 s, ~116 BPM). Source : `sub_clair-disco-instrumental-626296.mp3`.
  Utilisé pour La Miles Box (0:00), le film (0:28), l'écosystème (0:56),
  Construire ensemble (1:24), l'outro (1:52), ainsi que `/partenaires` et
  `/soutenir`.

## Remastering (24/12/2026)

- Deux passes `ffmpeg loudnorm` (I=-15 LUFS, TP=-1,5 dBTP, LRA=9) : sources
  très fortes (-7,1 LUFS pour Trap, -9,4 LUFS pour Disco, crêtes positives).
- Mesures finales `ebur128` : Trap **-15,2 LUFS** (crête -7,1 dBFS) ; Disco
  **-15,2 LUFS** (crête -4,6 dBFS). Encodage MP3 192 kbit/s, 48 kHz, stéréo.
- Volume de lecture du site inchangé (0,28), fondu d'introduction 4,2 s,
  transition séquentielle 0,9 s / silence 0,24 s / fondu d'entrée 1,5 s.
- `src/lib/soundtrack.ts` : 2 pistes, 8 sections ; `TRACK_VERSION =
  "20261224a"` pour forcer le rechargement des nouveaux fichiers.
- Licence : **Pixabay Content License** (usage commercial, modification et
  redistribution intégrée autorisés, attribution non requise, revente du fichier
  seul interdite). Conserver une copie de la page/des conditions Pixabay.

## Ajout du 24/12/2026 — musique de fin « Bombin » et bande-son à 3 titres

- `bombinsound-retro-funky-groove-2.mp3` — **Retro Funky Groove (Version 2 —
  Lightweight Funk)**, Bombinsound (Pixabay `622860`, source
  `bombinsound-retro-funky-groove-version-2-lightwight-funk-622860.mp3`, 63,97 s).
  Utilisé pour la fin : « Construire ensemble » (0:00), l'outro (0:32) et
  `/soutenir`. Normalisation deux passes `loudnorm` : **-15,2 LUFS**, crête
  **-4,1 dBFS**, MP3 192 kbit/s, 48 kHz, stéréo (1,54 Mo).
- `src/lib/soundtrack.ts` : 3 pistes (`sub-clair-trap`, `sub-clair-disco`,
  `bombinsound-retro-funky`) et 8 sections ; « Construire ensemble » et « Outro »
  passent sur Bombinsound ; `TRACK_VERSION = 20261224b`.
- `/partenaires` : Disco Sub_Clair ; `/soutenir` : Bombinsound.
- Licence : Pixabay Content License (usage commercial et modification autorisés,
  attribution non obligatoire, revente du fichier seul interdite).
- Autres propositions libres (non intégrées) : voir `docs/AUDIO_CANDIDATS.md` §6.

## Mise à jour du 25/12/2026 — 5 pistes et fondu croisé

- Ajout de deux compositions originales Milescorp générées par
  `scripts/generate-original-tracks.py` (NumPy/SciPy, aucun sample), puis
  normalisées à -15,2 LUFS / 192 kbit/s 48 kHz :
  - `public/assets/audio/miles-lueur-original.mp3` (« Lueur », 96 s, 90 BPM) :
    « L'écosystème » ;
  - `public/assets/audio/miles-nuit-douce-original.mp3` (« Nuit douce », 88 s,
    72 BPM) : l'outro et `/soutenir`.
- `src/lib/soundtrack.ts` : 5 pistes / 8 sections (Trap : intro, idées,
  créateurs ; Disco : box, film ; Lueur : écosystème ; Bombinsound : ensemble ;
  Nuit douce : outro). `TRACK_VERSION = 20261225a`.
- `Soundtrack.tsx` : lecture en deux « decks » avec **fondu croisé** (crossfade
  cosinus/sinus à puissance constante, 1,8 s) : l'ancienne piste continue
  pendant le chargement de la nouvelle puis les volumes s'échangent, sans
  silence ni coupure. En fin de piste, on enchaîne sur la piste suivante
  (jamais la même en boucle immédiate), sauf en aperçu ciblé.
- `/partenaires` : Disco ; `/soutenir` : Nuit douce.


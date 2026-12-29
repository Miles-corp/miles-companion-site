# Film MILES v3 — « L'idée prend corps » (32 s, 4K 120 fps)

Film de présentation séparé du site (le site garde son ouverture 1440p60 et son boîtier interactif).
Cible : **3840×2160, 120 i/s natif, 16:9, 32 s = 3 840 images**, 10 plans, musique inédite sans voix, zéro humain.
Concept et shot list : `C:\Users\StanC\Desktop\Nexus\workspaces\recherches\miles-film-v3\RECHERCHE-CONCEPT.md`.

> **État au 26/12/2026 — v3.0 look-dev (brouillon)** : les 10 images de look existent (voir plus bas) mais
> ne sont **pas photoréalistes** (géométrie trop simple, matériaux procéduraux pauvres, bleu trop saturé,
> lumières plates, décors peu denses). La passe **v3.1 photoréaliste** est décrite dans
> `Nexus\workspaces\recherches\miles-film-v3\DIAGNOSTIC-PHOTOREALISME.md` et dans le README ci-dessous.

---

## 1. Décisions validées

| Sujet | Décision |
|---|---|
| Durée / format | 32 s, 16:9, 4K 120 fps natif (3 840 images), coupes 15 s / 6 s possibles |
| Lettrage | Option A : même serif retravaillé (déliés épaissis, biseaux chrome), M monogramme dérivé |
| Personnes | Aucun humain à l'écran (POV caméra) |
| Son | Musique inédite + sound design original, **pas de voix off** |
| End card | Bleu profond, MILES lisible (cible contraste ≥ 7:1 + OCR ≥ 86 %), **« Conçu par Stan & Adam »**, tagline « Deux idées. Une ambition commune. », Milescorp, « Miles Box — en développement » |
| Assets | Poly Haven CC0 (HDRI, plantes, mobilier, textures) + procédural maison ; crédits dans `THIRD_PARTY_NOTICES.md` |
| Rendu | Cycles 5.3, OIDN `RGB_ALBEDO_NORMAL` + `ACCURATE` + `HIGH`, seed animé, 32 spp final, 64 spp preuves/crops ; pas de sampling adaptatif ; passes `Denoising Data` en EXR MultiLayer pour rejouer le débruitage |
| Validation | Planche de look → animatique 640×360 → preuves 4K → rendu par lots avec reprise |

## 2. Spécification (`film_spec.json`)

| # | Plan | Début | Fin | Images | Décor |
|---|---|---|---|---|---|
| 1 | Studio — le mot MILES se forme | 0,0 | 3,0 | 360 | studio |
| 2 | Le M rejoint le monogramme | 3,0 | 5,5 | 300 | studio |
| 3 | Héro boîte fermée | 5,5 | 8,0 | 300 | studio |
| 4 | Vue éclatée — les composants | 8,0 | 13,0 | 600 | studio |
| 5 | La boîte s'allume | 13,0 | 15,5 | 300 | studio |
| 6 | Nature — parmi les plantes | 15,5 | 18,5 | 360 | nature |
| 7 | Bureau — l'assistant au travail | 18,5 | 21,5 | 360 | bureau |
| 8 | Salon — le soir | 21,5 | 24,5 | 360 | salon |
| 9 | Retour studio — les lettres | 24,5 | 27,5 | 360 | studio |
| 10 | End card — signature | 27,5 | 32,0 | 540 | 2D |

Total : 3 840 images = 32,0 s × 120 i/s. Sorties lourdes : `E:/MILES-film-v3` (C: n'a que ~15 Go libres).

## 3. Automatiseur `auto.py`

```powershell
cd C:\Users\StanC\Desktop\miles-companion-site\tools\intro-film
python v3\auto.py status                 # tableau des plans, look-dev, avancement final, disques
python v3\auto.py assets                 # Blender, ffmpeg, libs Python, HDRI, modèles, polices, LUT
python v3\auto.py lookdev                # stills 1-9 + étalonnage + wordmark + planche
python v3\auto.py lookdev --shots 3 --samples 64 --res 1920x1080
python v3\auto.py compose                # recompose end-card + légendes + projection + planche
python v3\auto.py render --shot 3        # rendu par lots avec reprise (render_film.py ; plan 10 = render_endcard.py)
python v3\auto.py encode --shot all      # encodage ffmpeg des plans (graded/ ou shots/shotNN/png) -> final/shotNN.mp4
python v3\auto.py assemble               # concatène les 10 plans + muxe la bande-son 32 s -> mp4 4K 120 fps
```

`auto.py render` découpe en lots (`--chunk 100`), saute les images déjà rendues (reprise), journalise dans
`build/v3/logs/` et s'arrête proprement en cas d'échec. Il appelle `v3/render_film.py` pour les plans 3D 1-9
(plan 3 = pilote v3.1 `pilot_box.py` ; plans 1, 2, 4-9 = scènes `lookdev.py` animées par plan : assemblage des
lettres, M qui rejoint le monogramme, vue éclatée, allumage, mouvements caméra, projection mur) et
`v3/render_endcard.py` pour le plan 10 (2D PIL/numpy).

## 4. Scripts v3

| Fichier | Rôle | État |
|---|---|---|
| `film_spec.json` | spec film (timeline, frames, samples, sorties) | OK |
| `auto.py` | automatiseur (status, assets, lookdev, compose, render, encode) | OK |
| `lookdev.py` | constructions 3D des plans 1–9 (Blender/Cycles) | brouillon v3.0, à refondre |
| `make_studio_hdri.py` | HDRI studio sombre dérivé de `studio_kontrast_01` (CC0) | OK v3.0, à enrichir |
| `post_stills.py` | étalonnage AgX MHC des EXR de look-dev | OK |
| `render_word.py` | wordmark MILES chrome glace (RGBA) pour l'end-card | OK |
| `compose_stills.py` | end-card, légendes 01–06, projection mur, planche storyboard | OK |
| `pilot_box.py` | **pilote v3.1 plan 3** : coque refaite (booléens fenêtre + cavité, biseaux 1,4 mm/4 seg), couvercle GLB biseauté, PLA cobalt à **textures bakeées 2048** (rugosité/rayures/poussières/couleur, projection BOX) + micro-couches monde, studio (softboxes à dégradé sur les directions de réflexion, drapeaux noirs, rims chaud/froid), modes `hero` (85 mm) et `macro` (100 mm) | v4 : net progrès (voir `build/v3/pilot/pilot_compare.png`), WIP |
| `tex_pla.py` | génère `build/v3/tex/pla_{rough,bump,color}.png` (tuile 0,25 m, 2048 px) | OK |
| `grade_pilot.py` | étalonnage AgX des EXR du pilote + crop 100 % | OK |
| `render_film.py` | **rendu animé des plans 3D 1-9** : plan 3 = pilote v3.1 (travelling hero) ; plans 1, 2, 4-9 = scènes lookdev animées (lettres, M, éclaté, allumage, décors, projection mur), config film 32 spp / OIDN / sans adaptive / seed animé, sortie PNG AgX ou EXR ; option `--multilayer` (passes Denoising Data + Mist, EXR MultiLayer 16 bits) | OK plans 1-9 (animatique 480×270 testée ; final 4K plan 3 + 10 faits ; plans 1,2,4-9 à rendre) |
| `post_linear.py` | **étalonnage linéaire paramétrable** : lit EXR simple ou MultiLayer (canal Combined), `--frame/--fps/--shot-frames`, sans pulse 4,98 s ni white fade, réglages gain/bloom/halo/dust/vig/sat/grain ; identique au bit près à `grade_pilot.py` | OK ; passe Mist/Denoising Data lisibles mais pas encore exploitées (débruitage temporel à venir) |
| `tex_*.py`, `geo_box.py`, `lighting_studio.py`, `env_*.py` | textures procédurales 4K, boîte héro, studio (flags/softboxes/light linking), décors PBR | à écrire (v3.1) |
| `post_linear.py` | post linéaire complet (débruitage temporel, poussière 3D, PSF, bloom, AgX, grade) | à écrire (v3.1) |
| `audio.py` | musique inédite + sound design synthétisés (cue sheet 32 s) | à écrire |

## 5. Sorties look-dev actuelles (v3.0, brouillon non photoréaliste)

- Stills : `build/v3/lookdev/png/shot01.png` … `shot09.png` (+ `shot04_labels.png`, `shot08_projection.png`, `shot10.png`)
- Planche : `build/v3/lookdev/board/planche_look_v3.png` (et `.jpg`)
- Mesures end-card : `build/v3/lookdev/endcard_metrics.json` (contraste médian 12,6:1 ; 91,8 % des pixels du mot > 4,5:1)
- EXR : `build/v3/lookdev/exr/` ; wordmark : `build/v3/lookdev/word/miles_word.png`
- Assets CC0 : `build/v3/assets/` (HDRI, modèles, `manifest.json`, `fonts/Fraunces.ttf`)
- **Pilote v5 (calibré sur photos réelles)** : `build/v3/pilot/pilot_box_v5.png`, `pilot_box_v5_crop.png`, `pilot_box_v5_macro.png` ; photos de la boîte réelle converties dans `build/v3/box_photos/`.
- Pilote v3.1 (plan 3) : itérations v1–v3 (`pilot_box_v1..v3.png`) puis **v4** : `pilot_box_v4.png` (1920×1080, 64 spp, ~11 s + post), `pilot_box_v4_crop.png` (100 %), `pilot_box_v4_macro.png` (1600×900, 100 mm), planche comparative `pilot_compare.png` (copie dans `Nexus/.../miles-film-v3/apercus/`).

## 6. Objectif v3.1 — rendre photoréaliste (résumé)

1. **Géométrie** : refondre la boîte (biseaux réels 0,3–0,8 mm, couches d'impression, fentes propres, électronique détaillée), densifier les décors (architecture, props, câbles, tissus, livres) ; échelle réelle.
2. **Textures 4K procédurales** (méthode Squirrel View) : PLA imprimé (couches, smudges, variation), bois, pierre, plâtre, marbre, tissus, sols ; bump multi-échelle en distances métriques ; PBR Poly Haven 4K pour les grandes surfaces.
3. **Lumière** : studio à drapeaux noirs + softboxes à dégradé + light linking ; lumière physique (soleil dur + ciel + haze) pour la nature ; lampes pratiques et fenêtres pour bureau/salon ; étalonnage chaud/froid.
4. **Caméra** : focales physiques, DOF réaliste, mouvement blur shutter, micro-imperfections.
5. **Post linéaire** : EXR MultiLayer (beauty + Mist + Denoising Data), débruitage temporel, poussière volumétrique bokeh, PSF 1/r², bloom, AgX 65³, grade (hauts chauds / ombres froides), grain.
6. **Contrôles** : crops 100 % à 64 spp, tests de 12–24 images consécutives en lecture réelle (flicker/boil), re-débruitage sans relancer le path tracing.
7. **Rendu** : pas d'adaptive sampling, max_bounces 7, glossy 2, sample_clamp_indirect 6, blur_glossy 0,5, light tree off, persistent data ; lots de 50–100 images avec reprise et détection d'images noires.

"""MILES v3 - rendu des plans animes (v1 : plan 3 - hero boite).

Appele par v3/auto.py render (lots avec reprise) ou directement :

  blender -b -P tools/intro-film/v3/render_film.py -- --shot 3 --start 0 --end 23 \
      --res 640x360 --samples 12 --out C:/MILES-film-v3/animatic/shot03 --stage animatic

Sortie : shot03_0000.png ... dans --out (PNG AgX pour l'animatique ; EXR si --exr ; EXR MultiLayer
si --multilayer). Camera 85 mm : leger travelling avant + glissement lateral sur les 300 images du plan
(2,5 s a 120 i/s), seed anime, pas de sampling adaptatif.

--multilayer : active les passes de debruitage (Denoising Albedo/Normal/Depth via
  view_layer.cycles.denoising_store_passes) + la passe Mist (view_layer.use_pass_mist, monde
  mist start=0.8 m / depth=4.0 m / QUADRATIC) et ecrit un EXR MultiLayer 16 bits ZIP
  (Combined + passes) au lieu d'un EXR simple. Le comportement par defaut reste inchange.
"""
from __future__ import annotations

import argparse
import math
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import lookdev as L  # noqa: E402
import pilot_box as PB  # noqa: E402

SHOT_FRAMES = {3: 300}


def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(len(a)))


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3.0 - 2.0 * t)


def animate_shot3_camera(scene, f_local, total):
    """Travelling hero : push-in + glissement lateral continu, legerement en sinus."""
    p = f_local / max(1, total - 1)
    e = 0.55 * p + 0.45 * smooth(p)
    top_z = 0.038
    loc0 = (0.375, -1.085, 0.236)
    loc1 = (0.300, -0.965, 0.220)
    tgt0 = (0.010, 0.0, top_z + 0.030)
    tgt1 = (0.004, 0.0, top_z + 0.032)
    loc = Vector(lerp(loc0, loc1, e))
    tgt = Vector(lerp(tgt0, tgt1, e))
    cam = scene.camera
    cam.location = loc
    cam.rotation_euler = L.look_at_quat(loc, tgt).to_euler("XYZ")
    cam.data.dof.focus_distance = (Vector((0.0, 0.0, top_z + 0.035)) - loc).length


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--shot", type=int, default=3)
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--end", type=int, default=0)
    ap.add_argument("--res", default="640x360")
    ap.add_argument("--samples", type=int, default=12)
    ap.add_argument("--out", required=True)
    ap.add_argument("--stage", default="animatic", choices=["animatic", "proofs", "final"])
    ap.add_argument("--exr", action="store_true", help="sortie EXR lineaire (sinon PNG AgX)")
    ap.add_argument("--multilayer", action="store_true",
                    help="EXR MultiLayer 16 bits ZIP : Combined + Mist + passes de debruitage (implique --exr)")
    args = ap.parse_args(argv)
    if args.shot != 3:
        print(f"RENDER_SHOT_NON_IMPLEMENTE shot={args.shot} (v1 : plan 3 seulement)")
        sys.exit(2)
    rx, ry = (int(v) for v in args.res.lower().split("x"))
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    total = SHOT_FRAMES[3]

    t0 = time.time()
    scene = PB.build_pilot((rx, ry), args.samples, "hero")
    cy = scene.cycles
    try:
        cy.use_animated_seed = True
        cy.seed = 7
    except Exception as exc:
        print("SEED_WARN", exc)
    try:
        cy.denoising_prefilter = "ACCURATE"
        cy.denoising_quality = "HIGH"
        cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    except Exception:
        pass
    # seed anime (change a chaque image)
    try:
        cy.use_animated_seed = True
    except Exception:
        pass

    if args.multilayer:
        # passes de debruitage (re-debruitage hors Blender) + passe Mist
        vl = scene.view_layers[0]
        try:
            vl.cycles.denoising_store_passes = True
        except Exception as exc:
            print("MULTILAYER_WARN denoising_store_passes", exc, flush=True)
        vl.use_pass_mist = True
        if scene.world is not None:
            ms = scene.world.mist_settings
            ms.start = 0.8
            ms.depth = 4.0
            ms.falloff = "QUADRATIC"
        ims = scene.render.image_settings
        # Blender 5.x : le format MultiLayer est range sous media_type = MULTI_LAYER_IMAGE
        if hasattr(ims, "media_type"):
            try:
                ims.media_type = "MULTI_LAYER_IMAGE"
            except Exception as exc:
                print("MULTILAYER_WARN media_type", exc, flush=True)
        ims.file_format = "OPEN_EXR_MULTILAYER"
        ims.color_mode = "RGB"
        ims.color_depth = "16"
        ims.exr_codec = "ZIP"
        ext = ".exr"
        print("MULTILAYER_ON format=OPEN_EXR_MULTILAYER depth=16 codec=ZIP "
              "passes=Combined+Mist+Denoising mist=0.8/4.0", flush=True)
    elif args.exr:
        scene.render.image_settings.file_format = "OPEN_EXR"
        scene.render.image_settings.color_mode = "RGB"
        scene.render.image_settings.color_depth = "16"
        scene.render.image_settings.exr_codec = "ZIP"
        ext = ".exr"
    else:
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGB"
        scene.render.image_settings.color_depth = "8"
        scene.render.image_settings.compression = 15
        scene.view_settings.view_transform = "AgX"
        try:
            scene.view_settings.look = "AgX - Medium High Contrast"
        except Exception:
            pass
        ext = ".png"

    scene.frame_start = 0
    scene.frame_end = total - 1
    done = 0
    for f in range(args.start, args.end + 1):
        if not (0 <= f < total):
            continue
        dst = out / f"shot03_{f:04d}{ext}"
        if dst.exists() and dst.stat().st_size > 1000:
            continue
        scene.frame_set(f)
        animate_shot3_camera(scene, f, total)
        scene.render.filepath = str(dst)
        bpy.ops.render.render(write_still=True)
        done += 1
        if done % 5 == 0 or f == args.end:
            print(f"RENDER_PROGRESS shot=3 frame={f} done={done} t={time.time() - t0:.1f}s", flush=True)
    print(f"RENDER_OK shot=3 frames={args.start}-{args.end} rendered={done} total={time.time() - t0:.1f}s -> {out}")


if __name__ == "__main__":
    main()

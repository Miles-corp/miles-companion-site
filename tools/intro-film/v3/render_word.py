"""Rendu du wordmark MILES (chrome glace) sur fond transparent pour l'end-card v3.

Sortie : build/v3/lookdev/word/miles_word.png (RGBA, 2200x640).
Usage : blender -b -P tools/intro-film/v3/render_word.py
"""
from __future__ import annotations

import math
import sys
import time
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import lookdev as L  # noqa: E402

OUT = L.BUILD / "lookdev" / "word"


def main():
    t0 = time.time()
    L.reset_scene()
    scene = bpy.context.scene
    L.setup_cycles(scene, (2200, 640), samples=64, film_transparent=True)
    L.setup_world("miles_dark_studio", strength=1.25, cam="gradient")
    mat = L.principled("ChromeIce", color=(0.56, 0.70, 1.0), rough=0.045, metal=1.0)
    L.load_letters(loc=(0.0, 0.0, 0.62), rot=(0.0, 0.0, 0.0), scale=1.0, mat=mat, name="WordEndcard")
    # camera orthographique frontale
    cd = bpy.data.cameras.new("CamOrtho")
    cd.type = "ORTHO"
    cd.ortho_scale = 2.06
    cd.clip_start = 0.1
    cd.clip_end = 50.0
    cam = bpy.data.objects.new("CamOrtho", cd)
    scene.collection.objects.link(cam)
    cam.location = (0.0, -5.0, 0.62)
    cam.rotation_euler = L.look_at_quat(cam.location, (0.0, 0.0, 0.62)).to_euler("XYZ")
    scene.camera = cam
    # PNG RGBA direct (view transform AgX + MHC deja appliques par Blender)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 10
    OUT.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(OUT / "miles_word.png")
    bpy.ops.render.render(write_still=True)
    print(f"WORD_OK in {time.time() - t0:.1f}s -> {scene.render.filepath}")


if __name__ == "__main__":
    main()

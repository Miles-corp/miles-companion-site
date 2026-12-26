#!/usr/bin/env python3
"""MILES — film d'ouverture 3D photoréaliste (Blender Cycles, headless).

Produit le plan pré-rendu de l'ouverture (6,2 s, 372 images à 60 fps) :
acier brossé bleu nuit MILES, lettrage M I L E S qui converge, fait un tour
complet, laisse partir M/I/E/S pendant que le L se couche et devient une barre
lumineuse blanche qui remplit l'écran (raccord avec le flash et la miniature
du site, gérés côté React).

Tout est procédural et déterministe : géométrie importée de miles-text.glb,
matériaux PBR, studio de lumières, caméra, animation image par image, rendu
Cycles OptiX/CUDA (ou CPU).

Usage :
  blender -b -P miles_intro_film.py -- --glb <miles-text.glb> --out preview.png \
      --frame 150 --res 960x540 --samples 12
  blender -b -P miles_intro_film.py -- --glb <...> --outdir build/frames \
      --start 0 --end 371 --res 2560x1440 --samples 40 --resume
"""
from __future__ import annotations

import argparse
import math
import os
import sys
import time

import bpy
import numpy as np
from mathutils import Vector

# --------------------------------------------------------------------------
# Constantes de mise en scène (secondes) — synchronisées avec OPENING_TIMES
# --------------------------------------------------------------------------
FPS = 60
DURATION = 6.2
N_FRAMES = int(round(DURATION * FPS))  # 372 images : 0..371

T_CONVERGE_END = 2.35
T_SPIN_START = 2.75
T_SPIN_END = 4.45
T_EXIT_START = 4.45
T_EXIT_END = 5.20
T_BAR_START = 5.20
T_BAR_FULL = 6.15
T_L_BAR = 4.95   # bascule L -> barre acier propre (masquée par un éclat)

WS = 2.1  # échelle monde du mot (mot ~4,0 unités de large)

# Position de repos « bancale » de chaque lettre (esprit de l'ouverture site)
STYLE = {
    "M": dict(dx=-0.03, dy=0.085, dz=0.02, rx=0.10, ry=-0.22, rz=-0.16, phase=0.2, drift=0.035),
    "I": dict(dx=0.02, dy=-0.08, dz=-0.03, rx=-0.08, ry=0.26, rz=0.15, phase=1.4, drift=0.04),
    "L": dict(dx=0.0, dy=0.03, dz=0.01, rx=0.05, ry=0.12, rz=-0.09, phase=2.5, drift=0.03),
    "E": dict(dx=-0.02, dy=0.07, dz=0.04, rx=-0.10, ry=-0.24, rz=0.13, phase=3.3, drift=0.035),
    "S": dict(dx=0.03, dy=-0.09, dz=0.0, rx=0.12, ry=0.20, rz=-0.17, phase=4.2, drift=0.045),
}

ENTER = {
    "M": dict(dir="left", delay=0.00, duration=1.30, ease="outQuart", rx=0.16, ry=1.12, rz=-0.46, yDrift=0.06, arc=-0.04),
    "I": dict(dir="left", delay=0.22, duration=1.70, ease="inOutCubic", rx=-0.18, ry=0.88, rz=0.36, yDrift=-0.10, arc=-0.28),
    "L": dict(dir="top", delay=0.05, duration=2.05, ease="inOutCubic", rx=-1.05, ry=0.18, rz=0.25, yDrift=0.0, arc=0.0),
    "E": dict(dir="right", delay=0.15, duration=1.45, ease="outCubic", rx=0.14, ry=-1.02, rz=-0.36, yDrift=0.05, arc=0.08),
    "S": dict(dir="right", delay=0.10, duration=1.75, ease="inOutCubic", rx=-0.14, ry=-1.15, rz=0.42, yDrift=-0.06, arc=0.24),
}

EXIT = {
    "M": dict(dir="left", dy=0.42, dz=0.70, rx=-0.50, ry=-1.35, rz=0.90),
    "I": dict(dir="left", dy=-0.38, dz=0.40, rx=0.75, ry=-1.10, rz=-0.70),
    "E": dict(dir="right", dy=0.40, dz=0.55, rx=-0.55, ry=1.25, rz=-0.85),
    "S": dict(dir="right", dy=-0.36, dz=0.75, rx=0.65, ry=1.35, rz=0.75),
}

# Caméra cinématographique : (t, position, cible, focale mm, f/stop)
CAM_KEYS = [
    (0.00, (-1.15, -10.60, 0.42), (0.12, 0.0, 0.05), 44.0, 2.0),
    (2.35, (0.15, -8.95, 0.22), (0.00, 0.0, 0.00), 48.0, 2.6),
    (2.75, (0.10, -8.75, 0.19), (0.00, 0.0, 0.00), 48.0, 2.8),
    (4.45, (-0.28, -8.45, 0.14), (0.00, 0.0, 0.01), 49.0, 2.8),
    (5.20, (0.02, -7.65, 0.08), (0.02, 0.0, 0.00), 50.0, 3.0),
    (6.20, (0.02, -6.25, 0.02), (0.02, 0.0, 0.00), 50.0, 2.6),
]

SENSOR_W = 36.0


# --------------------------------------------------------------------------
# Utilitaires
# --------------------------------------------------------------------------
def clamp01(v: float) -> float:
    return 0.0 if v < 0.0 else 1.0 if v > 1.0 else v


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def ease_out_cubic(x: float) -> float:
    x = clamp01(x)
    return 1.0 - (1.0 - x) ** 3


def ease_out_quart(x: float) -> float:
    x = clamp01(x)
    return 1.0 - (1.0 - x) ** 4


def ease_in_cubic(x: float) -> float:
    x = clamp01(x)
    return x ** 3


def ease_in_out_cubic(x: float) -> float:
    x = clamp01(x)
    return 4 * x * x * x if x < 0.5 else 1.0 - (-2 * x + 2) ** 3 / 2.0


def smootherstep(x: float) -> float:
    x = clamp01(x)
    return x * x * x * (x * (x * 6 - 15) + 10)


def enter_ease(kind: str, x: float) -> float:
    if kind == "outQuart":
        return ease_out_quart(x)
    if kind == "outCubic":
        return ease_out_cubic(x)
    return ease_in_out_cubic(x)


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--glb", required=True)
    p.add_argument("--out", default="")
    p.add_argument("--outdir", default="")
    p.add_argument("--frame", type=int, default=-1)
    p.add_argument("--start", type=int, default=0)
    p.add_argument("--end", type=int, default=N_FRAMES - 1)
    p.add_argument("--frames", default="")
    p.add_argument("--res", default="960x540")
    p.add_argument("--samples", type=int, default=12)
    p.add_argument("--adaptive", type=float, default=0.04)
    p.add_argument("--resume", action="store_true")
    p.add_argument("--cpu", action="store_true")
    p.add_argument("--no-dof", action="store_true")
    p.add_argument("--no-mb", action="store_true")
    p.add_argument("--no-volume", action="store_true")
    p.add_argument("--haze", type=float, default=0.0)
    p.add_argument("--no-bars", action="store_true")
    p.add_argument("--no-ring", action="store_true")
    p.add_argument("--bevel", type=float, default=0.0)
    p.add_argument("--denoise", default="OPTIX")
    p.add_argument("--save-blend", default="")
    p.add_argument("--exposure", type=float, default=0.0)
    p.add_argument("--look", default="AgX - Medium High Contrast")
    return p.parse_args(argv)


def set_input(node, name, value):
    sock = node.inputs.get(name)
    if sock is not None:
        sock.default_value = value
    return sock


def look_at_quat(location, target):
    direction = Vector(target) - Vector(location)
    return direction.to_track_quat("-Z", "Y")


# --------------------------------------------------------------------------
# Matériaux
# --------------------------------------------------------------------------
def make_brushed_steel(name="MILES_steel_brushed", emission=False):
    """Acier brossé bleu-gris : reflets réels, stries horizontales, anisotropic."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (600, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (220, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex = nt.nodes.new("ShaderNodeTexCoord")
    tex.location = (-980, 0)

    # Variation large de teinte (acier plus clair / plus sombre)
    big_map = nt.nodes.new("ShaderNodeMapping")
    big_map.location = (-780, 220)
    big_map.inputs["Scale"].default_value = (1.1, 1.1, 1.1)
    nt.links.new(tex.outputs["Object"], big_map.inputs["Vector"])
    big_noise = nt.nodes.new("ShaderNodeTexNoise")
    big_noise.location = (-560, 220)
    big_noise.inputs["Scale"].default_value = 1.7
    big_noise.inputs["Detail"].default_value = 3.0
    big_noise.inputs["Roughness"].default_value = 0.55
    nt.links.new(big_map.outputs["Vector"], big_noise.inputs["Vector"])
    big_ramp = nt.nodes.new("ShaderNodeValToRGB")
    big_ramp.location = (-340, 220)
    big_ramp.color_ramp.elements[0].position = 0.30
    big_ramp.color_ramp.elements[0].color = (0.18, 0.22, 0.31, 1.0)
    big_ramp.color_ramp.elements[1].position = 0.72
    big_ramp.color_ramp.elements[1].color = (0.36, 0.42, 0.56, 1.0)
    nt.links.new(big_noise.outputs["Fac"], big_ramp.inputs["Fac"])
    nt.links.new(big_ramp.outputs["Color"], bsdf.inputs["Base Color"])

    # Stries de brossage : bruit très étiré à l'horizontale (axe X)
    brush_map = nt.nodes.new("ShaderNodeMapping")
    brush_map.location = (-780, -140)
    brush_map.inputs["Scale"].default_value = (0.32, 1.2, 130.0)
    brush_map.inputs["Rotation"].default_value = (0.0, 0.03, 0.02)
    nt.links.new(tex.outputs["Object"], brush_map.inputs["Vector"])
    brush_noise = nt.nodes.new("ShaderNodeTexNoise")
    brush_noise.location = (-560, -140)
    brush_noise.inputs["Scale"].default_value = 1.0
    brush_noise.inputs["Detail"].default_value = 3.5
    brush_noise.inputs["Roughness"].default_value = 0.68
    nt.links.new(brush_map.outputs["Vector"], brush_noise.inputs["Vector"])

    rough_ramp = nt.nodes.new("ShaderNodeValToRGB")
    rough_ramp.location = (-330, -40)
    rough_ramp.color_ramp.elements[0].position = 0.34
    rough_ramp.color_ramp.elements[0].color = (0.12, 0.12, 0.12, 1.0)
    rough_ramp.color_ramp.elements[1].position = 0.74
    rough_ramp.color_ramp.elements[1].color = (0.225, 0.225, 0.225, 1.0)
    nt.links.new(brush_noise.outputs["Fac"], rough_ramp.inputs["Fac"])
    nt.links.new(rough_ramp.outputs["Color"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (-60, -300)
    bump.inputs["Strength"].default_value = 0.025
    bump.inputs["Distance"].default_value = 0.002
    nt.links.new(brush_noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    set_input(bsdf, "Metallic", 1.0)
    set_input(bsdf, "Anisotropic", 0.68)
    set_input(bsdf, "Anisotropic Rotation", 0.0)
    set_input(bsdf, "Coat Weight", 0.26)
    set_input(bsdf, "Coat Roughness", 0.045)
    set_input(bsdf, "Coat Tint", (0.72, 0.84, 1.0, 1.0))
    if emission:
        set_input(bsdf, "Emission Color", (0.62, 0.80, 1.0, 1.0))
        set_input(bsdf, "Emission Strength", 0.0)
    return mat


def make_floor_material():
    """Sol sombre bleu nuit, miroir diélectrique : reflets nets des lettres."""
    mat = bpy.data.materials.new("MILES_floor_mirror")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (420, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (60, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex = nt.nodes.new("ShaderNodeTexCoord")
    tex.location = (-800, -100)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.location = (-580, -100)
    noise.inputs["Scale"].default_value = 1.3
    noise.inputs["Detail"].default_value = 3.0
    noise.inputs["Roughness"].default_value = 0.55
    nt.links.new(tex.outputs["Object"], noise.inputs["Vector"])
    rough = nt.nodes.new("ShaderNodeValToRGB")
    rough.location = (-350, -60)
    rough.color_ramp.elements[0].position = 0.32
    rough.color_ramp.elements[0].color = (0.15, 0.15, 0.15, 1.0)
    rough.color_ramp.elements[1].position = 0.76
    rough.color_ramp.elements[1].color = (0.25, 0.25, 0.25, 1.0)
    nt.links.new(noise.outputs["Fac"], rough.inputs["Fac"])
    nt.links.new(rough.outputs["Color"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.location = (-230, -320)
    bump.inputs["Strength"].default_value = 0.0255
    bump.inputs["Distance"].default_value = 0.02
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    set_input(bsdf, "Base Color", (0.008, 0.011, 0.026, 1.0))
    set_input(bsdf, "Metallic", 0.0)
    set_input(bsdf, "IOR", 1.62)
    set_input(bsdf, "Specular IOR Level", 0.40)
    set_input(bsdf, "Coat Weight", 0.60)
    set_input(bsdf, "Coat Roughness", 0.07)
    return mat


def make_emission_material(name, color, strength, gradient=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*color, 1.0)
    em.inputs["Strength"].default_value = strength
    if gradient:
        # Tube lumineux : plus intense au centre, évanescent aux extrémités
        tex = nt.nodes.new("ShaderNodeTexCoord")
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        absn = nt.nodes.new("ShaderNodeMath")
        absn.operation = "ABSOLUTE"
        mr = nt.nodes.new("ShaderNodeMapRange")
        mr.inputs["From Min"].default_value = 0.0
        mr.inputs["From Max"].default_value = 0.5
        mr.inputs["To Min"].default_value = 1.15
        mr.inputs["To Max"].default_value = 0.18
        mul = nt.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.inputs[1].default_value = strength
        nt.links.new(tex.outputs["Object"], sep.inputs["Vector"])
        nt.links.new(sep.outputs["Z"], absn.inputs[0])
        nt.links.new(absn.outputs["Value"], mr.inputs["Value"])
        nt.links.new(mr.outputs["Result"], mul.inputs[0])
        nt.links.new(mul.outputs["Value"], em.inputs["Strength"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    try:
        mat.cycles.emission_sampling = "NONE"
    except Exception:
        pass
    return mat


def make_world():
    world = bpy.data.worlds.new("MILES_world_night")
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    tex = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    nt.links.new(tex.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], ramp.inputs["Fac"])
    elems = ramp.color_ramp.elements
    elems[0].position = 0.25
    elems[0].color = (0.0004, 0.0006, 0.0018, 1.0)
    elems[1].position = 0.92
    elems[1].color = (0.0008, 0.0016, 0.005, 1.0)
    mid = elems.new(0.52)
    mid.color = (0.0035, 0.010, 0.032, 1.0)
    mid2 = elems.new(0.64)
    mid2.color = (0.0015, 0.004, 0.013, 1.0)
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 0.12
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
    return world


# --------------------------------------------------------------------------
# Scène
# --------------------------------------------------------------------------
def build_scene(args):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1.0
    scene.frame_start = 0
    scene.frame_end = N_FRAMES - 1

    aspect = int(args.res.split("x")[0]) / int(args.res.split("x")[1])

    # ---- Lettres ----------------------------------------------------------
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(args.glb))
    letters = {}
    min_z = 1e9
    for obj in list(scene.objects):
        if obj.type != "MESH" or obj.name not in STYLE:
            continue
        me = obj.data
        # Échelle monde appliquée aux sommets + à la position
        n = len(me.vertices)
        co = np.empty(n * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3) * WS
        me.vertices.foreach_set("co", co.ravel())
        me.update()
        obj.location = obj.location * WS
        obj.rotation_mode = "XYZ"
        # UV planaires projetées sur XZ (tangente horizontale = brossage)
        xs, zs = co[:, 0], co[:, 2]
        x0, x1 = float(xs.min()), float(xs.max())
        z0, z1 = float(zs.min()), float(zs.max())
        sx, sz = max(1e-6, x1 - x0), max(1e-6, z1 - z0)
        loops_n = len(me.loops)
        vi = np.empty(loops_n, dtype=np.int32)
        me.loops.foreach_get("vertex_index", vi)
        uv = np.empty((loops_n, 2), dtype=np.float32)
        uv[:, 0] = (co[vi, 0] - x0) / sx
        uv[:, 1] = (co[vi, 2] - z0) / sz
        uvl = me.uv_layers.new(name="UVMap")
        try:
            uvl.data.foreach_set("uv", uv.ravel())
        except Exception:
            for i, loop in enumerate(me.loops):
                uvl.data[i].uv = (float(uv[i, 0]), float(uv[i, 1]))
        # Matériau
        for m in list(me.materials):
            pass
        me.materials.clear()
        mat = make_brushed_steel(f"MILES_steel_{obj.name}", emission=obj.name == "L")
        me.materials.append(mat)
        if args.bevel > 0:
            bev = obj.modifiers.new("Bevel", "BEVEL")
            bev.width = args.bevel
            bev.segments = 3
            bev.limit_method = "ANGLE"
            bev.angle_limit = math.radians(40)
        wmin = 1e9
        for corner in co:
            wmin = min(wmin, float(corner[2]) + obj.location.z)
        min_z = min(min_z, wmin)

        letters[obj.name] = dict(
            obj=obj,
            base=obj.location.copy(),
            half_x=(x1 - x0) * 0.5,
            half_z=(z1 - z0) * 0.5,
            size_x=(x1 - x0),
            size_z=(z1 - z0),
            mat=mat,
        )

    missing = [k for k in STYLE if k not in letters]
    if missing:
        raise SystemExit(f"Lettres manquantes dans le GLB : {missing}")

    root = bpy.data.objects.new("MILES_word_root", None)
    scene.collection.objects.link(root)
    root.empty_display_size = 0.2
    for info in letters.values():
        obj = info["obj"]
        world_loc = obj.location.copy()
        obj.parent = root
        obj.matrix_parent_inverse.identity()
        obj.location = world_loc

    floor_z = min_z - 0.06

    # ---- Barre acier propre (le L couché devient cette barre à T_L_BAR) ----
    linfo = letters["L"]
    bar_len = linfo["size_z"]
    bar_thick = linfo["size_x"] * 0.354
    bar_depth = 0.21
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.0))
    bar = bpy.context.object
    bar.name = "MILES_bar"
    bme = bar.data
    for v in bme.vertices:
        v.co.x *= bar_len
        v.co.y *= bar_depth
        v.co.z *= bar_thick
    bme.update()
    for poly in bme.polygons:
        poly.use_smooth = True
    # UV planaires XZ pour le brossage horizontal
    bxs = [v.co.x for v in bme.vertices]
    bzs = [v.co.z for v in bme.vertices]
    bx0, bx1, bz0, bz1 = min(bxs), max(bxs), min(bzs), max(bzs)
    buvl = bme.uv_layers.new(name="UVMap")
    for loop in bme.loops:
        co = bme.vertices[loop.vertex_index].co
        buvl.data[loop.index].uv = ((co.x - bx0) / max(1e-6, bx1 - bx0), (co.z - bz0) / max(1e-6, bz1 - bz0))
    bevel = bar.modifiers.new("Bevel", "BEVEL")
    bevel.width = 0.028
    bevel.segments = 4
    bevel.limit_method = "ANGLE"
    bevel.angle_limit = math.radians(35)
    bar_mat = make_brushed_steel("MILES_bar_steel", emission=True)
    bme.materials.append(bar_mat)
    bar.parent = root
    bar.matrix_parent_inverse.identity()
    bar.location = (0.0, 0.0, 0.0)
    bar.rotation_mode = "XYZ"
    bar.scale = (1.8, 1.8, 1.8)

    # ---- Sol miroir -------------------------------------------------------
    bpy.ops.mesh.primitive_plane_add(size=160.0, location=(0.0, 0.0, floor_z))
    floor = bpy.context.object
    floor.name = "MILES_floor"
    floor.data.materials.append(make_floor_material())

    # ---- Monde ------------------------------------------------------------
    scene.world = make_world()

    # ---- Lumières studio --------------------------------------------------
    def add_area(name, loc, target, color, energy, size_x, size_y):
        data = bpy.data.lights.new(name, "AREA")
        data.shape = "RECTANGLE"
        data.size = size_x
        data.size_y = size_y
        data.color = color
        data.energy = energy
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.location = loc
        obj.rotation_mode = "XYZ"
        obj.rotation_euler = look_at_quat(loc, target).to_euler("XYZ")
        return obj

    target0 = (0.0, 0.0, 0.0)
    lights = {}
    lights["key"] = add_area("Key_strip_left", (-1.5, -6.4, 1.7), target0, (0.86, 0.93, 1.0), 820, 0.85, 4.6)
    lights["key2"] = add_area("Key_strip_right", (2.1, -6.2, 1.3), target0, (0.75, 0.88, 1.0), 430, 0.45, 3.8)
    lights["strip_cyan"] = add_area("Cyan_strip", (3.3, -5.2, 1.1), target0, (0.05, 0.45, 1.0), 520, 0.42, 3.4)
    lights["strip_violet"] = add_area("Violet_strip", (-3.6, -4.6, 1.9), target0, (0.45, 0.25, 1.0), 460, 0.42, 3.2)
    lights["top"] = add_area("Top_blade", (0.3, -2.2, 5.0), target0, (0.80, 0.90, 1.0), 1000, 5.2, 0.42)
    lights["blue"] = add_area("Blue_panel_left", (-6.0, 2.0, 1.4), target0, (0.015, 0.15, 1.0), 1500, 1.6, 4.2)
    lights["violet"] = add_area("Violet_panel_right", (6.0, 2.0, 1.5), target0, (0.22, 0.09, 1.0), 1400, 1.6, 4.2)
    lights["cyan_rim"] = add_area("Cyan_rim_back", (0.0, 5.0, 2.8), target0, (0.03, 0.50, 1.0), 1600, 4.6, 1.0)
    lights["fill"] = add_area("Front_low_fill", (0.0, -7.2, -0.4), target0, (0.12, 0.24, 1.0), 25, 5.0, 1.5)
    lights["sheen"] = add_area("Sheen_sweep", (-5.5, -3.1, 0.85), (0.0, 0.0, 0.1), (0.82, 0.92, 1.0), 0, 0.45, 2.6)
    # sheen fixe son orientation vers le mot
    lights["sheen"].rotation_euler = look_at_quat((-5.5, -3.1, 0.85), target0).to_euler("XYZ")
    flash_data = bpy.data.lights.new("Transform_flash", "POINT")
    flash_data.color = (0.55, 0.78, 1.0)
    flash_data.energy = 0.0
    flash_data.shadow_soft_size = 0.5
    flash_obj = bpy.data.objects.new("Transform_flash", flash_data)
    scene.collection.objects.link(flash_obj)
    flash_obj.location = (0.0, -1.5, 0.0)
    lights["flash"] = flash_obj

    # ---- Anneau lumineux (orbit) derrière le mot ---------------------------
    ring = None
    ring_em = None
    if not args.no_ring:
        bpy.ops.mesh.primitive_torus_add(
            major_radius=2.52,
            minor_radius=0.011,
            major_segments=256,
            minor_segments=10,
            location=(0.0, 2.1, 0.02),
            rotation=(math.pi / 2.0, 0.0, 0.0),
        )
        ring = bpy.context.object
        ring.name = "Orbit_ring"
        ring_mat = make_emission_material("Orbit_glow", (0.10, 0.42, 1.0), 0.0)
        ring.data.materials.append(ring_mat)
        ring_em = ring_mat.node_tree.nodes["Emission"].inputs["Strength"]

    # ---- Barres lumineuses lointaines (bokeh bleu/cyan/violet) --------------
    if not args.no_bars:
        bar_rng = np.random.default_rng(20261225)
        palette = [
            (0.06, 0.30, 1.0),    # bleu électrique
            (0.04, 0.55, 1.0),    # cyan
            (0.28, 0.14, 1.0),    # violet
            (0.55, 0.72, 1.0),    # blanc glacé
        ]
        bars = [
            # (x, y, z_center, height, width, palette_idx, strength)
            (-5.3, 15.2, 1.65, 4.6, 0.14, 0, 2.4),
            (-3.9, 16.6, 1.20, 3.5, 0.08, 2, 2.0),
            (-2.6, 15.0, 2.05, 4.0, 0.09, 1, 1.7),
            (2.8, 15.8, 1.25, 3.5, 0.08, 2, 2.0),
            (4.2, 14.8, 1.85, 4.2, 0.10, 1, 1.9),
            (5.6, 16.2, 1.45, 4.3, 0.14, 0, 2.4),
        ]
        for i, (bx, by, bz, bh, bw, pi, power) in enumerate(bars):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(bx, by, bz))
            nbar = bpy.context.object
            nbar.name = f"Neon_bar_{i:02d}"
            nbar.scale = (bw, bw, bh)
            mat = make_emission_material(f"Neon_{i:02d}", palette[pi], power, gradient=True)
            nbar.data.materials.append(mat)

    # ---- Haze volumétrique -------------------------------------------------
    if not args.no_volume and args.haze > 0:
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 3.8, 2.0))
        haze = bpy.context.object
        haze.name = "Haze_volume"
        haze.scale = (18.0, 16.0, 5.2)
        hmat = bpy.data.materials.new("Haze_mat")
        hmat.use_nodes = True
        hnt = hmat.node_tree
        hnt.nodes.clear()
        hout = hnt.nodes.new("ShaderNodeOutputMaterial")
        pvol = hnt.nodes.new("ShaderNodeVolumePrincipled")
        pvol.inputs["Color"].default_value = (0.42, 0.58, 1.0, 1.0)
        pvol.inputs["Density"].default_value = args.haze
        pvol.inputs["Anisotropy"].default_value = 0.45
        hnt.links.new(pvol.outputs["Volume"], hout.inputs["Volume"])
        haze.data.materials.append(hmat)

    # ---- Caméra ------------------------------------------------------------
    cam_data = bpy.data.cameras.new("MILES_cam")
    cam_data.sensor_width = SENSOR_W
    cam_data.sensor_fit = "HORIZONTAL"
    cam_data.dof.use_dof = not args.no_dof
    cam_data.clip_start = 0.05
    cam_data.clip_end = 300.0
    cam = bpy.data.objects.new("MILES_camera", cam_data)
    scene.collection.objects.link(cam)
    cam.rotation_mode = "XYZ"
    scene.camera = cam

    return dict(
        scene=scene, letters=letters, root=root, floor=floor, floor_z=floor_z,
        bar=bar, bar_mat=bar_mat, lights=lights, ring=ring, ring_em=ring_em, cam=cam, cam_data=cam_data,
        aspect=aspect, args=args,
    )


# --------------------------------------------------------------------------
# Animation procédurale (évaluée pour chaque image)
# --------------------------------------------------------------------------
def cam_state(t: float):
    keys = CAM_KEYS
    if t <= keys[0][0]:
        k0 = keys[0]
        pos, tgt, lens, fst = k0[1], k0[2], k0[3], k0[4]
    elif t >= keys[-1][0]:
        k1 = keys[-1]
        pos, tgt, lens, fst = k1[1], k1[2], k1[3], k1[4]
    else:
        pos = tgt = None
        lens = fst = 0.0
        for i in range(len(keys) - 1):
            a, b = keys[i], keys[i + 1]
            if a[0] <= t <= b[0]:
                u = smootherstep((t - a[0]) / (b[0] - a[0]))
                pos = tuple(lerp(a[1][j], b[1][j], u) for j in range(3))
                tgt = tuple(lerp(a[2][j], b[2][j], u) for j in range(3))
                lens = lerp(a[3], b[3], u)
                fst = lerp(a[4], b[4], u)
                break
    # micro-flottement organique de caméra (très faible, aucune secousse)
    pos = (
        pos[0] + 0.010 * math.sin(2 * math.pi * 0.11 * t),
        pos[1] + 0.006 * math.sin(2 * math.pi * 0.09 * t + 0.8),
        pos[2] + 0.008 * math.sin(2 * math.pi * 0.13 * t + 0.4),
    )
    return pos, tgt, lens, fst


def view_dims(t: float):
    pos, tgt, lens, fst = cam_state(t)
    aspect = 16.0 / 9.0
    # distance plan du mot (y = 0) le long de l'axe
    d = abs(pos[1])
    vfov = 2.0 * math.atan((SENSOR_W / aspect) * 0.5 / lens)
    half_h = math.tan(vfov * 0.5) * d
    half_w = half_h * aspect
    return half_w, half_h


def rest_pose(name: str, t: float):
    st = STYLE[name]
    base = LETTERS[name]["base"]
    w1 = math.sin(t * 1.35 + st["phase"])
    w2 = math.cos(t * 1.05 + st["phase"] * 1.6)
    d = st["drift"] * WS
    return {
        "x": base.x + st["dx"] * WS,
        "y": base.y - st["dz"] * WS - d * 0.5 * w2,
        "z": base.z + st["dy"] * WS + d * w1,
        "pitch": st["rx"] + st["drift"] * 0.6 * w2,
        "roll": -st["rz"] + st["drift"] * 0.8 * w2,
        "yaw": st["ry"] + st["drift"] * 1.1 * w1,
        "scale": 1.0,
    }


def letter_state(name: str, t: float):
    info = LETTERS[name]
    rest = rest_pose(name, t)

    # ---- 1) Entrée depuis les bords --------------------------------------
    spec = ENTER[name]
    p = clamp01((t - spec["delay"]) / spec["duration"])
    if p < 1.0:
        e = enter_ease(spec["ease"], p)
        re = enter_ease(spec["ease"], p)
        half_w_t, half_h_t = view_dims(t)
        if spec["dir"] == "left":
            start_x = -(half_w_t + info["half_x"] + 0.9)
            start_z = rest["z"] + spec["yDrift"] * WS
        elif spec["dir"] == "right":
            start_x = half_w_t + info["half_x"] + 0.9
            start_z = rest["z"] + spec["yDrift"] * WS
        else:
            start_x = rest["x"] + 0.06 * WS
            start_z = half_h_t + info["half_z"] + 0.85
        start_y = rest["y"] - (0.95 if spec["dir"] != "top" else 0.75)
        arc = math.sin(p * math.pi) * spec["arc"] * WS
        s_rx, s_ry, s_rz = spec["rx"], spec["ry"], spec["rz"]
        return {
            "x": lerp(start_x, rest["x"], e),
            "y": lerp(start_y, rest["y"], e),
            "z": lerp(start_z, rest["z"], e) + arc,
            "pitch": lerp(s_rx, rest["pitch"], re),
            "roll": lerp(-s_rz, rest["roll"], re),
            "yaw": lerp(s_ry, rest["yaw"], re),
            "scale": lerp(1.16, 1.0, e),
        }

    # ---- 2) Sortie des lettres (sauf L) ----------------------------------
    if name != "L" and t >= T_EXIT_START:
        ex = EXIT[name]
        p_exit = clamp01((t - T_EXIT_START) / (T_EXIT_END - T_EXIT_START))
        e_move = ease_in_out_cubic(p_exit)
        e_out = p_exit ** 2.5
        half_w_t, _ = view_dims(T_EXIT_END)
        target_x = (-(half_w_t + info["half_x"] + 1.0) if ex["dir"] == "left"
                    else (half_w_t + info["half_x"] + 1.0))
        target_z = rest["z"] + ex["dy"] * WS
        target_y = rest["y"] - ex["dz"] * WS
        return {
            "x": lerp(rest["x"], target_x, e_out),
            "y": lerp(rest["y"], target_y, e_out),
            "z": lerp(rest["z"], target_z, e_out),
            "pitch": rest["pitch"] + ex["rx"] * e_out,
            "roll": rest["roll"] - ex["rz"] * e_out,
            "yaw": rest["yaw"] + ex["ry"] * e_out,
            "scale": 1.0,
        }

    # ---- 3) L se couche (jusqu'à T_L_BAR, puis la barre acier prend le relais)
    if name == "L" and t >= T_EXIT_START:
        p_l = clamp01((t - T_EXIT_START) / (T_L_BAR - T_EXIT_START))
        e_move = ease_in_out_cubic(p_l)
        roll = lerp(rest["roll"], math.pi / 2.0, e_move)
        pitch = lerp(rest["pitch"], 0.0, e_move)
        yaw = lerp(rest["yaw"], 0.0, e_move)
        s = lerp(1.0, 1.8, ease_out_cubic(p_l))
        x_s = -info["half_x"] * 0.436  # centre local de la tige du L
        tx = -x_s * math.cos(roll) * s
        ty = 0.0
        tz = x_s * math.sin(roll) * s
        return {
            "x": lerp(rest["x"], tx, e_move),
            "y": lerp(rest["y"], ty, e_move),
            "z": lerp(rest["z"], tz, e_move),
            "pitch": pitch,
            "roll": roll,
            "yaw": yaw,
            "scale": s,
            "hide": t >= T_L_BAR - 1e-6,
        }

    return rest


def l_glow(t: float) -> float:
    if t < T_BAR_START:
        return 0.0
    p_bar = clamp01((t - T_BAR_START) / (T_BAR_FULL - T_BAR_START))
    return 18.0 * (p_bar ** 3.2)


def l_emission_color(t: float):
    p_bar = clamp01((t - T_BAR_START) / (T_BAR_FULL - T_BAR_START))
    u = p_bar ** 1.6
    return (lerp(0.06, 0.78, u), lerp(0.26, 0.90, u), 1.0, 1.0)


def ring_state(t: float):
    if t < 2.60 or t >= 4.62:
        return 0.0, 1.0
    if t < 2.86:
        u = ease_out_cubic((t - 2.60) / 0.26)
        strength = 20.0 * u
    elif t < 4.10:
        u = (t - 2.86) / (4.10 - 2.86)
        strength = lerp(20.0, 6.0, u)
    else:
        u = ease_in_cubic((t - 4.10) / 0.52)
        strength = 6.0 * (1.0 - u)
    scale = 1.0 + 0.14 * ease_in_out_cubic(clamp01((t - 2.60) / 2.02))
    return strength, scale


def sheen_state(t: float):
    if t < 2.02 or t > 2.82:
        return -5.8, 0.0
    p = clamp01((t - 2.02) / 0.80)
    x = lerp(-5.8, 5.8, ease_in_out_cubic(p))
    energy = 1150.0 * (math.sin(p * math.pi) ** 0.75)
    return x, energy


def bar_state(t: float):
    """Barre acier propre qui prolonge le L couché : balayage de la largeur
    (4,95→5,2 s) puis croissance jusqu'à couvrir l'écran (5,2→6,15 s)."""
    if t < T_L_BAR:
        return 1.8, 0.0, False
    p_span = clamp01((t - T_L_BAR) / (T_BAR_START - T_L_BAR))
    s = lerp(1.8, SPAN_SCALE, ease_out_cubic(p_span))
    p_bar = clamp01((t - T_BAR_START) / (T_BAR_FULL - T_BAR_START))
    if t >= T_BAR_START:
        e_bar = p_bar ** 1.30
        s = lerp(SPAN_SCALE, COVER_SCALE * 1.08, e_bar)
    return s, p_bar, True


def bar_glow(t: float) -> float:
    if t < T_BAR_START:
        return 0.0
    p_bar = clamp01((t - T_BAR_START) / (T_BAR_FULL - T_BAR_START))
    return 18.0 * (p_bar ** 3.2)


def bar_emission_color(t: float):
    p_bar = clamp01((t - T_BAR_START) / (T_BAR_FULL - T_BAR_START))
    u = p_bar ** 1.6
    return (lerp(0.06, 0.78, u), lerp(0.26, 0.90, u), 1.0, 1.0)


def transform_flash(t: float) -> float:
    """Bref éclat bleu-blanc au moment où le L devient la barre (masque la bascule)."""
    if t < 4.84 or t > 5.12:
        return 0.0
    if t < 4.95:
        return ease_out_cubic((t - 4.84) / 0.11)
    return 1.0 - ease_in_out_cubic((t - 4.95) / 0.17)


def compute_cover_scale(letters, aspect):
    """Échelle du L pour couvrir tout l'écran à T_BAR_FULL + échelle de
    largeur (tige bord à bord, serifs hors champ) à T_BAR_START."""
    linfo = letters["L"]
    l_height = linfo["size_z"]            # grande longueur de la tige
    l_thick = linfo["size_x"] * 0.354     # épaisseur de la tige
    pos, tgt, lens, fst = cam_state(T_BAR_FULL)
    d = abs(pos[1] - 0.0)
    vfov = 2.0 * math.atan((SENSOR_W / aspect) * 0.5 / lens)
    half_h = math.tan(vfov * 0.5) * d
    half_w = half_h * aspect
    cover_x = (2.0 * half_w * 1.08) / max(1e-6, l_height)
    cover_y = (2.0 * half_h * 1.10) / max(1e-6, l_thick)
    cover = max(cover_x, cover_y) * 1.06
    pos2, _, lens2, _ = cam_state(T_BAR_START)
    d2 = abs(pos2[1] - 0.0)
    vfov2 = 2.0 * math.atan((SENSOR_W / aspect) * 0.5 / lens2)
    half_w2 = math.tan(vfov2 * 0.5) * d2 * aspect
    span = (2.0 * half_w2 * 1.10) / max(1e-6, l_height)
    return cover, span


def bake_animation(ctx):
    scene = ctx["scene"]
    letters = ctx["letters"]
    root = ctx["root"]
    cam = ctx["cam"]
    cam_data = ctx["cam_data"]
    lights = ctx["lights"]
    ring = ctx["ring"]
    ring_em = ctx["ring_em"]
    bar = ctx["bar"]
    bar_bsdf = next(n for n in ctx["bar_mat"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bar_em_sock = bar_bsdf.inputs["Emission Strength"]
    bar_col_sock = bar_bsdf.inputs["Emission Color"]
    floor = ctx["floor"]
    flash_obj = lights["flash"]

    for f in range(N_FRAMES):
        t = f / FPS
        # Racine : tour complet sur l'axe horizontal (roue 3D)
        rx = 0.0
        ry = 0.0
        rz = 0.0
        root_pos = (0.0, 0.0, 0.0)
        if T_SPIN_START <= t < T_SPIN_END:
            p = clamp01((t - T_SPIN_START) / (T_SPIN_END - T_SPIN_START))
            e = ease_in_out_cubic(p)
            arc = math.sin(e * math.pi)
            rx = -math.pi * 2.0 * e
            rz = -0.15 * arc          # lacet léger (ex-y Three)
            root_pos = (0.0, 0.0, 0.03 * WS * arc)
        root.location = root_pos
        root.rotation_euler = (rx, ry, rz)
        root.keyframe_insert("location", frame=f)
        root.keyframe_insert("rotation_euler", frame=f)

        # Lettres
        for name, info in letters.items():
            st = letter_state(name, t)
            obj = info["obj"]
            obj.location = (st["x"], st["y"], st["z"])
            obj.rotation_euler = (st["pitch"], st["roll"], st["yaw"])
            obj.scale = (st["scale"], st["scale"], st["scale"])
            obj.keyframe_insert("location", frame=f)
            obj.keyframe_insert("rotation_euler", frame=f)
            obj.keyframe_insert("scale", frame=f)
            if name == "L":
                obj.hide_render = bool(st.get("hide", False))
                obj.keyframe_insert("hide_render", frame=f)

        # Caméra
        pos, tgt, lens, fst = cam_state(t)
        cam.location = pos
        cam.rotation_euler = look_at_quat(pos, tgt).to_euler("XYZ")
        cam_data.lens = lens
        cam_data.dof.focus_distance = (Vector(tgt) - Vector(pos)).length
        cam_data.dof.aperture_fstop = fst
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)
        cam_data.keyframe_insert("lens", frame=f)
        cam_data.dof.keyframe_insert("focus_distance", frame=f)
        cam_data.dof.keyframe_insert("aperture_fstop", frame=f)

        # Barre acier : échelle, visibilité, émission bleu → blanc
        s_bar, p_bar, bar_on = bar_state(t)
        bar.hide_render = not bar_on
        bar.keyframe_insert("hide_render", frame=f)
        bar.scale = (s_bar, s_bar, s_bar)
        bar.keyframe_insert("scale", frame=f)
        bar_em_sock.default_value = bar_glow(t)
        bar_em_sock.keyframe_insert("default_value", frame=f)
        bar_col_sock.default_value = bar_emission_color(t)
        bar_col_sock.keyframe_insert("default_value", frame=f)

        # Sol : présent jusqu'à la bascule L -> barre, puis vide sombre
        floor.hide_render = t >= T_L_BAR - 1e-6
        floor.keyframe_insert("hide_render", frame=f)

        # Éclat de bascule (masque le passage L -> barre propre)
        fl = transform_flash(t)
        flash_obj.data.energy = 0.0 * fl
        flash_obj.data.keyframe_insert("energy", frame=f)

        # Anneau
        if ring is not None:
            strength, scale = ring_state(t)
            ring_em.default_value = strength
            ring_em.keyframe_insert("default_value", frame=f)
            ring.scale = (scale, scale, scale)
            ring.keyframe_insert("scale", frame=f)

        # Balayage sheen
        sh = lights["sheen"]
        sx, s_energy = sheen_state(t)
        sh.location = (sx, -3.1, 0.85)
        sh.data.energy = s_energy
        sh.keyframe_insert("location", frame=f)
        sh.data.keyframe_insert("energy", frame=f)


# --------------------------------------------------------------------------
# Rendu
# --------------------------------------------------------------------------
def configure_render(ctx, args):
    scene = ctx["scene"]
    w, h = (int(v) for v in args.res.lower().split("x"))
    scene.render.engine = "CYCLES"
    scene.render.resolution_x = w
    scene.render.resolution_y = h
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.use_motion_blur = not args.no_mb
    scene.render.motion_blur_shutter = 0.5
    scene.render.use_persistent_data = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 20
    scene.render.threads_mode = "AUTO"

    cy = scene.cycles
    cy.samples = max(1, args.samples)
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = args.adaptive
    cy.adaptive_min_samples = max(1, min(16, args.samples // 3))
    cy.use_denoising = True
    try:
        cy.denoiser = args.denoise
    except Exception:
        cy.denoiser = "OPENIMAGEDENOISE"
    try:
        cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        cy.denoising_prefilter = "ACCURATE"
    except Exception:
        pass
    cy.max_bounces = 8
    cy.diffuse_bounces = 3
    cy.glossy_bounces = 5
    cy.transmission_bounces = 2
    cy.volume_bounces = 1
    cy.transparent_max_bounces = 8
    cy.caustics_reflective = False
    cy.caustics_refractive = False
    cy.sample_clamp_indirect = 6.0
    cy.blur_glossy = 1.0
    cy.use_fast_gi = False
    try:
        cy.use_light_tree = True
    except Exception:
        pass

    if args.cpu:
        cy.device = "CPU"
    else:
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            prefs.compute_device_type = "OPTIX"
            prefs.get_devices()
            found = False
            for d in prefs.devices:
                if d.type == "OPTIX":
                    d.use = True
                    found = True
                else:
                    d.use = False
            if found:
                cy.device = "GPU"
            else:
                prefs.compute_device_type = "CUDA"
                prefs.get_devices()
                for d in prefs.devices:
                    if d.type == "CUDA":
                        d.use = True
                        found = True
                    else:
                        d.use = False
                cy.device = "GPU" if found else "CPU"
        except Exception as exc:
            print("GPU_SETUP_FAILED", exc)
            cy.device = "CPU"
    print("RENDER_DEVICE", cy.device, "samples", cy.samples, "res", w, h, "adaptive", args.adaptive)

    scene.display_settings.display_device = "sRGB"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = args.look
    except Exception:
        pass
    scene.view_settings.exposure = args.exposure


def main():
    args = parse_args()
    t0 = time.time()
    ctx = build_scene(args)

    # Calcul de l'échelle de couverture du L (dépend de la caméra/format)
    global LETTERS, COVER_SCALE, SPAN_SCALE
    LETTERS = ctx["letters"]
    COVER_SCALE, SPAN_SCALE = compute_cover_scale(LETTERS, ctx["aspect"])
    print(f"SETUP {time.time() - t0:.1f}s cover_scale={COVER_SCALE:.2f} span_scale={SPAN_SCALE:.2f} floor_z={ctx['floor_z']:.3f}")

    bake_animation(ctx)
    configure_render(ctx, args)

    if args.save_blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.save_blend))
        print("BLEND_SAVED", args.save_blend)

    scene = ctx["scene"]
    if args.frame >= 0:
        frames = [args.frame]
    elif args.frames:
        frames = [int(v) for v in args.frames.split(",") if v.strip() != ""]
    else:
        frames = list(range(args.start, args.end + 1))
    if args.frame >= 0:
        if not args.out:
            raise SystemExit("--out requis avec --frame")
        scene.frame_set(args.frame)
        scene.render.filepath = os.path.abspath(args.out)
        ts = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"RENDERED frame={args.frame} in {time.time() - ts:.1f}s -> {args.out}")
        return

    if not args.outdir:
        raise SystemExit("--outdir requis pour un rendu de plage")
    os.makedirs(args.outdir, exist_ok=True)
    for f in frames:
        out = os.path.abspath(os.path.join(args.outdir, f"frame_{f:04d}.png"))
        if args.resume and os.path.exists(out) and os.path.getsize(out) > 1000:
            continue
        scene.frame_set(f)
        scene.render.filepath = out
        ts = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"FRAME {f} done in {time.time() - ts:.1f}s -> {out}", flush=True)


if __name__ == "__main__":
    main()


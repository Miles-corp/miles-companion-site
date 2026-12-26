#!/usr/bin/env python3
"""MILES — film d'ouverture v2 : studio HDRI + acier brossé + post linéaire.

Rendu EXR linéaire 16 bits (beauty) → post_lin.py (glare PSF, LUT AgX, grain).
Récit : convergence 0–2.35 s, tour complet 2.35–4.30 s (easing fluide), sortie
M/I/E/S 4.30–5.05 s, le L se couche (4.30–4.98 s), sa tige s'embrase (4.98 s), une
barre de lumière en jaillit, s'étend sur toute la largeur (5.42 s) puis
remplit l'écran en blanc bleuté (5.90 s → 6.2 s).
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
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
ASSETS = os.path.join(HERE, "assets")
TEX = ASSETS
HDRI = os.path.join(ASSETS, "miles_studio_2k.hdr")
GLB = os.path.join(REPO, "public", "assets", "models", "miles-text.glb")

FPS = 60
DURATION = 6.2
N_FRAMES = 372

T_CONVERGE_END = 2.35
T_SPIN_START = 2.35
T_SPIN_END = 4.30
T_EXIT_START = 4.30
T_EXIT_END = 5.05
T_L_LIE = 4.98       # le L est couché, la barre s'embrase
T_LEN_FULL = 5.42    # barre pleine largeur
T_THK_FULL = 5.90    # barre pleine hauteur
T_FLOOR_HIDE = 5.46  # le sol/cyc s'effacent derrière la barre

WS = 2.1

# Pose « bancale » adoucie : MILES reste parfaitement lisible
STYLE = {
    "M": dict(dx=-0.015, dy=0.038, dz=0.015, rx=0.05, ry=-0.12, rz=-0.08, phase=0.2, drift=0.018),
    "I": dict(dx=0.010, dy=-0.026, dz=-0.020, rx=-0.04, ry=0.10, rz=0.07, phase=1.4, drift=0.020),
    "L": dict(dx=0.000, dy=0.010, dz=0.010, rx=0.02, ry=0.05, rz=-0.04, phase=2.5, drift=0.015),
    "E": dict(dx=-0.010, dy=0.030, dz=0.025, rx=-0.04, ry=-0.10, rz=0.06, phase=3.3, drift=0.018),
    "S": dict(dx=0.015, dy=-0.026, dz=0.000, rx=0.05, ry=0.08, rz=-0.08, phase=4.2, drift=0.020),
}
ENTER = {
    "M": dict(dir="left", delay=0.00, duration=1.12, ease="outQuart", rx=0.16, ry=1.12, rz=-0.46, yDrift=0.06, arc=-0.04),
    "I": dict(dir="left", delay=0.16, duration=1.42, ease="inOutSine", rx=-0.18, ry=0.88, rz=0.36, yDrift=-0.10, arc=-0.28),
    "L": dict(dir="top", delay=0.04, duration=1.72, ease="inOutSine", rx=-1.05, ry=0.18, rz=0.25, yDrift=0.0, arc=0.0),
    "E": dict(dir="right", delay=0.10, duration=1.22, ease="outCubic", rx=0.14, ry=-1.02, rz=-0.36, yDrift=0.05, arc=0.08),
    "S": dict(dir="right", delay=0.08, duration=1.48, ease="inOutSine", rx=-0.14, ry=-1.15, rz=0.42, yDrift=-0.06, arc=0.24),
}
EXIT = {
    "M": dict(dir="left", dy=0.42, dz=0.70, rx=-0.50, ry=-1.35, rz=0.90),
    "I": dict(dir="left", dy=-0.38, dz=0.40, rx=0.75, ry=-1.10, rz=-0.70),
    "E": dict(dir="right", dy=0.40, dz=0.55, rx=-0.55, ry=1.25, rz=-0.85),
    "S": dict(dir="right", dy=-0.36, dz=0.75, rx=0.65, ry=1.35, rz=0.75),
}
# (t, position, cible, focale, f/stop)
CAM_KEYS = [
    (0.00, (-0.95, -10.30, 0.35), (0.08, 0.0, 0.04), 45.0, 2.2),
    (2.35, (0.10, -9.30, 0.20), (0.00, 0.0, 0.00), 48.5, 2.8),
    (4.30, (-0.22, -8.32, 0.14), (0.00, 0.0, 0.01), 49.0, 2.8),
    (4.98, (0.02, -7.55, 0.08), (0.02, 0.0, 0.00), 50.0, 2.7),
    (5.42, (0.02, -7.00, 0.03), (0.02, 0.0, 0.00), 50.0, 2.6),
    (6.20, (0.02, -6.10, 0.00), (0.02, 0.0, 0.00), 50.0, 2.4),
]
SENSOR_W = 36.0
ASPECT = 16.0 / 9.0
FLOOR_Z = -0.70


# --------------------------------------------------------------------------
def clamp01(v):
    return 0.0 if v < 0.0 else 1.0 if v > 1.0 else v


def lerp(a, b, t):
    return a + (b - a) * t


def ease_out_cubic(x):
    x = clamp01(x)
    return 1.0 - (1.0 - x) ** 3


def ease_out_quart(x):
    x = clamp01(x)
    return 1.0 - (1.0 - x) ** 4


def ease_in_cubic(x):
    x = clamp01(x)
    return x ** 3


def ease_in_out_cubic(x):
    x = clamp01(x)
    return 4 * x * x * x if x < 0.5 else 1.0 - (-2 * x + 2) ** 3 / 2.0


def smootherstep(x):
    x = clamp01(x)
    return x * x * x * (x * (x * 6 - 15) + 10)


def ease_in_out_sine(x):
    x = clamp01(x)
    return 0.5 - 0.5 * math.cos(math.pi * x)


def ease_in_out_sine_fluid(x):
    """90 % sinus + 10 % linéaire : démarrage/arrêt doux mais sans long palier."""
    x = clamp01(x)
    return 0.10 * x + 0.90 * ease_in_out_sine(x)


def enter_ease(kind, x):
    if kind == "outQuart":
        return ease_out_quart(x)
    if kind == "outCubic":
        return ease_out_cubic(x)
    if kind == "inOutSine":
        return ease_in_out_sine_fluid(x)
    return ease_in_out_cubic(x)


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--out", default="")
    p.add_argument("--outdir", default="")
    p.add_argument("--frame", type=int, default=-1)
    p.add_argument("--frames", default="")
    p.add_argument("--start", type=int, default=0)
    p.add_argument("--end", type=int, default=N_FRAMES - 1)
    p.add_argument("--res", default="1280x720")
    p.add_argument("--samples", type=int, default=64)
    p.add_argument("--adaptive", type=float, default=0.0)
    p.add_argument("--resume", action="store_true")
    p.add_argument("--cpu", action="store_true")
    p.add_argument("--no-dof", action="store_true")
    p.add_argument("--no-mb", action="store_true")
    p.add_argument("--exr", action="store_true", default=True)
    p.add_argument("--png", action="store_true")
    p.add_argument("--save-blend", default="")
    p.add_argument("--tag", default="v2")
    p.add_argument("--rough-mode", default="tex", choices=["tex", "flat"])
    p.add_argument("--denoiser", default="OPENIMAGEDENOISE")
    p.add_argument("--bump-strength", type=float, default=0.02)
    p.add_argument("--front-fill", type=float, default=95.0)
    return p.parse_args(argv)


def set_in(node, name, value):
    s = node.inputs.get(name)
    if s is not None:
        s.default_value = value
    return s


def look_at_quat(loc, target):
    return (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y")


# --------------------------------------------------------------------------
def make_steel(name="steel", emission=False, rough_mode="tex", bump_strength=0.02):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    set_in(bsdf, "Base Color", (0.62, 0.63, 0.65, 1.0))
    set_in(bsdf, "Metallic", 1.0)
    set_in(bsdf, "Roughness", 0.06)
    set_in(bsdf, "Anisotropic", 0.65)
    set_in(bsdf, "Anisotropic Rotation", 0.0)
    tangent = nt.nodes.new("ShaderNodeTangent")
    tangent.direction_type = "UV_MAP"
    tangent.uv_map = "UVMap"
    nt.links.new(tangent.outputs["Tangent"], bsdf.inputs["Tangent"])

    uv = nt.nodes.new("ShaderNodeUVMap")
    uv.uv_map = "UVMap"
    rimg = bpy.data.images.load(os.path.join(TEX, "brush_rough.png"))
    rimg.colorspace_settings.name = "Non-Color"
    if rough_mode == "tex":
        rtex = nt.nodes.new("ShaderNodeTexImage")
        rtex.image = rimg
        rtex.interpolation = "Cubic"
        nt.links.new(uv.outputs["UV"], rtex.inputs["Vector"])
        rmap = nt.nodes.new("ShaderNodeMapRange")
        rmap.inputs["From Min"].default_value = 0.0
        rmap.inputs["From Max"].default_value = 1.0
        rmap.inputs["To Min"].default_value = 0.016
        rmap.inputs["To Max"].default_value = 0.135
        nt.links.new(rtex.outputs["Color"], rmap.inputs["Value"])
        nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    else:
        set_in(bsdf, "Roughness", 0.05)

    himg = bpy.data.images.load(os.path.join(TEX, "brush_height.png"))
    himg.colorspace_settings.name = "Non-Color"
    htex = nt.nodes.new("ShaderNodeTexImage")
    htex.image = himg
    htex.interpolation = "Cubic"
    nt.links.new(uv.outputs["UV"], htex.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.0001
    nt.links.new(htex.outputs["Color"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    if emission:
        set_in(bsdf, "Emission Color", (0.15, 0.45, 1.0, 1.0))
        set_in(bsdf, "Emission Strength", 0.0)
    return mat


def make_floor():
    mat = bpy.data.materials.new("floor")
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    set_in(bsdf, "Base Color", (0.006, 0.008, 0.016, 1.0))
    set_in(bsdf, "Roughness", 0.135)
    set_in(bsdf, "IOR", 1.5)
    set_in(bsdf, "Specular IOR Level", 0.5)
    return mat


def make_cyc():
    mat = bpy.data.materials.new("cyc")
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    set_in(bsdf, "Base Color", (0.0045, 0.0075, 0.022, 1.0))
    set_in(bsdf, "Roughness", 0.78)
    set_in(bsdf, "Specular IOR Level", 0.22)
    return mat


def make_world():
    w = bpy.data.worlds.new("world")
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    mix = nt.nodes.new("ShaderNodeMixShader")
    hdri_bg = nt.nodes.new("ShaderNodeBackground")
    cam_bg = nt.nodes.new("ShaderNodeBackground")
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(HDRI)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(tc.outputs["Generated"], env.inputs["Vector"])
    nt.links.new(env.outputs["Color"], hdri_bg.inputs["Color"])
    hdri_bg.inputs["Strength"].default_value = 1.0
    # fond caméra : bleu nuit, halo horizon
    ctc = nt.nodes.new("ShaderNodeTexCoord")
    csep = nt.nodes.new("ShaderNodeSeparateXYZ")
    cramp = nt.nodes.new("ShaderNodeValToRGB")
    nt.links.new(ctc.outputs["Generated"], csep.inputs["Vector"])
    nt.links.new(csep.outputs["Z"], cramp.inputs["Fac"])
    el = cramp.color_ramp.elements
    el[0].position = 0.38
    el[0].color = (0.0010, 0.0018, 0.006, 1.0)
    el[1].position = 0.92
    el[1].color = (0.0006, 0.0012, 0.004, 1.0)
    m1 = el.new(0.50)
    m1.color = (0.010, 0.028, 0.085, 1.0)
    m2 = el.new(0.58)
    m2.color = (0.003, 0.008, 0.028, 1.0)
    nt.links.new(cramp.outputs["Color"], cam_bg.inputs["Color"])
    cam_bg.inputs["Strength"].default_value = 1.0
    lp = nt.nodes.new("ShaderNodeLightPath")
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
    nt.links.new(hdri_bg.outputs["Background"], mix.inputs[1])
    nt.links.new(cam_bg.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    return w


# --------------------------------------------------------------------------
def build_scene(args):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.edit.keyframe_new_interpolation_type = "LINEAR"
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.render.fps_base = 1.0
    scene.frame_start = 0
    scene.frame_end = N_FRAMES - 1

    bpy.ops.import_scene.gltf(filepath=GLB)
    letters = {}
    min_z = 1e9
    for obj in list(scene.objects):
        if obj.type != "MESH" or obj.name not in STYLE:
            continue
        me = obj.data
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3) * WS
        me.vertices.foreach_set("co", co.ravel())
        me.update()
        obj.location = obj.location * WS
        obj.rotation_mode = "XYZ"
        xs, zs = co[:, 0], co[:, 2]
        x0, x1, z0, z1 = float(xs.min()), float(xs.max()), float(zs.min()), float(zs.max())
        vi = np.empty(len(me.loops), dtype=np.int32)
        me.loops.foreach_get("vertex_index", vi)
        uv = np.empty((len(me.loops), 2), dtype=np.float32)
        uv[:, 0] = (co[vi, 0] - x0) / max(1e-6, x1 - x0)
        uv[:, 1] = (co[vi, 2] - z0) / max(1e-6, z1 - z0)
        uvl = me.uv_layers.new(name="UVMap")
        uvl.data.foreach_set("uv", uv.ravel())
        me.materials.clear()
        mat = make_steel(f"steel_{obj.name}", emission=(obj.name == "L"), rough_mode=args.rough_mode, bump_strength=args.bump_strength)
        me.materials.append(mat)
        base = obj.location.copy()
        half_x = (x1 - x0) * 0.5
        half_z = (z1 - z0) * 0.5
        letters[obj.name] = dict(obj=obj, base=base, half_x=half_x, half_z=half_z,
                                 size_x=(x1 - x0), size_z=(z1 - z0), mat=mat)
        st = STYLE[obj.name]
        min_z = min(min_z, base.z + st["dy"] * WS - half_z)

    root = bpy.data.objects.new("root", None)
    scene.collection.objects.link(root)
    for info in letters.values():
        o = info["obj"]
        loc = o.location.copy()
        o.parent = root
        o.matrix_parent_inverse.identity()
        o.location = loc

    # Barre de lumière (mêmes dimensions que la tige du L)
    linfo = letters["L"]
    bar_len = linfo["size_z"]                    # hauteur du L = longueur de la tige
    bar_thick = linfo["size_x"] * 0.354          # épaisseur de la tige
    bar_depth = 0.102 * WS
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.0))
    bar = bpy.context.object
    bar.name = "LightBar"
    bme = bar.data
    for v in bme.vertices:
        v.co.x *= bar_len
        v.co.y *= bar_depth
        v.co.z *= bar_thick
    bme.update()
    for poly in bme.polygons:
        poly.use_smooth = True
    bxs = [v.co.x for v in bme.vertices]
    bzs = [v.co.z for v in bme.vertices]
    bx0, bx1, bz0, bz1 = min(bxs), max(bxs), min(bzs), max(bzs)
    buvl = bme.uv_layers.new(name="UVMap")
    for loop in bme.loops:
        co = bme.vertices[loop.vertex_index].co
        buvl.data[loop.index].uv = ((co.x - bx0) / max(1e-6, bx1 - bx0), (co.z - bz0) / max(1e-6, bz1 - bz0))
    bev = bar.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.020
    bev.segments = 4
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(35)
    # Barre = émetteur pur (propre, sans reflets parasites) : dégradé bleu → blanc
    bar_mat = bpy.data.materials.new("bar_light")
    bar_mat.use_nodes = True
    bnt = bar_mat.node_tree
    bnt.nodes.clear()
    bout = bnt.nodes.new("ShaderNodeOutputMaterial")
    bem = bnt.nodes.new("ShaderNodeEmission")
    bnt.links.new(bem.outputs["Emission"], bout.inputs["Surface"])
    gtex = bnt.nodes.new("ShaderNodeTexCoord")
    gsep = bnt.nodes.new("ShaderNodeSeparateXYZ")
    gramp = bnt.nodes.new("ShaderNodeValToRGB")
    bnt.links.new(gtex.outputs["Generated"], gsep.inputs["Vector"])
    bnt.links.new(gsep.outputs["X"], gramp.inputs["Fac"])
    ge = gramp.color_ramp.elements
    ge[0].position = 0.0
    ge[0].color = (0.05, 0.24, 1.0, 1.0)
    ge[1].position = 1.0
    ge[1].color = (0.05, 0.24, 1.0, 1.0)
    for pos, col in [(0.22, (0.20, 0.55, 1.0, 1.0)), (0.5, (0.88, 0.96, 1.0, 1.0)), (0.78, (0.20, 0.55, 1.0, 1.0))]:
        el = ge.new(pos)
        el.color = col
    bnt.links.new(gramp.outputs["Color"], bem.inputs["Color"])
    # cœur chaud le long de l'axe (y) : bords bleutés, ligne centrale blanche
    gramp2 = bnt.nodes.new("ShaderNodeValToRGB")
    bnt.links.new(gsep.outputs["Y"], gramp2.inputs["Fac"])
    ye = gramp2.color_ramp.elements
    ye[0].position = 0.0
    ye[0].color = (0.60, 0.60, 0.60, 1.0)
    ye[1].position = 1.0
    ye[1].color = (0.60, 0.60, 0.60, 1.0)
    ym = ye.new(0.5)
    ym.color = (1.55, 1.55, 1.55, 1.0)
    gfac = bnt.nodes.new("ShaderNodeValue")
    gfac.name = "GlowGain"
    gfac.outputs[0].default_value = 0.0
    ymul = bnt.nodes.new("ShaderNodeMath")
    ymul.operation = "MULTIPLY"
    bnt.links.new(gfac.outputs[0], ymul.inputs[0])
    bnt.links.new(gramp2.outputs["Color"], ymul.inputs[1])
    bnt.links.new(ymul.outputs[0], bem.inputs["Strength"])
    bme.materials.append(bar_mat)
    bar.parent = root
    bar.matrix_parent_inverse.identity()
    bar.rotation_mode = "XYZ"
    bar.location = (0.0, 0.0, 0.0)

    # Sol + cyclorama
    bpy.ops.mesh.primitive_plane_add(size=140.0, location=(0.0, 0.0, FLOOR_Z))
    floor = bpy.context.object
    floor.name = "Floor"
    floor.data.materials.append(make_floor())
    bpy.ops.mesh.primitive_plane_add(size=90.0, location=(0.0, 5.2, 8.0), rotation=(math.pi / 2.0, 0.0, 0.0))
    cyc = bpy.context.object
    cyc.name = "Cyc"
    cyc.data.materials.append(make_cyc())

    # Grande boîte à lumière douce côté caméra : garde les faces lisibles et
    # métalliques pendant le tour complet (les faces dos/avant la reflètent).
    if args.front_fill > 0:
        fd = bpy.data.lights.new("FrontFill", "AREA")
        fd.shape = "RECTANGLE"
        fd.size = 6.5
        fd.size_y = 3.6
        fd.energy = args.front_fill
        fd.color = (0.55, 0.68, 1.0)
        fo = bpy.data.objects.new("FrontFill", fd)
        scene.collection.objects.link(fo)
        fo.location = (0.0, -8.4, 1.2)
        fo.rotation_euler = look_at_quat(fo.location, (0.0, 0.0, 0.05)).to_euler("XYZ")
        front_fill_obj = fo
    else:
        front_fill_obj = None

    scene.world = make_world()

    cd = bpy.data.cameras.new("cam")
    cd.sensor_width = SENSOR_W
    cd.sensor_fit = "HORIZONTAL"
    cd.dof.use_dof = not args.no_dof
    cd.clip_start = 0.05
    cd.clip_end = 400.0
    cam = bpy.data.objects.new("cam", cd)
    scene.collection.objects.link(cam)
    cam.rotation_mode = "XYZ"
    scene.camera = cam

    return dict(scene=scene, letters=letters, root=root, bar=bar, bar_mat=bar_mat,
                floor=floor, cyc=cyc, cam=cam, cam_data=cd, args=args, min_z=min_z, front_fill=front_fill_obj)


# --------------------------------------------------------------------------
def _hermite_keys(keys, t):
    """Spline de Hermite (Catmull-Rom non uniforme) : vitesse continue aux clés."""
    n = len(keys)
    if t <= keys[0][0]:
        return keys[0][1:]
    if t >= keys[-1][0]:
        return keys[-1][1:]
    for i in range(n - 1):
        a, b = keys[i], keys[i + 1]
        if a[0] <= t <= b[0]:
            break
    h = b[0] - a[0]
    u = (t - a[0]) / h
    out = []
    for c in range(1, len(a)):
        va, vb = a[c], b[c]
        if c == 1 or c == 2:  # tuples (pos, cible)
            v = []
            for j in range(3):
                p0, p1 = va[j], vb[j]
                if i == 0:
                    m0 = (p1 - p0) / h
                else:
                    pp = keys[i - 1][c][j]
                    m0 = (p1 - pp) / (keys[i + 1][0] - keys[i - 1][0])
                if i == n - 2:
                    m1 = (p1 - p0) / h
                else:
                    pn = keys[i + 2][c][j]
                    m1 = (pn - p0) / (keys[i + 2][0] - a[0])
                h00 = 2 * u ** 3 - 3 * u ** 2 + 1
                h10 = u ** 3 - 2 * u ** 2 + u
                h01 = -2 * u ** 3 + 3 * u ** 2
                h11 = u ** 3 - u ** 2
                v.append(h00 * p0 + h10 * h * m0 + h01 * p1 + h11 * h * m1)
            out.append(tuple(v))
        else:  # scalaire (lens, fstop)
            p0, p1 = va, vb
            if i == 0:
                m0 = (p1 - p0) / h
            else:
                m0 = (p1 - keys[i - 1][c]) / (keys[i + 1][0] - keys[i - 1][0])
            if i == n - 2:
                m1 = (p1 - p0) / h
            else:
                m1 = (keys[i + 2][c] - p0) / (keys[i + 2][0] - a[0])
            h00 = 2 * u ** 3 - 3 * u ** 2 + 1
            h10 = u ** 3 - 2 * u ** 2 + u
            h01 = -2 * u ** 3 + 3 * u ** 2
            h11 = u ** 3 - u ** 2
            out.append(h00 * p0 + h10 * h * m0 + h01 * p1 + h11 * h * m1)
    return tuple(out)


def cam_state(t):
    pos, tgt, lens, fst = _hermite_keys(CAM_KEYS, t)
    pos = (pos[0] + 0.006 * math.sin(2 * math.pi * 0.11 * t),
           pos[1] + 0.004 * math.sin(2 * math.pi * 0.09 * t + 0.8),
           pos[2] + 0.004 * math.sin(2 * math.pi * 0.13 * t + 0.4))
    return pos, tgt, lens, fst


def view_dims(t):
    pos, tgt, lens, fst = cam_state(t)
    d = abs(pos[1])
    vfov = 2.0 * math.atan((SENSOR_W / ASPECT) * 0.5 / lens)
    half_h = math.tan(vfov * 0.5) * d
    return half_h * ASPECT, half_h


def rest_pose(name, t):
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


def letter_state(name, t):
    info = LETTERS[name]
    rest = rest_pose(name, t)
    spec = ENTER[name]
    p = clamp01((t - spec["delay"]) / spec["duration"])
    if p < 1.0:
        e = enter_ease(spec["ease"], p)
        re = enter_ease(spec["ease"], p)
        hw, hh = view_dims(t)
        if spec["dir"] == "left":
            sx = -(hw + info["half_x"] + 0.9)
            sz = rest["z"] + spec["yDrift"] * WS
        elif spec["dir"] == "right":
            sx = hw + info["half_x"] + 0.9
            sz = rest["z"] + spec["yDrift"] * WS
        else:
            sx = rest["x"] + 0.06 * WS
            sz = hh + info["half_z"] + 0.85
        sy = rest["y"] - (0.95 if spec["dir"] != "top" else 0.75)
        arc = math.sin(p * math.pi) * spec["arc"] * WS
        return {
            "x": lerp(sx, rest["x"], e), "y": lerp(sy, rest["y"], e), "z": lerp(sz, rest["z"], e) + arc,
            "pitch": lerp(spec["rx"], rest["pitch"], re), "roll": lerp(-spec["rz"], rest["roll"], re),
            "yaw": lerp(spec["ry"], rest["yaw"], re), "scale": lerp(1.16, 1.0, e),
        }

    if name != "L" and t >= T_EXIT_START:
        ex = EXIT[name]
        p_exit = clamp01((t - T_EXIT_START) / (T_EXIT_END - T_EXIT_START))
        e_out = p_exit ** 1.65
        hw, _ = view_dims(T_EXIT_END)
        tx = -(hw + info["half_x"] + 1.0) if ex["dir"] == "left" else (hw + info["half_x"] + 1.0)
        return {
            "x": lerp(rest["x"], tx, e_out),
            "y": lerp(rest["y"], rest["y"] - ex["dz"] * WS, e_out),
            "z": lerp(rest["z"], rest["z"] + ex["dy"] * WS, e_out),
            "pitch": rest["pitch"] + ex["rx"] * e_out,
            "roll": rest["roll"] - ex["rz"] * e_out,
            "yaw": rest["yaw"] + ex["ry"] * e_out,
            "scale": 1.0,
        }

    if name == "L" and t >= T_EXIT_START:
        p_l = clamp01((t - T_EXIT_START) / (T_L_LIE - T_EXIT_START))
        e = ease_in_out_sine_fluid(p_l)
        roll = lerp(rest["roll"], math.pi / 2.0, e)
        s = lerp(1.0, 1.9, ease_out_cubic(p_l))
        if t > T_L_LIE:
            # le L continue de grandir légèrement pendant l'embrasement
            p2 = clamp01((t - T_L_LIE) / (T_LEN_FULL - T_L_LIE))
            s = lerp(1.9, 2.35, ease_in_out_cubic(p2))
        x_s = -info["half_x"] * 0.436
        tx = -x_s * math.cos(roll) * s
        tz = x_s * math.sin(roll) * s
        return {
            "x": lerp(rest["x"], tx, e), "y": lerp(rest["y"], 0.0, e), "z": lerp(rest["z"], tz, e),
            "pitch": lerp(rest["pitch"], 0.0, e), "roll": roll, "yaw": lerp(rest["yaw"], 0.0, e),
            "scale": s, "hide": t >= T_L_LIE,
        }
    return rest


def bar_state(t):
    """(s_len, s_thk, hidden, p_len, glow)."""
    if t < T_L_LIE:
        return 1.9, 1.9, True, 0.0, 0.0
    p_len = clamp01((t - T_L_LIE) / (T_LEN_FULL - T_L_LIE))
    p_thk = clamp01((t - T_LEN_FULL) / (T_THK_FULL - T_LEN_FULL))
    s_len = lerp(1.9, LEN_COVER * 1.08, ease_out_cubic(p_len))
    s_thk = 1.9
    glow = 3.2
    if t >= T_LEN_FULL:
        s_len = LEN_COVER * 1.16
        s_thk = lerp(1.9, THK_COVER * 1.14, ease_in_out_sine_fluid(p_thk))
        glow = lerp(3.2, 4.2, ease_in_out_cubic(p_thk)) + 9.5 * (p_thk ** 3.2)
    return s_len, s_thk, False, p_len, glow


def bar_color(t):
    p = clamp01((t - T_L_LIE) / (T_THK_FULL - T_L_LIE))
    u = p ** 1.4
    return (lerp(0.10, 0.82, u), lerp(0.38, 0.92, u), 1.0, 1.0)


def l_glow(t):
    """Pré-incandescence du L juste avant l'embrasement de la tige (4.84→4.98 s)."""
    if t < T_L_LIE - 0.14 or t >= T_L_LIE:
        return 0.0
    p = clamp01((t - (T_L_LIE - 0.14)) / 0.14)
    return 2.0 * (p ** 1.6)


def compute_cover():
    linfo = LETTERS["L"]
    l_height = linfo["size_z"]
    l_thick = linfo["size_x"] * 0.354
    pos, _, lens, _ = cam_state(T_LEN_FULL)
    d = abs(pos[1])
    vfov = 2.0 * math.atan((SENSOR_W / ASPECT) * 0.5 / lens)
    hw = math.tan(vfov * 0.5) * d * ASPECT
    len_cover = (2.0 * hw * 1.10) / max(1e-6, l_height)
    pos2, _, lens2, _ = cam_state(T_THK_FULL)
    d2 = abs(pos2[1])
    vfov2 = 2.0 * math.atan((SENSOR_W / ASPECT) * 0.5 / lens2)
    hh = math.tan(vfov2 * 0.5) * d2
    thk_cover = (2.0 * hh * 1.14) / max(1e-6, l_thick)
    return len_cover, thk_cover


def bake_animation(ctx):
    scene = ctx["scene"]
    letters = ctx["letters"]
    root = ctx["root"]
    bar = ctx["bar"]
    floor = ctx["floor"]
    cyc = ctx["cyc"]
    cam = ctx["cam"]
    cd = ctx["cam_data"]
    bar_glow_node = ctx["bar_mat"].node_tree.nodes["GlowGain"].outputs[0]
    l_bsdf = next(n for n in letters["L"]["mat"].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    l_em = l_bsdf.inputs["Emission Strength"]
    l_col = l_bsdf.inputs["Emission Color"]

    for f in range(N_FRAMES):
        t = f / FPS
        rx = rz = 0.0
        root_pos = (0.0, 0.0, 0.0)
        if T_SPIN_START <= t < T_SPIN_END:
            p = clamp01((t - T_SPIN_START) / (T_SPIN_END - T_SPIN_START))
            e = 0.15 * p + 0.85 * ease_in_out_sine(p)
            arc = math.sin(e * math.pi)
            rx = -math.pi * 2.0 * e
            rz = -0.15 * arc
            root_pos = (0.0, 0.0, 0.03 * WS * arc)
        root.location = root_pos
        root.rotation_euler = (rx, 0.0, rz)
        root.keyframe_insert("location", frame=f)
        root.keyframe_insert("rotation_euler", frame=f)

        for name, info in letters.items():
            st = letter_state(name, t)
            obj = info["obj"]
            obj.location = (st["x"], st["y"], st["z"])
            obj.rotation_euler = (st["pitch"], st["roll"], st["yaw"])
            obj.scale = (st["scale"],) * 3
            obj.keyframe_insert("location", frame=f)
            obj.keyframe_insert("rotation_euler", frame=f)
            obj.keyframe_insert("scale", frame=f)
            if name == "L":
                obj.hide_render = bool(st.get("hide", False))
                obj.keyframe_insert("hide_render", frame=f)

        # Barre lumineuse
        s_len, s_thk, hidden, _, glow = bar_state(t)
        bar.hide_render = hidden
        bar.keyframe_insert("hide_render", frame=f)
        bar.scale = (s_len, s_len, s_thk)
        bar.keyframe_insert("scale", frame=f)
        bar_glow_node.default_value = glow
        bar_glow_node.keyframe_insert("default_value", frame=f)

        # L : pré-incandescence bleue puis disparition dans l'embrasement
        l_em.default_value = l_glow(t)
        l_em.keyframe_insert("default_value", frame=f)
        l_col.default_value = (0.10, 0.38, 1.0, 1.0)
        l_col.keyframe_insert("default_value", frame=f)

        # Sol + cyc masqués quand la barre remplit l'écran
        hide_set = t >= T_FLOOR_HIDE
        floor.hide_render = hide_set
        cyc.hide_render = hide_set
        floor.keyframe_insert("hide_render", frame=f)
        cyc.keyframe_insert("hide_render", frame=f)

        ff = ctx.get("front_fill")
        if ff is not None:
            if 2.12 <= t <= 4.48:
                w = math.sin(math.pi * clamp01((t - 2.12) / (4.48 - 2.12)))
                ff.data.energy = 120.0 * (w ** 1.15)
            else:
                ff.data.energy = 0.0
            ff.data.keyframe_insert("energy", frame=f)

        pos, tgt, lens, fst = cam_state(t)
        cam.location = pos
        cam.rotation_euler = look_at_quat(pos, tgt).to_euler("XYZ")
        cd.lens = lens
        cd.dof.focus_distance = (Vector(tgt) - Vector(pos)).length
        cd.dof.aperture_fstop = fst
        cam.keyframe_insert("location", frame=f)
        cam.keyframe_insert("rotation_euler", frame=f)
        cd.keyframe_insert("lens", frame=f)
        cd.dof.keyframe_insert("focus_distance", frame=f)
        cd.dof.keyframe_insert("aperture_fstop", frame=f)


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
    scene.render.image_settings.file_format = "PNG" if args.png else "OPEN_EXR"
    if args.png:
        scene.render.image_settings.color_mode = "RGB"
        scene.render.image_settings.color_depth = "8"
    else:
        scene.render.image_settings.color_mode = "RGB"
        scene.render.image_settings.color_depth = "16"
        scene.render.image_settings.exr_codec = "ZIP"
    cy = scene.cycles
    cy.samples = max(1, args.samples)
    cy.use_adaptive_sampling = args.adaptive > 0
    if args.adaptive > 0:
        cy.adaptive_threshold = args.adaptive
        cy.adaptive_min_samples = max(1, min(16, args.samples // 3))
    cy.use_denoising = True
    try:
        cy.denoiser = args.denoiser
    except Exception:
        cy.denoiser = "OPENIMAGEDENOISE"
    try:
        cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        cy.denoising_prefilter = "ACCURATE"
        cy.denoising_use_gpu = True
    except Exception:
        pass
    cy.max_bounces = 6
    cy.diffuse_bounces = 2
    cy.glossy_bounces = 3
    cy.transmission_bounces = 0
    cy.volume_bounces = 0
    cy.caustics_reflective = False
    cy.caustics_refractive = False
    cy.sample_clamp_indirect = 8.0
    cy.blur_glossy = 0.5
    try:
        cy.use_light_tree = False
    except Exception:
        pass
    cy.film_exposure = 1.0
    if args.cpu:
        cy.device = "CPU"
    else:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == "OPTIX"
        cy.device = "GPU"
    scene.display_settings.display_device = "sRGB"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = 0.0
    print("RENDER_DEVICE", cy.device, "samples", cy.samples, "res", w, h, "format", scene.render.image_settings.file_format, "rough", args.rough_mode, "denoiser", cy.denoiser)


def main():
    args = parse_args()
    ctx = build_scene(args)
    global LETTERS, LEN_COVER, THK_COVER
    LETTERS = ctx["letters"]
    LEN_COVER, THK_COVER = compute_cover()
    print(f"SETUP min_z={ctx['min_z']:.3f} len_cover={LEN_COVER:.2f} thk_cover={THK_COVER:.2f}")
    bake_animation(ctx)
    configure_render(ctx, args)
    if args.save_blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(args.save_blend))
        print("BLEND_SAVED", args.save_blend)
    scene = ctx["scene"]
    ext = ".png" if args.png else ".exr"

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
        raise SystemExit("--outdir requis")
    os.makedirs(args.outdir, exist_ok=True)
    if args.frames:
        frames = [int(v) for v in args.frames.split(",") if v.strip() != ""]
    else:
        frames = list(range(args.start, args.end + 1))
    for f in frames:
        out = os.path.abspath(os.path.join(args.outdir, f"frame_{f:04d}{ext}"))
        if args.resume and os.path.exists(out) and os.path.getsize(out) > 1000:
            continue
        scene.frame_set(f)
        scene.render.filepath = out
        ts = time.time()
        bpy.ops.render.render(write_still=True)
        print(f"FRAME {f} done in {time.time() - ts:.1f}s -> {out}", flush=True)


if __name__ == "__main__":
    main()

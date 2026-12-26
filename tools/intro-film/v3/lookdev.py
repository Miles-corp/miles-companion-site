"""MILES film v3 - look-dev stills (10 plans, 16:9).

Rendu headless Blender 5.3 / Cycles (GPU, OIDN) d'une image cle par plan pour
valider la scene avant l'animatique. Sorties EXR dans build/v3/lookdev/exr/.

Usage :
  blender -b -P tools/intro-film/v3/lookdev.py -- --shots 1,3 --res 1600x900 --samples 48
"""
from __future__ import annotations

import argparse
import json
import math
import os
import random
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
REPO = ROOT.parents[1]
ASSETS = ROOT / "assets"
BUILD = ROOT / "build" / "v3"
V3A = BUILD / "assets"
HDRI = V3A / "hdri"
MODELS = V3A / "models"
GLB = REPO / "public" / "assets" / "models"
OUT = BUILD / "lookdev" / "exr"

# --------------------------------------------------------------------------
# helpers


def hex_lin(value: str, alpha: float = 1.0):
    value = value.lstrip("#")

    def f(c: float) -> float:
        c = c / 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (f(int(value[0:2], 16)), f(int(value[2:4], 16)), f(int(value[4:6], 16)), alpha)


def set_in(node, names, value):
    if isinstance(names, str):
        names = [names]
    for n in names:
        s = node.inputs.get(n)
        if s is not None:
            s.default_value = value
            return s
    return None


def look_at_quat(loc, target):
    return (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y")


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def apply_scale(obj):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.select_set(False)


def smooth_bevel(obj, width=0.002, segs=2, angle=32.0):
    for p in obj.data.polygons:
        p.use_smooth = True
    try:
        obj.data.set_sharp_from_angle(angle=math.radians(35.0))
    except Exception:
        pass
    if width and width > 0:
        bev = obj.modifiers.new("Bevel", "BEVEL")
        bev.width = width
        bev.segments = segs
        bev.limit_method = "ANGLE"
        bev.angle_limit = math.radians(angle)
        try:
            bev.harden_normals = True
        except Exception:
            pass


def add_bevel_mod(obj, width=0.001, segs=2, angle=38.0):
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = width
    bev.segments = segs
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(angle)
    try:
        bev.harden_normals = True
    except Exception:
        pass
    return bev


def add_cube(name, size, loc, rot=(0.0, 0.0, 0.0), mat=None, bevel=0.0, segs=2):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.scale = size
    apply_scale(o)
    if mat is not None:
        o.data.materials.append(mat)
    if bevel:
        smooth_bevel(o, bevel, segs)
    return o


def add_plane(name, size, loc, rot=(0.0, 0.0, 0.0), mat=None):
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    o.scale = (size[0], size[1], 1.0)
    apply_scale(o)
    if mat is not None:
        o.data.materials.append(mat)
    return o


def add_cyl(name, radius, depth, loc, rot=(0.0, 0.0, 0.0), mat=None, verts=128, bevel=0.0, segs=3):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object
    o.name = name
    if mat is not None:
        o.data.materials.append(mat)
    if bevel:
        smooth_bevel(o, bevel, segs)
    else:
        for p in o.data.polygons:
            p.use_smooth = True
    return o


def add_torus(name, major, minor, loc, mat=None, rot=(0.0, 0.0, 0.0), seg_major=160, seg_minor=10):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major, minor_radius=minor, major_segments=seg_major, minor_segments=seg_minor,
        location=loc, rotation=rot,
    )
    o = bpy.context.object
    o.name = name
    if mat is not None:
        o.data.materials.append(mat)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


# --------------------------------------------------------------------------
# materials


def principled(name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, coat=0.0, coat_rough=0.1,
               emission=None, emission_strength=0.0, ior=1.5, spec=0.5, transmission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    col = color if len(color) == 4 else (*color, 1.0)
    set_in(bsdf, "Base Color", col)
    set_in(bsdf, "Metallic", metal)
    set_in(bsdf, "Roughness", rough)
    set_in(bsdf, "IOR", ior)
    set_in(bsdf, "Specular IOR Level", spec)
    if coat:
        set_in(bsdf, ["Coat Weight", "Clearcoat"], coat)
        set_in(bsdf, ["Coat Roughness", "Clearcoat Roughness"], coat_rough)
    if emission is not None:
        ecol = emission if len(emission) == 4 else (*emission, 1.0)
        set_in(bsdf, "Emission Color", ecol)
        set_in(bsdf, "Emission Strength", emission_strength)
    if transmission:
        set_in(bsdf, "Transmission Weight", transmission)
    return mat


def emission_mat(name, color, strength):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*color[:3], 1.0)
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_pla(name="PLA_MilesBlue"):
    """Bleu MilesBlue satine + micro-couches d'impression 3D + legere variation de rugosite."""
    mat = principled(name, color=hex_lin("#0a2fce"), rough=0.36, metal=0.0, coat=0.22, coat_rough=0.20)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc = nt.nodes.new("ShaderNodeTexCoord")

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 260.0
    noise.inputs["Detail"].default_value = 3.0
    noise.inputs["Roughness"].default_value = 0.55
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["From Min"].default_value = 0.3
    rmap.inputs["From Max"].default_value = 0.7
    rmap.inputs["To Min"].default_value = 0.32
    rmap.inputs["To Max"].default_value = 0.45
    nt.links.new(noise.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])

    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    try:
        wave.bands_direction = "Z"
    except Exception:
        pass
    wave.inputs["Scale"].default_value = 300.0
    wave.inputs["Distortion"].default_value = 1.4
    wave.inputs["Detail"].default_value = 1.0
    wave.inputs["Detail Scale"].default_value = 1.2
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.13
    bump.inputs["Distance"].default_value = 0.00035
    nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_chrome(name="ChromeBlue", base=(0.30, 0.44, 0.90), rough=0.02):
    return principled(name, color=base, rough=rough, metal=1.0)


def make_floor(name="StudioFloor", base=(0.008, 0.011, 0.026), rough=0.12):
    mat = principled(name, color=base, rough=rough, metal=0.0, ior=1.5)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 4.0
    noise.inputs["Detail"].default_value = 3.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["From Min"].default_value = 0.3
    rmap.inputs["From Max"].default_value = 0.7
    rmap.inputs["To Min"].default_value = rough * 0.75
    rmap.inputs["To Max"].default_value = rough * 1.45
    nt.links.new(noise.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    return mat


def make_noisy_mat(name, c0, c1, rough0, rough1, scale=3.0, detail=5.0, bump=0.0, bump_dist=0.002, coat=0.0, coat_rough=0.1,
                   stretch=(1.0, 1.0, 1.0)):
    mat = principled(name, color=c1, rough=rough0, coat=coat, coat_rough=coat_rough)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = stretch
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = detail
    noise.inputs["Roughness"].default_value = 0.6
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = (*c0, 1.0) if len(c0) == 3 else c0
    ramp.color_ramp.elements[1].position = 0.68
    ramp.color_ramp.elements[1].color = (*c1, 1.0) if len(c1) == 3 else c1
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["From Min"].default_value = 0.3
    rmap.inputs["From Max"].default_value = 0.7
    rmap.inputs["To Min"].default_value = rough0
    rmap.inputs["To Max"].default_value = rough1
    nt.links.new(noise.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    if bump:
        bp = nt.nodes.new("ShaderNodeBump")
        bp.inputs["Strength"].default_value = bump
        bp.inputs["Distance"].default_value = bump_dist
        nt.links.new(noise.outputs["Fac"], bp.inputs["Height"])
        nt.links.new(bp.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


# --------------------------------------------------------------------------
# world / lights / camera


def setup_world(hdri_name="studio_kontrast_01", strength=1.0, cam="gradient", rot_z=0.0,
                cam_col=(0.002, 0.004, 0.014), cam_strength=1.0, gradient=True):
    w = bpy.data.worlds.new("World")
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    hdri_bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(rot_z))
    nt.links.new(tc.outputs["Generated"], mp.inputs["Vector"])
    env = nt.nodes.new("ShaderNodeTexEnvironment")
    env.image = bpy.data.images.load(str(HDRI / f"{hdri_name}_2k.hdr"))
    nt.links.new(mp.outputs["Vector"], env.inputs["Vector"])
    nt.links.new(env.outputs["Color"], hdri_bg.inputs["Color"])
    hdri_bg.inputs["Strength"].default_value = strength
    if cam == "hdri":
        nt.links.new(hdri_bg.outputs["Background"], out.inputs["Surface"])
        bpy.context.scene.world = w
        return w
    cam_bg = nt.nodes.new("ShaderNodeBackground")
    if cam == "gradient" and gradient:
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
        cam_bg.inputs["Strength"].default_value = cam_strength
    else:
        cam_bg.inputs["Color"].default_value = (*cam_col[:3], 1.0)
        cam_bg.inputs["Strength"].default_value = cam_strength
    mix = nt.nodes.new("ShaderNodeMixShader")
    lp = nt.nodes.new("ShaderNodeLightPath")
    nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs[0])
    nt.links.new(hdri_bg.outputs["Background"], mix.inputs[1])
    nt.links.new(cam_bg.outputs["Background"], mix.inputs[2])
    nt.links.new(mix.outputs["Shader"], out.inputs["Surface"])
    bpy.context.scene.world = w
    return w


def add_area(name, loc, target, power, color=(1.0, 1.0, 1.0), size=0.5, size_y=None):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy = power
    ld.color = color
    if size_y is not None:
        ld.shape = "RECTANGLE"
        ld.size = size
        ld.size_y = size_y
    else:
        ld.shape = "SQUARE"
        ld.size = size
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = look_at_quat(loc, target).to_euler("XYZ")
    return ob


def add_point(name, loc, power, color=(1.0, 1.0, 1.0), radius=0.05):
    ld = bpy.data.lights.new(name, "POINT")
    ld.energy = power
    ld.color = color
    ld.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    return ob


def add_spot(name, loc, target, power, color=(1.0, 1.0, 1.0), angle=40.0, blend=0.4, radius=0.05):
    ld = bpy.data.lights.new(name, "SPOT")
    ld.energy = power
    ld.color = color
    ld.spot_size = math.radians(angle)
    ld.spot_blend = blend
    ld.shadow_soft_size = radius
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = look_at_quat(loc, target).to_euler("XYZ")
    return ob


def add_camera(name, loc, target, lens=50.0, fstop=None, focus=None, sensor=36.0):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.sensor_width = sensor
    cd.sensor_fit = "HORIZONTAL"
    cd.clip_start = 0.02
    cd.clip_end = 300.0
    if fstop:
        cd.dof.use_dof = True
        cd.dof.aperture_fstop = fstop
        cd.dof.aperture_blades = 9
        if focus is None:
            focus = Vector(target)
        if isinstance(focus, (int, float)):
            cd.dof.focus_distance = float(focus)
        else:
            cd.dof.focus_distance = (Vector(focus) - Vector(loc)).length
    cam = bpy.data.objects.new(name, cd)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = loc
    cam.rotation_euler = look_at_quat(loc, target).to_euler("XYZ")
    bpy.context.scene.camera = cam
    return cam


# --------------------------------------------------------------------------
# assets / import


def _new_objects(before):
    return [o for o in bpy.data.objects if o not in before]


def world_bbox(objs):
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        if o.type != "MESH":
            continue
        for corner in o.bound_box:
            w = o.matrix_world @ Vector(corner)
            mn.x, mn.y, mn.z = min(mn.x, w.x), min(mn.y, w.y), min(mn.z, w.z)
            mx.x, mx.y, mx.z = max(mx.x, w.x), max(mx.y, w.y), max(mx.z, w.z)
    return mn, mx


def make_root(name, objs):
    root = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(root)
    for o in objs:
        if o.parent is None or o.parent not in objs:
            o.parent = root
    return root


def import_asset(gltf_path, name, loc, rot_z=0.0, scale=1.0, align="bottom_center", rot_x=0.0, rot_y=0.0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(gltf_path))
    new = _new_objects(before)
    meshes = [o for o in new if o.type == "MESH"]
    root = make_root(name, new)
    root.rotation_euler = (math.radians(rot_x), math.radians(rot_y), math.radians(rot_z))
    root.scale = (scale, scale, scale)
    bpy.context.view_layer.update()
    mn, mx = world_bbox(meshes)
    tx, ty, tz = loc
    if align == "bottom_center":
        dx = tx - (mn.x + mx.x) / 2.0
        dy = ty - (mn.y + mx.y) / 2.0
        dz = tz - mn.z
    elif align == "center":
        dx = tx - (mn.x + mx.x) / 2.0
        dy = ty - (mn.y + mx.y) / 2.0
        dz = tz - (mn.z + mx.z) / 2.0
    else:
        dx, dy, dz = tx - mn.x, ty - mn.y, tz - mn.z
    root.location = Vector((root.location.x + dx, root.location.y + dy, root.location.z + dz))
    bpy.context.view_layer.update()
    return root, world_bbox(meshes)


def replace_material(objs, mat):
    for o in objs:
        if o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(mat)


def load_box(loc=(0.0, 0.0, 0.0), rot_z=0.0, scale=1.0, mat=None, name="Box"):
    """Importe miles-box.glb : Boite (coque) + Couvercle (monogramme + ouvertures)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(GLB / "miles-box.glb"))
    new = _new_objects(before)
    meshes = [o for o in new if o.type == "MESH"]
    body = next((o for o in meshes if o.name.startswith("Boite")), None)
    lid = next((o for o in meshes if o.name.startswith("Couvercle")), None)
    if mat is not None:
        replace_material(meshes, mat)
    if body is not None:
        smooth_bevel(body, 0.0012, 3)
    if lid is not None:
        add_bevel_mod(lid, 0.0006, 2, 42.0)
    root = make_root(name + "_root", new)
    root.rotation_euler = (0.0, 0.0, math.radians(rot_z))
    root.scale = (scale, scale, scale)
    root.location = Vector(loc)
    bpy.context.view_layer.update()
    return {"root": root, "body": body, "lid": lid, "meshes": meshes}


def load_letters(loc=(0.0, 0.0, 0.6), rot=(0.0, 0.0, 0.0), scale=1.0, mat=None, name="Word", only=None):
    """Importe miles-text.glb (M, I, L, E, S). only='M' ne garde qu'une lettre."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(GLB / "miles-text.glb"))
    new = _new_objects(before)
    meshes = [o for o in new if o.type == "MESH"]
    letters = {o.name: o for o in meshes}
    keep = []
    for nm, o in letters.items():
        if only is not None:
            if nm == only:
                keep.append(o)
            else:
                bpy.data.objects.remove(o, do_unlink=True)
        else:
            keep.append(o)
    if mat is not None:
        replace_material(keep, mat)
    root = make_root(name + "_root", keep)
    root.rotation_euler = tuple(math.radians(v) for v in rot)
    root.scale = (scale, scale, scale)
    bpy.context.view_layer.update()
    mn, mx = world_bbox(keep)
    # recentre le mot sur loc (x, y, z = centre)
    c = (mn + mx) / 2.0
    root.location = Vector((loc[0] - c.x, loc[1] - c.y, loc[2] - c.z))
    bpy.context.view_layer.update()
    return {"root": root, "letters": keep, "by_name": {o.name: o for o in keep}, "bbox": world_bbox(keep)}


# --------------------------------------------------------------------------
# studio helpers


def studio_base(hdri="miles_dark_studio", strength=1.0, floor_rough=0.12, floor_mat=None, floor=True):
    setup_world(hdri, strength=strength, cam="gradient")
    if floor:
        fm = floor_mat or make_floor(rough=floor_rough)
        add_plane("StudioFloor", (40.0, 40.0), (0.0, 0.0, 0.0), mat=fm)


def add_pedestal(top_z=0.03, radius=0.24, ring=True, ring_emission=4.0):
    ped_mat = make_noisy_mat("PedestalObsidian", (0.011, 0.014, 0.022), (0.028, 0.035, 0.055),
                             0.20, 0.34, scale=6.0, coat=0.35, coat_rough=0.08)
    h = top_z
    add_cyl("Pedestal", radius, h, (0.0, 0.0, h / 2.0), mat=ped_mat, verts=160, bevel=0.003, segs=4)
    if ring:
        rm = emission_mat("PedestalRing", (0.06, 0.32, 1.0), ring_emission)
        add_torus("PedestalRing", radius - 0.014, 0.0011, (0.0, 0.0, top_z + 0.0003), mat=rm)
    return top_z


def add_emissive_seam(root, box_z=0.0, lid_x=0.092, lid_y0=-0.103, lid_y1=0.091, strength=10.0, color=(0.08, 0.36, 1.0), thickness=0.0012):
    """Jointure lumineuse + nappe sous le couvercle, en coordonnees locales de la boite (root)."""
    em = emission_mat("SeamGlow", color, strength)
    from mathutils import Matrix
    z = 0.0646
    xo = lid_x + 0.0035
    cy = (lid_y0 + lid_y1) / 2.0
    ly = (lid_y1 - lid_y0) + 0.007
    parts = [
        ("SeamL", (thickness, ly, thickness), (-xo, cy, z)),
        ("SeamR", (thickness, ly, thickness), (xo, cy, z)),
        ("SeamF", (2 * xo + thickness, thickness, thickness), (0.0, lid_y0 - 0.0035, z)),
        ("SeamB", (2 * xo + thickness, thickness, thickness), (0.0, lid_y1 + 0.0035, z)),
        ("UnderLidGlow", (2 * lid_x - 0.010, (lid_y1 - lid_y0) - 0.010, 0.0008), (0.0, cy, 0.0492)),
    ]
    for name, size, loc in parts:
        o = add_cube(name, size, loc, mat=em)
        o.parent = root
        o.matrix_parent_inverse = Matrix.Identity(4)
    return em


# --------------------------------------------------------------------------
# setup render


def setup_cycles(scene, res=(1600, 900), samples=48, film_transparent=False, threshold=0.02, denoise=True):
    scene.render.engine = "CYCLES"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "OPTIX"
        prefs.refresh_devices()
        ok = False
        for d in prefs.devices:
            d.use = d.type == "OPTIX"
            ok = ok or d.use
        scene.cycles.device = "GPU" if ok else "CPU"
    except Exception as exc:
        print("GPU_SETUP_WARN", exc)
        scene.cycles.device = "CPU"
    cy = scene.cycles
    cy.samples = samples
    cy.use_adaptive_sampling = True
    cy.adaptive_threshold = threshold
    cy.adaptive_min_samples = max(8, samples // 3)
    cy.use_denoising = denoise
    cy.denoiser = "OPENIMAGEDENOISE"
    cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    try:
        cy.denoising_prefilter = "ACCURATE"
    except Exception:
        pass
    try:
        cy.denoising_use_gpu = True
    except Exception:
        pass
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = film_transparent
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_mode = "RGBA" if film_transparent else "RGB"
    scene.render.image_settings.color_depth = "16"
    scene.render.image_settings.exr_codec = "ZIP"
    scene.render.use_persistent_data = True


# --------------------------------------------------------------------------
# SHOTS


def shot_01(scene, res, samples):
    """Studio - le mot MILES en chrome bleu flotte au-dessus du sol miroir."""
    studio_base("miles_dark_studio", strength=1.20, floor_rough=0.10)
    mat = make_chrome("ChromeBlue", (0.30, 0.44, 0.90), 0.02)
    load_letters(loc=(0.0, 0.0, 0.62), rot=(0.0, 0.0, -4.0), scale=1.0, mat=mat, name="MilesWord")
    add_camera("Cam", (0.10, -5.3, 1.02), (0.0, 0.0, 0.60), lens=55.0, fstop=4.0, focus=(0.0, 0.0, 0.62))


def shot_02(scene, res, samples):
    """Studio - le M chrome se detache et rejoint le monogramme sur le couvercle."""
    studio_base("miles_dark_studio", strength=1.05, floor_rough=0.11)
    top = add_pedestal(top_z=0.03, radius=0.25, ring_emission=1.6)
    pla = make_pla()
    load_box(loc=(0.0, 0.0, top), rot_z=-24.0, mat=pla, name="BoxS2")
    chromeM = make_chrome("ChromeM", (0.30, 0.44, 0.90), 0.02)
    load_letters(loc=(-0.02, -0.02, top + 0.325), rot=(0.0, 16.0, -18.0), scale=0.40, mat=chromeM, name="LetterM", only="M")
    add_area("KeySoft", (-0.78, -0.42, 0.56), (0.0, 0.0, top + 0.06), 13.0, (0.84, 0.92, 1.0), size=0.42, size_y=0.65)
    add_area("TopStrip", (0.02, 0.30, 0.74), (0.0, 0.0, top + 0.062), 11.0, (0.84, 0.92, 1.0), size=0.50, size_y=0.045)
    add_area("RimBlue", (0.48, 0.50, 0.44), (0.0, 0.0, top + 0.12), 28.0, (0.10, 0.36, 1.0), size=0.2, size_y=0.6)
    add_spot("MonogramSpill", (-0.02, -0.02, top + 0.29), (0.0, 0.0, top + 0.064), 1.1, (0.22, 0.52, 1.0), angle=26.0, blend=0.6, radius=0.03)
    add_area("M_Kicker", (-0.55, -0.95, 0.62), (-0.02, 0.0, top + 0.34), 6.0, (0.72, 0.84, 1.0), size=0.4, size_y=0.25)
    add_camera("Cam", (0.55, -1.40, 0.53), (0.0, 0.0, top + 0.155), lens=46.0, fstop=4.5, focus=(0.0, 0.0, top + 0.08))


def shot_03(scene, res, samples):
    """Studio - hero boite fermee, 3/4, lumiere rasante, monogramme en relief."""
    studio_base("miles_dark_studio", strength=1.05, floor_rough=0.12)
    top = add_pedestal(top_z=0.03, radius=0.24, ring_emission=1.3)
    pla = make_pla()
    load_box(loc=(0.0, 0.0, top), rot_z=-27.0, mat=pla, name="BoxHero")
    add_area("KeySoft", (-0.78, -0.42, 0.56), (0.0, 0.0, top + 0.05), 15.0, (0.84, 0.92, 1.0), size=0.42, size_y=0.62)
    add_area("TopStrip", (0.02, 0.30, 0.70), (0.0, 0.0, top + 0.062), 15.0, (0.84, 0.92, 1.0), size=0.50, size_y=0.045)
    add_area("RimBlue", (0.46, 0.48, 0.33), (0.0, 0.0, top + 0.05), 32.0, (0.10, 0.36, 1.0), size=0.18, size_y=0.55)
    add_area("FrontFill", (0.50, -0.60, 0.24), (0.0, 0.0, top + 0.04), 4.0, (0.26, 0.46, 1.0), size=0.6, size_y=0.4)
    add_camera("Cam", (0.34, -0.86, 0.33), (0.0, 0.0, top + 0.065), lens=68.0, fstop=5.0, focus=(0.0, 0.0, top + 0.065))


def shot_04(scene, res, samples):
    """Studio - vue eclatee : couvercle, coque, compartiment (PC + ESP32)."""
    studio_base("miles_dark_studio", strength=0.85, floor_rough=0.11)
    ped_top = 0.03
    add_pedestal(top_z=ped_top, radius=0.30, ring=True, ring_emission=1.2)
    pla = make_pla()
    inner = principled("InnerDark", color=(0.006, 0.009, 0.022), rough=0.6)
    base_z = 0.075  # coque flotte au-dessus du socle
    shell_cz = base_z + 0.032

    # --- coque ouverte (boite + cavite) ---
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, shell_cz))
    shell = bpy.context.object
    shell.name = "ShellOuter"
    shell.scale = (0.208, 0.206, 0.064)
    apply_scale(shell)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, base_z + 0.064 - 0.028 + 0.002))
    cut = bpy.context.object
    cut.scale = (0.176, 0.180, 0.060)
    apply_scale(cut)
    bo = shell.modifiers.new("Cut", "BOOLEAN")
    bo.operation = "DIFFERENCE"
    bo.solver = "EXACT"
    bo.object = cut
    bpy.context.view_layer.objects.active = shell
    bpy.ops.object.modifier_apply(modifier=bo.name)
    bpy.data.objects.remove(cut, do_unlink=True)
    shell.data.materials.clear()
    shell.data.materials.append(pla)
    shell.data.materials.append(inner)
    for p in shell.data.polygons:
        c = p.center + Vector((0.0, 0.0, shell_cz))
        inside = (abs(c.x) <= 0.0895 and abs(c.y) <= 0.0915 and (base_z + 0.005) < c.z < (base_z + 0.0635)
                  and not (abs(c.x) > 0.100 or abs(c.y) > 0.100))
        p.material_index = 1 if inside else 0
    smooth_bevel(shell, 0.0010, 2)

    # --- couvercle flottant (monogramme + ouvertures) ---
    box = load_box(loc=(0.0, 0.0, base_z), rot_z=0.0, mat=pla, name="BoxExploded")
    lid = box["lid"]
    lid.location.z += 0.155
    lid.location.y += 0.015
    lid.rotation_euler = (0.0, 0.0, math.radians(-8.0))
    box["body"].hide_render = True

    # --- electronique dans le compartiment ---
    ez = base_z + 0.036  # dessus du plancher de cavite
    pcb_mat = principled("PCB_Dark", color=(0.012, 0.055, 0.035), rough=0.42)
    pcb2_mat = principled("PCB_Black", color=(0.010, 0.012, 0.016), rough=0.38)
    metal = principled("Alu", color=(0.70, 0.73, 0.78), rough=0.28, metal=1.0)
    metal_dark = principled("AluDark", color=(0.16, 0.18, 0.22), rough=0.34, metal=1.0)
    gold = principled("Gold", color=(0.85, 0.62, 0.20), rough=0.28, metal=1.0)
    black = principled("ChipBlack", color=(0.012, 0.013, 0.016), rough=0.35)
    led = emission_mat("BlueLED", (0.08, 0.40, 1.0), 40.0)

    add_cube("PCB_Main", (0.160, 0.130, 0.0026), (0.0, 0.0, ez + 0.0013), mat=pcb_mat, bevel=0.0005)
    add_cube("PC_Board", (0.074, 0.056, 0.0024), (-0.036, -0.014, ez + 0.0050), mat=pcb2_mat, bevel=0.0004)
    add_cube("PC_Heatsink", (0.038, 0.038, 0.0090), (-0.038, -0.012, ez + 0.0105), mat=metal, bevel=0.0007)
    for i in range(6):
        add_cube(f"PC_Fin{i}", (0.038, 0.0024, 0.0030), (-0.038, -0.027 + i * 0.0062, ez + 0.0160), mat=metal_dark)
    add_cube("PC_UsbC", (0.012, 0.005, 0.0045), (-0.054, -0.050, ez + 0.0060), mat=metal, bevel=0.0004)
    add_cube("PC_Ram", (0.007, 0.038, 0.0034), (-0.008, 0.026, ez + 0.0058), mat=black)
    add_cube("PC_Cap1", (0.007, 0.007, 0.0052), (-0.068, 0.030, ez + 0.0063), mat=metal_dark)
    add_cube("ESP32_Board", (0.070, 0.038, 0.0024), (0.038, -0.026, ez + 0.0050), mat=pcb2_mat, bevel=0.0004)
    add_cube("ESP32_Shield", (0.032, 0.023, 0.0036), (0.044, -0.027, ez + 0.0078), mat=metal, bevel=0.0006)
    for i in range(3):
        add_cube(f"ESP32_Ant{i}", (0.0026, 0.015, 0.0014), (0.008, -0.026, ez + 0.0068), mat=gold)
    for i in range(9):
        add_cube(f"ESP32_PinL{i}", (0.0026, 0.0040, 0.0032), (0.009 + i * 0.0074, -0.0455, ez + 0.0064), mat=gold)
        add_cube(f"ESP32_PinR{i}", (0.0026, 0.0040, 0.0032), (0.009 + i * 0.0074, -0.0065, ez + 0.0064), mat=gold)
    add_cube("ESP32_LED", (0.0042, 0.0042, 0.0022), (0.068, -0.010, ez + 0.0064), mat=led)
    for i, (cx, cy) in enumerate([(0.020, 0.040), (0.034, 0.040), (0.050, 0.040), (-0.068, -0.036), (0.010, 0.012)]):
        add_cube(f"Chip{i}", (0.008, 0.008, 0.0032), (cx, cy, ez + 0.0046), mat=black)

    add_area("KeyTop", (-0.78, -0.45, 0.62), (0.0, 0.0, base_z + 0.12), 5.0, (0.84, 0.92, 1.0), size=0.42, size_y=0.60)
    add_area("TopStrip", (0.02, 0.30, 0.78), (0.0, 0.02, base_z + 0.22), 7.0, (0.84, 0.92, 1.0), size=0.5, size_y=0.045)
    add_area("RimBlue", (0.50, 0.50, 0.44), (0.0, 0.0, base_z + 0.12), 12.0, (0.12, 0.38, 1.0), size=0.2, size_y=0.55)
    add_area("FillFront", (0.25, -0.72, 0.34), (0.0, 0.0, base_z + 0.045), 1.4, (0.48, 0.66, 1.0), size=0.5, size_y=0.35)
    add_area("CavityKey", (0.10, -0.38, 0.66), (0.0, 0.0, ez + 0.008), 5.0, (0.86, 0.93, 1.0), size=0.30, size_y=0.22)
    add_camera("Cam", (0.33, -0.78, 0.62), (0.0, 0.0, base_z + 0.125), lens=55.0, fstop=7.1, focus=(0.0, 0.0, base_z + 0.09))


def shot_05(scene, res, samples):
    """Studio - boite refermee, la lumiere bleue s'echappe des ouvertures et de la jointure."""
    studio_base("miles_dark_studio", strength=1.0, floor_rough=0.12)
    top = add_pedestal(top_z=0.03, radius=0.24, ring=False)
    pla = make_pla()
    box = load_box(loc=(0.0, 0.0, top), rot_z=-30.0, mat=pla, name="BoxIgnite")
    add_emissive_seam(box["root"], strength=6.0, color=(0.05, 0.30, 1.0), thickness=0.0010)
    add_area("KeySoft", (-0.78, -0.42, 0.56), (0.0, 0.0, top + 0.05), 11.0, (0.82, 0.91, 1.0), size=0.42, size_y=0.62)
    add_area("RimBlue", (0.46, 0.48, 0.34), (0.0, 0.0, top + 0.05), 28.0, (0.12, 0.38, 1.0), size=0.18, size_y=0.55)
    add_point("BlueSpill", (0.0, 0.0, top + 0.13), 0.30, (0.12, 0.38, 1.0), radius=0.06)
    add_camera("Cam", (0.26, -0.78, 0.30), (0.0, 0.0, top + 0.06), lens=62.0, fstop=4.5, focus=(0.0, 0.0, top + 0.06))


def shot_06(scene, res, samples):
    """Nature - la boite posee sur une table de pierre parmi les plantes."""
    setup_world("kloofendal_48d_partly_cloudy_puresky", strength=0.70, cam="hdri", rot_z=115.0)
    # haie vegetale floue en arriere-plan (bokeh vert)
    hedge = make_noisy_mat("Hedge", (0.006, 0.020, 0.008), (0.050, 0.115, 0.034), 0.82, 0.92, scale=2.6, detail=7.0, bump=0.55, bump_dist=0.09)
    add_plane("Hedge", (6.0, 2.6), (0.0, 2.05, 0.75), rot=(math.radians(90.0), 0.0, 0.0), mat=hedge)
    # table de pierre (dessus a z=0)
    stone = make_noisy_mat("Travertine", (0.26, 0.225, 0.18), (0.56, 0.50, 0.41), 0.42, 0.62, scale=2.2, detail=6.0, bump=0.10, bump_dist=0.004)
    add_cube("StoneTop", (2.2, 0.95, 0.075), (0.0, -0.02, -0.0375), mat=stone, bevel=0.006, segs=3)
    add_cube("StoneLegL", (0.10, 0.70, 0.70), (-0.82, 0.0, -0.42), mat=stone, bevel=0.008)
    add_cube("StoneLegR", (0.10, 0.70, 0.70), (0.82, 0.0, -0.42), mat=stone, bevel=0.008)
    pla = make_pla()
    load_box(loc=(0.02, 0.00, 0.0), rot_z=-22.0, mat=pla, name="BoxNature")

    p1 = MODELS / "potted_plant_01" / "potted_plant_01.gltf"
    p2 = MODELS / "potted_plant_02" / "potted_plant_02.gltf"
    p4 = MODELS / "potted_plant_04" / "potted_plant_04.gltf"
    if p2.exists():
        import_asset(p2, "PlantLeafy", (-0.40, 0.25, 0.0), rot_z=-35.0, scale=1.00)
    if p1.exists():
        import_asset(p1, "PlantTall", (0.41, 0.30, 0.0), rot_z=30.0, scale=0.56)
    if p4.exists():
        import_asset(p4, "PlantAloe", (0.30, -0.14, 0.0), rot_z=20.0, scale=1.00)
    slate = principled("SlateTray", color=(0.038, 0.041, 0.048), rough=0.42)
    add_cube("Tray", (0.27, 0.245, 0.007), (0.02, 0.0, 0.0035), mat=slate, bevel=0.003, segs=2)

    add_area("SunRim", (-1.25, 1.05, 1.35), (0.02, 0.02, 0.08), 95.0, (1.0, 0.82, 0.58), size=0.30)
    add_area("BlueFill", (1.0, -0.85, 0.58), (0.02, 0.0, 0.06), 7.0, (0.25, 0.48, 1.0), size=0.6, size_y=0.5)
    add_area("SoftFront", (0.1, -1.4, 0.85), (0.02, 0.0, 0.05), 13.0, (0.90, 0.94, 1.0), size=0.9, size_y=0.6)
    add_camera("Cam", (0.11, -1.42, 0.28), (0.0, 0.04, 0.13), lens=56.0, fstop=2.2, focus=(0.02, 0.0, 0.04))


def build_laptop(loc, rot_z=0.0, scale=1.0):
    """Laptop moderne procedural (base alu + ecran avec UI emmissive)."""
    root = bpy.data.objects.new("Laptop_root", None)
    bpy.context.scene.collection.objects.link(root)
    root.location = loc
    root.rotation_euler = (0.0, 0.0, math.radians(rot_z))
    root.scale = (scale, scale, scale)
    alu = principled("LaptopAlu", color=(0.42, 0.44, 0.48), rough=0.32, metal=0.9)
    alu_dark = principled("LaptopAluDark", color=(0.05, 0.055, 0.065), rough=0.4, metal=0.6)
    screen_mat = principled("LaptopScreen", color=(0.004, 0.006, 0.014), rough=0.16, metal=0.0, emission=(0.010, 0.024, 0.070), emission_strength=1.0)
    ui_mat = emission_mat("LaptopUI", (0.35, 0.62, 1.0), 1.8)
    ui_mat2 = emission_mat("LaptopUI2", (0.80, 0.90, 1.0), 1.5)

    base = add_cube("LaptopBase", (0.33, 0.225, 0.011), (0.0, 0.0, 0.0055), mat=alu, bevel=0.003, segs=3)
    base.parent = root
    kb = add_cube("LaptopKB", (0.29, 0.12, 0.0015), (0.0, 0.028, 0.0120), mat=alu_dark, bevel=0.0005)
    kb.parent = root
    pad = add_cube("LaptopPad", (0.09, 0.055, 0.0010), (0.0, -0.065, 0.0116), mat=alu, bevel=0.0005)
    pad.parent = root
    # ecran incline (charniere a l'arriere)
    hinge = bpy.data.objects.new("LaptopHinge", None)
    bpy.context.scene.collection.objects.link(hinge)
    hinge.parent = root
    hinge.location = (0.0, 0.1125, 0.011)
    hinge.rotation_euler = (math.radians(76.0), 0.0, 0.0)
    # dans le repere du hinge : l'ecran monte en Y local (X largeur, Y hauteur, Z epaisseur)
    lid = add_cube("LaptopLid", (0.33, 0.215, 0.006), (0.0, 0.1075, 0.003), mat=alu, bevel=0.0025, segs=3)
    lid.parent = hinge
    disp = add_plane("LaptopDisplay", (0.305, 0.190), (0.0, 0.1075, 0.0062), mat=screen_mat)
    disp.parent = hinge
    # UI : barre laterale + lignes de "code"
    for i in range(7):
        w = 0.10 + 0.05 * ((i * 37) % 5) / 4.0
        ln = add_cube(f"UI_line{i}", (w, 0.0045, 0.0004), (-0.13 + w / 2.0, 0.155 - i * 0.0125, 0.0068), mat=ui_mat if i % 3 else ui_mat2)
        ln.parent = hinge
    side = add_cube("UI_side", (0.006, 0.17, 0.0004), (-0.143, 0.1075, 0.0068), mat=ui_mat2)
    side.parent = hinge
    return root


def shot_07(scene, res, samples):
    """Bureau - desk moderne, laptop, boite, lumiere de fin de journee."""
    setup_world("photo_studio_loft_hall", strength=1.0, cam="hdri", rot_z=float(os.environ.get("V3_ROTZ7", "300")))
    wood = make_noisy_mat("DeskWood", (0.055, 0.032, 0.018), (0.14, 0.082, 0.044), 0.26, 0.38, scale=7.0, detail=6.0, bump=0.035, bump_dist=0.002,
                          coat=0.18, coat_rough=0.18, stretch=(1.3, 10.0, 3.0))
    add_cube("DeskTop", (1.85, 0.86, 0.038), (0.0, 0.0, -0.019), mat=wood, bevel=0.006, segs=3)
    leg_mat = principled("DeskSteel", color=(0.018, 0.020, 0.025), rough=0.35, metal=0.8)
    for sx in (-0.82, 0.82):
        add_cube(f"DeskLeg{sx}", (0.045, 0.70, 0.70), (sx, 0.0, -0.37), mat=leg_mat, bevel=0.004)
    add_cube("DeskBar", (1.64, 0.04, 0.05), (0.0, 0.30, -0.33), mat=leg_mat, bevel=0.003)

    pla = make_pla()
    load_box(loc=(0.17, 0.02, 0.0), rot_z=-27.0, mat=pla, name="BoxOffice")
    build_laptop((-0.34, 0.08, 0.0), rot_z=22.0, scale=1.0)
    p4 = MODELS / "potted_plant_04" / "potted_plant_04.gltf"
    if p4.exists():
        import_asset(p4, "PlantDesk", (0.46, 0.16, 0.0), rot_z=15.0, scale=1.0)
    leather = principled("Notebook", color=(0.035, 0.040, 0.055), rough=0.55)
    add_cube("Notebook", (0.15, 0.21, 0.014), (-0.40, -0.17, 0.007), rot=(0.0, 0.0, math.radians(-14.0)), mat=leather, bevel=0.003)
    add_cube("Pen", (0.006, 0.145, 0.006), (-0.33, -0.19, 0.017), rot=(0.0, 0.0, math.radians(20.0)), mat=principled("PenMetal", (0.12, 0.13, 0.16), 0.25, 0.9), bevel=0.002)
    mug_mat = principled("Mug", color=(0.55, 0.54, 0.52), rough=0.30, coat=0.2)
    add_cyl("Mug", 0.038, 0.090, (0.00, 0.25, 0.045), mat=mug_mat, verts=64, bevel=0.004, segs=3)

    add_area("WindowKey", (-1.35, -0.35, 0.95), (0.0, 0.0, 0.05), 65.0, (1.0, 0.94, 0.86), size=1.1, size_y=0.9)
    add_area("BlueRim", (0.70, 0.55, 0.38), (0.12, 0.02, 0.05), 22.0, (0.16, 0.42, 1.0), size=0.4, size_y=0.5)
    add_area("TopSoft", (0.1, -0.2, 0.95), (0.05, 0.02, 0.04), 12.0, (0.86, 0.92, 1.0), size=0.7, size_y=0.35)
    add_area("FillRight", (0.7, -0.9, 0.5), (0.1, 0.02, 0.05), 12.0, (0.72, 0.84, 1.0), size=0.7, size_y=0.45)
    add_camera("Cam", (0.08, -1.22, 0.25), (-0.01, 0.03, 0.085), lens=44.0, fstop=2.8, focus=(0.10, 0.02, 0.04))


def shot_08(scene, res, samples):
    """Salon - lumiere chaude du soir, boite sur table basse, reflet MILES projete sur le mur."""
    setup_world("photo_studio_loft_hall", strength=0.18, cam="color", cam_col=(0.006, 0.008, 0.016), rot_z=40.0)
    floor_z = -0.49
    parquet = make_noisy_mat("Parquet", (0.10, 0.055, 0.030), (0.26, 0.15, 0.08), 0.28, 0.42, scale=14.0, detail=5.0,
                             bump=0.04, bump_dist=0.002, coat=0.12, coat_rough=0.25, stretch=(1.0, 14.0, 2.0))
    add_plane("Floor", (8.0, 8.0), (0.0, 0.4, floor_z), mat=parquet)
    rug = make_noisy_mat("Rug", (0.24, 0.21, 0.18), (0.40, 0.37, 0.32), 0.92, 0.98, scale=60.0, detail=3.0, bump=0.35, bump_dist=0.003)
    add_plane("Rug", (2.3, 1.6), (0.0, 0.05, floor_z + 0.004), mat=rug)
    wall = make_noisy_mat("WallWarm", (0.14, 0.105, 0.082), (0.24, 0.185, 0.145), 0.82, 0.92, scale=7.0, detail=4.0, bump=0.025, bump_dist=0.003)
    add_cube("BackWall", (7.0, 0.12, 3.4), (0.0, 1.62, floor_z + 1.7), mat=wall)
    add_cube("SideWallL", (0.12, 5.0, 3.4), (-2.4, 0.5, floor_z + 1.7), mat=wall)
    add_cube("Baseboard", (6.0, 0.03, 0.11), (0.0, 1.545, floor_z + 0.055), mat=principled("Baseboard", (0.05, 0.045, 0.04), 0.5))

    ct = MODELS / "coffee_table_round_01" / "coffee_table_round_01.gltf"
    if ct.exists():
        root, bb = import_asset(ct, "CoffeeTable", (0.0, 0.03, floor_z + 0.004), rot_z=0.0, scale=1.0)
        top_z = bb[1].z
        root.location.z += (0.0 - top_z)
        bpy.context.view_layer.update()
    pla = make_pla()
    box = load_box(loc=(0.02, 0.015, 0.0), rot_z=-28.0, mat=pla, name="BoxLiving")
    add_emissive_seam(box["root"], strength=3.6)

    sofa = MODELS / "sofa_02" / "sofa_02.gltf"
    if sofa.exists():
        import_asset(sofa, "Sofa", (0.0, 0.92, floor_z + 0.004), rot_z=0.0, scale=1.0)
    p2 = MODELS / "potted_plant_02" / "potted_plant_02.gltf"
    if p2.exists():
        import_asset(p2, "PlantLiving", (0.88, 0.74, floor_z + 0.004), rot_z=-20.0, scale=0.92)
    p1 = MODELS / "potted_plant_01" / "potted_plant_01.gltf"
    if p1.exists():
        import_asset(p1, "PlantCorner", (-0.95, 1.02, floor_z + 0.004), rot_z=25.0, scale=0.72)

    # table d'appoint + lampe de table chaude (gauche, dans le cadre)
    sx, sy = -0.64, 0.50
    side_mat = principled("SideTable", color=(0.035, 0.030, 0.026), rough=0.42, metal=0.3)
    add_cyl("SideTableTop", 0.155, 0.022, (sx, sy, floor_z + 0.47), mat=side_mat, verts=72, bevel=0.005)
    add_cyl("SideTableStem", 0.016, 0.45, (sx, sy, floor_z + 0.235), mat=side_mat, verts=32)
    add_cyl("SideTableFoot", 0.11, 0.018, (sx, sy, floor_z + 0.013), mat=side_mat, verts=72, bevel=0.004)
    lamp_top = floor_z + 0.481
    lamp_metal = principled("LampMetal", color=(0.08, 0.07, 0.06), rough=0.32, metal=0.9)
    add_cyl("LampBase", 0.055, 0.020, (sx, sy, lamp_top + 0.010), mat=lamp_metal, verts=64, bevel=0.004)
    add_cyl("LampPole", 0.009, 0.15, (sx, sy, lamp_top + 0.030 + 0.075), mat=lamp_metal, verts=32)
    shade_mat = principled("LampShade", color=(0.78, 0.58, 0.36), rough=0.85, emission=(1.0, 0.50, 0.20), emission_strength=0.55)
    bpy.ops.mesh.primitive_cone_add(vertices=96, radius1=0.125, radius2=0.085, depth=0.155, location=(sx, sy, lamp_top + 0.235))
    shade = bpy.context.object
    shade.name = "LampShade"
    shade.data.materials.append(shade_mat)
    for p in shade.data.polygons:
        p.use_smooth = True
    lamp_bulb = emission_mat("LampBulb", (1.0, 0.60, 0.28), 7.0)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.026, location=(sx, sy, lamp_top + 0.215))
    bulb = bpy.context.object
    bulb.name = "LampBulbObj"
    bulb.data.materials.append(lamp_bulb)
    add_point("LampLight", (sx, sy, lamp_top + 0.22), 13.0, (1.0, 0.56, 0.28), radius=0.05)

    add_area("WarmKey", (-0.72, 0.10, 0.42), (0.0, 0.15, 0.05), 46.0, (1.0, 0.58, 0.30), size=0.50, size_y=0.45)
    add_area("CoolRim", (1.25, 0.45, 0.50), (0.02, 0.03, 0.04), 22.0, (0.24, 0.44, 1.0), size=0.45, size_y=0.4)
    add_area("FrontSoft", (0.15, -1.2, 0.45), (0.02, 0.10, 0.06), 5.0, (0.90, 0.66, 0.46), size=0.8, size_y=0.5)
    add_camera("Cam", (0.30, -1.46, 0.20), (0.02, 0.42, 0.10), lens=41.0, fstop=2.8, focus=(0.02, 0.02, 0.04))

    from bpy_extras.object_utils import world_to_camera_view
    scene.render.resolution_x, scene.render.resolution_y = res
    bpy.context.view_layer.update()
    cam = scene.camera
    pts = {"wall_tl": (-0.50, 1.555, 0.64), "wall_tr": (0.18, 1.555, 0.64), "wall_br": (0.18, 1.555, 0.35), "wall_bl": (-0.50, 1.555, 0.35),
           "box": (0.02, 0.015, 0.03), "lamp": (sx, sy, lamp_top + 0.22)}
    out = {}
    for k, pt in pts.items():
        v = world_to_camera_view(scene, cam, Vector(pt))
        out[k] = [float(v.x), float(1.0 - v.y)]
    meta = BUILD / "lookdev" / "meta_shot08.json"
    meta.parent.mkdir(parents=True, exist_ok=True)
    meta.write_text(json.dumps(out, indent=1), encoding="utf-8")


def shot_09(scene, res, samples):
    """Studio contraste - les lettres MILES chrome bleu se reforment, vue 3/4 orbitale."""
    studio_base("miles_dark_studio", strength=1.25, floor_rough=0.10)
    mat = make_chrome("ChromeBlue2", (0.30, 0.44, 0.90), 0.022)
    load_letters(loc=(0.0, 0.0, 0.66), rot=(0.0, 0.0, 9.0), scale=1.0, mat=mat, name="MilesWord9")
    add_camera("Cam", (2.30, -4.30, 1.22), (0.0, 0.0, 0.64), lens=50.0, fstop=4.0, focus=(0.0, 0.0, 0.66))


SHOTS = {
    1: shot_01, 2: shot_02, 3: shot_03, 4: shot_04, 5: shot_05,
    6: shot_06, 7: shot_07, 8: shot_08, 9: shot_09,
}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--shots", default="1")
    ap.add_argument("--res", default="1600x900")
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--prefix", default="shot")
    args = ap.parse_args(argv)
    rx, ry = (int(v) for v in args.res.lower().split("x"))
    ids = []
    for tok in args.shots.split(","):
        tok = tok.strip()
        if "-" in tok:
            a, b = tok.split("-")
            ids.extend(range(int(a), int(b) + 1))
        elif tok:
            ids.append(int(tok))
    OUT.mkdir(parents=True, exist_ok=True)
    for sid in ids:
        t0 = time.time()
        reset_scene()
        scene = bpy.context.scene
        scene.render.fps = 120
        setup_cycles(scene, (rx, ry), args.samples)
        SHOTS[sid](scene, (rx, ry), args.samples)
        out_path = OUT / f"{args.prefix}{sid:02d}.exr"
        scene.render.filepath = str(out_path)
        bpy.ops.render.render(write_still=True)
        print(f"LOOKDEV_OK shot={sid} in {time.time() - t0:.1f}s -> {out_path}")


if __name__ == "__main__":
    main()

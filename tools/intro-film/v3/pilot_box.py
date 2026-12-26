"""MILES v3.1 - plan pilote : hero boite (plan 3) photorealiste.

Refonte du look-dev v3.0 :
- PLA cobalt profond avec couches d'impression 0,2 mm reelles (procedural objet, metres),
  micro-grain, zits, smudges de rugosite, variation de teinte, coat satine ;
- studio photo : cyc sombre, sol reflechissant, socle ardoise, softboxes emissives a degrade
  (cachees camera, visibles reflets/diffus), drapeau noir, rim bleu, kicker violet ;
- camera 85 mm f/6.3, DOF doux.

Usage : blender -b -P tools/intro-film/v3/pilot_box.py -- [--res 1280x720] [--samples 64]
        [--out build/v3/pilot/pilot_box_v1.exr] [--crop]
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

OUTDIR = L.BUILD / "pilot"


# --------------------------------------------------------------------------
def math_node(nt, op, a=None, b=None, c=None, clamp=False):
    n = nt.nodes.new("ShaderNodeMath")
    n.operation = op
    n.use_clamp = clamp
    for i, v in enumerate([a, b, c]):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = float(v)
        else:
            nt.links.new(v, n.inputs[i])
    return n.outputs[0]


def noise_node(nt, vec, scale, detail=3.0, rough=0.55, distortion=0.0):
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = rough
    n.inputs["Distortion"].default_value = distortion
    nt.links.new(vec, n.inputs["Vector"])
    return n


def map_range(nt, val, fmin, fmax, tmin, tmax, smooth=False, clamp=True):
    n = nt.nodes.new("ShaderNodeMapRange")
    if smooth:
        n.interpolation_type = "SMOOTHSTEP"
    n.clamp = clamp
    n.inputs["From Min"].default_value = fmin
    n.inputs["From Max"].default_value = fmax
    n.inputs["To Min"].default_value = tmin
    n.inputs["To Max"].default_value = tmax
    nt.links.new(val, n.inputs["Value"])
    return n.outputs["Result"]


def make_pla_hero(name="PLA_MilesBlueHero"):
    """Bleu cobalt satine, couches d'impression 0,2 mm + zits + micro-grain + smudges (coords objet, metres)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    L.set_in(bsdf, "Metallic", 0.0)
    L.set_in(bsdf, "IOR", 1.46)
    L.set_in(bsdf, "Specular IOR Level", 0.52)
    L.set_in(bsdf, ["Coat Weight", "Clearcoat"], 0.42)
    L.set_in(bsdf, ["Coat Roughness", "Clearcoat Roughness"], 0.14)

    geo = nt.nodes.new("ShaderNodeNewGeometry")
    obj = geo.outputs["Position"]
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(obj, sep.inputs[0])

    # --- couches d'impression : z / 0.0002 m (0.2 mm) + wobble +/- 0.35 couche
    nw = noise_node(nt, obj, 26.0, 2.0, 0.55)
    wob = map_range(nt, nw.outputs["Fac"], 0.0, 1.0, -0.42, 0.42)
    z_layers = math_node(nt, "MULTIPLY", sep.outputs["Z"], 4000.0)
    z_w = math_node(nt, "ADD", z_layers, wob)
    ang = math_node(nt, "MULTIPLY", z_w, 2.0 * math.pi)
    cosv = math_node(nt, "COSINE", ang)
    layers = math_node(nt, "MULTIPLY_ADD", cosv, 0.5, 0.5)          # 0..1
    # profil de couche adouci (plus realiste qu'une sinus pure)
    layers_s = math_node(nt, "POWER", layers, 1.35)

    # --- zits / sur-epaisseurs locales (echelle ~ 2-4 mm)
    nz = noise_node(nt, obj, 78.0, 3.0, 0.5)
    zits = map_range(nt, nz.outputs["Fac"], 0.685, 0.78, 0.0, 1.0, smooth=True)
    # --- micro-grain (0,15-0,3 mm)
    ng = noise_node(nt, obj, 1100.0, 2.0, 0.5)
    ng2 = noise_node(nt, obj, 320.0, 3.0, 0.55)
    micro = math_node(nt, "MULTIPLY_ADD", ng.outputs["Fac"], 0.65, None)
    micro = math_node(nt, "ADD", math_node(nt, "MULTIPLY", ng.outputs["Fac"], 0.65), math_node(nt, "MULTIPLY", ng2.outputs["Fac"], 0.35))

    # hauteur combinee couches + zits
    h_big = math_node(nt, "ADD", math_node(nt, "MULTIPLY", layers_s, 0.85), math_node(nt, "MULTIPLY", zits, 0.85))

    b1 = nt.nodes.new("ShaderNodeBump")
    b1.inputs["Strength"].default_value = 0.45
    b1.inputs["Distance"].default_value = 0.00006
    nt.links.new(micro, b1.inputs["Height"])
    b2 = nt.nodes.new("ShaderNodeBump")
    b2.inputs["Strength"].default_value = 1.0
    b2.inputs["Distance"].default_value = 0.00080
    nt.links.new(h_big, b2.inputs["Height"])
    nt.links.new(b1.outputs["Normal"], b2.inputs["Normal"])
    nt.links.new(b2.outputs["Normal"], bsdf.inputs["Normal"])

    # --- rugosite : smudges grandes taches + variation fine
    sm = noise_node(nt, obj, 11.0, 4.0, 0.62)
    sm_r = map_range(nt, sm.outputs["Fac"], 0.30, 0.72, 0.15, 0.32)
    fine = noise_node(nt, obj, 190.0, 3.0, 0.55)
    rough = math_node(nt, "ADD", sm_r, map_range(nt, fine.outputs["Fac"], 0.0, 1.0, -0.045, 0.055), clamp=True)
    nt.links.new(rough, bsdf.inputs["Roughness"])
    coat_r = map_range(nt, sm.outputs["Fac"], 0.30, 0.72, 0.05, 0.15)
    L.set_in(bsdf, ["Coat Roughness", "Clearcoat Roughness"], None) if False else None
    s = bsdf.inputs.get("Coat Roughness") or bsdf.inputs.get("Clearcoat Roughness")
    if s is not None:
        nt.links.new(coat_r, s)

    # --- couleur : cobalt profond avec variation douce (pas de bleu primaire sature)
    tone = noise_node(nt, obj, 2.4, 3.0, 0.55)
    tone2 = noise_node(nt, obj, 16.0, 3.0, 0.55)
    mixn = math_node(nt, "ADD", math_node(nt, "MULTIPLY", tone.outputs["Fac"], 0.65), math_node(nt, "MULTIPLY", tone2.outputs["Fac"], 0.35))
    col = nt.nodes.new("ShaderNodeMixRGB")
    col.blend_type = "MIX"
    col.inputs[1].default_value = (0.0050, 0.016, 0.30, 1.0)      # cobalt profond
    col.inputs[2].default_value = (0.0110, 0.030, 0.44, 1.0)       # cobalt plus clair
    nt.links.new(map_range(nt, mixn, 0.32, 0.68, 0.0, 1.0), col.inputs[0])
    # assombrit tres legerement les creux des couches (la matiere s'accumule)
    crev = map_range(nt, layers_s, 0.0, 1.0, 0.90, 1.03)
    mul = nt.nodes.new("ShaderNodeMixRGB")
    mul.blend_type = "MULTIPLY"
    mul.inputs[0].default_value = 1.0
    nt.links.new(col.outputs["Color"], mul.inputs[1])
    comb = nt.nodes.new("ShaderNodeCombineColor")
    for i in range(3):
        nt.links.new(crev, comb.inputs[i])
    nt.links.new(comb.outputs["Color"], mul.inputs[2])
    nt.links.new(mul.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def add_softbox(name, loc, target, w, h, color, strength, grad="Y", lo=0.35, hi=1.0, hidden=True):
    """Plan emetteur a degrade (softbox physique, cache camera, visible reflets/diffus)."""
    mat = bpy.data.materials.new(name + "_mat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "EASE"
    e0, e1 = ramp.color_ramp.elements[0], ramp.color_ramp.elements[1]
    axis = "Y" if grad == "Y" else "X"
    if axis == "X":
        # generated X va de 0 a 1 ; Y aussi
        pass
    e0.position = 0.0
    e1.position = 1.0
    g = map_range(nt, sep.outputs[axis], 0.0, 1.0, 0.0, 1.0)
    # eco -> direct via math: facteur = lo + (hi-lo)*g
    fac = math_node(nt, "MULTIPLY_ADD", g, hi - lo, lo)
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    # couleur = color * fac
    mx = nt.nodes.new("ShaderNodeMixRGB")
    mx.blend_type = "MULTIPLY"
    mx.inputs[0].default_value = 1.0
    mx.inputs[1].default_value = (*color, 1.0)
    # facteur -> couleur grise
    comb = nt.nodes.new("ShaderNodeCombineColor")
    for i in range(3):
        nt.links.new(fac, comb.inputs[i])
    nt.links.new(comb.outputs["Color"], mx.inputs[2])
    nt.links.new(mx.outputs["Color"], em.inputs["Color"])
    em.inputs["Strength"].default_value = strength
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    ob = L.add_plane(name, (w, h), loc, mat=mat)
    ob.rotation_euler = L.look_at_quat(loc, target).to_euler("XYZ")
    if hidden:
        ob.visible_camera = False
    return ob


def add_black_flag(name, loc, target, w, h):
    mat = L.principled(name + "_mat", color=(0.004, 0.004, 0.005), rough=1.0, spec=0.05)
    ob = L.add_plane(name, (w, h), loc, mat=mat)
    ob.rotation_euler = L.look_at_quat(loc, target).to_euler("XYZ")
    ob.visible_camera = False
    return ob


def build_cyc(floor_z=0.0, radius=0.55, wall_y=0.85, wall_top=3.2, half_w=5.0):
    """Cyclorama : sol plan + quart de cylindre + mur, maillage souple."""
    mat = L.principled("CycWall", color=(0.0024, 0.0038, 0.011), rough=0.68, spec=0.30)
    prof = []
    # arc : centre (wall_y - radius, floor_z + radius) ; demarre au sol
    cy, cz = wall_y - radius, floor_z + radius
    prof.append((cy, floor_z))
    steps = 20
    for i in range(steps + 1):
        a = (math.pi / 2.0) * i / steps
        prof.append((cy + radius * math.sin(a), cz - radius * math.cos(a)))
    prof.append((wall_y, wall_top))
    verts, faces = [], []
    nx = 8
    for ix in range(nx + 1):
        x = -half_w + (2 * half_w) * ix / nx
        for (y, z) in prof:
            verts.append((x, y, z))
    np = len(prof)
    for ix in range(nx):
        for ip in range(np - 1):
            a = ix * np + ip
            b = (ix + 1) * np + ip
            c = (ix + 1) * np + ip + 1
            d = ix * np + ip + 1
            faces.append((a, b, c, d))
    me = bpy.data.meshes.new("CycMesh")
    me.from_pydata(verts, [], faces)
    me.update()
    ob = bpy.data.objects.new("Cyc", me)
    bpy.context.scene.collection.objects.link(ob)
    ob.data.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def build_pilot(res=(1280, 720), samples=64):
    L.reset_scene()
    scene = bpy.context.scene
    L.setup_cycles(scene, res, samples, threshold=0.0)
    cy = scene.cycles
    cy.use_adaptive_sampling = False
    # reglages Cycles proches Squirrel View
    for attr, val in [("max_bounces", 7), ("diffuse_bounces", 3), ("glossy_bounces", 3), ("transmission_bounces", 4),
                      ("transparent_max_bounces", 6), ("volume_bounces", 0), ("caustics_reflective", False),
                      ("caustics_refractive", False), ("sample_clamp_indirect", 6.0), ("blur_glossy", 0.5)]:
        try:
            setattr(cy, attr, val)
        except Exception as exc:
            print("CYCLES_ATTR_SKIP", attr, exc)
    try:
        cy.use_light_tree = False
    except Exception:
        pass
    try:
        cy.denoising_prefilter = "ACCURATE"
        cy.denoising_quality = "HIGH"
    except Exception:
        pass

    # monde : HDRI sombre faible pour l'ambiance + reflets residuels
    L.setup_world("miles_dark_studio", strength=0.48, cam="color", cam_col=(0.0020, 0.0038, 0.012), cam_strength=1.0)

    # sol reflechissant + cyc
    floor_mat = L.make_noisy_mat("PilotFloor", (0.006, 0.009, 0.020), (0.012, 0.017, 0.034), 0.14, 0.24, scale=3.0, detail=3.0)
    L.add_plane("Floor", (30.0, 30.0), (0.0, 0.0, 0.0), mat=floor_mat)
    build_cyc(floor_z=0.0, radius=0.55, wall_y=0.95, wall_top=3.4, half_w=6.0)

    # socle ardoise sombre (top z = 0.038)
    top_z = 0.038
    plinth_mat = L.make_noisy_mat("PlinthSlate", (0.012, 0.015, 0.022), (0.030, 0.036, 0.052), 0.22, 0.40,
                                  scale=14.0, detail=6.0, bump=0.10, bump_dist=0.0012, coat=0.25, coat_rough=0.18)
    L.add_cyl("Plinth", 0.26, top_z, (0.0, 0.0, top_z / 2.0), mat=plinth_mat, verts=192, bevel=0.004, segs=5)

    # boite hero
    pla = make_pla_hero()
    box = L.load_box(loc=(0.0, 0.0, top_z), rot_z=-28.0, mat=pla, name="BoxHero")
    # surepaisseur de bevel : legerement plus doux sur le corps
    for o in (box["body"], box["lid"]):
        for m in list(o.modifiers):
            if m.type == "BEVEL":
                m.segments = 3 if o is box["body"] else 2
    target = Vector((0.0, 0.0, top_z + 0.035))

    # ---- studio : softboxes emissives a degrade + drapeaux noirs ----
    add_softbox("KeySoft", (-0.66, -0.34, 0.62), target, 0.46, 0.78, (1.0, 0.97, 0.93), 70.0, grad="Y", lo=0.24, hi=1.0)
    add_softbox("FrontStrip", (-0.26, -0.86, 0.40), target, 0.050, 0.52, (0.96, 0.98, 1.0), 95.0, grad="Y", lo=0.35, hi=1.0)
    add_softbox("TopStrip", (-0.04, 0.02, 0.80), target, 0.52, 0.045, (0.95, 0.97, 1.0), 80.0, grad="X", lo=0.40, hi=1.0)
    add_softbox("RimBlue", (0.42, 0.40, 0.40), target, 0.090, 0.50, (0.08, 0.35, 1.0), 90.0, grad="Y", lo=0.4, hi=1.0)
    add_softbox("WarmKick", (-0.42, 0.30, 0.20), target, 0.070, 0.34, (1.0, 0.50, 0.22), 46.0, grad="Y", lo=0.35, hi=1.0)
    add_softbox("KickerViolet", (-0.52, 0.32, 0.40), target, 0.12, 0.46, (0.42, 0.26, 1.0), 10.0, grad="Y", lo=0.35, hi=1.0)
    add_softbox("SideStripR", (0.58, -0.52, 0.42), target, 0.045, 0.46, (0.95, 0.97, 1.0), 75.0, grad="Y", lo=0.35, hi=1.0)
    add_softbox("BlueFillLow", (0.48, -0.50, 0.16), target, 0.40, 0.24, (0.10, 0.22, 0.70), 1.5, grad="Y", lo=0.6, hi=1.0)
    add_softbox("BgPool", (0.06, 0.62, 0.62), (0.0, 1.55, 0.62), 0.46, 0.34, (0.05, 0.17, 0.75), 14.0, grad="Y", lo=0.08, hi=1.0)
    add_black_flag("FlagR", (0.26, -0.36, 0.20), target, 0.22, 0.34)
    add_black_flag("FlagL", (-0.20, -0.22, 0.24), target, 0.14, 0.26)

    # ---- camera pub : 85 mm, 3/4 bas, f/6.3 ----
    L.add_camera("Cam", (0.36, -1.26, 0.238), (0.008, 0.0, top_z + 0.028), lens=85.0, fstop=6.3,
                 focus=(0.0, 0.0, top_z + 0.035))
    return scene


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--res", default="1280x720")
    ap.add_argument("--samples", type=int, default=64)
    ap.add_argument("--out", default=str(OUTDIR / "pilot_box_v1.exr"))
    ap.add_argument("--crop", action="store_true", help="rendu recadre 100% sur le monogramme/couvercle")
    args = ap.parse_args(argv)
    rx, ry = (int(v) for v in args.res.lower().split("x"))
    t0 = time.time()
    scene = build_pilot((rx, ry), args.samples)
    if args.crop:
        scene.render.use_border = True
        scene.render.use_crop_to_border = True
        scene.render.border_min_x, scene.render.border_max_x = 0.34, 0.76
        scene.render.border_min_y, scene.render.border_max_y = 0.42, 0.86
    out = Path(args.out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(out)
    bpy.ops.render.render(write_still=True)
    print(f"PILOT_OK in {time.time() - t0:.1f}s -> {out}")


if __name__ == "__main__":
    main()

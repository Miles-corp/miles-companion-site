"""MILES v3.1 - plan pilote : hero boite (plan 3) photorealiste - iteration v4.

Nouveautes v4 :
- coque reconstruite proprement (booleens fenetre + cavite, biseaux 1,4 mm 4 segments, normales dures)
  + couvercle GLB biseaute (monogramme M + ouvertures) ;
- PLA cobalt avec textures bakeees 4K/2K (build/v3/tex : smudges de rugosite, micro-rayures/poussieres,
  variation de teinte) en projection BOX + micro-couches d'impression en coordonnees monde ;
- studio : cyc sombre, sol reflechissant, socle ardoise, grandes softboxes a degrade, drapeaux noirs,
  rims chaud/froid, pool bleu sur le fond ;
- modes : hero (85 mm) et macro (100 mm, crop 100 % sur couvercle/coin).

Usage : blender -b -P tools/intro-film/v3/pilot_box.py -- [--mode hero|macro] [--res 1920x1080]
        [--samples 64] [--out build/v3/pilot/pilot_box_v4.exr]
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
TEXD = L.BUILD / "tex"
TILE_SCALE = 4.0  # tuile 0.25 m -> coords objet * 4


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


def load_img(path: Path, non_color=True):
    img = bpy.data.images.load(str(path))
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    return img


def make_pla_hero(name="PLA_MilesBlueHero"):
    """Bleu cobalt satine ; textures PLA bakeees (BOX) + micro-couches d'impression (monde)."""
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
    L.set_in(bsdf, ["Coat Weight", "Clearcoat"], 0.45)

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (TILE_SCALE, TILE_SCALE, TILE_SCALE)
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])

    def box_tex(fname, non_color=True):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = load_img(TEXD / fname, non_color)
        n.projection = "BOX"
        n.projection_blend = 0.22
        n.interpolation = "Cubic"
        nt.links.new(mapping.outputs["Vector"], n.inputs["Vector"])
        return n

    tex_rough = box_tex("pla_rough.png")
    tex_bump = box_tex("pla_bump.png")
    tex_col = box_tex("pla_color.png")

    # --- rugosite (calibree photos reelles : satin 0.26..0.42, coat 0.26)
    rough = map_range(nt, tex_rough.outputs["Color"], 0.0, 1.0, 0.26, 0.42)
    nt.links.new(rough, bsdf.inputs["Roughness"])
    coat_r = map_range(nt, tex_rough.outputs["Color"], 0.0, 1.0, 0.22, 0.10)
    s_in = bsdf.inputs.get("Coat Roughness") or bsdf.inputs.get("Clearcoat Roughness")
    if s_in is not None:
        nt.links.new(coat_r, s_in)
    L.set_in(bsdf, ["Coat Weight", "Clearcoat"], 0.28)

    # --- couleur : cobalt royal mesure sur photos (median lineaire ~0.006, 0.031, 0.32)
    col = nt.nodes.new("ShaderNodeMixRGB")
    col.blend_type = "MIX"
    col.inputs[1].default_value = (0.0042, 0.0210, 0.265, 1.0)
    col.inputs[2].default_value = (0.0105, 0.0440, 0.395, 1.0)
    nt.links.new(map_range(nt, tex_col.outputs["Color"], 0.0, 1.0, 0.0, 1.0), col.inputs[0])
    nt.links.new(col.outputs["Color"], bsdf.inputs["Base Color"])

    # --- bumps : micro texture bakee + structure d'impression reelle
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    pos = geo.outputs["Position"]
    nrm = geo.outputs["Normal"]
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(pos, sep.inputs[0])
    sn = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(nrm, sn.inputs[0])

    b1 = nt.nodes.new("ShaderNodeBump")
    b1.inputs["Strength"].default_value = 0.46
    b1.inputs["Distance"].default_value = 0.00020
    nt.links.new(tex_bump.outputs["Color"], b1.inputs["Height"])

    # cotes verticales : couches d'impression 0,25 mm (Z) + wobble
    nw = noise_node(nt, pos, 26.0, 2.0, 0.55)
    wob = map_range(nt, nw.outputs["Fac"], 0.0, 1.0, -0.42, 0.42)
    ang = math_node(nt, "MULTIPLY", math_node(nt, "ADD", math_node(nt, "MULTIPLY", sep.outputs["Z"], 4000.0), wob), 2.0 * math.pi)
    layers = math_node(nt, "POWER", math_node(nt, "MULTIPLY_ADD", math_node(nt, "COSINE", ang), 0.5, 0.5), 1.3)

    # dessus : stries d'infill diagonales 45 deg, pas 0,45 mm (x+y)*9876
    top_phase = math_node(nt, "ADD", sep.outputs["X"], sep.outputs["Y"])
    ang_t = math_node(nt, "MULTIPLY", math_node(nt, "MULTIPLY", top_phase, 9876.0), 2.0 * math.pi)
    diag = math_node(nt, "MULTIPLY_ADD", math_node(nt, "COSINE", ang_t), 0.5, 0.5)
    # masque faces horizontales (normale Z > 0.5)
    topmask = map_range(nt, sn.outputs["Z"], 0.35, 0.75, 0.0, 1.0, smooth=True)
    h_struct = layers  # stries diagonales desactivees (bruit OIDN) ; couches Z + micro-texture bakee
    b2 = nt.nodes.new("ShaderNodeBump")
    b2.inputs["Strength"].default_value = 0.62
    b2.inputs["Distance"].default_value = 0.00055
    nt.links.new(h_struct, b2.inputs["Height"])
    nt.links.new(b1.outputs["Normal"], b2.inputs["Normal"])
    nt.links.new(b2.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def add_softbox(name, loc, target, w, h, color, strength, grad="Y", lo=0.35, hi=1.0, hidden=True):
    mat = bpy.data.materials.new(name + "_mat")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    axis = "Y" if grad == "Y" else "X"
    g = map_range(nt, sep.outputs[axis], 0.0, 1.0, 0.0, 1.0)
    fac = math_node(nt, "MULTIPLY_ADD", g, hi - lo, lo)
    mx = nt.nodes.new("ShaderNodeMixRGB")
    mx.blend_type = "MULTIPLY"
    mx.inputs[0].default_value = 1.0
    mx.inputs[1].default_value = (*color, 1.0)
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


def build_cyc(floor_z=0.0, radius=0.55, wall_y=0.95, wall_top=3.4, half_w=6.0):
    mat = L.principled("CycWall", color=(0.0022, 0.0035, 0.010), rough=0.68, spec=0.30)
    prof = []
    cy, cz = wall_y - radius, floor_z + radius
    prof.append((cy, floor_z))
    steps = 20
    for i in range(1, steps + 1):
        a = (math.pi / 2.0) * i / steps
        prof.append((cy + radius * math.sin(a), cz - radius * math.cos(a)))
    prof.append((wall_y, wall_top))
    verts, faces = [], []
    nx = 8
    for ix in range(nx + 1):
        x = -half_w + (2 * half_w) * ix / nx
        for (y, z) in prof:
            verts.append((x, y, z))
    np_ = len(prof)
    for ix in range(nx):
        for ip in range(np_ - 1):
            a = ix * np_ + ip
            b = (ix + 1) * np_ + ip
            c = (ix + 1) * np_ + ip + 1
            d = ix * np_ + ip + 1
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


# --------------------------------------------------------------------------
def make_hero_body(pla_mat, inner_mat, loc=(0.0, 0.0, 0.0)):
    """Coque propre : 208 x 206 x 64 mm, fenetre avant 168 x 34 mm (30 mm de profondeur),
    cavite superieure pour le couvercle + ouvertures, biseaux 1,4 mm / 4 segments."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.0, 0.032))
    body = bpy.context.object
    body.name = "HeroBody"
    body.scale = (0.208, 0.206, 0.064)
    L.apply_scale(body)
    bpy.context.view_layer.objects.active = body
    body.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=False)
    body.select_set(False)

    def cut_box(size, loc_c):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc_c)
        c = bpy.context.object
        c.scale = size
        L.apply_scale(c)
        bo = body.modifiers.new("Cut", "BOOLEAN")
        bo.operation = "DIFFERENCE"
        bo.solver = "EXACT"
        bo.object = c
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.modifier_apply(modifier=bo.name)
        bpy.data.objects.remove(c, do_unlink=True)

    # fenetre avant : ouvre la face avant (6 mm) sur la cavite, z 0.0205..0.0505
    cut_box((0.176, 0.050, 0.030), (0.0, -0.108, 0.0355))
    # cavite superieure (sous le couvercle) : x +-0.086, y -0.097..+0.083, z 0.026..0.075
    cut_box((0.172, 0.180, 0.060), (0.0, -0.007, 0.050))
    # chanfrein leger du bord de fenetre non necessaire (le bevel s'en charge)

    body.data.materials.clear()
    body.data.materials.append(pla_mat)
    body.data.materials.append(inner_mat)
    for p in body.data.polygons:
        c = p.center
        inside_cav = (abs(c.x) <= 0.087 and -0.098 <= c.y <= 0.084 and 0.0255 <= c.z <= 0.0645)
        p.material_index = 1 if inside_cav else 0
    L.smooth_bevel(body, 0.0014, 4, angle=30.0)
    mod = body.modifiers[-1]
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(30.0)
    body.location = (0.0, 0.0, 0.0)
    return body


def load_hero_box(top_z, pla_mat, inner_mat):
    # couvercle depuis le GLB (monogramme M + ouvertures)
    glb = L.load_box(loc=(0.0, 0.0, top_z), rot_z=-28.0, mat=pla_mat, name="HeroGLB")
    body_glb = glb["body"]
    lid = glb["lid"]
    if body_glb is not None:
        bpy.data.objects.remove(body_glb, do_unlink=True)
    # bevel doux du couvercle
    for m in list(lid.modifiers):
        if m.type == "BEVEL":
            lid.modifiers.remove(m)
    L.add_bevel_mod(lid, 0.0007, 2, 42.0)
    # coque propre, dans le meme repere (root du GLB)
    body = make_hero_body(pla_mat, inner_mat, loc=(0.0, 0.0, 0.0))
    body.parent = glb["root"]
    # le root GLB est a (0,0,top_z) : la coque locale commence a z=0
    return {"root": glb["root"], "lid": lid, "body": body}


def build_pilot(res=(1280, 720), samples=64, mode="hero"):
    L.reset_scene()
    scene = bpy.context.scene
    L.setup_cycles(scene, res, samples, threshold=0.0)
    cy = scene.cycles
    cy.use_adaptive_sampling = False
    for attr, val in [("max_bounces", 7), ("diffuse_bounces", 3), ("glossy_bounces", 3), ("transmission_bounces", 4),
                      ("transparent_max_bounces", 6), ("volume_bounces", 0), ("caustics_reflective", False),
                      ("caustics_refractive", False), ("sample_clamp_indirect", 6.0), ("blur_glossy", 0.5)]:
        try:
            setattr(cy, attr, val)
        except Exception as exc:
            print("CYCLES_ATTR_SKIP", attr, exc)
    try:
        cy.use_light_tree = False
        cy.denoising_prefilter = "ACCURATE"
        cy.denoising_quality = "HIGH"
    except Exception:
        pass

    L.setup_world("miles_dark_studio", strength=0.40, cam="color", cam_col=(0.0020, 0.0038, 0.012), cam_strength=1.0)

    floor_mat = L.make_noisy_mat("PilotFloor", (0.005, 0.008, 0.018), (0.011, 0.016, 0.032), 0.14, 0.24, scale=3.0, detail=3.0)
    L.add_plane("Floor", (30.0, 30.0), (0.0, 0.0, 0.0), mat=floor_mat)
    build_cyc(floor_z=0.0, radius=0.55, wall_y=0.95, wall_top=3.4, half_w=6.0)

    top_z = 0.038
    plinth_mat = L.make_noisy_mat("PlinthSlate", (0.010, 0.013, 0.020), (0.026, 0.032, 0.047), 0.20, 0.38,
                                  scale=14.0, detail=6.0, bump=0.12, bump_dist=0.0014, coat=0.28, coat_rough=0.16)
    L.add_cyl("Plinth", 0.26, top_z, (0.0, 0.0, top_z / 2.0), mat=plinth_mat, verts=192, bevel=0.0045, segs=5)

    pla = make_pla_hero()
    inner = L.principled("BoxInnerDark", color=(0.004, 0.006, 0.016), rough=0.62)
    load_hero_box(top_z, pla, inner)
    target = Vector((0.0, 0.0, top_z + 0.035))

    # softboxes a degrade + drapeaux noirs
    # lumieres placees sur les directions de reflexion camera (visibles dans les reflets du PLA)
    add_softbox("LidBackSoft", (-0.30, 0.86, 0.64), (0.0, 0.0, top_z + 0.066), 0.58, 0.36, (0.90, 0.95, 1.0), 30.0, grad="Y", lo=0.25, hi=1.0)
    add_softbox("FrontLowStrip", (-0.98, -0.44, 0.065), (0.0, -0.03, top_z + 0.025), 0.34, 0.085, (1.0, 0.97, 0.94), 38.0, grad="X", lo=0.25, hi=1.0)
    add_softbox("KeySoft", (-0.76, -0.56, 0.62), target, 0.50, 0.72, (1.0, 0.97, 0.94), 34.0, grad="Y", lo=0.25, hi=1.0)
    add_softbox("RightFaceSoft", (0.96, -0.36, 0.085), (0.04, -0.02, top_z + 0.025), 0.26, 0.12, (0.52, 0.72, 1.0), 13.0, grad="X", lo=0.25, hi=1.0)
    add_softbox("RimBlue", (0.44, 0.44, 0.40), target, 0.090, 0.50, (0.08, 0.35, 1.0), 58.0, grad="Y", lo=0.4, hi=1.0)
    add_softbox("WarmKick", (-0.42, 0.28, 0.18), target, 0.070, 0.32, (1.0, 0.50, 0.22), 40.0, grad="Y", lo=0.35, hi=1.0)
    add_softbox("TopStrip", (0.0, 0.36, 0.72), (0.0, -0.01, top_z + 0.066), 0.42, 0.032, (0.95, 0.97, 1.0), 42.0, grad="X", lo=0.35, hi=1.0)
    add_softbox("BgPool", (0.06, 0.62, 0.62), (0.0, 1.55, 0.62), 0.46, 0.34, (0.05, 0.17, 0.75), 12.0, grad="Y", lo=0.08, hi=1.0)
    add_black_flag("FlagR", (0.26, -0.36, 0.20), target, 0.22, 0.34)
    add_black_flag("FlagL", (-0.20, -0.22, 0.24), target, 0.14, 0.26)

    if mode == "macro":
        # gros plan 100 mm sur le coin avant / couvercle (monogramme + biseaux + jointure)
        L.add_camera("Cam", (0.17, -0.29, 0.315), (0.0, -0.042, top_z + 0.060), lens=100.0, fstop=9.0,
                     focus=(-0.005, -0.038, top_z + 0.068))
    else:
        L.add_camera("Cam", (0.35, -1.04, 0.215), (0.006, 0.0, top_z + 0.030), lens=85.0, fstop=6.3,
                     focus=(0.0, 0.0, top_z + 0.035))
    return scene


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["hero", "macro"], default="hero")
    ap.add_argument("--res", default="1920x1080")
    ap.add_argument("--samples", type=int, default=64)
    ap.add_argument("--out", default="")
    args = ap.parse_args(argv)
    rx, ry = (int(v) for v in args.res.lower().split("x"))
    out = Path(args.out).resolve() if args.out else (OUTDIR / f"pilot_box_{args.mode}_v4.exr").resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    scene = build_pilot((rx, ry), args.samples, args.mode)
    scene.render.filepath = str(out)
    bpy.ops.render.render(write_still=True)
    print(f"PILOT_OK mode={args.mode} in {time.time() - t0:.1f}s -> {out}")


if __name__ == "__main__":
    main()

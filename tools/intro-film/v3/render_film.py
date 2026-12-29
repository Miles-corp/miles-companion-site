"""MILES v3 - rendu des plans animes 3D (plans 1-9 ; plan 3 = pilote v3.1, autres = scenes lookdev animees).

Appele par v3/auto.py render (lots avec reprise) ou directement :

  blender -b -P tools/intro-film/v3/render_film.py -- --shot 4 --start 0 --end 23 \
      --res 640x360 --samples 12 --out E:/02-Projets/MILES-film-v3/animatic/shot04 --stage animatic

Sortie : shotNN_0000.png ... dans --out (PNG AgX pour animatique/preuves/final ; EXR si --exr ;
EXR MultiLayer si --multilayer).

Plan 3 : pilote v3.1 (pilot_box.py) + travelling hero.
Plans 1, 2, 4-9 : scenes lookdev.py (v3.0) + animation camera/objets/lumiere par plan
(assemblage des lettres, M qui rejoint le monogramme, vue eclatee, allumage, decors).

Cycles : 32 spp final / 64 spp preuves / 12 spp animatique, OIDN RGB_ALBEDO_NORMAL + ACCURATE + HIGH,
seed anime, PAS de sampling adaptatif, memes bounces/clamp que film_spec.json.

--multilayer : active les passes de debruitage (Denoising Albedo/Normal/Depth via
  view_layer.cycles.denoising_store_passes) + la passe Mist (view_layer.use_pass_mist, monde
  mist start=0.8 m / depth=4.0 m / QUADRATIC) et ecrit un EXR MultiLayer 16 bits ZIP
  (Combined + passes) au lieu d'un EXR simple.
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

ROOT = HERE.parent
LOOK = ROOT / "build" / "v3"

SHOT_FRAMES = {1: 360, 2: 300, 3: 300, 4: 600, 5: 300, 6: 360, 7: 360, 8: 360, 9: 360}
FPS = 120


# --------------------------------------------------------------------------
# maths

def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(len(a)))


def clamp01(x):
    return max(0.0, min(1.0, x))


def smooth(t):
    t = clamp01(t)
    return t * t * (3.0 - 2.0 * t)


def ease_in_out_cubic(t):
    t = clamp01(t)
    return 4 * t * t * t if t < 0.5 else 1 - ((-2 * t + 2) ** 3) / 2


def ease_out_cubic(t):
    t = clamp01(t)
    return 1 - (1 - t) ** 3


def mix_progress(p):
    """Progression douce type travelling : lineaire + smoothstep (evite les a-coups)."""
    return 0.55 * p + 0.45 * smooth(p)


def set_camera(scene, loc, target, focus=None):
    cam = scene.camera
    cam.location = Vector(loc)
    cam.rotation_euler = L.look_at_quat(Vector(loc), Vector(target)).to_euler("XYZ")
    if cam.data.dof.use_dof and focus is not None:
        cam.data.dof.focus_distance = (Vector(focus) - Vector(loc)).length


# --------------------------------------------------------------------------
# plan 3 (inchange)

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


# --------------------------------------------------------------------------
# preparation par plan (capture des poses de repos)

def _emission_node(mat):
    if mat is None or not mat.use_nodes:
        return None
    for n in mat.node_tree.nodes:
        if n.type == "EMISSION":
            return n
    return None


def _add_wall_projection():
    """Projection lumineuse du wordmark MILES sur le mur du salon (plan 8)."""
    word = LOOK / "lookdev" / "word" / "miles_word.png"
    if not word.exists():
        print("WALL_PROJECTION_WARN wordmark absent", flush=True)
        return None
    mat = bpy.data.materials.new("WallProjection")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 0.0
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(word))
    tint = nt.nodes.new("ShaderNodeMixRGB")
    tint.blend_type = "MULTIPLY"
    tint.inputs[0].default_value = 1.0
    tint.inputs[2].default_value = (0.42, 0.68, 1.0, 1.0)
    nt.links.new(tex.outputs["Color"], tint.inputs[1])
    nt.links.new(tint.outputs["Color"], em.inputs["Color"])
    trans = nt.nodes.new("ShaderNodeBsdfTransparent")
    mixs = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(tex.outputs["Alpha"], mixs.inputs[0])
    nt.links.new(trans.outputs[0], mixs.inputs[1])
    nt.links.new(em.outputs[0], mixs.inputs[2])
    nt.links.new(mixs.outputs[0], out.inputs["Surface"])
    # mur : face avant a y = 1.56 ; projection juste devant, cadree comme le still
    ob = L.add_plane("WallProjection", (0.68, 0.3825), (-0.16, 1.552, 0.500),
                     rot=(math.radians(90.0), 0.0, 0.0), mat=mat)
    ob.visible_camera = True
    return {"obj": ob, "mat": mat, "em": em}


def prepare_shot(shot, scene):
    st = {}
    if shot == 1:
        root = bpy.data.objects["MilesWord_root"]
        st["root"] = root
        st["root_loc"] = tuple(root.location)
        st["root_rot"] = tuple(root.rotation_euler)
        letters = {}
        for name in ("M", "I", "L", "E", "S"):
            ob = bpy.data.objects.get(name)
            if ob is not None:
                letters[name] = {"ob": ob, "loc": tuple(ob.location), "rot": tuple(ob.rotation_euler)}
        st["letters"] = letters
    elif shot == 2:
        root = bpy.data.objects["LetterM_root"]
        st["root"] = root
        st["loc"] = tuple(root.location)
        st["rot"] = tuple(root.rotation_euler)
    elif shot == 4:
        lid = bpy.data.objects["Couvercle"]
        st["lid"] = lid
        st["lid_loc"] = tuple(lid.location)
        st["lid_rot"] = tuple(lid.rotation_euler)
    elif shot == 5:
        st["em"] = _emission_node(bpy.data.materials.get("SeamGlow"))
        st["spill"] = bpy.data.objects.get("BlueSpill")
        st["spill_energy"] = st["spill"].data.energy if st["spill"] is not None else 0.0
    elif shot == 8:
        st["proj"] = _add_wall_projection()
        st["lamp"] = bpy.data.objects.get("LampLight")
        st["lamp_energy"] = st["lamp"].data.energy if st["lamp"] is not None else 0.0
    return st


# --------------------------------------------------------------------------
# animation par plan

SHOT1_OFFSETS = {
    "M": ((-0.85, 0.30, 0.62), (0.35, -0.55, 0.55)),
    "I": ((0.10, -0.45, -0.60), (-0.35, 0.45, -0.50)),
    "L": ((-0.25, 0.55, 0.85), (0.55, 0.25, 0.40)),
    "E": ((0.55, -0.35, 0.50), (-0.45, -0.35, 0.45)),
    "S": ((0.72, 0.55, -0.42), (0.40, -0.55, -0.45)),
}
SHOT1_ORDER = {"M": 0, "I": 1, "L": 2, "E": 3, "S": 4}


def animate_shot(shot, scene, st, f, total):
    p = f / max(1, total - 1)
    t = f / float(FPS)

    if shot == 3:
        animate_shot3_camera(scene, f, total)
        return

    if shot == 1:
        # le mot flotte, les lettres convergent depuis l'espace puis se stabilisent
        root = st["root"]
        rl = st["root_loc"]
        rr = st["root_rot"]
        root.location = (rl[0], rl[1], rl[2] + 0.012 * math.sin(2.0 * math.pi * t / 3.0))
        root.rotation_euler = (rr[0], rr[1], rr[2] + math.radians(-6.0 + 5.0 * ease_out_cubic(p)))
        for name, item in st["letters"].items():
            off, roff = SHOT1_OFFSETS[name]
            delay = 0.055 * SHOT1_ORDER[name]
            u = clamp01((p - delay) / 0.46)
            e = ease_in_out_cubic(u)
            hov = 0.004 * math.sin(2.0 * math.pi * t / 1.7 + SHOT1_ORDER[name] * 0.8) * e
            ob = item["ob"]
            ob.location = (item["loc"][0] + off[0] * (1.0 - e),
                           item["loc"][1] + off[1] * (1.0 - e),
                           item["loc"][2] + off[2] * (1.0 - e) + hov)
            ob.rotation_euler = (item["rot"][0] + roff[0] * (1.0 - e),
                                 item["rot"][1] + roff[1] * (1.0 - e),
                                 item["rot"][2] + roff[2] * (1.0 - e))
        e = mix_progress(p)
        loc = lerp((0.28, -5.65, 1.10), (0.02, -5.15, 0.99), e)
        tgt = lerp((0.0, 0.0, 0.635), (0.0, 0.0, 0.615), e)
        set_camera(scene, loc, tgt, focus=(0.0, 0.0, 0.62))
        return

    if shot == 2:
        # le M descend, tourne et se pose sur le monogramme du couvercle
        root = st["root"]
        loc = st["loc"]
        rot = st["rot"]
        u = clamp01(p / 0.78)
        e = ease_in_out_cubic(u)
        off = (-0.28, 0.16, 0.32)
        roff = (0.65, -0.95, 0.85)
        settle = 0.0
        if p > 0.78:
            dt = p - 0.78
            settle = 0.0035 * math.exp(-dt * 22.0) * math.sin(dt * 55.0)
        root.location = (loc[0] + off[0] * (1.0 - e),
                         loc[1] + off[1] * (1.0 - e),
                         loc[2] + off[2] * (1.0 - e) + settle)
        root.rotation_euler = (rot[0] + roff[0] * (1.0 - e),
                               rot[1] + roff[1] * (1.0 - e),
                               rot[2] + roff[2] * (1.0 - e))
        e = mix_progress(p)
        loc_c = lerp((0.66, -1.55, 0.57), (0.55, -1.40, 0.53), e)
        tgt = lerp((0.01, 0.0, 0.185), (0.0, 0.0, 0.170), e)
        set_camera(scene, loc_c, tgt, focus=(0.0, 0.0, 0.095))
        return

    if shot == 4:
        # la vue eclatee se deploie : le couvercle se souleve et bascule, la camera tourne
        lid = st["lid"]
        ll = st["lid_loc"]
        lr = st["lid_rot"]
        e = ease_in_out_cubic(clamp01(p / 0.72))
        drift = smooth(clamp01((p - 0.72) / 0.28))
        z = 0.064 + (0.176 - 0.064) * e + 0.004 * drift
        y = 0.018 * e
        rz = math.radians(-10.0) * e
        lid.location = (ll[0], y, z)
        lid.rotation_euler = (lr[0], lr[1], rz)
        ec = mix_progress(p)
        loc_c = lerp((0.44, -0.95, 0.70), (0.22, -0.70, 0.55), ec)
        tgt = lerp((0.0, 0.0, 0.150), (0.0, 0.0, 0.205), ec)
        focus = lerp((0.0, 0.0, 0.105), (0.0, 0.0, 0.175), ec)
        set_camera(scene, loc_c, tgt, focus=focus)
        return

    if shot == 5:
        # allumage : la jointure et les ouvertures s'embrasent (rampe + flare + micro-scintillement)
        u = smooth(clamp01((t - 0.28) / 0.42))
        flare = math.exp(-((t - 0.70) / 0.085) ** 2)
        env = clamp01((t - 0.28) / 0.10) * (1.0 - clamp01((t - 0.85) / 0.25))
        flick = 1.0 + (0.10 * math.sin(2.0 * math.pi * 13.0 * t)
                       + 0.05 * math.sin(2.0 * math.pi * 29.0 * t + 0.7)) * env
        strength = (0.8 + 9.5 * u + 7.0 * flare) * flick
        if st.get("em") is not None:
            st["em"].inputs["Strength"].default_value = strength
        if st.get("spill") is not None:
            st["spill"].data.energy = 0.04 + 0.75 * u + 0.45 * flare
        e = mix_progress(p)
        loc_c = lerp((0.31, -0.86, 0.325), (0.26, -0.78, 0.30), e)
        tgt = lerp((0.0, 0.0, 0.090), (0.0, 0.0, 0.090), e)
        set_camera(scene, loc_c, tgt, focus=(0.0, 0.0, 0.09))
        return

    if shot == 6:
        e = 0.6 * p + 0.4 * smooth(p)
        loc_c = lerp((-0.16, -1.46, 0.30), (0.24, -1.34, 0.27), e)
        loc_c = (loc_c[0], loc_c[1], loc_c[2] + 0.004 * math.sin(2.0 * math.pi * t / 2.4))
        tgt = lerp((0.02, 0.04, 0.13), (0.02, 0.02, 0.11), e)
        set_camera(scene, loc_c, tgt, focus=(0.02, 0.0, 0.04))
        return

    if shot == 7:
        e = 0.6 * p + 0.4 * smooth(p)
        loc_c = lerp((-0.10, -1.34, 0.285), (0.13, -1.10, 0.225), e)
        tgt = lerp((0.0, 0.03, 0.090), (0.05, 0.03, 0.075), e)
        focus = lerp((0.10, 0.02, 0.04), (0.17, 0.02, 0.04), e)
        set_camera(scene, loc_c, tgt, focus=focus)
        return

    if shot == 8:
        # travelling doux + projection MILES qui s'allume sur le mur + respiration de la lampe
        e = 0.6 * p + 0.4 * smooth(p)
        loc_c = lerp((0.44, -1.60, 0.225), (0.28, -1.39, 0.19), e)
        tgt = lerp((0.0, 0.42, 0.110), (0.02, 0.42, 0.095), e)
        set_camera(scene, loc_c, tgt, focus=(0.02, 0.02, 0.04))
        if st.get("lamp") is not None:
            st["lamp"].data.energy = st["lamp_energy"] * (
                1.0 + 0.025 * math.sin(2.0 * math.pi * 0.9 * t)
                + 0.012 * math.sin(2.0 * math.pi * 5.3 * t + 1.1))
        proj = st.get("proj")
        if proj:
            fade = smooth(clamp01((t - 0.15) / 0.75))
            breath = 1.0 + 0.06 * math.sin(2.0 * math.pi * 0.8 * t)
            # jamais 0 : une emission nulle rendrait le mot noir/opaque sur le mur
            proj["em"].inputs["Strength"].default_value = (0.40 + 5.20 * fade) * breath
        return

    if shot == 9:
        # orbite 3/4 lente autour du mot chrome + rotation tres douce
        e = mix_progress(p)
        az0 = math.atan2(-4.30, 2.30)
        az = az0 + (0.14) * (1.0 - e) + (-0.18) * e
        r = 4.95 + (4.65 - 4.95) * e
        z = 1.30 + (1.12 - 1.30) * e
        loc_c = (r * math.cos(az), r * math.sin(az), z)
        root = bpy.data.objects.get("MilesWord9_root")
        if root is not None:
            root.rotation_euler = (0.0, 0.0, math.radians(7.0 + 6.0 * ease_out_cubic(p)))
            root.location = (0.0, 0.0, 0.66 + 0.010 * math.sin(2.0 * math.pi * t / 3.2))
        set_camera(scene, loc_c, (0.0, 0.0, 0.64), focus=(0.0, 0.0, 0.66))
        return


# --------------------------------------------------------------------------
# construction de scene + config Cycles film

def apply_film_cycles(scene, samples):
    cy = scene.cycles
    cy.samples = samples
    cy.use_adaptive_sampling = False
    cy.use_denoising = True
    cy.denoiser = "OPENIMAGEDENOISE"
    cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    cy.denoising_prefilter = "ACCURATE"
    try:
        cy.denoising_quality = "HIGH"
    except Exception:
        pass
    try:
        cy.denoising_use_gpu = True
    except Exception:
        pass
    try:
        cy.use_animated_seed = True
        cy.seed = 7
    except Exception as exc:
        print("SEED_WARN", exc, flush=True)
    for attr, val in [("max_bounces", 7), ("diffuse_bounces", 3), ("glossy_bounces", 2),
                      ("transmission_bounces", 5), ("transparent_max_bounces", 6), ("volume_bounces", 0),
                      ("caustics_reflective", False), ("caustics_refractive", False),
                      ("sample_clamp_indirect", 6.0), ("blur_glossy", 0.5)]:
        try:
            setattr(cy, attr, val)
        except Exception as exc:
            print("CYCLES_ATTR_SKIP", attr, exc, flush=True)
    try:
        cy.use_light_tree = False
    except Exception:
        pass


def build_scene(shot, res, samples):
    if shot == 3:
        return PB.build_pilot(res, samples, "hero")
    L.reset_scene()
    scene = bpy.context.scene
    scene.render.fps = FPS
    L.setup_cycles(scene, res, samples)
    L.SHOTS[shot](scene, res, samples)
    apply_film_cycles(scene, samples)
    return scene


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
    if args.shot not in SHOT_FRAMES:
        print(f"RENDER_SHOT_NON_IMPLEMENTE shot={args.shot} (plans 3D : 1-9 ; plan 10 = render_endcard.py)")
        sys.exit(2)
    sid = args.shot
    rx, ry = (int(v) for v in args.res.lower().split("x"))
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    total = SHOT_FRAMES[sid]

    t0 = time.time()
    scene = build_scene(sid, (rx, ry), args.samples)
    if sid != 3:
        apply_film_cycles(scene, args.samples)
    else:
        cy = scene.cycles
        try:
            cy.use_animated_seed = True
            cy.seed = 7
        except Exception as exc:
            print("SEED_WARN", exc, flush=True)
        try:
            cy.denoising_prefilter = "ACCURATE"
            cy.denoising_quality = "HIGH"
            cy.denoising_input_passes = "RGB_ALBEDO_NORMAL"
        except Exception:
            pass

    if args.multilayer:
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

    st = prepare_shot(sid, scene)
    scene.frame_start = 0
    scene.frame_end = total - 1
    done = 0
    for f in range(args.start, args.end + 1):
        if not (0 <= f < total):
            continue
        dst = out / f"shot{sid:02d}_{f:04d}{ext}"
        if dst.exists() and dst.stat().st_size > 1000:
            continue
        scene.frame_set(f)
        animate_shot(sid, scene, st, f, total)
        scene.render.filepath = str(dst)
        bpy.ops.render.render(write_still=True)
        done += 1
        if done % 5 == 0 or f == args.end:
            print(f"RENDER_PROGRESS shot={sid} frame={f} done={done} t={time.time() - t0:.1f}s", flush=True)
    print(f"RENDER_OK shot={sid} frames={args.start}-{args.end} rendered={done} total={time.time() - t0:.1f}s -> {out}")


if __name__ == "__main__":
    main()

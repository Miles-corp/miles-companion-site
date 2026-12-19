"""Boîtier Miles Box retouché : scène studio, .blend enregistré et GLB pour le site.

Usage (Blender 5.3, en ligne de commande) :
  blender -b --factory-startup --python scripts/build-box-model.py
  blender -b --factory-startup --python scripts/build-box-model.py -- --preview ./renders/preview.png

Retouches appliquées par rapport aux STL bruts :
- coins adoucis : biseau de 1,2 mm sur 3 segments, normales pondérées ;
- finition MilesBlue mate/satinée légèrement texturée : bleu #0a1fd0, rugosité
  0,36 à 0,50 modulée par un bruit fin, très léger vernis, micro-relief ;
- logo du couvercle : relief d'origine du STL conservé, ses arêtes sont
  adoucies par le même biseau pour accrocher la lumière.

Sorties :
- renders/miles-box.blend        (scène studio complète, modifiable dans Blender)
- public/assets/models/miles-box.glb (Boite + Couvercle seuls, matériau inclus)

Variables facultatives :
  MILES_STL_DIR     dossier contenant Boîte.stl et Couvercle.stl (défaut : ~/Downloads)
  MILES_REPO_DIR    racine du dépôt (défaut : dossier parent de scripts/)
"""
import bpy
import glob
import unicodedata
import json
import math
import os
import sys
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW_PATH = None
if "--preview" in ARGS:
    PREVIEW_PATH = ARGS[ARGS.index("--preview") + 1]

REPO = os.environ.get(
    "MILES_REPO_DIR", os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
)
STL_DIR = os.environ.get("MILES_STL_DIR", os.path.join(os.path.expanduser("~"), "Downloads"))
BLEND_OUT = os.path.join(REPO, "renders", "miles-box.blend")
GLB_OUT = os.path.join(REPO, "public", "assets", "models", "miles-box.glb")

# Réglages de la retouche
BEVEL_WIDTH = 0.0012  # 1,2 mm : coins légèrement adoucis
BEVEL_SEGMENTS = 3
BLUE_HEX = "#0a1fd0"
ROUGHNESS_BASE = 0.42  # finition satinée (0,36 à 0,50 avec le bruit)
COAT_WEIGHT = 0.06
BUMP_STRENGTH = 0.05


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h):
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), 1.0)


def principled_of(mat):
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
    if out is None:
        out = nt.nodes.new("ShaderNodeOutputMaterial")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    if not out.inputs["Surface"].is_linked:
        nt.links.new(bsdf.outputs[0], out.inputs["Surface"])
    return bsdf


def make_blue_material():
    mat = bpy.data.materials.new("MilesBlue")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = principled_of(mat)
    bsdf.inputs["Base Color"].default_value = hex_lin(BLUE_HEX)
    bsdf.inputs["Roughness"].default_value = ROUGHNESS_BASE
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["IOR"].default_value = 1.46
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.45
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = COAT_WEIGHT
        bsdf.inputs["Coat Roughness"].default_value = 0.4
    # Grain fin d'impression 3D lissée : léger micro-relief + rugosité modulée.
    tex = nt.nodes.new("ShaderNodeTexNoise")
    tex.name = "Grain impression 3D"
    tex.inputs["Scale"].default_value = 220.0
    tex.inputs["Detail"].default_value = 4.0
    tex.inputs["Roughness"].default_value = 0.6
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = BUMP_STRENGTH
    bump.inputs["Distance"].default_value = 0.0007
    nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.inputs["From Min"].default_value = 0.35
    ramp.inputs["From Max"].default_value = 0.65
    ramp.inputs["To Min"].default_value = 0.36
    ramp.inputs["To Max"].default_value = 0.50
    nt.links.new(tex.outputs["Fac"], ramp.inputs["Value"])
    nt.links.new(ramp.outputs["Result"], bsdf.inputs["Roughness"])
    # Couleur d'affichage dans le viewport (mode solide).
    mat.diffuse_color = (0.012, 0.055, 0.66, 1.0)
    mat.roughness = ROUGHNESS_BASE
    mat.metallic = 0.0
    return mat


def import_box():
    """Importe uniquement Boîte.stl et Couvercle.stl (les autres STL du dossier sont ignorés)."""
    files = sorted(glob.glob(os.path.join(STL_DIR, "*.stl")))
    assert files, f"STL introuvables dans {STL_DIR}"

    def key(text):
        # ASCII sans accents ni majuscules : « Boîte.stl » (NFC ou NFD) → « boite.stl ».
        folded = unicodedata.normalize("NFKD", text.lower())
        return folded.encode("ascii", "ignore").decode("ascii")

    def find(exact_names, keywords, exclude=()):
        for name in exact_names:
            for path in files:
                if key(os.path.basename(path)) == key(name):
                    return path
        for path in files:
            base = key(os.path.basename(path))
            if any(word in base for word in exclude):
                continue
            if any(word in base for word in keywords):
                return path
        return None

    box_path = find(("Boite.stl",), ("boite", "box"), exclude=("couvercle", "lid"))
    lid_path = find(("Couvercle.stl",), ("couvercle", "lid"))
    assert box_path and lid_path, f"Boîte.stl et Couvercle.stl introuvables dans {STL_DIR}"

    objs = {}
    for path, role in ((box_path, "box"), (lid_path, "lid")):
        before = set(bpy.data.objects)
        bpy.ops.wm.stl_import(filepath=path)
        new = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
        for o in new:
            o.data.transform(Matrix.Scale(0.001, 4))
            o.data.update()
            if role == "lid":
                o.name = "Couvercle"
                o.data.name = "Couvercle"
                objs["lid"] = o
            else:
                o.name = "Boite"
                o.data.name = "Boite"
                objs["box"] = o
    assert "box" in objs and "lid" in objs, f"objets manquants : {sorted(objs)}"
    return objs["box"], objs["lid"]


def add_bevel(obj):
    mod = obj.modifiers.new("Biseau", "BEVEL")
    mod.width = BEVEL_WIDTH
    mod.segments = BEVEL_SEGMENTS
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)
    mod.harden_normals = True
    for poly in obj.data.polygons:
        poly.use_smooth = True
    wn = obj.modifiers.new("Normales pondérées", "WEIGHTED_NORMAL")
    wn.keep_sharp = True


def setup_studio(scene, col):
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    wnt = world.node_tree
    bg = next((n for n in wnt.nodes if n.type == "BACKGROUND"), None)
    wout = next((n for n in wnt.nodes if n.type == "OUTPUT_WORLD"), None)
    if wout is None:
        wout = wnt.nodes.new("ShaderNodeOutputWorld")
    if bg is None:
        bg = wnt.nodes.new("ShaderNodeBackground")
    if not wout.inputs["Surface"].is_linked:
        wnt.links.new(bg.outputs[0], wout.inputs["Surface"])
    bg.inputs[0].default_value = hex_lin("#f5f5f7")
    bg.inputs[1].default_value = 0.42

    floor_mat = bpy.data.materials.new("StudioFloor")
    floor_mat.use_nodes = True
    fb = principled_of(floor_mat)
    fb.inputs["Base Color"].default_value = hex_lin("#f1f1f4")
    fb.inputs["Roughness"].default_value = 0.82
    fb.inputs["Specular IOR Level"].default_value = 0.25

    bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, -0.0004))
    plane = bpy.context.object
    plane.name = "Sol"
    plane.data.materials.append(floor_mat)

    def area(name, loc, energy, size, color=(1, 1, 1)):
        data = bpy.data.lights.new(name, "AREA")
        data.energy = energy
        data.size = size
        data.color = color
        obj = bpy.data.objects.new(name, data)
        col.objects.link(obj)
        obj.location = loc
        obj.rotation_euler = (Vector((0, 0, 0.03)) - obj.location).to_track_quat("-Z", "Y").to_euler()
        return obj

    area("Key", (0.35, -0.55, 0.95), 34, 1.0)
    area("Fill", (-0.75, -0.25, 0.55), 8, 1.2, (0.96, 0.97, 1.0))
    area("Rim", (0.15, 0.75, 0.65), 18, 0.9, (1.0, 0.99, 0.97))

    cam_data = bpy.data.cameras.new("Camera")
    cam_data.lens = 68
    cam_data.sensor_width = 36
    cam = bpy.data.objects.new("Camera", cam_data)
    col.objects.link(cam)
    cam.location = (0.36, -0.52, 0.30)
    cam.rotation_euler = (Vector((0.0, 0.0, 0.032)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    return cam


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = "Miles Box"
    col = scene.collection

    box, lid = import_box()
    mat = make_blue_material()
    for obj in (box, lid):
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        add_bevel(obj)

    setup_studio(scene, col)

    # 1) Scène enregistrée pour Blender (renders/miles-box.blend)
    os.makedirs(os.path.dirname(BLEND_OUT), exist_ok=True)
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 1067
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_OUT, relative_remap=False)

    # 2) GLB pour le site : la boîte et le couvercle seulement, modificateurs appliqués.
    # Le GLB ne transporte pas les nœuds procéduraux : on garde des facteurs
    # constants (rugosité satinée 0,42) au lieu d'une rugosité par défaut à 1.
    nt = mat.node_tree
    bsdf = principled_of(mat)
    for socket_name in ("Roughness", "Normal"):
        socket = bsdf.inputs[socket_name]
        for link in list(socket.links):
            nt.links.remove(link)
    bsdf.inputs["Roughness"].default_value = ROUGHNESS_BASE
    for obj in scene.objects:
        obj.select_set(obj in (box, lid))
    bpy.context.view_layer.objects.active = box
    os.makedirs(os.path.dirname(GLB_OUT), exist_ok=True)
    res = bpy.ops.export_scene.gltf(
        filepath=GLB_OUT,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
    )

    # 3) Rendu de contrôle facultatif
    preview = None
    if PREVIEW_PATH:
        scene.render.engine = "CYCLES"
        scene.cycles.device = "CPU"
        scene.cycles.samples = 24
        scene.cycles.use_denoising = True
        scene.render.film_transparent = False
        scene.render.resolution_x = 960
        scene.render.resolution_y = 640
        scene.view_settings.view_transform = "Standard"
        scene.view_settings.look = "None"
        scene.view_settings.exposure = -0.95
        scene.render.filepath = os.path.abspath(PREVIEW_PATH)
        bpy.ops.render.render(write_still=True)
        preview = scene.render.filepath

    info = {
        "blend": BLEND_OUT,
        "blend_bytes": os.path.getsize(BLEND_OUT),
        "glb": GLB_OUT,
        "glb_bytes": os.path.getsize(GLB_OUT),
        "export": str(res),
        "bevel_mm": BEVEL_WIDTH * 1000,
        "roughness": ROUGHNESS_BASE,
        "preview": preview,
    }
    print("BOX_MODEL_DONE " + json.dumps(info))


main()

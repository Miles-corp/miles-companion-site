"""Rendus clairs + GLB du boîtier Miles Box (Blender 5.3, headless).

Usage :
  blender -b --python scripts/render-box-assets.py -- preview
  blender -b --python scripts/render-box-assets.py -- final

Variables facultatives :
  MILES_STL_DIR     dossier contenant Boîte.stl et Couvercle.stl (défaut : ~/Downloads)
  MILES_RENDER_OUT  dossier de sortie des PNG et du GLB (défaut : ./renders)
"""
import bpy
import glob
import math
import os
import sys
from mathutils import Vector

MODE = "final" if "final" in sys.argv else "preview"
STL_DIR = os.environ.get("MILES_STL_DIR", os.path.join(os.path.expanduser("~"), "Downloads"))
OUT_DIR = os.environ.get(
    "MILES_RENDER_OUT", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "renders")
)
os.makedirs(OUT_DIR, exist_ok=True)

STL_FILES = glob.glob(os.path.join(STL_DIR, "*.stl"))
assert len(STL_FILES) >= 2, "STL introuvables dans Downloads"

BG = (0.925, 0.925, 0.945, 1.0)  # #f5f5f7 approx (linéaire)
BLUE = (0.012, 0.045, 0.62, 1.0)  # bleu du boîtier (linéaire)


def srgb_to_lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_lin(h):
    h = h.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (srgb_to_lin(r), srgb_to_lin(g), srgb_to_lin(b), 1.0)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = -0.95
    return scene


def make_blue_material():
    mat = bpy.data.materials.new("MilesBlue")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_lin("#0a1fd0")
    bsdf.inputs["Roughness"].default_value = 0.34
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["IOR"].default_value = 1.46
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.18
        bsdf.inputs["Coat Roughness"].default_value = 0.22
    # Légère variation de surface (imprimé 3D lissé)
    tex = nt.nodes.new("ShaderNodeTexNoise")
    tex.inputs["Scale"].default_value = 180.0
    tex.inputs["Detail"].default_value = 3.0
    tex.inputs["Roughness"].default_value = 0.55
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.035
    bump.inputs["Distance"].default_value = 0.0006
    nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    ramp = nt.nodes.new("ShaderNodeMapRange")
    ramp.inputs["From Min"].default_value = 0.35
    ramp.inputs["From Max"].default_value = 0.65
    ramp.inputs["To Min"].default_value = 0.30
    ramp.inputs["To Max"].default_value = 0.44
    nt.links.new(tex.outputs["Fac"], ramp.inputs["Value"])
    nt.links.new(ramp.outputs["Result"], bsdf.inputs["Roughness"])
    return mat


def make_floor_material():
    mat = bpy.data.materials.new("StudioFloor")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = hex_lin("#f1f1f4")
    bsdf.inputs["Roughness"].default_value = 0.82
    bsdf.inputs["Specular IOR Level"].default_value = 0.25
    return mat


def import_box():
    """Importe la boîte et le couvercle, échelle en mètres, biseau léger."""
    objs = {}
    for f in STL_FILES:
        before = set(bpy.data.objects)
        bpy.ops.wm.stl_import(filepath=f)
        new = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
        for o in new:
            o.scale = (0.001, 0.001, 0.001)
            bpy.context.view_layer.objects.active = o
            o.select_set(True)
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            o.select_set(False)
            name = o.name.lower()
            if "couvercle" in name or "lid" in name:
                objs["lid"] = o
            else:
                objs["box"] = o
    assert "box" in objs and "lid" in objs, f"objets manquants : {list(objs)}"
    return objs["box"], objs["lid"]


def add_bevel(obj, width=0.0007, segments=2):
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(32)
    mod.harden_normals = True
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    mod2 = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    mod2.keep_sharp = True
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod2.name)
    obj.select_set(False)


def setup_studio(scene, floor=True):
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = hex_lin("#f5f5f7")
    bg.inputs[1].default_value = 0.42

    if floor:
        bpy.ops.mesh.primitive_plane_add(size=30, location=(0, 0, -0.0004))
        plane = bpy.context.object
        plane.name = "Sol"
        plane.data.materials.append(make_floor_material())
        plane.is_shadow_catcher = True

    def area(name, loc, energy, size, color=(1, 1, 1)):
        data = bpy.data.lights.new(name, "AREA")
        data.energy = energy
        data.size = size
        data.color = color
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.location = loc
        obj.rotation_euler = (Vector((0, 0, 0.03)) - obj.location).to_track_quat("-Z", "Y").to_euler()
        return obj

    # Grande boîte à lumière douce au-dessus / devant, fill latéral, rim arrière.
    area("Key", (0.35, -0.55, 0.95), 34, 1.0)
    area("Fill", (-0.75, -0.25, 0.55), 8, 1.2, (0.96, 0.97, 1.0))
    area("Rim", (0.15, 0.75, 0.65), 18, 0.9, (1.0, 0.99, 0.97))


def add_camera(scene, loc, target, lens=62):
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = lens
    cam_data.sensor_width = 36
    cam = bpy.data.objects.new("Cam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = loc
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    return cam


def render(scene, name, res_x, res_y, samples):
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    scene.render.filepath = os.path.join(OUT_DIR, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    print("RENDERED", scene.render.filepath)


def build_scene(variant):
    scene = reset_scene()
    box, lid = import_box()
    mat = make_blue_material()
    box.data.materials.clear()
    lid.data.materials.clear()
    box.data.materials.append(mat)
    lid.data.materials.append(mat)
    add_bevel(box)
    add_bevel(lid)
    setup_studio(scene)

    if variant == "inside":
        # Coque à gauche, couvercle posé à droite (comme une vue éclatée).
        box.location.x = -0.105
        lid.location.x = 0.105
        lid.location.y = 0.0
        lid.location.z = 0.0
        add_camera(scene, (0.0, -0.86, 0.50), (0.0, 0.0, 0.03), lens=55)
    elif variant == "detail":
        # Vue de dessus / trois quarts pour montrer le capot et le logo.
        add_camera(scene, (0.34, -0.52, 0.48), (0.0, 0.0, 0.04), lens=62)
    else:
        # Hero : trois quarts face, capot fermé.
        add_camera(scene, (0.36, -0.52, 0.30), (0.0, 0.0, 0.032), lens=68)
    return scene, box, lid


if MODE == "preview":
    for variant in ("hero", "detail", "inside"):
        scene, box, lid = build_scene(variant)
        render(scene, f"preview_{variant}", 800, 533, 24)
else:
    for variant in ("hero", "detail", "inside"):
        scene, box, lid = build_scene(variant)
        render(scene, f"miles-box-{variant}", 1800, 1200, 96)

    # Export GLB : boîte + couvercle assemblés, sans sol ni lumières.
    scene, box, lid = build_scene("hero")
    for obj in list(bpy.data.objects):
        if obj.type in {"LIGHT", "CAMERA"} or obj.name == "Sol":
            bpy.data.objects.remove(obj, do_unlink=True)
    for obj in (box, lid):
        obj.select_set(True)
    bpy.context.view_layer.objects.active = box
    glb_path = os.path.join(OUT_DIR, "miles-box.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
    )
    print("GLB", glb_path, os.path.getsize(glb_path))

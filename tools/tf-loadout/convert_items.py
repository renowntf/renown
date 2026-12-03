"""Turn TF2 item models (hats, miscs, weapons) and backpack icons into web files.

Runs inside Blender with the SourceIO add-on, many items per run:

  blender -b --factory-startup --python convert_items.py -- \
      <tf dir> <list file> <raw glb dir> <icon dir> [texture px] [icon px]

<tf dir> holds models/ and materials/ extracted from the game's VPKs
(pipeline.py does that). The list file has one job per line:

  model player/items/soldier/soldier_hat     -> <raw glb dir>/player/items/soldier/soldier_hat.glb
  icon backpack/player/items/soldier/soldier_hat -> <icon dir>/backpack/.../soldier_hat.webp

Each GLB is made to sit on the class models the site already has: the
skeleton is in Source units under a root scaled to metres, so a bone of the
same name is in the same place and the site can bind the item to the merc's
own skeleton (TF2's bonemerge). Materials are plain textured ones. What TF2
does with the texture's alpha is written on the material for the site:

  rn_tint  "#rrggbb"  the colour TF2 tints it with unpainted
  rn_mask  1          the alpha channel says where a tint (or a paint) goes
  rn_alpha "test" | "blend"   the alpha channel is see-through

Prints "OK <job>" or "FAIL <job> <why>" per line.
"""

import os
import re
import sys
import traceback

import addon_utils
import bpy

argv = sys.argv[sys.argv.index("--") + 1 :]
tf_dir, list_path, raw_dir, icon_dir = argv[:4]
texture_px = int(argv[4]) if len(argv) > 4 else 512
icon_px = int(argv[5]) if len(argv) > 5 else 192

module = next(m.__name__ for m in addon_utils.modules() if "sourceio" in m.__name__.lower())
addon_utils.enable(module, default_set=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable(module, default_set=True)

from SourceIO.blender_bindings.operators import source1_operators  # noqa: E402
from SourceIO.blender_bindings.source1.vtf import import_texture  # noqa: E402
from SourceIO.library.utils.tiny_path import TinyPath  # noqa: E402

# The importer knows which mesh is which body group choice; keep its answer.
captured = []
_put_into_collections = source1_operators.put_into_collections


def _capture(container, *args, **kwargs):
    captured.append(container)
    return _put_into_collections(container, *args, **kwargs)


source1_operators.put_into_collections = _capture


def wipe():
    for blocks in (
        bpy.data.objects,
        bpy.data.meshes,
        bpy.data.armatures,
        bpy.data.materials,
        bpy.data.images,
        bpy.data.actions,
        bpy.data.collections,
        bpy.data.node_groups,
    ):
        for block in list(blocks):
            try:
                blocks.remove(block)
            except Exception:  # noqa: BLE001
                pass


def parse_vmt(path, depth=0):
    """The material's parameters, lower-case keys, includes laid under."""
    try:
        text = open(path, encoding="utf-8", errors="replace").read()
    except OSError:
        return {}
    text = re.sub(r"//[^\n]*", "", text)
    params = {}
    include = re.search(r'^\s*"?include"?\s+"?([^"\n]+?)"?\s*$', text, re.I | re.M)
    if include and depth < 4:
        inner = include.group(1).strip().replace("\\", "/").lower()
        params.update(parse_vmt(os.path.join(tf_dir, inner), depth + 1))
    for key, quoted, bare in re.findall(
        r'^\s*"?(\$\w+)"?\s+(?:"([^"\n]*)"|([^\s{}"]+))', text, re.M
    ):
        params[key.lower()] = (quoted or bare).strip()
    return params


def colour(value):
    """"{255 128 0}" or "[1 .5 0]" as #rrggbb, None when it is white."""
    if not value:
        return None
    numbers = re.findall(r"-?\d*\.?\d+", value)
    if len(numbers) < 3:
        return None
    parts = [float(n) for n in numbers[:3]]
    if "{" in value:
        parts = [p / 255 for p in parts]
    rgb = tuple(round(max(0.0, min(1.0, p)) * 255) for p in parts)
    if rgb == (255, 255, 255):
        return None
    return "#%02x%02x%02x" % rgb


def texture_file(name):
    clean = name.replace("\\", "/").lower().strip().lstrip("/")
    if clean.endswith(".vtf"):
        clean = clean[:-4]
    if clean.startswith("materials/"):
        clean = clean[len("materials/") :]
    return os.path.join(tf_dir, "materials", *clean.split("/")) + ".vtf"


def load_vtf(path):
    with open(path, "rb") as handle:
        return import_texture(TinyPath(os.path.basename(path)), handle, True)


def shrink(image, limit):
    width, height = image.size
    if max(width, height) > limit and min(width, height) > 0:
        k = limit / max(width, height)
        image.scale(max(1, int(width * k)), max(1, int(height * k)))


def plain_material(mat):
    full = str(mat.get("full_path", "")).replace("\\", "/").lower().lstrip("/")
    if full.startswith("materials/"):
        full = full[len("materials/") :]
    if full.endswith(".vmt"):
        full = full[:-4]
    params = parse_vmt(os.path.join(tf_dir, "materials", *full.split("/")) + ".vmt") if full else {}

    tint = colour(params.get("$colortint_base")) or colour(params.get("$color2"))
    mask = params.get("$blendtintbybasealpha", "0").strip('"') not in ("", "0")
    see_through = None
    if params.get("$translucent", "0") not in ("", "0") or params.get("$additive", "0") not in ("", "0"):
        see_through = "blend"
    elif params.get("$alphatest", "0") not in ("", "0"):
        see_through = "test"
    if mask:
        see_through = None

    image = None
    base = params.get("$basetexture")
    if base:
        path = texture_file(base)
        if os.path.exists(path):
            try:
                image = load_vtf(path)
            except Exception as error:  # noqa: BLE001
                print("TEXTURE FAILED", path, error)
        else:
            print("NO TEXTURE FILE", path)

    for key in list(mat.keys()):
        del mat[key]
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Roughness"].default_value = 0.8
    bsdf.inputs["Metallic"].default_value = 0.0
    mat.node_tree.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    keeps_alpha = mask or see_through is not None
    if image is not None:
        shrink(image, texture_px)
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = image
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if keeps_alpha:
            image.alpha_mode = "CHANNEL_PACKED"
            mat.node_tree.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
            try:
                mat.blend_method = "BLEND"
            except Exception:  # noqa: BLE001
                pass
        else:
            image.alpha_mode = "NONE"
    else:
        bsdf.inputs["Base Color"].default_value = (0.5, 0.5, 0.5, 1)
    if tint:
        mat["rn_tint"] = tint
    if mask and image is not None:
        mat["rn_mask"] = 1
    if see_through and image is not None:
        mat["rn_alpha"] = see_through
    return bool(image)


def convert_model(key):
    path = os.path.join(tf_dir, "models", *key.split("/")) + ".mdl"
    if not os.path.exists(path):
        return "no mdl"
    wipe()
    captured.clear()
    folder, name = os.path.split(path)
    bpy.ops.sourceio.mdl(
        filepath=path,
        directory=folder + os.sep,
        files=[{"name": name}],
        scale=1.0,
        import_animations=False,
        import_include_animations=False,
        create_flex_drivers=False,
        import_physics=False,
        import_textures=False,
        use_bvlg=False,
        bodygroup_vis_switches=False,
        discover_resources=True,
    )
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    armature = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if not meshes:
        return "no mesh"
    if armature is None:
        return "no skeleton"

    # Body groups: the first choice of each is what the item shows by default.
    if captured and getattr(captured[-1], "bodygroups", None):
        keep = set()
        for choices in captured[-1].bodygroups.values():
            if choices and choices[0] is not None:
                keep.add(choices[0])
        for o in meshes:
            if o not in keep:
                bpy.data.objects.remove(o)
        meshes = [o for o in bpy.data.objects if o.type == "MESH"]
        if not meshes:
            return "nothing shown by default"

    for o in list(bpy.data.objects):
        if o.type not in {"MESH", "ARMATURE"}:
            bpy.data.objects.remove(o)

    vertices = 0
    for o in meshes:
        if o.data.shape_keys:
            o.shape_key_clear()
        vertices += len(o.data.vertices)
        for prop in list(o.keys()):
            del o[prop]
        for prop in list(o.data.keys()):
            del o.data[prop]
    for prop in list(armature.keys()):
        del armature[prop]

    textured = 0
    materials = {m for o in meshes for m in o.data.materials if m}
    for mat in materials:
        textured += 1 if plain_material(mat) else 0

    # Source units under a root scaled to metres, as the class models are.
    armature.name = "source_root"
    armature.scale = (0.0254, 0.0254, 0.0254)
    scene = bpy.context.scene
    for o in [armature, *meshes]:
        if o.name not in scene.collection.all_objects:
            try:
                scene.collection.objects.link(o)
            except Exception:  # noqa: BLE001
                pass
    bpy.context.view_layer.update()

    out_path = os.path.join(raw_dir, *key.split("/")) + ".glb"
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_image_format="WEBP",
        export_image_quality=85,
        export_animations=False,
        export_skins=True,
        export_morph=False,
        export_apply=False,
        export_yup=True,
        export_extras=True,
        export_lights=False,
        export_cameras=False,
    )
    if not os.path.exists(out_path):
        return "export wrote nothing"
    print(
        "INFO",
        key,
        "bytes",
        os.path.getsize(out_path),
        "verts",
        vertices,
        "bones",
        len(armature.data.bones),
        "materials",
        len(materials),
        "textured",
        textured,
    )
    return None


def convert_icon(key):
    base = os.path.join(tf_dir, "materials", *key.split("/"))
    path = next((p for p in (base + "_large.vtf", base + ".vtf") if os.path.exists(p)), None)
    if path is None:
        return "no vtf"
    wipe()
    image = load_vtf(path)
    shrink(image, icon_px)
    out_path = os.path.join(icon_dir, *key.split("/")) + ".webp"
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    scene = bpy.context.scene
    scene.view_settings.view_transform = "Standard"
    settings = scene.render.image_settings
    settings.file_format = "WEBP"
    settings.color_mode = "RGBA"
    settings.quality = 88
    image.save_render(out_path, scene=scene)
    if not os.path.exists(out_path):
        return "save wrote nothing"
    return None


with open(list_path, encoding="utf-8") as handle:
    jobs = [line.split(None, 1) for line in handle.read().splitlines() if line.strip()]

for job in jobs:
    if len(job) != 2:
        continue
    kind, key = job[0], job[1].strip()
    try:
        problem = convert_model(key) if kind == "model" else convert_icon(key)
    except Exception as error:  # noqa: BLE001
        traceback.print_exc()
        problem = f"{type(error).__name__}: {error}"
    if problem:
        print("FAIL", kind, key, problem, flush=True)
    else:
        print("OK", kind, key, flush=True)
print("DONE", len(jobs), flush=True)

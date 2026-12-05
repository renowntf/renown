# Converts a TF2 map into the lobby's 3D backdrop: one .glb with the world
# (lit by the map's own baked light, packed in <map>-light.webp next to it),
# the static props, the model entities that show at the start of a round
# (the bomb hatch, doors, signs), the 3D skybox's miniature hills and far
# buildings stood at full size around the map, the 2D sky, and the map's
# spectator cameras.
#
#   python -m map3d.convert mvm_decoy [mvm_bigrock ...] [path/to/workshop_map.bsp]
#       --tf "E:/SteamLibrary/steamapps/common/Team Fortress 2/tf"
#       --out ../apps/web/public/assets/maps/3d
#       --bun <path to bun>   packs each map with gltfpack (meshopt)
#
# Run from tools/. Needs srctools, numpy and pillow (pip). The output is made
# from Valve's files: it is shown in the lobby only and never sold.

import argparse
import io
import math
import os
import shutil
import subprocess
import time

import numpy as np
from PIL import Image
from srctools.bsp import BSP

from .bsp import area_at, area_faces, is_packed, read_bsp, unpack_bsp
from .glb import Glb
from .materials import Library, open_filesystem
from .props import load_model, material_names
from .shots import rank_shots
from .world import SCALE, SKY_SUFFIX, build_world, to_scene

C = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], dtype=np.float64)
SKY_SIDES = ("ft", "bk", "lf", "rt", "up", "dn")
# Brush entities drawn with the world (doors, walls, func_brush props).
BRUSH_CLASSES = {"func_brush", "func_wall", "func_door", "func_door_rotating", "func_detail",
                 "func_illusionary", "func_breakable", "func_movelinear", "func_tracktrain"}
# Model entities drawn as they stand when a round starts: the bomb hatch,
# the Tank barriers, the upgrade signs, doors, the blimp. Static props come
# from the map's prop list; these are entities, so they were missing.
MODEL_CLASSES = {"prop_dynamic", "prop_dynamic_override", "prop_physics", "prop_physics_override",
                 "prop_physics_multiplayer"}
# Models of a later moment that some maps leave switched on: the hatch
# blown open (its pit and rubble) and the bomb path's hologram arrows.
LATER_MODELS = ("hatch_destruction", "robot_hologram")


class PropKey:
    """A prop to place: its model, skin, origin, angles and scale."""

    def __init__(self, model: str, skin: int, origin, angles, scale):
        self.model = model
        self.skin = skin
        self.origin = np.array(origin, dtype=np.float64)
        self.angles = tuple(angles)
        self.scaling = scale


def model_entities(ents) -> list:
    """The model entities shown at round start: not disabled, not invisible."""
    out = []
    for classname in sorted(MODEL_CLASSES):
        for ent in ents.by_class[classname]:
            model = ent["model", ""]
            if not model.lower().endswith(".mdl"):
                continue
            if ent["StartDisabled", "0"] == "1" or ent["rendermode", "0"] == "10":
                continue
            if ent["renderamt", "255"] == "0":
                continue
            if any(later in model.lower() for later in LATER_MODELS):
                continue
            try:
                skin = int(float(ent["skin", "0"] or 0))
                scale = float(ent["modelscale", "1"] or 1)
            except ValueError:
                skin, scale = 0, 1.0
            out.append(PropKey(model, skin, vector(ent["origin", "0 0 0"]), vector(ent["angles", "0 0 0"]), scale))
    return out


def skybox(raw, ents) -> dict | None:
    """The 3D skybox: the room the sky_camera stands in, which the game draws
    around the map at sky_camera scale (16 times as a rule). Its faces are
    the faces of that room's leaves, plus the terrain (displacements) whose
    base stands in it."""
    for ent in ents.by_class["sky_camera"]:
        origin = vector(ent["origin", "0 0 0"])
        scale = float(ent["scale", "16"] or 16)
        area = area_at(raw, origin)
        if area <= 0 or scale <= 0:
            return None
        faces = area_faces(raw, area)
        world = raw.models[0]
        for index in range(world.first_face, world.first_face + world.num_faces):
            face = raw.faces[index]
            if face.dispinfo >= 0 and area_at(raw, face.points.mean(axis=0) + [0, 0, 16]) == area:
                faces.add(index)
        return {"area": area, "faces": faces, "origin": origin, "scale": scale}
    return None


def angle_matrix(pitch, yaw, roll) -> np.ndarray:
    p, y, r = (math.radians(a) for a in (pitch, yaw, roll))
    sp, cp, sy, cy, sr, cr = math.sin(p), math.cos(p), math.sin(y), math.cos(y), math.sin(r), math.cos(r)
    return np.array([
        [cp * cy, sr * sp * cy - cr * sy, cr * sp * cy + sr * sy],
        [cp * sy, sr * sp * sy + cr * cy, cr * sp * sy - sr * cy],
        [-sp, sr * cp, cr * cp],
    ])


def vector(text: str) -> np.ndarray:
    return np.array([float(v) for v in str(text).split()[:3]])


def light_png(image: np.ndarray) -> bytes:
    """Linear light stored as sRGB of half its value, so 2.0 fits in 8 bits."""
    half = np.clip(image / 2.0, 0.0, 1.0)
    srgb = np.where(half <= 0.0031308, half * 12.92, 1.055 * np.power(half, 1 / 2.4) - 0.055)
    out = io.BytesIO()
    Image.fromarray((srgb * 255 + 0.5).astype(np.uint8), "RGB").save(out, "WEBP", quality=88, method=6)
    return out.getvalue()


def cameras(ents) -> list:
    out = []
    for ent in ents.by_class["info_observer_point"]:
        origin = vector(ent["origin"])
        pitch, yaw, _roll = vector(ent["angles", "0 0 0"])
        p, y = math.radians(pitch), math.radians(yaw)
        forward = np.array([math.cos(p) * math.cos(y), math.cos(p) * math.sin(y), -math.sin(p)])
        out.append({
            "position": [round(float(v), 3) for v in to_scene(origin)],
            "target": [round(float(v), 3) for v in to_scene(origin + forward * 600)],
            "fov": float(ent["fov", "90"] or 90),
        })
    return out or made_cameras(ents)


def made_cameras(ents) -> list:
    """Shots for a map with no spectator cameras (some Workshop maps): from
    the defenders' spawns, the bomb and midfield, raised over the players'
    heads and looking across the map. rank_shots keeps the open ones."""
    def origins(classname, team=None):
        found = []
        for ent in ents.by_class[classname]:
            if team is not None and str(ent["TeamNum", ""]) != team:
                continue
            found.append(vector(ent["origin"]))
        return found

    red = origins("info_player_teamspawn", "2")
    blu = origins("info_player_teamspawn", "3")
    bomb = origins("item_teamflag")
    if not (red and (blu or bomb)):
        return []
    red_mid = np.mean(red, axis=0)
    robots = np.mean(blu, axis=0) if blu else np.mean(bomb, axis=0)
    mid = (red_mid + robots) / 2
    pairs = []
    # A spread of RED spawn points, looking toward the robots.
    step = max(1, len(red) // 6)
    for spot in red[::step][:6]:
        pairs.append((spot + [0, 0, 260], robots))
    for spot in bomb[:2]:
        pairs.append((spot + [0, 0, 320], red_mid))
    pairs.append((mid + [0, 0, 520], red_mid))
    pairs.append((mid + [0, 0, 520], robots))
    out = []
    for origin, target in pairs:
        aim = target + [0, 0, 120]
        if np.linalg.norm(aim - origin) < 64:
            continue
        out.append({
            "position": [round(float(v), 3) for v in to_scene(origin)],
            "target": [round(float(v), 3) for v in to_scene(aim)],
            "fov": 90.0,
        })
    return out


def lighting(ents) -> dict:
    light = {"sun": [1, 0.95, 0.85], "ambient": [0.45, 0.5, 0.6], "direction": [0.4, 1, 0.3], "fog": None}
    for ent in ents.by_class["light_environment"]:
        color = vector(ent["_light", "255 255 255 200"] + " 200")
        light["sun"] = [round(c / 255, 3) for c in color[:3]]
        ambient = vector(ent["_ambient", "128 128 128 50"] + " 50")
        light["ambient"] = [round(c / 255, 3) for c in ambient[:3]]
        pitch = float(ent["pitch", "-60"] or -60)
        yaw = vector(ent["angles", "0 0 0"])[1]
        p, y = math.radians(pitch), math.radians(yaw)
        direction = -np.array([math.cos(p) * math.cos(y), math.cos(p) * math.sin(y), math.sin(p)])
        light["direction"] = [round(float(v), 3) for v in C @ direction]
        break
    for ent in ents.by_class["env_fog_controller"]:
        if ent["fogenable", "0"] == "1":
            light["fog"] = {
                "color": [round(c / 255, 3) for c in vector(ent["fogcolor", "128 128 128"])],
                "start": float(ent["fogstart", "500"]) * SCALE,
                "end": float(ent["fogend", "4000"]) * SCALE,
            }
            break
    return light


def add_sky(glb: Glb, library, skyname: str):
    """A unit cube of six unlit faces; the site scales it around the camera."""
    corners = {
        "ft": [(1, 1, 1), (1, -1, 1), (1, -1, -1), (1, 1, -1)],
        "bk": [(-1, -1, 1), (-1, 1, 1), (-1, 1, -1), (-1, -1, -1)],
        "lf": [(-1, 1, 1), (1, 1, 1), (1, 1, -1), (-1, 1, -1)],
        "rt": [(1, -1, 1), (-1, -1, 1), (-1, -1, -1), (1, -1, -1)],
        "up": [(-1, 1, 1), (-1, -1, 1), (1, -1, 1), (1, 1, 1)],
        "dn": [(1, 1, -1), (1, -1, -1), (-1, -1, -1), (-1, 1, -1)],
    }
    prims = []
    for side in SKY_SIDES:
        material = library.get(f"skybox/{skyname}{side}")
        if material is None:
            continue
        index = glb.material(f"sky-{side}", material.image, extras={"sky": True})
        quad = np.array(corners[side], dtype=np.float64)
        prims.append({
            "positions": quad @ C.T,
            "uv0": np.array([(0, 0), (1, 0), (1, 1), (0, 1)], dtype=np.float64),
            "indices": np.array([[0, 1, 2], [0, 2, 3]]),
            "material": index,
        })
    if prims:
        glb.node(glb.mesh("sky", prims), name="sky")


def pack(bun: str, source: str, target: str):
    """Meshopt compression, as the merc models have: about 60% smaller.
    Float positions and texture coordinates, so a whole map has no cracks.
    -kv keeps the second UV set: no material names it (the lightmap is put on
    in the site), so gltfpack would drop it and every face would take one
    flat light."""
    subprocess.run(
        [bun, "x", "gltfpack@0.25", "-i", source, "-o", target, "-cc", "-kn", "-km", "-ke", "-kv", "-vpf", "-vtf"],
        check=True,
        capture_output=True,
    )


def convert(map_name: str, tf_dir: str, out_dir: str, texture_size: int, bun: str | None = None):
    """map_name is a stock map's name (read from tf/maps) or the path of a
    .bsp anywhere, such as a Workshop download."""
    started = time.time()
    if map_name.lower().endswith(".bsp"):
        path = map_name
        map_name = os.path.splitext(os.path.basename(path))[0].lower()
    else:
        path = os.path.join(tf_dir, "maps", f"{map_name}.bsp")
    # Packed (LZMA) maps, common on the Workshop, are read from an unpacked
    # copy next to the output, removed when done.
    unpacked = None
    if is_packed(path):
        unpacked = os.path.join(out_dir, f".{map_name}.unpacked.bsp")
        with open(unpacked, "wb") as handle:
            handle.write(unpack_bsp(path))
        path = unpacked
    try:
        _convert(map_name, path, tf_dir, out_dir, texture_size, bun, started)
    finally:
        if unpacked:
            os.remove(unpacked)


def _convert(map_name, path, tf_dir, out_dir, texture_size, bun, started):
    raw = read_bsp(path)
    meta = BSP(path)
    fsys = open_filesystem(tf_dir, meta.pakfile)
    library = Library(fsys, texture_size)
    glb = Glb()

    models = [(0, np.zeros(3))]
    for ent in meta.ents.entities:
        if ent["classname"] in BRUSH_CLASSES and ent["model", ""].startswith("*"):
            models.append((int(ent["model"][1:]), vector(ent["origin", "0 0 0"])))
    sky = skybox(raw, meta.ents)
    world, atlas = build_world(raw, library, models, sky=sky)
    prims = []
    sky_prims = []
    for name, mesh in world.items():
        in_sky = name.endswith(SKY_SUFFIX)
        material = library.get(name.removesuffix(SKY_SUFFIX))
        extras = {"lightmap": not material.unlit and not material.additive, "additive": material.additive}
        if in_sky:
            extras["sky3d"] = True
        index = glb.material(name, material.image, material.alpha, material.tint, extras)
        (sky_prims if in_sky else prims).append({**mesh, "material": index})
    glb.node(glb.mesh("world", prims), name="world")
    if sky_prims:
        # The 3D skybox: hills, cliffs and far buildings, at full size around
        # the map. The site draws it behind the map and past the fog.
        glb.node(glb.mesh("skybox", sky_prims), name="skybox", extras={"sky3d": True})

    model_cache: dict[tuple, int | None] = {}
    prop_count = 0
    sky_props = 0
    for prop in [*meta.props, *model_entities(meta.ents)]:
        key = (prop.model.lower(), prop.skin)
        if key not in model_cache:
            model_cache[key] = None
            model = load_model(fsys, prop.model)
            if model is not None:
                names = material_names(model, prop.skin, library)
                prop_prims = []
                for slot, triangles in model["meshes"]:
                    name = names[slot] if slot < len(names) else None
                    material = library.get(name) if name else None
                    if material is None:
                        continue
                    used = np.unique(triangles)
                    remap = np.full(model["positions"].shape[0], -1, dtype=np.int64)
                    remap[used] = np.arange(len(used))
                    extras = {"prop": not material.additive, "additive": material.additive}
                    index = glb.material(name, material.image, material.alpha, material.tint, extras)
                    prop_prims.append({
                        "positions": model["positions"][used] @ C.T,
                        "normals": model["normals"][used] @ C.T,
                        "uv0": model["uvs"][used],
                        "indices": remap[triangles][:, ::-1],
                        "material": index,
                    })
                if prop_prims:
                    model_cache[key] = glb.mesh(os.path.basename(prop.model), prop_prims)
        mesh = model_cache[key]
        if mesh is None:
            continue
        scaling = prop.scaling
        scale = np.array(list(scaling) if hasattr(scaling, "__iter__") else [scaling] * 3, dtype=np.float64)
        rotation = angle_matrix(*prop.angles) @ np.diag(np.where(scale == 0, 1.0, scale))
        origin = np.array(prop.origin, dtype=np.float64)
        # A prop in the 3D skybox stands at full size around the map too.
        in_sky = sky is not None and area_at(raw, origin + [0, 0, 4]) == sky["area"]
        if in_sky:
            rotation = rotation * sky["scale"]
            origin = (origin - sky["origin"]) * sky["scale"]
        matrix = np.eye(4)
        matrix[:3, :3] = SCALE * (C @ rotation @ C.T)
        matrix[:3, 3] = SCALE * (C @ origin)
        # Named, so gltfpack keeps the node and its sky3d mark apart.
        if in_sky:
            glb.node(mesh, matrix, name="skybox-prop", extras={"sky3d": True})
        else:
            glb.node(mesh, matrix)
        prop_count += 1
        sky_props += in_sky

    worldspawn = meta.ents.spawn
    add_sky(glb, library, worldspawn["skyname", "sky_tf2_04"])
    # Shots are ranked on the playable map only, not the skybox around it.
    playable = {name: mesh for name, mesh in world.items() if not name.endswith(SKY_SUFFIX)}
    shots = rank_shots(cameras(meta.ents), playable)
    glb.extras({"map": map_name, "cameras": shots, "light": lighting(meta.ents), "scale": SCALE})

    os.makedirs(out_dir, exist_ok=True)
    target = os.path.join(out_dir, f"{map_name}.glb")
    if bun:
        raw_path = target + ".raw.glb"
        glb.save(raw_path)
        pack(bun, raw_path, target)
        os.remove(raw_path)
    else:
        glb.save(target)
    with open(os.path.join(out_dir, f"{map_name}-light.webp"), "wb") as handle:
        handle.write(light_png(atlas))
    size = os.path.getsize(os.path.join(out_dir, f"{map_name}.glb")) / 1e6
    sky_note = f"3D skybox {len(sky['faces'])} faces, {sky_props} props" if sky else "no 3D skybox"
    print(f"{map_name}: {len(shots)} shots (open {[c['open'] for c in shots]}), "
          f"{len(world)} world materials, {prop_count} props, {sky_note}, "
          f"{len(model_cache)} prop models, atlas {atlas.shape[1]}x{atlas.shape[0]}, "
          f"{size:.1f} MB, {time.time() - started:.0f} s")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("maps", nargs="+")
    parser.add_argument("--tf", default=r"E:\SteamLibrary\steamapps\common\Team Fortress 2\tf")
    parser.add_argument("--out", default=os.path.join("..", "apps", "web", "public", "assets", "maps", "3d"))
    parser.add_argument("--texture-size", type=int, default=256)
    parser.add_argument("--bun", default=shutil.which("bun"), help="bun, to pack with gltfpack; none skips it")
    args = parser.parse_args()
    failed = []
    for name in args.maps:
        try:
            convert(name, args.tf, args.out, args.texture_size, args.bun)
        except Exception as error:  # one broken map must not stop the rest
            print(f"{name}: failed: {error!r}")
            failed.append(name)
    if failed:
        raise SystemExit(f"failed: {' '.join(failed)}")


if __name__ == "__main__":
    main()

"""The robots' stand poses, one still frame per weapon slot, out of each bot
model's own sequences (models/bots/<class>/bot_<class>.mdl and the
bot_<class>_animations.mdl it includes), for the robot preview: the robot
stands in the pose of the weapon in its hands, as a merc does.

  python -I tools/tf-loadout/robot_stances.py --stance-tools <titan.tf tools/tf-assets>
      [--game <TF2 tf folder>] [--check]

The frames come from titan.tf's stances.py (hype, tools/tf-assets: the
extractor the merc poses in public/assets/renown/stances/ come from),
pointed at the bot models. Its poses are in the class GLBs' space: inches,
and the root bone turned the way those GLBs' clips have it. The robot GLBs
in public/assets/renown/robots/models play their clip in that same space
(the root turned as in the class GLBs, whatever their rest pose says), but
in metres, so each pose only takes its robot GLB's unit, measured on that
GLB against the bot model's own skeleton: the GLB's bone lengths over the
model's. No robot is named here but by its model file. Writes

  apps/web/public/assets/renown/stances/robots/<model>.json
      {"primary": {"bip_pelvis": [qx, qy, qz, qw, px, py, pz], ...}, ...}

--check writes nothing and exits 1 when a file differs from the game files.
"""

import argparse
import json
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
ROBOTS = os.path.join(REPO, "apps", "web", "public", "assets", "renown", "robots", "models")
OUT = os.path.join(REPO, "apps", "web", "public", "assets", "renown", "stances", "robots")
DEFAULT_GAME = r"E:\SteamLibrary\steamapps\common\Team Fortress 2\tf"

# The robot GLB of each bot model TF2 has (g_szBotModels, g_szBotBossModels
# and the Sentry Buster's).
BOT_MODELS = {
    "scout": "bots/scout/bot_scout",
    "scout_boss": "bots/scout_boss/bot_scout_boss",
    "soldier": "bots/soldier/bot_soldier",
    "soldier_boss": "bots/soldier_boss/bot_soldier_boss",
    "pyro": "bots/pyro/bot_pyro",
    "pyro_boss": "bots/pyro_boss/bot_pyro_boss",
    "demo": "bots/demo/bot_demo",
    "demo_boss": "bots/demo_boss/bot_demo_boss",
    "heavy": "bots/heavy/bot_heavy",
    "heavy_boss": "bots/heavy_boss/bot_heavy_boss",
    "engineer": "bots/engineer/bot_engineer",
    "medic": "bots/medic/bot_medic",
    "sniper": "bots/sniper/bot_sniper",
    "spy": "bots/spy/bot_spy",
    "sentry_buster": "bots/demo/bot_sentry_buster",
}


def glb_nodes(path):
    """The GLB's nodes by name: (rotation, translation)."""
    with open(path, "rb") as handle:
        data = handle.read()
    length = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + length])
    out = {}
    for node in gltf["nodes"]:
        name = node.get("name")
        if name and name not in out:
            out[name] = (tuple(node.get("rotation", (0, 0, 0, 1))), tuple(node.get("translation", (0, 0, 0))))
    return out


def model_unit(bones, nodes):
    """The GLB's length per model inch: the median over every bone with a
    length in both."""
    ratios = sorted(
        sum(v * v for v in nodes[bone.name][1]) ** 0.5 / sum(v * v for v in bone.pos) ** 0.5
        for bone in bones
        if bone.name in nodes and sum(v * v for v in bone.pos) > 1e-6
    )
    return ratios[len(ratios) // 2]


def to_model_space(pose, unit):
    """One stand pose in the robot GLB's unit."""
    out = {}
    for name, (qx, qy, qz, qw, px, py, pz) in pose.items():
        quat = (qx, qy, qz, qw)
        if quat[3] < 0:
            quat = tuple(-value for value in quat)
        out[name] = [*quat, px * unit, py * unit, pz * unit]
    return out


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--stance-tools", required=True, help="titan.tf tools/tf-assets with stances.py")
    parser.add_argument("--game", default=DEFAULT_GAME)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    sys.path.insert(0, args.stance_tools)
    import mdl  # noqa: PLC0415
    import mdl_anim  # noqa: PLC0415
    import stances  # noqa: PLC0415
    from vpk import Vpk  # noqa: PLC0415

    def bot_sources(game, model):
        """stances.sources for a model outside models/player/."""
        data = game.read(f"models/{model}.mdl")
        if data is None:
            raise RuntimeError(f"models/{model}.mdl is not in the game files")
        found = []
        for include in mdl.includes(data):
            include_data = game.read(include)
            if include_data is not None:
                found.append((include_data, game.read(include[: -len(".mdl")] + ".ani")))
        found.append((data, game.read(f"models/{model}.ani")))
        return found

    stances.sources = bot_sources
    game = Vpk([os.path.join(args.game, "tf2_misc_dir.vpk")])
    os.makedirs(OUT, exist_ok=True)
    differs = []
    for name, model in BOT_MODELS.items():
        bones = mdl_anim.bones(game.read(f"models/{model}.mdl"))
        nodes = glb_nodes(os.path.join(ROBOTS, f"{name}.glb"))
        unit = model_unit(bones, nodes)
        poses = stances.class_stances(game, model)
        placed = {
            slot: {
                bone: [stances.number(value) for value in values]
                for bone, values in to_model_space(pose, unit).items()
            }
            for slot, pose in poses.items()
        }
        text = stances.encode(placed)
        path = os.path.join(OUT, f"{name}.json")
        if args.check:
            with open(path, encoding="utf-8") as handle:
                if handle.read() != text:
                    differs.append(name)
            continue
        with open(path, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(text)
        print(f"{name}: unit {unit:.5f}, {', '.join(placed)}")
    if differs:
        print("differs from the game files:", ", ".join(differs))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

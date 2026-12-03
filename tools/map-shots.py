# Map pictures for the site, made by TF2 itself.
#
# Every map ships spectator cameras (info_observer_point): spots and angles
# its author picked to show it off. This tool reads them from the .bsp, opens
# the map in the TF2 game client (a dedicated server cannot draw), flies a
# spectator to each camera and saves a picture, then photographs the whole
# map from straight above in tiles and joins them into one top-down view.
#
#   python tools/map-shots.py <tf folder> <out folder> <map> [<map> ...]
#   python tools/map-shots.py <tf folder> <out folder> --list <map> [...]
#
# Options: --scale <n>  world units per pixel of the top-down view (default 2)
#          --visible    keep the game window on screen instead of beside it
#          --list       only print the cameras and the plan
#
# The game runs with -insecure on a local listen server with cheats on, from
# its own game folder (<out>/.game), so the player's TF2 settings, HUD and
# screenshots are not used or changed. Steam must be signed in. Needs Pillow.
#
# Output per map: <out>/<map>/cam-1.jpg ..., overview.png (see-through around
# the map) and map.json: each camera's position, angles and field of view,
# and how to place a world position on the overview:
#   x pixel = (world x - left) / unitsPerPixel
#   y pixel = (top - world y) / unitsPerPixel

import json
import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from mapshots.bsp import read_map  # noqa: E402
from mapshots.game import ensure_steam, read_log, run_game, write_game_folder  # noqa: E402
from mapshots.plan import HEIGHT, WIDTH, map_steps, overview_plan, squirrel  # noqa: E402


def collect(name, info, overview, shots, out):
    """Moves one map's pictures into place and writes map.json."""
    from mapshots.stitch import build_overview

    folder = os.path.join(out, name)
    os.makedirs(folder, exist_ok=True)
    found = {entry.lower(): entry for entry in os.listdir(shots)}
    cameras = []
    for index, camera in enumerate(info["cameras"]):
        source = found.get(f"{name}__cam_{index + 1:02d}.jpg".lower())
        if not source:
            continue
        target = f"cam-{index + 1}.jpg"
        shutil.move(os.path.join(shots, source), os.path.join(folder, target))
        cameras.append({**camera, "file": target})
    tiles = {}
    for tile in overview["tiles"]:
        source = found.get(f"{name}__top_{tile['row']:02d}_{tile['col']:02d}.tga".lower())
        if source:
            tiles[(tile["row"], tile["col"])] = os.path.join(shots, source)
    top = build_overview(tiles, overview, os.path.join(folder, "overview.png"))
    for path in tiles.values():
        os.remove(path)
    with open(os.path.join(folder, "map.json"), "w") as handle:
        json.dump({"cameras": cameras, "map": name, "maxs": info["maxs"], "mins": info["mins"], "overview": top,
                   "size": [WIDTH, HEIGHT]}, handle, indent=2)
    complete = len(cameras) == len(info["cameras"]) and top is not None and top["tilesMissing"] == 0
    print(f"{name}: {len(cameras)} of {len(info['cameras'])} cameras, "
          f"{len(tiles)} of {len(overview['tiles'])} top-down tiles")
    return complete


def run(tf, out, maps, scale, visible):
    tf = os.path.abspath(tf)
    out = os.path.abspath(out)
    game_root = os.path.dirname(tf)
    infos = {name: read_map(os.path.join(tf, "maps", f"{name}.bsp")) for name in maps}
    overviews = {name: overview_plan(infos[name], scale) for name in maps}
    plans = []
    seconds = 0
    for index, name in enumerate(maps):
        then = f"map {maps[index + 1]}" if index + 1 < len(maps) else "quit"
        steps = map_steps(name, infos[name], overviews[name], then)
        seconds = max(seconds, sum(step["wait"] for step in steps))
        plans.append(f'\t["{name}"] = {squirrel(steps)},')
    here = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(here, "mapshots", "mapshots.nut")) as handle:
        script = "::RenownMapShotsPlans <- {\n" + "\n".join(plans) + "\n}\n\n" + handle.read()
    folder = os.path.join(out, ".game")
    log = write_game_folder(folder, script)
    if not ensure_steam():
        print("Steam is not signed in, and TF2 does not start without it.")
        sys.exit(1)
    done = run_game(game_root, folder, log, maps[0], maps, visible, seconds + 240)
    shots = os.path.join(folder, "screenshots")
    failed = [name for name in maps if not collect(name, infos[name], overviews[name], shots, out)]
    failed += [name for name in maps if name not in done and name not in failed]
    if failed:
        print("incomplete:", ", ".join(failed))
        print("last lines of the game's log:\n" + read_log(log)[-1500:])
        sys.exit(1)


def main(argv):
    options = {"scale": 2.0, "visible": False, "list": False}
    rest = []
    index = 0
    while index < len(argv):
        arg = argv[index]
        if arg == "--scale":
            index += 1
            options["scale"] = float(argv[index])
        elif arg in ("--visible", "--list"):
            options[arg[2:]] = True
        else:
            rest.append(arg)
        index += 1
    if len(rest) < 3:
        print("usage: map-shots.py <tf folder> <out folder> [--list] [--scale n] [--visible] <map> [<map> ...]")
        sys.exit(2)
    tf, out, maps = rest[0], rest[1], rest[2:]
    if options["list"]:
        for name in maps:
            info = read_map(os.path.join(tf, "maps", f"{name}.bsp"))
            overview = overview_plan(info, options["scale"])
            print(name, json.dumps({"cameras": info["cameras"], "maxs": info["maxs"], "mins": info["mins"],
                                    "overview": {k: v for k, v in overview.items() if k != "tiles"}}))
        return
    run(tf, out, maps, options["scale"], options["visible"])


if __name__ == "__main__":
    main(sys.argv[1:])

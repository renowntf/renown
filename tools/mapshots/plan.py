# Turns a map's cameras and bounds into the list of steps the in-game script
# runs: fly to each camera and save a picture, then photograph the map from
# straight above in tiles.

import math

WIDTH, HEIGHT = 1920, 1080

# Applied once per map, before the first picture. r_drawvgui hides every menu
# (team select, MOTD) along with the HUD.
SETUP = "; ".join([
    "sv_cheats 1", "r_drawvgui 0", "cl_drawhud 0", "r_drawviewmodel 0", "net_graph 0", "cl_showfps 0",
    "hud_saytext_time 0", "mat_motion_blur_enabled 0", "jointeam spectate",
])

# The top-down view: no sky and no fog, the whole map drawn and sent whatever
# the camera could normally see, and one fixed exposure so tiles match.
OVERVIEW_ON = "; ".join([
    "r_skybox 0", "r_3dsky 0", "fog_override 1", "fog_enable 0", "fog_enableskybox 0", "r_novis 1",
    "sv_force_transmit_ents 1", "r_farz 60000", "mat_force_tonemap_scale 1", "mat_bloomscale 0",
])
OVERVIEW_OFF = "; ".join([
    "cl_leveloverview 0", "r_skybox 1", "r_3dsky 1", "fog_override 0", "r_novis 0", "sv_force_transmit_ents 0",
    "r_farz -1", "mat_force_tonemap_scale 0", "mat_bloomscale 1", "r_drawvgui 1", "cl_drawhud 1",
])


def overview_plan(info, units_per_pixel=2.0):
    """The tiles of the top-down view.

    cl_leveloverview <s> draws an orthographic view from above, centred on the
    player, 1024 * s world units tall (whole units) and as wide as the screen's
    aspect makes it. Up is +y, right is +x.
    """
    mins, maxs = info["mins"], info["maxs"]
    # Whole and even in both directions: the engine halves them as integers.
    tile_h = max(18, int(round(HEIGHT * units_per_pixel / 18)) * 18)
    tile_w = tile_h * WIDTH // HEIGHT
    cols = max(1, math.ceil((maxs[0] - mins[0]) / tile_w))
    rows = max(1, math.ceil((maxs[1] - mins[1]) / tile_h))
    left = (mins[0] + maxs[0]) / 2 - cols * tile_w / 2
    top = (mins[1] + maxs[1]) / 2 + rows * tile_h / 2
    tiles = []
    for row in range(rows):
        for col in range(cols):
            tiles.append({"col": col, "row": row, "x": left + (col + 0.5) * tile_w, "y": top - (row + 0.5) * tile_h})
    return {
        "cols": cols, "left": left, "rows": rows, "scale": (tile_h + 0.25) / 1024, "tiles": tiles, "top": top,
        "unitsPerPixel": tile_h / HEIGHT, "z": maxs[2],
    }


def map_steps(name, info, overview, then):
    """Steps for one map. `then` is the console command that follows it."""
    steps = [{"console": SETUP, "wait": 3.0}, {"roam": True, "wait": 2.0}]
    for index, camera in enumerate(info["cameras"]):
        steps.append({"angles": camera["angles"], "eye": True, "fov": int(round(camera["fov"])),
                      "origin": camera["origin"], "wait": 5.0 if index == 0 else 2.5})
        steps.append({"console": f"jpeg {name}__cam_{index + 1:02d} 95", "wait": 1.2})
    steps.append({"console": f"{OVERVIEW_ON}; cl_leveloverview {overview['scale']:.6f}", "wait": 1.0})
    for index, tile in enumerate(overview["tiles"]):
        steps.append({"angles": [90.0, 90.0, 0.0], "fov": 90, "origin": [tile["x"], tile["y"], overview["z"]],
                      "wait": 5.0 if index == 0 else 2.5})
        steps.append({"console": f"screenshot {name}__top_{tile['row']:02d}_{tile['col']:02d}", "wait": 1.5})
    steps.append({"console": f"{OVERVIEW_OFF}; echo RENOWN_MAPSHOTS_DONE {name}", "wait": 1.5})
    steps.append({"console": then, "wait": 30.0})
    return steps


def squirrel(value):
    """A Python value as a Squirrel literal."""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return repr(round(value, 4)) if isinstance(value, float) else str(value)
    if isinstance(value, str):
        return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'
    if isinstance(value, (list, tuple)):
        return "[" + ", ".join(squirrel(v) for v in value) + "]"
    if isinstance(value, dict):
        return "{ " + ", ".join(f"{key} = {squirrel(v)}" for key, v in value.items()) + " }"
    raise TypeError(f"cannot write {type(value).__name__} for the game script")

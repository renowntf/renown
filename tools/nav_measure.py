# How big a map is and how much of it robots can walk, in numbers only
# (.github/workflows/map-measure.yml, issue #257).
#
#   python3 -I tools/nav_measure.py <label> <map.bsp> <map.nav>
#   python3 -I tools/nav_measure.py --packed-nav <map.bsp> <out.nav>
#   python3 -I tools/nav_measure.py --spawns <map.bsp>
#
# The nav layout is the one navfile.inc of Attack on Teufort reads (the SDK's
# CNavArea::Load and CTFNavArea::Load). "Main part" is the walk network of
# renown/nav_network.inc: the largest set of areas a robot can walk to from
# each other, both ways. Areas count on every floor, so a room over a tunnel
# counts twice in "nav floor"; "seen from above" counts each spot once.
# The .bsp and .nav may come from strangers: they are only read.

import heapq
import io
import json
import math
import struct
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "mapshots"))
import bsp  # noqa: E402

NAV_MAGIC = 0xFEEDFACE
MAX_AREAS = 100_000
PAKFILE_LUMP = 40
MODELS_LUMP = 14
# A point stands on an area up to this far past its edge, this far over it
# (spawns hang in the air a little) and this far under it.
EDGE, OVER, UNDER = 8.0, 512.0, 24.0
# TF2 makes its mesh on a grid of this many units.
CELL = 25
# Two floors closer than this have no room for a player between them.
PLAYER_HEIGHT = 83


class Reader:
    def __init__(self, data):
        self.data = data
        self.at = 0

    def take(self, layout):
        values = struct.unpack_from("<" + layout, self.data, self.at)
        self.at += struct.calcsize("<" + layout)
        return values if len(values) > 1 else values[0]

    def skip(self, count):
        self.at += count
        if self.at > len(self.data):
            raise ValueError("the nav mesh ends early")


def read_nav(path):
    r = Reader(Path(path).read_bytes())
    magic, version, sub_version, _bsp_bytes = r.take("IIII")
    if magic != NAV_MAGIC or version != 16:
        raise ValueError(f"nav version {version} is not read")
    r.skip(1)
    for _ in range(r.take("H")):
        r.skip(r.take("H"))
    r.skip(1)
    count = r.take("I")
    if not 0 < count <= MAX_AREAS:
        raise ValueError(f"{count} nav areas")
    areas = []
    for _ in range(count):
        area_id, _flags = r.take("II")
        nwx, nwy, nwz, sex, sey, sez, nez, swz = r.take("8f")
        links = []
        for _dir in range(4):
            total = r.take("I")
            links.extend(struct.unpack_from(f"<{total}I", r.data, r.at))
            r.skip(4 * total)
        r.skip(r.take("B") * 17)
        for _encounter in range(r.take("I")):
            r.skip(10)
            r.skip(r.take("B") * 5)
        r.skip(2)
        for _ladder in range(2):
            r.skip(r.take("I") * 4)
        r.skip(8 + 16)
        r.skip(r.take("I") * 5 + 4)
        if sub_version > 1:
            r.skip(4)
        corners = (nwz, sez, nez, swz)
        areas.append(
            {
                "box": (nwx, nwy, sex, sey),
                "corners": corners,
                "center": ((nwx + sex) / 2, (nwy + sey) / 2, sum(corners) / 4),
                "high": max(corners),
                "id": area_id,
                "links": links,
                "low": min(corners),
                "size": abs(sex - nwx) * abs(sey - nwy),
            }
        )
    index = {area["id"]: row for row, area in enumerate(areas)}
    for area in areas:
        area["links"] = [index[link] for link in area["links"] if link in index]
    return areas


def reach(links, start):
    seen = set(start)
    todo = list(start)
    while todo:
        for other in links[todo.pop()]:
            if other not in seen:
                seen.add(other)
                todo.append(other)
    return seen


def main_part(links, back):
    """The largest strongly connected part (Kosaraju, without recursion)."""
    order, seen = [], set()
    for root in range(len(links)):
        if root in seen:
            continue
        seen.add(root)
        work = [(root, iter(links[root]))]
        while work:
            row, rest = work[-1]
            other = next((o for o in rest if o not in seen), None)
            if other is None:
                order.append(row)
                work.pop()
            else:
                seen.add(other)
                work.append((other, iter(links[other])))
    best, done = set(), set()
    for root in reversed(order):
        if root in done:
            continue
        part, todo = {root}, [root]
        done.add(root)
        while todo:
            for other in back[todo.pop()]:
                if other not in done:
                    done.add(other)
                    part.add(other)
                    todo.append(other)
        if len(part) > len(best):
            best = part
    return best


def floors(areas, rows):
    """The floor heights over each grid cell, lowest first."""
    cells = {}
    for row in rows:
        x0, y0, x1, y1 = areas[row]["box"]
        nw, se, ne, sw = areas[row]["corners"]
        for column in range(math.ceil(x0 / CELL - 0.5), math.ceil(x1 / CELL - 0.5)):
            east = ((column + 0.5) * CELL - x0) / (x1 - x0)
            for line in range(math.ceil(y0 / CELL - 0.5), math.ceil(y1 / CELL - 0.5)):
                south = ((line + 0.5) * CELL - y0) / (y1 - y0)
                north_edge, south_edge = nw + (ne - nw) * east, sw + (se - sw) * east
                height = north_edge + (south_edge - north_edge) * south
                cells.setdefault((column, line), []).append(height)
    for heights in cells.values():
        heights.sort()
    return cells


def area_under(areas, point):
    best, best_gap = None, None
    for row, area in enumerate(areas):
        x0, y0, x1, y1 = area["box"]
        if not (x0 - EDGE <= point[0] <= x1 + EDGE and y0 - EDGE <= point[1] <= y1 + EDGE):
            continue
        if not area["low"] - UNDER <= point[2] <= area["high"] + OVER:
            continue
        gap = max(area["low"] - point[2], point[2] - area["high"], 0.0)
        if best is None or gap < best_gap:
            best, best_gap = row, gap
    return best


def walk(areas, start, goals):
    """Shortest walk over the mesh, from area centre to area centre."""
    distance = {start: 0.0}
    todo = [(0.0, start)]
    while todo:
        so_far, row = heapq.heappop(todo)
        if row in goals:
            return so_far
        if so_far > distance[row]:
            continue
        for other in areas[row]["links"]:
            total = so_far + math.dist(areas[row]["center"], areas[other]["center"])
            if total < distance.get(other, math.inf):
                distance[other] = total
                heapq.heappush(todo, (total, other))
    return None


def places(path):
    """Spawns by team, and what is fought over, from the map's entities."""
    data = Path(path).read_bytes()
    models = bsp._lump(data, MODELS_LUMP)
    text = bsp._lump(data, 0).decode("latin-1")
    spawns, goals = {"2": [], "3": []}, []
    for block in bsp.re.findall(r"\{([^{}]*)\}", text):
        entity = dict(bsp.re.findall(r'"([^"]*)"\s+"([^"]*)"', block))
        kind = entity.get("classname")
        point = bsp._floats(entity.get("origin", ""), 3)
        if kind == "info_player_teamspawn" and point:
            spawns.setdefault(entity.get("TeamNum", "0"), []).append(point)
        elif kind in ("item_teamflag", "team_control_point") and point:
            goals.append(point)
        elif kind == "func_capturezone" and entity.get("model", "").startswith("*"):
            box = struct.unpack_from("<6f", models, int(entity["model"][1:]) * 48)
            goals.append([(box[0] + box[3]) / 2, (box[1] + box[4]) / 2, box[2] + 16])
    return spawns, goals


def size(low, high):
    return " x ".join(f"{high[axis] - low[axis]:,.0f}" for axis in range(len(low)))


def share(part, whole):
    return f"{100 * part / whole:.1f}%" if whole else "none"


def measure(label, bsp_path, nav_path):
    def say(name, value):
        print(f"{label} | {name} | {value}")

    world = struct.unpack_from("<6f", bsp._lump(Path(bsp_path).read_bytes(), MODELS_LUMP), 0)
    playable = bsp.read_map(bsp_path)
    say("world bounds, skybox included", size(world[:3], world[3:]))
    say("bounds around the entities", size(playable["mins"], playable["maxs"]))

    areas = read_nav(nav_path)
    links = [area["links"] for area in areas]
    back = [[] for _ in areas]
    for row, others in enumerate(links):
        for other in others:
            back[other].append(row)
    main = main_part(links, back)
    total = sum(area["size"] for area in areas)
    walkable = sum(areas[row]["size"] for row in main)
    say("nav areas", f"{len(areas):,}, {len(main):,} in the main part")
    say("nav floor", f"{total / 1e6:.2f} million square units")
    say("nav floor in the main part", f"{walkable / 1e6:.2f} million square units, {share(walkable, total)}")
    into = sum(areas[row]["size"] for row in reach(links, main))
    say("nav floor a robot can walk to from the main part", share(into, total))
    boxes = [areas[row]["box"] for row in main]
    low = [min(box[0] for box in boxes), min(box[1] for box in boxes)]
    high = [max(box[2] for box in boxes), max(box[3] for box in boxes)]
    low.append(min(areas[row]["low"] for row in main))
    high.append(max(areas[row]["high"] for row in main))
    say("extent of the main part", size(low, high))

    cells = floors(areas, main)
    spot = CELL * CELL / 1e6
    box = (high[0] - low[0]) * (high[1] - low[1]) / 1e6
    say(
        "main part seen from above",
        f"{len(cells) * spot:.2f} million square units, {share(len(cells) * spot, box)} of its rectangle",
    )
    gaps = [upper - lower for heights in cells.values() for lower, upper in zip(heights, heights[1:])]
    tight = sum(gap < PLAYER_HEIGHT for gap in gaps)
    say(
        "floor over other floor",
        f"{len(gaps) * spot:.2f} million square units, {tight * spot:.2f} of it with no room for a player between",
    )
    tops = sorted(heights[-1] for heights in cells.values())
    marks = ", ".join(f"{tops[int(part * (len(tops) - 1))]:,.0f}" for part in (0, 0.1, 0.25, 0.5, 0.75, 0.9, 1))
    say("height of the top floor at 0, 10, 25, 50, 75, 90 and 100%", marks)
    say("largest areas", ", ".join(f"{size:,.0f}" for size in sorted((areas[row]["size"] for row in main))[:-6:-1]))

    can_enter = reach(back, main)
    spawns, goals = places(bsp_path)
    on_main = {}
    for name, points in (("RED spawns", spawns["2"]), ("BLU spawns", spawns["3"]), ("flags, zones and points", goals)):
        rows = [area_under(areas, point) for point in points]
        on_main[name] = [row for row in rows if row in main]
        leave = sum(row in can_enter for row in rows)
        say(name, f"{len(points)}, {len(on_main[name])} on the main part, {leave} with a way to it")
    red, blu = on_main["RED spawns"], set(on_main["BLU spawns"])
    route = walk(areas, red[0], blu) if red and blu else None
    say("walk from RED's spawn to BLU's", "none" if route is None else f"{route:,.0f} units")


def packed_nav(bsp_path, out):
    data = bsp._lump(Path(bsp_path).read_bytes(), PAKFILE_LUMP)
    with zipfile.ZipFile(io.BytesIO(data)) as pack:
        names = [name for name in pack.namelist() if name.lower().endswith(".nav")]
        if not names:
            return 1
        Path(out).write_bytes(pack.read(names[0]))
    return 0


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--spawns":
        print(json.dumps([point for team in places(sys.argv[2])[0].values() for point in team]))
        sys.exit()
    if len(sys.argv) != 4:
        sys.exit("usage: nav_measure.py <label> <map.bsp> <map.nav>")
    if sys.argv[1] == "--packed-nav":
        sys.exit(packed_nav(sys.argv[2], sys.argv[3]))
    measure(*sys.argv[1:])

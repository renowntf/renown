# Sniper spots for Defender Bots on maps without a config of their own
# (issue #267). They come from the map itself: its entities and its nav mesh.
#
#   python3 -I tools/sniper_spots.py <map.bsp> <map.nav> <out.cfg>
#
# 1. Goals: what RED holds (its control points, the hill, its flag, or the
#    zones the robots take things to).
# 2. Routes: the nav areas on BLU's shortest and near-shortest walks from its
#    spawns to each goal.
# 3. Spots: areas on RED's side that see the most of those routes at a
#    Sniper's range, higher ones first. Never in a spawn room, a trigger that
#    hurts, or on the route itself, and always with a way to the goal and back.
#
# A map whose files do not say enough for this gets no file and exit code 1.
# The .bsp and .nav may come from strangers: they are only read.

import heapq
import math
import re
import struct
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "mapshots"))
import bsp  # noqa: E402
import nav_measure  # noqa: E402

RED, BLU = "2", "3"
SPAWN_ROOM_FLAGS = 0x2 | 0x4
SEES_ALL, SEES_PART = 2, 1
SNIPER_SPOT_FLAGS = 0x2 | 0x4
KEEP_OUT = ("func_respawnroom", "trigger_hurt", "func_capturezone", "func_upgradestation")
# Routes up to this much longer than the shortest one count too.
# A wide-open map is tried again with less, to leave ground beside the route.
DETOURS = (1.1, 1.05, 1.02)
# A Sniper's range to the route: nothing nearer, best between, nothing past.
NEAR, GOOD_FROM, GOOD_TO, FAR = 350.0, 700.0, 1800.0, 3000.0
# A spot is at most this long a walk from the goal it guards, or further on
# a map where a flag lies deep in its base.
GUARD_WALKS = (2200.0, 3500.0, 5000.0)
# A goal over a pit or in the air stands on the nearest area this close.
GOAL_REACH = 700.0
# A hint sits at eye level, as in the configs made by hand.
EYES = 45.0
OFF_ROUTE = 150.0
APART = 450.0
ROOM = 45.0
SPOTS, SPOTS_MANY_GOALS = 6, 8
FEW = 3
# A trigger over more of the mesh than this is not a place to keep out of.
WHOLE_MAP = 0.25
# The least share of the best spot's worth that still makes a spot.
WORTH = 0.12


def read_nav(path):
    """The nav areas with what they see, their flags and hiding spots."""
    areas = nav_measure.read_nav(path)
    r = nav_measure.Reader(Path(path).read_bytes())
    _magic, _version, sub_version, _bytes = r.take("IIII")
    r.skip(1)
    for _ in range(r.take("H")):
        r.skip(r.take("H"))
    r.skip(1)
    index = {area["id"]: row for row, area in enumerate(areas)}
    for area in areas if r.take("I") else []:
        r.skip(8 + 32)
        for _dir in range(4):
            r.skip(4 * r.take("I"))
        area["spots"] = []
        for _ in range(r.take("B")):
            _id, x, y, z, flags = r.take("IfffB")
            area["spots"].append((x, y, z, flags))
        for _encounter in range(r.take("I")):
            r.skip(10)
            r.skip(r.take("B") * 5)
        r.skip(2)
        for _ladder in range(2):
            r.skip(r.take("I") * 4)
        r.skip(8 + 16)
        seen = {}
        for _ in range(r.take("I")):
            other, how = r.take("IB")
            if other in index:
                seen[index[other]] = how
        area["seen"] = seen
        area["like"] = index.get(r.take("I"))
        area["flags"] = r.take("I") if sub_version > 1 else 0
    return areas


def sees(areas, row):
    """What an area sees: its own list over the one it shares."""
    own, like = areas[row]["seen"], areas[row]["like"]
    if like is None or like == row:
        return own
    return {**areas[like]["seen"], **own}


def entities(path):
    data = Path(path).read_bytes()
    models = bsp._lump(data, nav_measure.MODELS_LUMP)
    text = bsp._lump(data, 0).decode("latin-1")
    found = []
    for block in re.findall(r"\{([^{}]*)\}", text):
        entity = dict(re.findall(r'"([^"]*)"\s+"([^"]*)"', block))
        entity["at"] = bsp._floats(entity.get("origin", ""), 3)
        model = entity.get("model", "")
        if re.fullmatch(r"\*\d+", model):
            box = struct.unpack_from("<6f", models, int(model[1:]) * 48)
            move = entity["at"] or (0, 0, 0)
            entity["box"] = [box[axis] + move[axis % 3] for axis in range(6)]
        found.append(entity)
    return found


def middle(entity):
    box = entity.get("box")
    if box:
        return ((box[0] + box[3]) / 2, (box[1] + box[4]) / 2, box[2] + 16)
    return entity["at"]


def goal_kinds(found):
    """What RED holds, the most telling kind first."""
    kinds = {}
    for entity in found:
        if middle(entity):
            kinds.setdefault(entity.get("classname"), []).append(entity)
    points = kinds.get("team_control_point", [])
    yield [e for e in points if e.get("point_default_owner", "0") != BLU]
    yield points
    flags = kinds.get("item_teamflag", [])
    yield [e for e in flags if e.get("TeamNum") == RED]
    yield kinds.get("func_capturezone", []) + kinds.get("func_passtime_goal", [])
    yield flags
    yield [e for e in kinds.get("info_player_teamspawn", []) if e.get("TeamNum") == RED]


def goals_on(areas, found):
    """The goals of each kind the map has, as rows of the mesh."""
    for entities_of_kind in goal_kinds(found):
        goals = []
        for entity in entities_of_kind:
            point = middle(entity)
            row = nav_measure.area_under(areas, point)
            if row is None:
                row = min(range(len(areas)), key=lambda r: math.dist(areas[r]["center"], point))
                if math.dist(areas[row]["center"], point) > GOAL_REACH:
                    continue
            goals.append({row})
        if goals:
            yield goals


def distances(areas, links, starts):
    best = dict.fromkeys(starts, 0.0)
    todo = [(0.0, row) for row in best]
    heapq.heapify(todo)
    while todo:
        so_far, row = heapq.heappop(todo)
        if so_far > best[row]:
            continue
        for other in links[row]:
            total = so_far + math.dist(areas[row]["center"], areas[other]["center"])
            if total < best.get(other, math.inf):
                best[other] = total
                heapq.heappush(todo, (total, other))
    return best


def under(areas, points):
    rows = {nav_measure.area_under(areas, point) for point in points}
    return rows - {None}


def inside(point, box, pad):
    return all(box[axis] - pad <= point[axis] <= box[axis + 3] + pad for axis in range(3))


def range_worth(distance):
    if distance <= NEAR or distance >= FAR:
        return 0.0
    if distance < GOOD_FROM:
        return (distance - NEAR) / (GOOD_FROM - NEAR)
    if distance > GOOD_TO:
        return (FAR - distance) / (FAR - GOOD_TO)
    return 1.0


def keep_outs(areas, found):
    """Where a Sniper must not stand: spawn rooms, zones and what hurts."""
    boxes = []
    for entity in found:
        if "box" not in entity or entity.get("classname") not in KEEP_OUT:
            continue
        # A trigger over much of the map is for the end of a round, not a pit.
        covered = sum(inside(area["center"], entity["box"], 0) for area in areas)
        if entity.get("StartDisabled", "0") == "0" and covered <= WHOLE_MAP * len(areas):
            boxes.append(entity["box"])
    return boxes


def reversed_links(links):
    back = [[] for _ in links]
    for row, others in enumerate(links):
        for other in others:
            back[other].append(row)
    return back


def walks(areas, spawns):
    """The mesh's own ways first. Then, for a mesh in pieces, every way both
    ways, and last from the open ground nearest to the spawns."""
    links = [area["links"] for area in areas]
    back = reversed_links(links)
    blu = under(areas, spawns)
    yield links, back, blu
    both = [sorted({*out, *into}) for out, into in zip(links, back, strict=True)]
    yield both, both, blu
    main = nav_measure.main_part(both, both)
    yield both, both, {min(main, key=lambda row: math.dist(areas[row]["center"], spawn)) for spawn in spawns}


def spots_of(bsp_path, nav_path):
    found = entities(bsp_path)
    areas = read_nav(nav_path)
    if not any(area["seen"] for area in areas):
        raise ValueError("the nav mesh does not say what its areas see")
    spawns = [e["at"] for e in found if e.get("classname") == "info_player_teamspawn" and e.get("TeamNum") == BLU and e["at"]]
    if not spawns:
        raise ValueError("no BLU spawns")
    keep_out = keep_outs(areas, found)
    best = [], {}
    for way, (links, back, blu) in enumerate(walks(areas, spawns)):
        from_blu = distances(areas, links, blu)
        for goals in goals_on(areas, found):
            limit = SPOTS_MANY_GOALS if len(goals) > 2 else SPOTS
            for guard_walk in GUARD_WALKS:
                for detour in DETOURS:
                    route, guard = ways_in(areas, links, back, from_blu, goals, guard_walk, detour)
                    chosen = choose(worth_of(areas, route, guard, keep_out), limit)
                    if len(chosen) > len(best[0]):
                        facts = {"areas": len(areas), "goals": len(goals), "guard": len(guard), "route": len(route)}
                        best = chosen, {**facts, "walk": round(guard_walk), "detour": detour, "way": way}
                    if len(chosen) >= FEW:
                        return best
    return best


def ways_in(areas, links, back, from_blu, goals, guard_walk, detour):
    """BLU's routes to the goals, and RED's ground around them."""
    route, guard = {}, {}
    for goal in goals:
        to_goal = distances(areas, back, goal)
        out = distances(areas, links, goal)
        ways = [from_blu[row] for row in goal if row in from_blu]
        if not ways:
            continue
        for row, walked in from_blu.items():
            left = to_goal.get(row, math.inf)
            if walked + left <= detour * min(ways):
                # The last part of the way matters most to who guards the goal.
                route[row] = max(route.get(row, 0.0), 1.0 if left < guard_walk else 0.4)
        for row, walk in out.items():
            # RED's side: nearer the goal than BLU's way in, with a way back.
            if walk <= guard_walk and row in to_goal and walk < from_blu.get(row, math.inf):
                guard[row] = min(walk, guard.get(row, math.inf))
    return route, guard


def worth_of(areas, route, guard, keep_out):
    """Each area a Sniper could hold, with its spot and what it sees."""
    centres = {row: areas[row]["center"] for row in route}
    worth = {}
    for row in guard:
        area = areas[row]
        x0, y0, x1, y1 = area["box"]
        if row in route or area["flags"] & SPAWN_ROOM_FLAGS or min(x1 - x0, y1 - y0) < ROOM:
            continue
        spot = next((s[:3] for s in area["spots"] if s[3] & SNIPER_SPOT_FLAGS), area["center"])
        if any(inside(spot, box, 32) for box in keep_out):
            continue
        if min(math.dist(spot, centre) for centre in centres.values()) < OFF_ROUTE:
            continue
        seen = {}
        for other, how in sees(areas, row).items():
            if other not in route or how not in (SEES_ALL, SEES_PART):
                continue
            centre = centres[other]
            value = range_worth(math.dist(spot, centre)) * route[other]
            value *= 1.0 if how == SEES_ALL else 0.35
            value *= 1.0 + min(max(spot[2] - centre[2], -100.0), 300.0) / 400.0
            if value > 0:
                seen[other] = value * math.sqrt(areas[other]["size"])
        if seen:
            worth[row] = (spot, seen, 1.25 if spot != area["center"] else 1.0)

    return worth


def choose(worth, limit):
    # One after the other: what a spot already covers counts less for the next.
    covered, chosen, top = {}, [], None
    while worth and len(chosen) < limit:
        value, row = max(
            (sum(v * 0.35 ** covered.get(o, 0) for o, v in seen.items()) * bonus, row)
            for row, (_spot, seen, bonus) in worth.items()
        )
        top = top or value
        if value < WORTH * top:
            break
        spot, seen, _bonus = worth[row]
        chosen.append((spot, value))
        for other in seen:
            covered[other] = covered.get(other, 0) + 1
        worth = {r: w for r, w in worth.items() if math.dist(w[0], spot) >= APART}
    return [spot for spot, _value in chosen]


def config(spots):
    lines = ['"MapConfig"', "{", '    "SniperSpot"', "    {"]
    for number, spot in enumerate(spots, 1):
        origin = " ".join(str(round(value)) for value in (spot[0], spot[1], spot[2] + EYES))
        lines += [f'        "{number}"', "        {", f'            "origin" "{origin}"', "        }"]
    return "\n".join([*lines, "    }", "}", ""])


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit("usage: sniper_spots.py <map.bsp> <map.nav> <out.cfg>")
    try:
        chosen, facts = spots_of(sys.argv[1], sys.argv[2])
    except ValueError as problem:
        sys.exit(f"{Path(sys.argv[1]).stem}: {problem}")
    if len(chosen) < FEW:
        sys.exit(f"{Path(sys.argv[1]).stem}: only {len(chosen)} spots, {facts}")
    Path(sys.argv[3]).write_text(config(chosen), encoding="utf-8", newline="\n")
    print(f"{Path(sys.argv[1]).stem}: {len(chosen)} spots, {facts}")

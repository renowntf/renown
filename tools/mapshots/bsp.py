# Reads what the screenshot tool needs from a Source .bsp: the spectator
# cameras the map's author placed (info_observer_point) and the bounds of the
# playable area.

import lzma
import re
import struct


def _lump(data, index):
    offset, length, _version, _fourcc = struct.unpack_from("<iiii", data, 8 + index * 16)
    raw = data[offset:offset + length]
    # Valve's LZMA lumps: "LZMA", actual size, lzma size, 5 property bytes.
    if raw[:4] == b"LZMA":
        actual, packed = struct.unpack_from("<II", raw, 4)
        props = raw[12:17]
        dict_size = struct.unpack_from("<I", props, 1)[0]
        lc = props[0] % 9
        lp = (props[0] // 9) % 5
        pb = (props[0] // 9) // 5
        filters = [{"id": lzma.FILTER_LZMA1, "dict_size": dict_size, "lc": lc, "lp": lp, "pb": pb}]
        raw = lzma.LZMADecompressor(lzma.FORMAT_RAW, filters=filters).decompress(raw[17:17 + packed])[:actual]
    return raw


def _floats(text, count):
    try:
        values = [float(v) for v in text.split()]
    except ValueError:
        return None
    return values if len(values) == count else None


def read_map(path):
    with open(path, "rb") as handle:
        data = handle.read()
    if data[:4] != b"VBSP":
        raise ValueError(f"{path} is not a Source map")
    text = _lump(data, 0).decode("latin-1")
    entities = [dict(re.findall(r'"([^"]*)"\s+"([^"]*)"', block)) for block in re.findall(r"\{([^{}]*)\}", text)]
    cameras = []
    for entity in entities:
        if entity.get("classname") != "info_observer_point":
            continue
        origin = _floats(entity.get("origin", "0 0 0"), 3)
        angles = _floats(entity.get("angles", "0 0 0"), 3)
        if not origin or not angles:
            continue
        try:
            fov = float(entity.get("fov", 0) or 0)
        except ValueError:
            fov = 0.0
        cameras.append({"angles": angles, "fov": fov or 90.0, "name": entity.get("targetname", ""), "origin": origin})
    # The world model's bounds also hold the 3D skybox, often far off to the
    # side. The playable area is where the map's entities are: take their
    # origins, drop the sky camera's surroundings and the outer 2% on each
    # axis, and pad.
    sky = None
    points = []
    for entity in entities:
        point = _floats(entity.get("origin", ""), 3)
        if not point:
            continue
        if entity.get("classname") == "sky_camera":
            sky = point
            continue
        points.append(point)
    if sky:
        points = [p for p in points if sum((p[i] - sky[i]) ** 2 for i in range(3)) > 1024 ** 2]
    models = _lump(data, 14)
    world_mins = list(struct.unpack_from("<3f", models, 0))
    world_maxs = list(struct.unpack_from("<3f", models, 12))
    if len(points) < 8:
        return {"cameras": cameras, "maxs": world_maxs, "mins": world_mins}
    mins, maxs = [], []
    for axis in range(3):
        values = sorted(p[axis] for p in points)
        cut = len(values) // 50
        low, high = values[cut], values[len(values) - 1 - cut]
        pad = 768 if axis < 2 else 512
        mins.append(max(world_mins[axis], low - pad))
        maxs.append(min(world_maxs[axis], high + pad))
    return {"cameras": cameras, "maxs": maxs, "mins": mins}

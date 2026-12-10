# The invisible walls of a TF2 map that stop players (player clip brushes),
# for the radar pictures of the live match view (apps/web/scripts/
# map-radar.ts). The 3D maps (convert.py) draw only what is seen, so a
# radar baked from them alone would let mercs walk past the edge of the
# play space into the scenery. Each brush is the planes that bound it.
#
#   python -m map3d.clips mvm_decoy [path/to/workshop_map.bsp]
#       --tf "E:/SteamLibrary/steamapps/common/Team Fortress 2/tf"
#
# Run from tools/. Prints JSON: [[[nx, ny, nz, dist], ...], ...], one list of
# planes per brush; a point is inside a brush when n . p <= dist for all.

import argparse
import json
import os
import struct
import sys

from .bsp import LUMP_PLANES, _lumps

LUMP_BRUSHES = 18
LUMP_BRUSHSIDES = 19
CONTENTS_PLAYERCLIP = 0x10000


def clip_brushes(path: str) -> list:
    with open(path, "rb") as handle:
        _version, lumps = _lumps(handle.read())
    planes = lumps[LUMP_PLANES]
    sides = lumps[LUMP_BRUSHSIDES]
    brushes = lumps[LUMP_BRUSHES]
    out = []
    for at in range(0, len(brushes), 12):
        first, count, contents = struct.unpack_from("<iii", brushes, at)
        if not contents & CONTENTS_PLAYERCLIP:
            continue
        bounds = []
        for side in range(first, first + count):
            # Bevel sides are kept: they bound nothing more, but they give
            # every brush its six axial planes, so its box is known.
            (plane,) = struct.unpack_from("<H", sides, side * 8)
            nx, ny, nz, dist = struct.unpack_from("<ffff", planes, plane * 20)
            bounds.append([round(nx, 6), round(ny, 6), round(nz, 6), round(dist, 3)])
        if bounds:
            out.append(bounds)
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("map")
    parser.add_argument("--tf", default=r"E:\SteamLibrary\steamapps\common\Team Fortress 2\tf")
    args = parser.parse_args()
    path = args.map if args.map.endswith(".bsp") else os.path.join(args.tf, "maps", f"{args.map}.bsp")
    json.dump(clip_brushes(path), sys.stdout)


if __name__ == "__main__":
    main()

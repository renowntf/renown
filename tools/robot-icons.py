"""Export TF2's wave bar icons of robots, 64x64 PNG.

usage: python -I tools/robot-icons.py <tf folder> apps/web/public/assets/renown/robots <icon>...

An icon is a popfile ClassIcon: TF2 draws materials/hud/leaderboard_class_<icon>.vmt.
Several of those materials only point at another icon's texture (the _crit
ones draw the plain robot, which the game rings red), so this reads the
material's $baseTexture from tf2_misc_dir.vpk and the texture from
tf2_textures_dir.vpk, and writes <out>/<icon>.png. The web test
robot-icons.test.ts lists the icons the roster uses that have no PNG yet.
Needs the pip packages vpk, srctools and pillow.
"""
import io
import re
import sys
from pathlib import Path

import vpk
from srctools.vtf import VTF

SIZE = 64
BASE_TEXTURE = re.compile(r'"\$basetexture"\s+"([^"]+)"', re.IGNORECASE)


def texture_of(misc, icon):
    """The texture path the icon's material draws, without .vtf."""
    material = f"materials/hud/leaderboard_class_{icon}.vmt"
    try:
        text = misc.get_file(material).read().decode("utf-8", "replace")
    except KeyError:
        return f"hud/leaderboard_class_{icon}"
    found = BASE_TEXTURE.search(text)
    if not found:
        raise SystemExit(f"{material} has no $baseTexture")
    return found.group(1).replace("\\", "/").lower()


def main():
    if len(sys.argv) < 4:
        raise SystemExit(__doc__)
    tf, out, icons = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3:]
    misc = vpk.open(str(tf / "tf2_misc_dir.vpk"))
    textures = vpk.open(str(tf / "tf2_textures_dir.vpk"))
    out.mkdir(parents=True, exist_ok=True)
    missing = []
    for icon in icons:
        texture = texture_of(misc, icon)
        try:
            data = textures.get_file(f"materials/{texture}.vtf").read()
        except KeyError:
            missing.append(f"{icon} ({texture})")
            continue
        image = VTF.read(io.BytesIO(data)).get().to_PIL().convert("RGBA")
        if image.size != (SIZE, SIZE):
            image = image.resize((SIZE, SIZE))
        image.save(out / f"{icon}.png", optimize=True)
        print(f"{icon}.png from {texture}")
    if missing:
        raise SystemExit("no texture for: " + ", ".join(missing))


if __name__ == "__main__":
    main()

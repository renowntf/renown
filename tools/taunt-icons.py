"""Export TF2's taunt backpack icons for the Store, 192 px wide WebP.

usage: python -I tools/taunt-icons.py <tf folder> tools/taunt-icons.json apps/web/public/assets/renown/taunt-icons

taunt-icons.json lists each lobby taunt id (apps/web/src/components/lobby/
taunts.ts) with the image_inventory path of its item in tf/scripts/items/
items_game.txt. This reads materials/<image>_large.vtf (or the plain .vtf)
out of tf2_textures_dir.vpk, trims the transparent margin, keeps the icon's
own shape (a film frame) and writes <id>.webp. Needs srctools and pillow,
like map3d.
"""
import io
import json
import sys
from pathlib import Path

from PIL import Image
from srctools.vpk import VPK
from srctools.vtf import VTF

WIDTH = 192
QUALITY = 82


def main():
    tf, jobs_path, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    jobs = json.loads(jobs_path.read_text(encoding="utf-8"))
    pak = VPK(str(tf / "tf2_textures_dir.vpk"))
    out.mkdir(parents=True, exist_ok=True)
    missing, total = [], 0
    for job in jobs:
        image = None
        for suffix in ("_large", ""):
            path = f"materials/{job['image']}{suffix}.vtf".lower()
            try:
                data = pak[path].read()
            except KeyError:
                continue
            image = VTF.read(io.BytesIO(data)).get().to_PIL().convert("RGBA")
            break
        if image is None:
            missing.append(f"{job['id']} ({job['image']})")
            continue
        box = image.getchannel("A").getbbox()
        if box:
            image = image.crop(box)
        height = round(image.height * WIDTH / image.width)
        image = image.resize((WIDTH, height), Image.Resampling.LANCZOS)
        dst = out / f"{job['id']}.webp"
        image.save(dst, "WEBP", quality=QUALITY, alpha_quality=90, method=6)
        total += dst.stat().st_size
    print(f"{len(jobs) - len(missing)} icons, {total / 1024:.0f} KB")
    if missing:
        print("missing:", ", ".join(missing))


if __name__ == "__main__":
    main()

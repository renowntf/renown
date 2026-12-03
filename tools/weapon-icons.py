"""Export TF2 backpack icons for weapon mastery, 128x128 WebP.

usage: python -I tools/weapon-icons.py <tf folder> tools/weapon-icons.json apps/web/public/assets/renown/weapons

tools/weapon-roster.ts writes weapon-icons.json (weapon id and its
image_inventory path). This reads materials/<image>_large.vtf (or the plain
.vtf) straight out of tf2_textures_dir.vpk in memory and writes <id>.webp.
Needs the pip packages vpk, srctools and pillow.
"""
import io
import json
import sys
from pathlib import Path

import vpk
from PIL import Image
from srctools.vtf import VTF

SIZE = 128
QUALITY = 82


def main():
    tf, jobs_path, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    jobs = json.loads(jobs_path.read_text(encoding="utf-8"))
    pak = vpk.open(str(tf / "tf2_textures_dir.vpk"))
    out.mkdir(parents=True, exist_ok=True)
    missing, total = [], 0
    for job in jobs:
        image = None
        for suffix in ("_large", ""):
            path = f"materials/{job['image']}{suffix}.vtf".lower()
            try:
                data = pak.get_file(path).read()
            except KeyError:
                continue
            image = VTF.read(io.BytesIO(data)).get().to_PIL().convert("RGBA")
            break
        if image is None:
            missing.append(f"{job['id']} ({job['image']})")
            continue
        # Trim the transparent margin, then fit the weapon in the square.
        box = image.getchannel("A").getbbox()
        if box:
            image = image.crop(box)
        side = max(image.size)
        square = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        square.paste(image, ((side - image.width) // 2, (side - image.height) // 2))
        square = square.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
        dst = out / f"{job['id']}.webp"
        square.save(dst, "WEBP", quality=QUALITY, alpha_quality=90, method=6)
        total += dst.stat().st_size
    print(f"{len(jobs) - len(missing)} icons, {total / 1024:.0f} KB")
    if missing:
        print("missing:", ", ".join(missing))


if __name__ == "__main__":
    main()

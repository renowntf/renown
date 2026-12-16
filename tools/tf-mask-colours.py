"""Put back the colours our item textures lost under their paint mask.

usage: python -I tools/tf-mask-colours.py <tf folder> <assets/renown/tf folder> <model>...
       (a model is a path under models/, without .glb)

A paintable item's texture keeps its paint mask in the alpha channel: 0 means
"not painted", not "see-through". The item GLBs (material extra rn_mask) and
their BLU textures (skins/blu.json) were saved as WebP without `exact`, which
throws away the colour of every pixel whose alpha is 0, so the unpainted part
of a hat came out white, black or smeared. This reads the same texture from
TF2, takes its colour, keeps our alpha and saves both again with `exact`.

It stops when the painted part of our texture does not look like TF2's, so a
wrong texture is never put in. The tf folder may hold loose files (materials/,
models/) in place of the packs. Needs the pip packages vpk, srctools, pillow
and numpy. Afterwards record the files with tools/tf-assets/pack.sh.
"""
import io
import json
import re
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from srctools.vtf import VTF

BASE_TEXTURE = re.compile(r'\$basetexture"?\s+"?([^"\s]+)', re.IGNORECASE)
PACKS = ("tf2_misc_dir.vpk", "tf2_textures_dir.vpk")
# Pixels painted at least this much kept their colour in the old WebP.
KEPT_ALPHA = 64
# The most two encodings of the same colours differ by, on average.
SAME_COLOUR = 12


class Game:
    """TF2's files: loose ones first, then the packs, as the game does."""

    def __init__(self, folder):
        self.folder = folder
        self.packs = []
        for name in PACKS:
            if (folder / name).exists():
                import vpk

                self.packs.append(vpk.open(str(folder / name)))

    def read(self, path):
        loose = self.folder / path
        if loose.exists():
            return loose.read_bytes()
        for pack in self.packs:
            try:
                return pack.get_file(path).read()
            except KeyError:
                continue
        return None


def strings(data, count, at):
    """The C strings an MDL lists, lower case, with forward slashes."""
    out = []
    for i in range(count):
        start = at(i)
        text = data[start : data.index(b"\0", start)].decode("latin1")
        out.append(text.replace("\\", "/").lstrip("/").lower())
    return out


def materials_of(game, model):
    """The material paths of a model: its textures under its $cdmaterials."""
    data = game.read(f"models/{model}.mdl")
    if data is None:
        raise SystemExit(f"no models/{model}.mdl")
    textures, texture_at, folders, folder_at = struct.unpack_from("<4i", data, 204)
    names = strings(
        data,
        textures,
        lambda i: (at := texture_at + i * 64)
        + struct.unpack_from("<i", data, at)[0],
    )
    places = strings(
        data, folders, lambda i: struct.unpack_from("<i", data, folder_at + i * 4)[0]
    )
    return [
        path
        for name in names
        for path in ([name] if "/" in name else [f"{place}{name}" for place in places])
        if game.read(f"materials/{path}.vmt") is not None
    ]


def textures_of(game, material):
    """The textures a material names: the one TF2 draws, then any fallback
    for old cards (DirectX 8), which some of our GLBs were made from."""
    text = game.read(f"materials/{material}.vmt").decode("latin1")
    found = [
        name.replace("\\", "/").lower().removesuffix(".vtf")
        for name in BASE_TEXTURE.findall(text)
    ]
    if not found:
        raise SystemExit(f"{material}.vmt has no $basetexture")
    return found


def source(game, texture, size):
    data = game.read(f"materials/{texture}.vtf")
    if data is None:
        raise SystemExit(f"no materials/{texture}.vtf")
    image = VTF.read(io.BytesIO(data)).get().to_PIL().convert("RGBA")
    return np.asarray(
        image if image.size == size else image.resize(size, Image.LANCZOS)
    ).astype(int)


def painted_gap(ours, theirs):
    """How far apart two textures' colours are where the paint goes."""
    kept = ours[..., 3] >= KEPT_ALPHA
    gap = np.abs(ours[..., :3] - theirs[..., :3]).mean(axis=2)
    return gap[kept].mean() if kept.any() else 0


def restored(game, material, old):
    """Our WebP with the colours of TF2's texture for this material."""
    ours = np.asarray(Image.open(io.BytesIO(old)).convert("RGBA")).astype(int)
    size = (ours.shape[1], ours.shape[0])
    texture, *fallbacks = textures_of(game, material)
    theirs = source(game, texture, size)
    alpha = ours[..., 3]
    if painted_gap(ours, theirs) > SAME_COLOUR:
        if not any(
            painted_gap(ours, source(game, name, size)) <= SAME_COLOUR
            for name in fallbacks
        ):
            raise SystemExit(f"{material}: our texture is not {texture}")
        print(f"  {material}: was the old cards' texture, now {texture}")
        alpha = theirs[..., 3]
    want = np.dstack([theirs[..., :3], alpha])
    before = np.abs(ours[..., :3] - want[..., :3]).mean()
    out = io.BytesIO()
    Image.fromarray(want.astype("uint8"), "RGBA").save(
        out, "WEBP", quality=85, alpha_quality=100, method=6, exact=True
    )
    new = out.getvalue()
    made = np.asarray(Image.open(io.BytesIO(new)).convert("RGBA")).astype(int)
    after = np.abs(made[..., :3] - want[..., :3]).mean()
    print(
        f"  {texture}: {before:.1f} off TF2's colours, now {after:.1f};"
        f" {len(old)} -> {len(new)} bytes"
    )
    return new


def with_image(data, index, image):
    """The GLB with one embedded image swapped, every other byte kept."""
    length = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + length])
    binary = data[28 + length :]
    target = gltf["images"][index]["bufferView"]
    views = gltf["bufferViews"]
    chunks, at = [], 0
    # A compressed view's bytes are where its extension says; the view itself
    # describes them unpacked, in a buffer that is not in the file.
    places = [
        view.get("extensions", {}).get("EXT_meshopt_compression", view)
        for view in views
    ]
    if any(place["buffer"] != 0 for place in places):
        raise SystemExit("a view's bytes are outside the GLB")
    parts = [
        binary[p.get("byteOffset", 0) : p.get("byteOffset", 0) + p["byteLength"]]
        for p in places
    ]
    parts[target] = image
    for place, part in zip(places, parts):
        pad = -at % 4
        chunks.append(b"\0" * pad)
        at += pad
        place["byteOffset"], place["byteLength"] = at, len(part)
        chunks.append(part)
        at += len(part)
    chunks.append(b"\0" * (-at % 4))
    body = b"".join(chunks)
    gltf["buffers"][0]["byteLength"] = len(body)
    head = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode()
    head += b" " * (-len(head) % 4)
    total = 12 + 8 + len(head) + 8 + len(body)
    return (
        struct.pack("<4sII", b"glTF", 2, total)
        + struct.pack("<I4s", len(head), b"JSON")
        + head
        + struct.pack("<I4s", len(body), b"BIN\0")
        + body
    )


def blu_material(game, own, texture):
    """The model's BLU material: the one that names this texture."""
    for material in own:
        if texture.lower() in textures_of(game, material):
            return material
    raise SystemExit(f"no material of the model draws {texture}")


def fix_model(game, assets, blu, model):
    path = assets / "models" / f"{model}.glb"
    data = path.read_bytes()
    length = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + length])
    own = materials_of(game, model)
    done = False
    for material in gltf.get("materials", []):
        if not (material.get("extras") or {}).get("rn_mask"):
            continue
        # The converter cuts long names short, so a name may only begin a path.
        name = material["name"].lower()
        source_path = next(
            (
                m
                for exact in (True, False)
                for m in own
                for key in (m, m.rsplit("/", 1)[1])
                if (key == name if exact else key.startswith(name))
            ),
            None,
        )
        if source_path is None:
            raise SystemExit(f"{model}: no TF2 material for {name} in {own}")
        texture = gltf["textures"][
            material["pbrMetallicRoughness"]["baseColorTexture"]["index"]
        ]
        index = texture.get("extensions", {}).get("EXT_texture_webp", texture)["source"]
        view = gltf["bufferViews"][gltf["images"][index]["bufferView"]]
        start = 28 + length + view.get("byteOffset", 0)
        new = restored(
            game, source_path, data[start : start + view["byteLength"]]
        )
        data = with_image(data, index, new)
        length = struct.unpack_from("<I", data, 12)[0]
        gltf = json.loads(data[20 : 20 + length])
        done = True
        look = blu.get(name, {})
        if look.get("map"):
            skin = assets / "skins" / f"{look['map']}.webp"
            skin.write_bytes(
                restored(game, blu_material(game, own, look["map"]), skin.read_bytes())
            )
    if done:
        path.write_bytes(data)
    return done


def main():
    if len(sys.argv) < 4:
        raise SystemExit(__doc__)
    game, assets = Game(Path(sys.argv[1])), Path(sys.argv[2])
    blu = json.loads((assets / "skins" / "blu.json").read_text("utf8"))["materials"]
    for model in sys.argv[3:]:
        print(model)
        if not fix_model(game, assets, blu, model):
            print("  no paint mask")


if __name__ == "__main__":
    main()

"""TF2's Casual badge, from the game's files to the web.

  python -I export.py pull <tf folder> <work>      # where TF2 is installed
  python -I export.py build <work> <out>           # needs numpy and Pillow

`pull` copies the badge model, its materials and textures, the cubemap and the
light ramp out of the VPKs into <work>, under their own paths.

`build` reads them there and writes to <out>:

  badge.glb    models/vgui/12v12_badge.mdl. Each choice of each body group is a
               mesh named as `<group>_<choice>` (body_0, bullets_1 to _4,
               plates_1 to _3, banner_1, stars_1 to _5, logo_0), on two
               materials, `main` and `color`. Valve's shine mask (the base
               texture's alpha) is the blue of the metal and roughness map.
  badge-env.webp, badge-ramp.webp
               the cubemap the metal reflects, as one flat picture, and the
               ramp its light goes through.
  badge-paints.ts
               the 48 skins: the two paints each one puts on the badge, with
               the numbers of their .vmt. It belongs in
               apps/web/src/components/badge-3d.

render.ts then draws the flat pictures of every level from these.

Which level wears what is in packages/game-data/src/casual-badges.ts.
"""

import io
import json
import os
import re
import struct
import sys

MODEL = "models/vgui/12v12_badge"
WANTED = re.compile(
    r"^(models/vgui/12v12_badge\.(mdl|vvd|dx90\.vtx)"
    r"|materials/models/vgui/12v12_badge_(main|color)[a-z0-9_]*\.(vmt|vtf)"
    r"|materials/cubemaps/cubemap_specular001\.vtf"
    r"|materials/models/lightwarps/weapon_lightwarp\.vtf)$"
)
# The yeti park parts belong to one past campaign; the badge no longer wears them.
SKIP_MODELS = ("paw",)
TEXTURE = 512

# ---------- VPK ----------


def read_cstr(handle):
    out = bytearray()
    while True:
        c = handle.read(1)
        if c in (b"\0", b""):
            return out.decode("latin1")
        out += c


def vpk_files(dir_path):
    base = dir_path[: -len("_dir.vpk")]
    with open(dir_path, "rb") as handle:
        signature, version, tree = struct.unpack("<III", handle.read(12))
        if signature != 0x55AA1234:
            raise ValueError(f"not a vpk: {dir_path}")
        if version == 2:
            handle.read(16)
        data = handle.tell() + tree
        while ext := read_cstr(handle):
            while folder := read_cstr(handle):
                while name := read_cstr(handle):
                    _, pre, arch, off, size, _ = struct.unpack("<IHHIIH", handle.read(18))
                    preload = handle.read(pre)
                    path = f"{folder.strip()}/{name}.{ext}".lower()
                    inside = arch == 0x7FFF
                    source = dir_path if inside else f"{base}_{arch:03d}.vpk"
                    yield path, source, off + (data if inside else 0), size, preload


def pull(tf, work):
    for pack in ("tf2_misc_dir.vpk", "tf2_textures_dir.vpk"):
        for path, source, off, size, preload in vpk_files(os.path.join(tf, pack)):
            if not WANTED.match(path):
                continue
            body = preload
            if size:
                with open(source, "rb") as handle:
                    handle.seek(off)
                    body += handle.read(size)
            dest = os.path.join(work, *path.split("/"))
            os.makedirs(os.path.dirname(dest), exist_ok=True)
            with open(dest, "wb") as handle:
                handle.write(body)
            print(path, len(body))


# ---------- Textures ----------


def vtf_faces(data):
    """The largest mip of every face (or frame) of a .vtf, as pictures."""
    from PIL import Image

    head, width, height, flags, frames = struct.unpack_from("<IHHIH", data, 12)
    fmt = struct.unpack_from("<i", data, 52)[0]
    mips = data[56]
    low_w, low_h = data[61], data[62]
    minor = struct.unpack_from("<I", data, 8)[0]
    # DXT1 and DXT5 come as 4x4 blocks; the rest as plain pixels.
    blocks = {13: ("DXT1", 8), 15: ("DXT5", 16)}
    plain = {2: ("RGB", 3), 3: ("BGR", 3), 12: ("BGRA", 4)}
    cube = bool(flags & 0x4000)
    faces = (7 if cube and minor < 5 and struct.unpack_from("<H", data, 26)[0] != 0xFFFF else 6) if cube else 1

    def size_of(mip):
        w, h = max(1, width >> mip), max(1, height >> mip)
        if fmt in blocks:
            return max(1, (w + 3) // 4) * max(1, (h + 3) // 4) * blocks[fmt][1]
        return w * h * plain[fmt][1]

    total = sum(size_of(mip) for mip in range(mips)) * frames
    if cube:
        left = len(data) - head - max(1, (low_w + 3) // 4) * max(1, (low_h + 3) // 4) * 8
        faces = round(left / total)
    start = len(data) - size_of(0) * faces * frames
    out = []
    for index in range(min(6, faces)):
        raw = data[start + index * size_of(0) : start + (index + 1) * size_of(0)]
        if fmt in blocks:
            four, _ = blocks[fmt]
            header = struct.pack(
                "<4s7I44x2I4s20x5I", b"DDS ", 124, 0x1007, height, width, 0, 0, 0,
                32, 4, four.encode(), 0x1000, 0, 0, 0, 0,
            )
            picture = Image.open(io.BytesIO(header + raw)).convert("RGBA")
        else:
            order, depth = plain[fmt]
            mode = "RGB" if depth == 3 else "RGBA"
            picture = Image.frombytes(mode, (width, height), raw, "raw", order).convert("RGBA")
        out.append(picture)
    return out


def flat_sky(faces, width=512):
    """A Source cubemap as one flat picture. Across: the turn about up from +x
    towards +y. Down: from straight up to straight down."""
    import numpy as np
    from PIL import Image

    height = width // 2
    turn = (np.arange(width) + 0.5) / width * 2 * np.pi
    fall = (np.arange(height) + 0.5) / height * np.pi
    turn, fall = np.meshgrid(turn, fall)
    x, y, z = np.sin(fall) * np.cos(turn), np.sin(fall) * np.sin(turn), np.cos(fall)
    ax, ay, az = abs(x), abs(y), abs(z)
    pixels = np.stack([np.asarray(face.convert("RGB")) for face in faces])
    side = pixels.shape[1]
    out = np.zeros((height, width, 3), np.uint8)
    # Direct3D's faces (right, left, back, front, up, down), as Source keeps them.
    sides = [
        (0, (ax >= ay) & (ax >= az) & (x > 0), -z, -y, ax),
        (1, (ax >= ay) & (ax >= az) & (x <= 0), z, -y, ax),
        (2, (ay > ax) & (ay >= az) & (y > 0), x, z, ay),
        (3, (ay > ax) & (ay >= az) & (y <= 0), x, -z, ay),
        (4, (az > ax) & (az > ay) & (z > 0), x, -y, az),
        (5, (az > ax) & (az > ay) & (z <= 0), -x, -y, az),
    ]
    for index, where, u, v, longest in sides:
        col = np.clip(((u / longest + 1) / 2 * side).astype(int), 0, side - 1)
        row = np.clip(((v / longest + 1) / 2 * side).astype(int), 0, side - 1)
        out[where] = pixels[index][row[where], col[where]]
    return Image.fromarray(out)


def webp(picture, quality=88, **more):
    out = io.BytesIO()
    picture.save(out, "WEBP", quality=quality, method=6, **more)
    return out.getvalue()


# ---------- Model ----------


class Model:
    def __init__(self, work):
        def load(end):
            with open(os.path.join(work, *f"{MODEL}{end}".split("/")), "rb") as handle:
                return handle.read()

        self.mdl, self.vvd, self.vtx = load(".mdl"), load(".vvd"), load(".dx90.vtx")
        if self.i(self.vvd, 48)[0]:
            raise ValueError("the vertex file has fixups, which this does not read")
        self.vertices = self.i(self.vvd, 56)[0]

    @staticmethod
    def i(data, at, count=1):
        return struct.unpack_from(f"<{count}i", data, at)

    def text(self, at):
        return self.mdl[at : self.mdl.index(b"\0", at)].decode("latin1")

    def skins(self):
        """For each skin, the material name behind each material slot."""
        count, at = self.i(self.mdl, 204, 2)
        names = [
            self.text(at + n * 64 + self.i(self.mdl, at + n * 64)[0]).split("/")[-1]
            for n in range(count)
        ]
        slots, skins, at = self.i(self.mdl, 220, 3)
        return [
            [names[n] for n in struct.unpack_from(f"<{slots}h", self.mdl, at + skin * slots * 2)]
            for skin in range(skins)
        ]

    def vertex(self, index):
        x, y, z, nx, ny, nz, u, v = struct.unpack_from("<8f", self.vvd, self.vertices + index * 48 + 16)
        # As stored, in the space of its one bone, the badge stands y up and
        # faces +z, which is glTF's way too. (The bone turns it for the game.)
        return (x, y, z), (nx, ny, nz), (u, v)

    def triangles(self, at):
        """The corner numbers of one mesh in the .vtx, at its finest detail."""
        out = []
        groups, group_at = struct.unpack_from("<ii", self.vtx, at)
        for g in range(groups):
            base = at + group_at + g * 25
            _, verts, _, indices, _, strips = struct.unpack_from("<6i", self.vtx, base)
            count = struct.unpack_from("<i", self.vtx, base + 8)[0]
            order = struct.unpack_from(f"<{count}H", self.vtx, base + indices)
            corner = [
                struct.unpack_from("<H", self.vtx, base + verts + n * 9 + 4)[0]
                for n in range(struct.unpack_from("<i", self.vtx, base)[0])
            ]
            for s in range(struct.unpack_from("<i", self.vtx, base + 16)[0]):
                strip = base + strips + s * 27
                length, first = struct.unpack_from("<ii", self.vtx, strip)
                if not self.vtx[strip + 18] & 1:
                    raise ValueError("a triangle strip, which this does not read")
                out += [corner[order[first + n]] for n in range(length)]
        return out

    def parts(self):
        """Every drawn choice of every body group: name, then (slot, corners)."""
        count, at = self.i(self.mdl, 232, 2)
        vtx_parts = self.i(self.vtx, 32)[0]
        for p in range(count):
            base = at + p * 16
            name, models, _, model_at = self.i(self.mdl, base, 4)
            vtx_part = vtx_parts + p * 8
            for m in range(models):
                model = base + model_at + m * 148
                label = self.text(model)
                meshes, mesh_at, _, first = self.i(self.mdl, model + 72, 4)
                vtx_model = vtx_part + self.i(self.vtx, vtx_part + 4)[0] + m * 8
                vtx_lod = vtx_model + self.i(self.vtx, vtx_model + 4)[0]
                vtx_mesh = vtx_lod + self.i(self.vtx, vtx_lod + 4)[0]
                drawn = []
                for k in range(meshes):
                    slot, _, _, offset = self.i(self.mdl, model + mesh_at + k * 116, 4)
                    corners = [
                        self.vertex(first // 48 + offset + n)
                        for n in self.triangles(vtx_mesh + k * 9)
                    ]
                    drawn.append((slot, corners))
                if drawn and not any(word in label for word in SKIP_MODELS):
                    yield f"{self.text(base + name)}_{m}", drawn


# ---------- GLB ----------


class Glb:
    def __init__(self):
        self.data = bytearray()
        self.doc = {
            "accessors": [], "asset": {"generator": "tools/tf-badges", "version": "2.0"},
            "bufferViews": [], "extensionsRequired": ["EXT_texture_webp", "KHR_mesh_quantization"],
            "extensionsUsed": ["EXT_texture_webp", "KHR_mesh_quantization"],
            "images": [], "materials": [], "meshes": [], "nodes": [], "samplers": [{"wrapS": 10497, "wrapT": 10497}],
            "scene": 0, "scenes": [{"nodes": []}], "textures": [],
        }

    def view(self, raw, **more):
        self.data += b"\0" * (-len(self.data) % 4)
        self.doc["bufferViews"].append({"buffer": 0, "byteLength": len(raw), "byteOffset": len(self.data), **more})
        self.data += raw
        return len(self.doc["bufferViews"]) - 1

    def accessor(self, **fields):
        self.doc["accessors"].append(fields)
        return len(self.doc["accessors"]) - 1

    def texture(self, raw):
        self.doc["images"].append({"bufferView": self.view(raw), "mimeType": "image/webp"})
        image = len(self.doc["images"]) - 1
        self.doc["textures"].append({"extensions": {"EXT_texture_webp": {"source": image}}, "sampler": 0})
        return len(self.doc["textures"]) - 1

    def material(self, name, picture):
        from PIL import Image

        picture = picture.resize((TEXTURE, TEXTURE), Image.LANCZOS)
        red, green, blue, mask = picture.split()
        paint = self.texture(webp(Image.merge("RGB", (red, green, blue))))
        rough = mask.point(lambda value: round(255 - value * 0.7))
        shine = self.texture(webp(Image.merge("RGB", (Image.new("L", mask.size), rough, mask)), 80))
        self.doc["materials"].append({
            "name": name,
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": paint},
                "metallicRoughnessTexture": {"index": shine},
            },
        })

    def mesh(self, name, drawn, scale, slots):
        primitives = []
        for slot, corners in drawn:
            unique, order = {}, []
            for n in range(0, len(corners), 3):
                # Source winds its faces the other way round.
                for corner in (corners[n], corners[n + 2], corners[n + 1]):
                    order.append(unique.setdefault(corner, len(unique)))
            places, normals, uvs = bytearray(), bytearray(), bytearray()
            lows, highs = [32767] * 3, [-32767] * 3
            for place, normal, uv in unique:
                whole = [round(value / scale * 32767) for value in place]
                lows = [min(a, b) for a, b in zip(lows, whole)]
                highs = [max(a, b) for a, b in zip(highs, whole)]
                places += struct.pack("<3h2x", *whole)
                size = sum(value * value for value in normal) ** 0.5 or 1
                normals += struct.pack("<3bx", *(round(value / size * 127) for value in normal))
                uvs += struct.pack("<2f", *uv)
            count = len(unique)
            primitives.append({
                "attributes": {
                    "NORMAL": self.accessor(bufferView=self.view(bytes(normals), byteStride=4, target=34962),
                                            componentType=5120, count=count, normalized=True, type="VEC3"),
                    "POSITION": self.accessor(bufferView=self.view(bytes(places), byteStride=8, target=34962),
                                              componentType=5122, count=count, max=highs, min=lows,
                                              normalized=True, type="VEC3"),
                    "TEXCOORD_0": self.accessor(bufferView=self.view(bytes(uvs), byteStride=8, target=34962),
                                                componentType=5126, count=count, type="VEC2"),
                },
                "indices": self.accessor(bufferView=self.view(struct.pack(f"<{len(order)}H", *order), target=34963),
                                         componentType=5123, count=len(order), type="SCALAR"),
                "material": slots.index(slot),
            })
        self.doc["meshes"].append({"name": name, "primitives": primitives})
        self.doc["nodes"].append({"mesh": len(self.doc["meshes"]) - 1, "name": name, "scale": [scale] * 3})
        self.doc["scenes"][0]["nodes"].append(len(self.doc["nodes"]) - 1)

    def write(self, path):
        self.data += b"\0" * (-len(self.data) % 4)
        self.doc["buffers"] = [{"byteLength": len(self.data)}]
        text = json.dumps(self.doc, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        with open(path, "wb") as handle:
            handle.write(struct.pack("<4sII", b"glTF", 2, 28 + len(text) + len(self.data)))
            handle.write(struct.pack("<I4s", len(text), b"JSON") + text)
            handle.write(struct.pack("<I4s", len(self.data), b"BIN\0") + bytes(self.data))


# ---------- Paints ----------


def paint_of(text):
    """The numbers of one .vmt that the site's shader uses."""
    text = re.sub(r"//[^\n]*", "", text)

    def numbers(key, fallback):
        found = re.search(rf'"\${key}"\s+"?([\[{{]?)([-\d. ]+)[\]}}]?"?', text, re.I)
        if not found:
            return fallback
        values = [float(value) for value in found.group(2).split()]
        return [value / 255 for value in values] if found.group(1) == "{" else values

    return {
        "color": [round(value, 4) for value in numbers("color2", [1, 1, 1])],
        "contrast": numbers("envmapcontrast", [0])[0],
        "env": numbers("envmaptint", [1, 1, 1]),
        "glow": numbers("selfillumtint", [0, 0, 0]),
        "glowRange": numbers("selfillumfresnelminmaxexp", [0, 1, 1]),
        "shine": [round(value * numbers("phongboost", [1])[0], 4) for value in numbers("phongtint", [1, 1, 1])],
        "shineExponent": numbers("phongexponent", [5])[0],
        "shineFresnel": numbers("phongfresnelranges", [0, 0.5, 1]),
    }


def paints_module(paints, skins):
    """The paints and skins as the site's module."""

    def number(value):
        return f"{value:g}"

    def field(value):
        return f"[{', '.join(map(number, value))}]" if isinstance(value, list) else number(value)

    lines = [
        "// Made by tools/tf-badges/export.py from the game's own materials. Do not",
        "// edit by hand.",
        "",
        "/** The numbers of one 12v12_badge_*.vmt that the badge's shader uses. */",
        "export interface BadgePaint {",
        "\t/** $color2, 0 to 1. */",
        "\tcolor: readonly number[];",
        "\tcontrast: number;",
        "\tenv: readonly number[];",
        "\tglow: readonly number[];",
        "\tglowRange: readonly number[];",
        "\tshine: readonly number[];",
        "\tshineExponent: number;",
        "\tshineFresnel: readonly number[];",
        "}",
        "",
        "export const BADGE_PAINTS: Readonly<Record<string, BadgePaint>> = {",
    ]
    for name in sorted(paints):
        lines.append(f"\t{name}: {{")
        lines += [f"\t\t{key}: {field(value)}," for key, value in sorted(paints[name].items())]
        lines.append("\t},")
    lines += [
        "};",
        "",
        "/** What each of the model's skins puts on the metal and on the ribbon. */",
        "export const BADGE_SKINS: readonly { color: string; main: string }[] = [",
    ]
    lines += [f'\t{{ color: "{skin["color"]}", main: "{skin["main"]}" }},' for skin in skins]
    return "\n".join([*lines, "];", ""])


def build(work, out):
    os.makedirs(out, exist_ok=True)

    def load(path):
        with open(os.path.join(work, "materials", *path.split("/")), "rb") as handle:
            return handle.read()

    model = Model(work)
    parts = list(model.parts())
    reach = max(abs(value) for _, drawn in parts for _, corners in drawn for place, _, _ in corners for value in place)
    glb = Glb()
    for name in ("main", "color"):
        glb.material(name, vtf_faces(load(f"models/vgui/12v12_badge_{name}.vtf"))[0])
    for name, drawn in parts:
        glb.mesh(name, drawn, reach, [0, 1])
        print(name, [(slot, len(corners) // 3) for slot, corners in drawn])
    glb.write(os.path.join(out, "badge.glb"))
    for axis in range(3):
        values = [place[axis] for _, drawn in parts for _, corners in drawn for place, _, _ in corners]
        print("xyz"[axis], min(values), max(values))

    paints, skins = {}, []
    for slots in model.skins():
        pair = {}
        for key, name in (("main", slots[0]), ("color", slots[1])):
            short = name.replace("12v12_badge_", "")
            pair[key] = short
            if short not in paints:
                paints[short] = paint_of(load(f"models/vgui/{name}.vmt").decode("latin1"))
        skins.append(pair)
    with open(os.path.join(out, "badge-paints.ts"), "w", encoding="utf-8", newline="\n") as handle:
        handle.write(paints_module(paints, skins))

    with open(os.path.join(out, "badge-env.webp"), "wb") as handle:
        handle.write(webp(flat_sky(vtf_faces(load("cubemaps/cubemap_specular001.vtf")))))
    ramp = vtf_faces(load("models/lightwarps/weapon_lightwarp.vtf"))[0].convert("RGB")
    with open(os.path.join(out, "badge-ramp.webp"), "wb") as handle:
        handle.write(webp(ramp.resize((ramp.width, 4)), lossless=True))
    print("reach", reach, {name: os.path.getsize(os.path.join(out, name)) for name in os.listdir(out)})


if __name__ == "__main__":
    {"build": build, "pull": pull}[sys.argv[1]](*sys.argv[2:4])

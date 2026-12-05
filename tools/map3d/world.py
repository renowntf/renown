# Turns a map's world faces into triangles grouped by material, with texture
# coordinates and coordinates into one lightmap atlas: every face's baked
# light packed into a single picture, so the backdrop looks lit the way the
# map is in game without any lights at run time.

import numpy as np

from .bsp import HIDDEN, Bsp, displacement, face_lightmap

# Map units to scene units, and Source's Z-up to glTF's Y-up.
SCALE = 1 / 50


def to_scene(points: np.ndarray) -> np.ndarray:
    points = np.asarray(points, dtype=np.float64)
    return np.stack([points[..., 0], points[..., 2], -points[..., 1]], axis=-1) * SCALE


class Atlas:
    """A shelf packer: blocks of (h, w, 3) light, each with a one-luxel
    border copied from its edge so nothing bleeds between faces."""

    def __init__(self, width: int):
        self.width = width
        self.blocks = []  # (array, x, y)
        self.x = 0
        self.y = 0
        self.row = 0
        # A white block for faces with no baked light.
        self.white = self.add(np.ones((2, 2, 3), dtype=np.float32))

    def add(self, light: np.ndarray):
        height, width = light.shape[:2]
        padded = np.pad(light, ((1, 1), (1, 1), (0, 0)), mode="edge")
        if self.x + width + 2 > self.width:
            self.x = 0
            self.y += self.row
            self.row = 0
        x, y = self.x + 1, self.y + 1
        self.blocks.append((padded, self.x, self.y))
        self.x += width + 2
        self.row = max(self.row, height + 2)
        return x, y

    def image(self) -> np.ndarray:
        height = self.y + self.row
        height = (height + 3) // 4 * 4
        out = np.zeros((height, self.width, 3), dtype=np.float32)
        for block, x, y in self.blocks:
            out[y : y + block.shape[0], x : x + block.shape[1]] = block
        return out


def _uv(points, axis, size):
    return (points @ axis[:3] + axis[3]) / max(size, 1)


# The 3D skybox's faces go in their own groups, named "<material>#sky".
SKY_SUFFIX = "#sky"


def build_world(bsp: Bsp, library, models=(0,), atlas_width=1024, sky=None):
    """{material name: {positions, uv0, uv1, colors, indices}} and the atlas.

    sky, when the map has a 3D skybox: {"faces": set of face indices in the
    skybox room, "origin": the sky_camera's origin, "scale": its scale}. Those
    faces are drawn where the game shows them, around the map at full size:
    (point - origin) * scale."""
    atlas = Atlas(atlas_width)
    groups: dict[str, dict] = {}
    pending = []  # (group, points, uv0, luxel s/t, block, colors, triangles)
    sky_faces = sky["faces"] if sky else set()

    def group_of(name):
        if name not in groups:
            groups[name] = {"positions": [], "uv0": [], "uv1": [], "colors": [], "indices": [], "count": 0}
        return groups[name]

    for model_index, offset in models if isinstance(models[0], tuple) else [(m, np.zeros(3)) for m in models]:
        model = bsp.models[model_index]
        for face_index in range(model.first_face, model.first_face + model.num_faces):
            face = bsp.faces[face_index]
            in_sky = model_index == 0 and face_index in sky_faces
            if face.texinfo < 0:
                continue
            info = bsp.texinfo[face.texinfo]
            if info.flags & HIDDEN or info.texdata < 0:
                continue
            name, tex_w, tex_h = bsp.texdata[info.texdata]
            material = library.get(name)
            if material is None:
                continue
            light = None if material.unlit else face_lightmap(bsp, face)
            block = atlas.add(light) if light is not None else (atlas.white[0], atlas.white[1])
            lm_w, lm_h = (face.lm_size[0] + 1, face.lm_size[1] + 1) if light is not None else (1, 1)

            if face.dispinfo >= 0:
                grid = displacement(bsp, face)
                if grid is None:
                    continue
                positions, alphas, (a, b, c, d) = grid
                size = positions.shape[0]
                steps = np.linspace(0.0, 1.0, size)
                rows = a + (b - a) * steps[:, None]
                ends = d + (c - d) * steps[:, None]
                base = rows[:, None, :] + (ends - rows)[:, None, :] * steps[None, :, None]
                points = positions.reshape(-1, 3)
                flat = base.reshape(-1, 3)
                colors = np.zeros((points.shape[0], 4), dtype=np.uint8)
                colors[:, :3] = 255
                colors[:, 3] = np.clip(alphas.reshape(-1) * 255, 0, 255)
                tris = []
                for row in range(size - 1):
                    for col in range(size - 1):
                        i0 = row * size + col
                        i1, i2, i3 = i0 + 1, i0 + size, i0 + size + 1
                        if (row + col) % 2 == 0:
                            tris += [(i0, i2, i1), (i1, i2, i3)]
                        else:
                            tris += [(i0, i2, i3), (i0, i3, i1)]
                triangles = np.array(tris, dtype=np.int64)
            else:
                points = face.points
                flat = points
                colors = None
                count = len(points)
                if count < 3:
                    continue
                triangles = np.array([(0, i, i + 1) for i in range(1, count - 1)], dtype=np.int64)

            uv0 = np.stack([_uv(flat, info.tex_s, tex_w), _uv(flat, info.tex_t, tex_h)], axis=1)
            if light is not None:
                ls = flat @ info.lm_s[:3] + info.lm_s[3] - face.lm_mins[0]
                lt = flat @ info.lm_t[:3] + info.lm_t[3] - face.lm_mins[1]
                ls = np.clip(ls, 0, lm_w - 1)
                lt = np.clip(lt, 0, lm_h - 1)
            else:
                ls = np.zeros(len(flat))
                lt = np.zeros(len(flat))
            if in_sky:
                placed = (points - sky["origin"]) * sky["scale"]
                pending.append((group_of(name + SKY_SUFFIX), placed, uv0, ls, lt, block, colors, triangles))
            else:
                pending.append((group_of(name), points + offset, uv0, ls, lt, block, colors, triangles))

    image = atlas.image()
    height, width = image.shape[:2]
    for group, points, uv0, ls, lt, (bx, by), colors, triangles in pending:
        uv1 = np.stack([(bx + ls + 0.5) / width, (by + lt + 0.5) / height], axis=1)
        if colors is None:
            colors = np.full((len(points), 4), 255, dtype=np.uint8)
        group["indices"].append(triangles + group["count"])
        group["positions"].append(to_scene(points))
        group["uv0"].append(uv0)
        group["uv1"].append(uv1)
        group["colors"].append(colors)
        group["count"] += len(points)

    meshes = {}
    for name, group in groups.items():
        if not group["count"]:
            continue
        colors = np.concatenate(group["colors"])
        meshes[name] = {
            "positions": np.concatenate(group["positions"]),
            "uv0": np.concatenate(group["uv0"]),
            "uv1": np.concatenate(group["uv1"]),
            "colors": colors if (colors[:, 3] < 255).any() else None,
            "indices": np.concatenate(group["indices"]),
        }
    return meshes, image

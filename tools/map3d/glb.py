# A small glTF 2.0 binary (.glb) writer: meshes with one or two texture
# coordinate sets, optional normals and vertex colours, embedded pictures,
# and nodes with a 4x4 matrix so a prop used fifty times is stored once.

import json
import struct

import numpy as np

FLOAT, UINT16, UINT32, UBYTE = 5126, 5123, 5125, 5121
ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER = 34962, 34963


def mime_of(data: bytes) -> str:
    return "image/png" if data[:4] == b"\x89PNG" else "image/jpeg"


class Glb:
    def __init__(self):
        self.gltf = {
            "asset": {"version": "2.0", "generator": "renown map3d"},
            "scene": 0,
            "scenes": [{"nodes": []}],
            "nodes": [],
            "meshes": [],
            "materials": [],
            "textures": [],
            "images": [],
            "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
            "accessors": [],
            "bufferViews": [],
            "buffers": [{"byteLength": 0}],
        }
        self.blob = bytearray()
        self.images: dict[int, int] = {}

    def _view(self, data: bytes, target: int | None = None) -> int:
        while len(self.blob) % 4:
            self.blob.append(0)
        view = {"buffer": 0, "byteOffset": len(self.blob), "byteLength": len(data)}
        if target:
            view["target"] = target
        self.blob.extend(data)
        self.gltf["bufferViews"].append(view)
        return len(self.gltf["bufferViews"]) - 1

    def _accessor(self, array: np.ndarray, kind: str, target: int, normalized=False, minmax=False) -> int:
        if array.dtype == np.float64:
            array = array.astype(np.float32)
        component = {np.dtype(np.float32): FLOAT, np.dtype(np.uint16): UINT16,
                     np.dtype(np.uint32): UINT32, np.dtype(np.uint8): UBYTE}[array.dtype]
        view = self._view(np.ascontiguousarray(array).tobytes(), target)
        accessor = {"bufferView": view, "componentType": component, "count": int(array.shape[0]), "type": kind}
        if normalized:
            accessor["normalized"] = True
        if minmax:
            accessor["min"] = [float(x) for x in array.min(axis=0)]
            accessor["max"] = [float(x) for x in array.max(axis=0)]
        self.gltf["accessors"].append(accessor)
        return len(self.gltf["accessors"]) - 1

    def texture(self, data: bytes) -> int:
        key = hash(data)
        if key in self.images:
            return self.images[key]
        view = self._view(data)
        self.gltf["images"].append({"bufferView": view, "mimeType": mime_of(data)})
        self.gltf["textures"].append({"sampler": 0, "source": len(self.gltf["images"]) - 1})
        index = len(self.gltf["textures"]) - 1
        self.images[key] = index
        return index

    def material(self, name: str, image: bytes | None, alpha: str = "OPAQUE", tint=(1, 1, 1), extras=None) -> int:
        pbr = {"baseColorFactor": [*tint, 1.0], "metallicFactor": 0.0, "roughnessFactor": 1.0}
        if image:
            pbr["baseColorTexture"] = {"index": self.texture(image)}
        material = {"name": name, "pbrMetallicRoughness": pbr, "doubleSided": True}
        if alpha != "OPAQUE":
            material["alphaMode"] = alpha
        if alpha == "MASK":
            material["alphaCutoff"] = 0.5
        if extras:
            material["extras"] = extras
        self.gltf["materials"].append(material)
        return len(self.gltf["materials"]) - 1

    def geometry(self, prim: dict) -> dict:
        """The stored shape of a primitive (positions, indices and optional
        uv0, uv1, normals), to hand to mesh() as "geometry" any number of
        times: a prop that stands fifty times keeps one copy of its shape,
        and each copy adds only its own colours."""
        attributes = {"POSITION": self._accessor(prim["positions"].astype(np.float32), "VEC3", ARRAY_BUFFER, minmax=True)}
        if prim.get("normals") is not None:
            attributes["NORMAL"] = self._accessor(prim["normals"].astype(np.float32), "VEC3", ARRAY_BUFFER)
        if prim.get("uv0") is not None:
            attributes["TEXCOORD_0"] = self._accessor(prim["uv0"].astype(np.float32), "VEC2", ARRAY_BUFFER)
        if prim.get("uv1") is not None:
            attributes["TEXCOORD_1"] = self._accessor(prim["uv1"].astype(np.float32), "VEC2", ARRAY_BUFFER)
        indices = prim["indices"].reshape(-1)
        indices = indices.astype(np.uint16 if prim["positions"].shape[0] < 65536 else np.uint32)
        return {"attributes": attributes, "indices": self._accessor(indices, "SCALAR", ELEMENT_ARRAY_BUFFER)}

    def mesh(self, name: str, primitives: list) -> int:
        """primitives: dicts with material, optional colors (n, 4 uint8), and
        either a stored "geometry" or positions, indices and optional uv0,
        uv1, normals."""
        out = []
        for prim in primitives:
            shape = prim.get("geometry") or self.geometry(prim)
            attributes = dict(shape["attributes"])
            if prim.get("colors") is not None:
                attributes["COLOR_0"] = self._accessor(prim["colors"].astype(np.uint8), "VEC4", ARRAY_BUFFER, normalized=True)
            out.append({
                "attributes": attributes,
                "indices": shape["indices"],
                "material": prim["material"],
            })
        self.gltf["meshes"].append({"name": name, "primitives": out})
        return len(self.gltf["meshes"]) - 1

    def node(self, mesh: int, matrix: np.ndarray | None = None, name: str | None = None, extras=None):
        node = {"mesh": mesh}
        if name:
            node["name"] = name
        if matrix is not None:
            node["matrix"] = [float(x) for x in matrix.T.reshape(-1)]  # column-major
        if extras:
            node["extras"] = extras
        self.gltf["nodes"].append(node)
        self.gltf["scenes"][0]["nodes"].append(len(self.gltf["nodes"]) - 1)

    def extras(self, value: dict):
        self.gltf["scenes"][0]["extras"] = value

    def save(self, path: str):
        for key in ("textures", "images", "materials"):
            if not self.gltf[key]:
                del self.gltf[key]
        while len(self.blob) % 4:
            self.blob.append(0)
        self.gltf["buffers"][0]["byteLength"] = len(self.blob)
        text = json.dumps(self.gltf, separators=(",", ":")).encode()
        while len(text) % 4:
            text += b" "
        total = 12 + 8 + len(text) + 8 + len(self.blob)
        with open(path, "wb") as handle:
            handle.write(struct.pack("<4sII", b"glTF", 2, total))
            handle.write(struct.pack("<I4s", len(text), b"JSON"))
            handle.write(text)
            handle.write(struct.pack("<I4s", len(self.blob), b"BIN\0"))
            handle.write(self.blob)

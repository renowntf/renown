# Finds a map's materials in TF2's files and the map's own packed files, and
# turns each into a small web picture: the material's base texture, shrunk,
# as JPEG (or PNG when it has see-through parts).

import io
import os
import zipfile
from dataclasses import dataclass

from PIL import Image
from srctools.filesys import FileSystemChain, VPKFileSystem, ZipFileSystem
from srctools.tokenizer import TokenSyntaxError
from srctools.vmt import Material
from srctools.vtf import VTF

# Shaders whose surfaces are not drawn in the backdrop.
SKIP_SHADERS = {"refract", "sprite", "spritecard", "subrect", "eyerefract", "teeth"}
# Water is drawn as a flat sheet of its fog colour: without it a pool or a
# river shows its dark bottom, and the lobby could stand the squad in it.
WATER_SHADERS = {"water"}
WATER_ALPHA = 225
WATER_COLOR = (52, 70, 64)
SKIP_PREFIXES = ("tools/", "dev/dev_blendmeasure")
# A model's colour when its texture is not here (linear): weathered wood.
PLAIN_COLOR = (0.2, 0.16, 0.12)


@dataclass
class WebMaterial:
    name: str
    image: bytes | None
    mime: str
    alpha: str  # "OPAQUE", "MASK" or "BLEND"
    blend_image: bytes | None = None  # second texture of a blended displacement
    tint: tuple = (1.0, 1.0, 1.0)
    unlit: bool = False
    additive: bool = False  # light shafts and glows: added on top, never solid


def open_filesystem(tf_dir: str, pak: zipfile.ZipFile | None) -> FileSystemChain:
    """The map's packed files first, then TF2's, then Half-Life 2's."""
    chain = FileSystemChain()
    if pak is not None:
        chain.add_sys(ZipFileSystem("pakfile", pak))
    root = os.path.dirname(tf_dir)
    for vpk in (
        os.path.join(tf_dir, "tf2_textures_dir.vpk"),
        os.path.join(tf_dir, "tf2_misc_dir.vpk"),
        os.path.join(root, "hl2", "hl2_textures_dir.vpk"),
        os.path.join(root, "hl2", "hl2_misc_dir.vpk"),
    ):
        if os.path.exists(vpk):
            chain.add_sys(VPKFileSystem(vpk))
    return chain


class Library:
    """plain: a material whose texture is not in the files is drawn in one
    colour, the one named here for it, instead of left out. TF2's server
    files have the maps and models but no textures."""

    def __init__(self, fsys: FileSystemChain, max_size: int = 256, plain: dict | None = None):
        self.fsys = fsys
        self.max_size = max_size
        self.plain = plain
        self.materials: dict[str, WebMaterial | None] = {}
        self.textures: dict[str, tuple] = {}

    def _exists(self, path: str) -> bool:
        try:
            self.fsys[path]
            return True
        except FileNotFoundError:
            return False

    def material_exists(self, name: str) -> bool:
        return self._exists(f"materials/{name}.vmt")

    def _read_material(self, name: str) -> Material | None:
        path = f"materials/{name}.vmt"
        try:
            file = self.fsys[path]
        except FileNotFoundError:
            return None
        try:
            with file.open_str() as handle:
                material = Material.parse(handle, path)
        except TokenSyntaxError as error:  # One in pl_corruption has a brace too many.
            print(f"{path} is broken, left out: {error}")
            return None
        try:
            return material.apply_patches(self.fsys)
        except Exception:  # A broken include: use the material as it is.
            return material

    def _texture(self, name: str, keep_alpha: bool = True):
        """(bytes, mime, has_alpha) of a VTF texture, or None. Without
        keep_alpha the alpha channel is dropped: most Source materials use it
        as a mask (shine, self-light, tint), not to see through."""
        name = name.lower().replace("\\", "/").removesuffix(".vtf")
        key = (name, keep_alpha)
        if key in self.textures:
            return self.textures[key]
        result = None
        try:
            file = self.fsys[f"materials/{name}.vtf"]
            with file.open_bin() as handle:
                vtf = VTF.read(handle)
                image = vtf.get().to_PIL()
        except Exception:
            image = None
        if image is not None:
            image = image.convert("RGBA")
            # Colour and alpha are shrunk apart. Shrinking RGBA in one go
            # weighs colour by alpha, which turns colour black wherever the
            # alpha is 0 (Spacepost's wall panels, chrome trims, floor tiles).
            rgb = image.convert("RGB")
            alpha = image.getchannel("A")
            scale = min(1.0, self.max_size / max(image.size))
            if scale < 1.0:
                size = (max(1, round(image.width * scale)), max(1, round(image.height * scale)))
                rgb = rgb.resize(size, Image.LANCZOS)
                alpha = alpha.resize(size, Image.LANCZOS)
            has_alpha = keep_alpha and alpha.getextrema()[0] < 250
            out = io.BytesIO()
            if has_alpha:
                rgba = rgb.copy()
                rgba.putalpha(alpha)
                rgba.save(out, "PNG", optimize=True)
                result = (out.getvalue(), "image/png", True)
            else:
                rgb.save(out, "JPEG", quality=82, optimize=True)
                result = (out.getvalue(), "image/jpeg", False)
        self.textures[key] = result
        return result

    def get(self, name: str) -> WebMaterial | None:
        name = name.lower().replace("\\", "/").removesuffix(".vmt")
        if name in self.materials:
            return self.materials[name]
        result = None
        if not name.startswith(SKIP_PREFIXES):
            material = self._read_material(name)
            if material is not None and material.shader.lower() in WATER_SHADERS:
                result = self._water(name, material)
            elif material is not None and material.shader.lower() not in SKIP_SHADERS:
                result = self._web(name, material)
            if result is None and self.plain is not None:
                result = self._plain(name, material)
        self.materials[name] = result
        return result

    def _plain(self, name: str, material: Material | None) -> WebMaterial | None:
        """A material in its one colour, or None for one that is not solid."""
        if name.startswith("skybox/"):
            return None
        if material is not None and (
            material.shader.lower() in SKIP_SHADERS
            or material.get("$nodraw", "0") == "1"
            or material.get("$additive", "0") == "1"
        ):
            return None
        color = tuple(min(1.0, max(0.0, float(c))) for c in self.plain.get(name, PLAIN_COLOR))
        return WebMaterial(name, None, "", "OPAQUE", tint=color)

    def _water(self, name: str, material: Material) -> WebMaterial:
        """A water surface: its fog colour, mostly opaque, unlit (the game
        draws water with its own reflections, not the map's baked light)."""
        color = WATER_COLOR
        fog = material.get("$fogcolor", "")
        numbers = [x for x in fog.strip("[]{} ").split()[:3]]
        try:
            values = [float(x) for x in numbers]
            if len(values) == 3:
                scale = 1.0 if "{" in fog or max(values) > 1.0 else 255.0
                color = tuple(int(min(255, max(0, v * scale))) for v in values)
        except ValueError:
            pass
        out = io.BytesIO()
        Image.new("RGBA", (4, 4), (*color, WATER_ALPHA)).save(out, "PNG")
        return WebMaterial(name, out.getvalue(), "image/png", "BLEND", unlit=True)

    def _web(self, name: str, material: Material) -> WebMaterial | None:
        if material.get("$nodraw", "0") == "1":
            return None
        base = material.get("$basetexture")
        # The base texture's alpha means see-through only for these; else it
        # is a mask, and the web picture keeps the colour alone.
        see_through = any(
            material.get(flag, "0") == "1" for flag in ("$translucent", "$alphatest", "$additive")
        )
        texture = self._texture(base, see_through) if base else None
        image, mime, has_alpha = texture if texture else (None, "", False)
        alpha = "OPAQUE"
        if material.get("$translucent", "0") == "1":
            alpha = "BLEND" if has_alpha else "OPAQUE"
        elif material.get("$alphatest", "0") == "1" and has_alpha:
            alpha = "MASK"
        tint = (1.0, 1.0, 1.0)
        color = material.get("$color2") or material.get("$color")
        if color:
            numbers = [float(x) for x in color.strip("[]{} ").split()[:3] if x.replace(".", "", 1).isdigit()]
            if len(numbers) == 3:
                tint = tuple(n / 255.0 if "{" in color else n for n in numbers)
        blend = None
        second = material.get("$basetexture2")
        if second and material.shader.lower() == "worldvertextransition":
            texture2 = self._texture(second)
            blend = texture2[0] if texture2 else None
        unlit = material.shader.lower() in {"unlitgeneric", "unlittwotexture"}
        additive = material.get("$additive", "0") == "1"
        if additive:
            alpha = "BLEND"
        if image is None:
            return None
        return WebMaterial(name, image, mime, alpha, blend, tint, unlit, additive)

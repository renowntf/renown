"""Export TF2's Unusual hat effects for the site's merc.

usage: python -I tools/tf-unusuals.py <tf folder> apps/web/public/assets/renown/tf/unusuals [id...]

An Unusual hat carries the number of its effect. scripts/items/items_game.txt
names the particle system of each number, the .pcf files in tf2_misc_dir.vpk
hold the systems, and each system names a material with its texture. This
writes, for every effect the site can play the way the game does:

  <out>/<id>.json            the effect's systems, TF2's own names and numbers
  <out>/sprites/<name>.webp  the textures the systems draw
  <out>/index.json           the numbers of the effects written

apps/web/src/lib/tf-stage-renown/unusual plays them. It knows most of
TF2's particle operators but not all, so an effect that uses anything it does
not know is left out here, with the reason printed: a hat with that effect
shows no effect on the site, never one that looks wrong. SUPPORTED below and
the tables of the player (unusual/initializers.ts and its neighbours) have to
name the same operators; unusual/effects.test.ts checks that they do.

The output is Valve's work, so git ignores it: tools/tf-assets/README.md says
how the files reach the servers. Needs the pip packages vpk, srctools and
pillow.
"""
import collections
import io
import json
import re
import sys
from pathlib import Path

import vpk
from srctools.dmx import Element, ValueType
from srctools.vmt import Material
from srctools.vtf import VTF

# The operators the player knows, by the list of a system they stand in.
SUPPORTED = {
    "emitters": {"emit_continuously", "emit_instantaneously", "emit noise"},
    "initializers": {
        "Alpha Random", "Color Random", "Lifetime Random", "Position Along Path Random",
        "Position From Parent Particles", "Position Modify Offset Random",
        "Position Within Box Random", "Position Within Sphere Random", "Radius Random",
        "Remap Noise to Scalar", "Rotation Random", "Rotation Speed Random",
        "Rotation Yaw Flip Random", "Rotation Yaw Random", "Sequence Random",
        "Trail Length Random", "Velocity Noise", "Velocity Random",
        "lifetime from sequence",
    },
    "operators": {
        "Alpha Fade In Random", "Alpha Fade Out Random", "Alpha Fade and Decay",
        "Color Fade", "Lifespan Decay", "Movement Basic", "Movement Lock to Control Point",
        "Movement Match Particle Velocities", "Movement Max Velocity",
        "Movement Rotate Particle Around Axis", "Oscillate Scalar", "Oscillate Vector",
        "Radius Scale", "Remap Distance to Control Point to Scalar", "Rotation Basic",
        "Rotation Spin Roll", "Rotation Spin Yaw", "Set Control Point Positions",
        "Set Control Point To Particles' Center",
        "Set child control points from particle positions",
    },
    "forces": {"Pull towards control point", "random force", "twist around axis"},
    "constraints": {
        # The merc's stage has no world to hit, so this one does nothing.
        "Collision via traces",
        "Constrain distance to control point",
        "Prevent passing through a plane",
    },
}
RENDERERS = {"render_animated_sprites": "sprite", "render_sprite_trail": "trail"}
# Parameters that change nothing on the site's stage: names, the editor's
# notes, light the stage does not measure, and what the game does with a
# particle that is far away or in the wearer's own eyes.
IGNORED = re.compile(
    r"^(name|functionName|id|tint .*|color[12]? cp override"
    r"|Visibility (Proxy|Radius|Alpha|input|output).*|orientation control point"
    r"|randomly distribution growth time|collision group|brush only"
    r"|trace accuracy tolerance|control point movement distance tolerance"
    r"|LOS .*|Maximum Trace Length|maximum emission per frame"
    r"|num_to_emit_minimum|emission count scale.*)$"
)
# A parameter that has to stay at its usual value. Anything else would ask
# the player for something it does not do.
FIXED = {
    "Absolute Value": {"0 0 0"},
    "Invert Abs Value": {"0 0 0"},
    "absolute value": {"0", "0 0 0"},
    **dict.fromkeys(
        (
            "Visibility Proxy Input Control Point Number",
            "color cp override",
            "color1 cp override",
            "color2 cp override",
            "emission count scale control point",
            "maximum emission per frame",
            "num_to_emit_minimum",
        ),
        {"-1"},
    ),
    **dict.fromkeys(
        (
            "Set cp orientation for particles",
            "Set positions in world space",
            "create in model",
            "ensure line of sight",
            "global center point",
            "invert absolute value",
            "only active within specified distance",
            "randomly distribute to highest supplied Control Point",
            "scale emission to used control points",
            "second sequence animation rate",
            "use parent particles for emission scaling",
        ),
        {"0"},
    ),
}
# Where an operator names the control point it reads, and the switches that
# make it read that point's directions too.
READS_POINT = {
    *("Control Point", "Control Point Number", "Control Point to offset positions from"),
    *("control point", "control point number", "control_point_number"),
    *("end control point number", "start control point number"),
}
READS_AXES = {
    "Apply Velocity in Local Space (0/1)",
    "Use Local Space",
    "bias in local system",
    "lock rotation",
    "object local space axis 0/1",
    "offset in local space 0/1",
    "speed_in_local_coordinate_system_max",
    "speed_in_local_coordinate_system_min",
}
# The particle fields the player can write, by the parameter that picks one:
# 0 position, 1 life, 3 radius, 4 roll, 5 roll speed, 6 tint, 7 alpha,
# 10 trail length.
FIELDS = {
    "Oscillate Scalar": ("oscillation field", 7, {3, 4, 5, 7}),
    "Oscillate Vector": ("oscillation field", 0, {0, 4, 6}),
    "Remap Distance to Control Point to Scalar": ("output field", 3, {1, 3, 4, 5, 7, 10}),
    "Remap Noise to Scalar": ("output field", 3, {1, 3, 4, 5, 7, 10}),
}
# What a material can ask for that the player does not draw. A sprite card
# (Valve's spritecard.cpp) has no use for $color, $mod2x and $alphatest.
NAMED_LOOKS = {"$color", "$detail", "$ramptexture", "$texture2"}
CARD_LOOKS = tuple(
    "$addbasetexture2 $addoverblend $dualsequence $extractgreenalpha"
    " $maxlumframeblend1 $ramptexture".split()
)
PLAIN_LOOKS = ("$alphatest", "$color", "$detail", "$mod2x", "$texture2")
# What a merc may cost: particles alive at once in the whole effect.
MOST_PARTICLES = 640
SPRITE_SIZE = 512
FEW_FRAMES = 20


class NotReady(Exception):
    """The site cannot play this effect the way the game does."""


def value_of(attr):
    if attr.type in (ValueType.INTEGER, ValueType.BOOL):
        return int(attr.val_int)
    if attr.type is ValueType.STRING:
        return attr.val_str
    parts = [round(float(part), 5) for part in attr.val_str.split()]
    parts = [int(part) if part == int(part) else part for part in parts]
    return parts[0] if len(parts) == 1 else parts


def blank(value):
    return value in (0, "") or (isinstance(value, list) and not any(value))


def step_of(raw, kind):
    """One operator: its name and the parameters that are not zero."""
    name = raw["functionName"].val_str
    if name not in SUPPORTED[kind]:
        raise NotReady(f"{kind[:-1]} {name}")
    step = {"op": name}
    for attr in raw.values():
        if attr.type is ValueType.ELEMENT or attr.is_array:
            continue
        allowed = FIXED.get(attr.name)
        if allowed and attr.val_str not in allowed:
            raise NotReady(f"{name}: {attr.name} = {attr.val_str}")
        value = value_of(attr)
        if not (IGNORED.match(attr.name) or blank(value)) and not allowed:
            step[attr.name] = value
    if name in FIELDS:
        key, usual, known = FIELDS[name]
        field = number(raw, key, usual)
        if field not in known:
            raise NotReady(f"{name}: {key} = {field}")
        step[key] = field
    return step


def listed(system, kind):
    return list(system[kind].iter_elem()) if kind in system else []


def number(system, name, otherwise=0):
    return value_of(system[name]) if name in system else otherwise


class Sprites:
    """The materials of the effects, as webp files with their frames."""

    def __init__(self, tf, out):
        paks = (
            tf / "tf2_misc_dir.vpk",
            tf / "tf2_textures_dir.vpk",
            tf.parent / "hl2" / "hl2_misc_dir.vpk",
            tf.parent / "hl2" / "hl2_textures_dir.vpk",
        )
        self.paks = [vpk.open(str(path)) for path in paks]
        self.out = out / "sprites"
        self.known = {}
        self.images = {}

    def read(self, path):
        for pak in self.paks:
            try:
                return pak.get_file(path).read()
            except KeyError:
                continue
        raise NotReady(f"no file {path}")

    def look(self, name):
        """How a material is drawn; raises NotReady for one we cannot draw."""
        name = name.replace("\\", "/").lower().removesuffix(".vmt")
        if name not in self.known:
            try:
                self.known[name] = self.parse(name)
            except NotReady as reason:
                self.known[name] = reason
        found = self.known[name]
        if isinstance(found, NotReady):
            raise found
        return found

    def parse(self, name):
        text = self.read(f"materials/{name}.vmt").decode("utf-8", "replace")
        material = Material.parse(text, name)
        shader = material.shader.lower()
        params = {key.lower(): value for key, value in material.items()}

        def on(key):
            try:
                return float(params.get(key, "0") or 0) != 0
            except ValueError:
                return False

        if shader not in ("spritecard", "unlitgeneric"):
            raise NotReady(f"material {name}: shader {shader}")
        card = shader == "spritecard"
        for key in CARD_LOOKS if card else PLAIN_LOOKS:
            if key in params and (key in NAMED_LOOKS or on(key)):
                raise NotReady(f"material {name}: {key}")
        moving = [proxy.name for proxy in material.proxies]
        if moving:
            raise NotReady(f"material {name}: moved by {', '.join(moving)}")
        texture = params.get("$basetexture")
        if not texture:
            raise NotReady(f"material {name}: no $basetexture")
        texture = texture.replace("\\", "/").lower().removesuffix(".vtf")
        image = self.image(texture)
        look = {"sprite": image["file"], "blend": "alpha"}
        if card:
            power = float(params.get("$overbrightfactor") or 1) or 1
            if power != 1:
                look["power"] = round(power, 4)
            if on("$addself"):
                look["blend"] = "glow"
                look["self"] = round(power * float(params["$addself"]), 4)
            elif on("$additive"):
                look["blend"] = "add"
            if "$blendframes" in params and not on("$blendframes"):
                look["jump"] = 1
        else:
            see_through = on("$translucent") or on("$vertexalpha") or image["alpha"]
            if on("$additive"):
                look["blend"] = "add" if see_through else "light"
            elif not see_through:
                raise NotReady(f"material {name}: not see-through")
            if not (on("$vertexcolor") or on("$vertexcolormodulate")):
                look["plain"] = 1
        return look

    def image(self, texture):
        if texture not in self.images:
            vtf = VTF.read(io.BytesIO(self.read(f"materials/{texture}.vtf")))
            name = texture.removeprefix("effects/").replace("/", "-")
            sequences = {}
            for index, sequence in vtf.sheet_info.items():
                sequences[index] = {
                    "frames": [
                        [round(time, 4)]
                        + [round(edge, 5) for edge in (a.left, a.top, a.right, a.bottom)]
                        for time, a, *_ in sequence.frames
                    ],
                    **({"once": 1} if sequence.clamp else {}),
                }
            alpha = any("EIGHTBITALPHA" in str(flag) or "ONEBITALPHA" in str(flag) for flag in vtf.flags)
            self.images[texture] = {
                "alpha": alpha,
                "file": name,
                "frames": sequences,
                "vtf": vtf,
            }
        return self.images[texture]

    def save(self, file):
        image = next(image for image in self.images.values() if image["file"] == file)
        path = self.out / f"{file}.webp"
        if image["vtf"] is None:
            return image["frames"]
        picture = image["vtf"].get().to_PIL().convert("RGBA")
        frames = sum(len(entry["frames"]) for entry in image["frames"].values())
        most = SPRITE_SIZE if frames <= FEW_FRAMES else SPRITE_SIZE * 2
        scale = min(1, most / max(picture.size))
        if scale < 1:
            picture = picture.resize([max(1, round(side * scale)) for side in picture.size])
        path.parent.mkdir(parents=True, exist_ok=True)
        # exact: an added light still shows where its alpha is zero.
        picture.save(path, quality=86, method=6, exact=True)
        image["vtf"] = None
        return image["frames"]


def drawings_of(system, sprites):
    drawings = []
    for raw in listed(system, "renderers"):
        name = raw["functionName"].val_str
        if name not in RENDERERS:
            raise NotReady(f"renderer {name}")
        for key, allowed in FIXED.items():
            if key in raw and raw[key].val_str not in allowed:
                raise NotReady(f"{name}: {key} = {raw[key].val_str}")
        facing = number(raw, "orientation_type")
        if facing not in (0, 1, 2):
            raise NotReady(f"{name}: orientation_type = {facing}")
        drawing = {
            "kind": RENDERERS[name],
            **sprites.look(system["material"].val_str),
            "rate": number(raw, "animation rate"),
            "fps": number(raw, "use animation rate as FPS"),
            "fit": number(raw, "animation_fit_lifetime"),
            "upright": int(facing == 1),
            "flat": int(facing == 2),
            "toward": number(raw, "Visibility Camera Depth Bias"),
            "fade": number(raw, "length fade in time"),
            "min": number(raw, "min length"),
            "max": number(raw, "max length"),
        }
        drawings.append({key: value for key, value in drawing.items() if value != 0})
    return drawings


def check_points(system, known):
    """Every control point an operator reads has to be one somebody sets."""
    for kind in ("initializers", "operators", "forces", "constraints"):
        for step in system[kind]:
            points = [step.get(key, 0) for key in step if key in READS_POINT]
            points = points or [0]
            if any(point not in known for point in points):
                raise NotReady(f"{step['op']}: control point {max(points)} is not set")
            if any(points) and any(key in step for key in READS_AXES):
                raise NotReady(f"{step['op']}: directions of point {max(points)}")


def points_set(system):
    own, below = set(), set()
    for step in system["operators"]:
        if step["op"] == "Set Control Point Positions":
            own |= {
                step.get(f"{place} Control Point Number", 0)
                for place in ("First", "Second", "Third", "Fourth")
            }
        elif step["op"] == "Set Control Point To Particles' Center":
            own.add(step.get("Control Point Number to Set", 0))
        elif step["op"] == "Set child control points from particle positions":
            first = step.get("First control point to set", 0)
            below |= set(range(first, first + step.get("# of control points to set", 0)))
    return own, below


def alive(system):
    """How many particles the system has at once, at most."""
    ends = {"Lifespan Decay", "Alpha Fade and Decay"}
    dies = any(step["op"] in ends for step in system["operators"])
    life = max([step.get("lifetime_max", 0) for step in system["initializers"]] + [1])
    count = system.get("initial", 0)
    for step in system["emitters"]:
        if step["op"] == "emit_instantaneously":
            count += step.get("num_to_emit", 0)
        else:
            rate = step.get("emission_rate", step.get("emission maximum", 0))
            count += rate * life if dies else system["max"]
    return min(count, system["max"])


def effect_of(name, definitions, sprites):
    systems = []

    def add(definition, known):
        system = {
            "max": number(definition, "max_particles", 1000),
            "initial": number(definition, "initial_particles"),
            "color": number(definition, "color", [255, 255, 255, 255]),
            "radius": number(definition, "radius", 5),
            "rotation": number(definition, "rotation"),
            "spin": number(definition, "rotation_speed"),
            "sequence": number(definition, "sequence_number"),
        }
        system = {key: value for key, value in system.items() if value != 0}
        system.setdefault("max", 0)
        for kind in SUPPORTED:
            system[kind] = [step_of(raw, kind) for raw in listed(definition, kind)]
        system["draw"] = drawings_of(definition, sprites)
        own, below = points_set(system)
        check_points(system, known | own)
        index = len(systems)
        systems.append(system)
        system["children"] = [
            {"system": add(child["child"].val_elem, known | own | below), "delay": number(child, "delay")}
            for child in listed(definition, "children")
        ]
        return index

    if name.lower() not in definitions:
        raise NotReady("no particle system of that name")
    add(definitions[name.lower()], {0})
    total = sum(alive(system) for system in systems)
    if total > MOST_PARTICLES:
        raise NotReady(f"{round(total)} particles")
    if not any(system["draw"] for system in systems):
        raise NotReady("draws nothing")
    return systems


def hat_effects(tf):
    """Every Unusual effect of a hat: its number and particle system."""
    text = (tf / "scripts/items/items_game.txt").read_text("utf-8", "replace")
    start = text.index('"attribute_controlled_attached_particles"')
    found = re.finditer(r'"(\d+)"\s*\{\s*"system"\s*"([^"]+)"[^}]*\}', text[start:])
    for match in found:
        effect, system = int(match.group(1)), match.group(2)
        # Taunt and weapon effects have names and numbers of their own.
        if re.match(r"unusual_|superrare_", system) and effect < 3000:
            yield effect, system


def particle_systems(misc):
    definitions = {}
    for path in sorted(misc):
        if not re.fullmatch(r"particles/[^/]*(item_fx|invasion_unusuals|\d{4}_unusuals?)\.pcf", path):
            continue
        root, _, _ = Element.parse(io.BytesIO(misc.get_file(path).read()))
        for system in root["particleSystemDefinitions"].iter_elem():
            definitions.setdefault(system.name.lower(), system)
    return definitions


def main():
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    tf, out = Path(sys.argv[1]), Path(sys.argv[2])
    wanted = {int(effect) for effect in sys.argv[3:]}
    sprites = Sprites(tf, out)
    definitions = particle_systems(sprites.paks[0])
    out.mkdir(parents=True, exist_ok=True)
    ready, reasons = [], collections.defaultdict(list)
    for effect, name in hat_effects(tf):
        if wanted and effect not in wanted:
            continue
        try:
            systems = effect_of(name, definitions, sprites)
        except NotReady as reason:
            reasons[str(reason)].append(effect)
            continue
        files = sorted({draw["sprite"] for system in systems for draw in system["draw"]})
        body = {
            "id": effect,
            "name": name,
            "sprites": {file: sprites.save(file) for file in files},
            "systems": systems,
        }
        text = json.dumps(body, separators=(",", ":"))
        (out / f"{effect}.json").write_text(text, "utf-8")
        ready.append(effect)
    ready.sort()
    (out / "index.json").write_text(json.dumps({"ready": ready}), "utf-8")
    print(f"{len(ready)} effects ready: {ready}")
    for reason, effects in sorted(reasons.items(), key=lambda item: -len(item[1])):
        print(f"not ready, {reason}: {effects}")


if __name__ == "__main__":
    main()

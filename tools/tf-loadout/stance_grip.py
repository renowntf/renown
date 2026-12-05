"""Re-poses the support hand of a TF2 stand pose so it holds the gun.

  python tools/tf-loadout/stance_grip.py [--check]      (needs numpy)

TF2's own stand_PRIMARY for the Demoman closes the left hand into a fist
under the launcher, as if round an upright grip the gun does not have. On
the site the merc fills the card, so it shows. This moves the left arm so the hand cups the wooden fore-end from below:
palm up, fingers up the far side, thumb along the near side. All four
Demoman primaries (Grenade Launcher, Loch-n-Load, Loose Cannon, Iron Bomber)
have their fore-end in the same place.

It rewrites apps/web/public/assets/renown/stances/<class>.json in place and
needs only the merc's own GLB next to it for the skeleton. Running it again
changes nothing. After a fresh export of the stances, run it once.
--check writes nothing and fails when the file is not already re-posed.

Everything is measured in the held gun's own space (the merc's weapon_bone):
x to the merc's left, y up, z along the barrel, in TF2 units.
"""

import json
import os
import struct
import sys

import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
ASSETS = os.path.join(ROOT, "apps", "web", "public", "assets", "renown")

# One entry per pose to fix, always the left hand. The fore-end is a bar along
# z: its far side is at x = far, and the knuckles sit under it at `knuckles`.
GRIPS = [
    {
        "class": "demoman",
        "slot": "primary",
        # Middle of the knuckle row: under the bar, a third of the way along it.
        "knuckles": (-1.0, -3.75, 23.0),
        # The fingers cross the bar a little toward the muzzle, in degrees, so
        # the wrist stays in line with the forearm.
        "slant": 20.0,
        "far": -2.2,
        # Half a finger's thickness.
        "finger": 0.6,
        # How far the fingertip bends on from its own rest, in degrees.
        "tip": 40.0,
        # Where the thumb's two bones point: forward, along the near side.
        "thumb": ((0.08, 0.05, 0.99), (-0.08, 0.0, 0.99)),
        # The share of the wrist's turn that the forearm helper bone takes.
        "forearm": 0.5,
    },
]

FINGERS = ("index", "middle", "ring", "pinky")


def unit(vector):
    return vector / np.linalg.norm(vector)


def quat_matrix(quat):
    x, y, z, w = unit(np.array(quat, float))
    return np.array(
        [
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
        ]
    )


def matrix_quat(m):
    trace = np.trace(m)
    if trace > 0:
        s = np.sqrt(trace + 1) * 2
        quat = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = np.sqrt(1 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        quat = [s / 4, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s, (m[2, 1] - m[1, 2]) / s]
    elif m[1, 1] > m[2, 2]:
        s = np.sqrt(1 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        quat = [(m[0, 1] + m[1, 0]) / s, s / 4, (m[1, 2] + m[2, 1]) / s, (m[0, 2] - m[2, 0]) / s]
    else:
        s = np.sqrt(1 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
        quat = [(m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, s / 4, (m[1, 0] - m[0, 1]) / s]
    return unit(np.array(quat))


def about(axis, degrees):
    """The turn about an axis, by the right-hand rule."""
    a = unit(np.array(axis, float))
    angle = np.radians(degrees)
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * k @ k


def between(start, end):
    """The shortest turn that takes one direction to another."""
    start, end = unit(start), unit(end)
    cross = np.cross(start, end)
    sine = np.linalg.norm(cross)
    if sine < 1e-9:
        return np.eye(3)
    return about(cross, np.degrees(np.arctan2(sine, float(start @ end))))


class Rig:
    """The merc's bones in one stand pose: each bone's turn and place in its parent."""

    def __init__(self, glb_path, stance):
        with open(glb_path, "rb") as handle:
            data = handle.read()
        length = struct.unpack_from("<I", data, 12)[0]
        nodes = json.loads(data[20 : 20 + length])["nodes"]
        self.parent = {}
        for node in nodes:
            for child in node.get("children", []):
                self.parent[nodes[child].get("name")] = node.get("name")
        self.rest = {}
        self.local = {}
        for node in nodes:
            name = node.get("name")
            place = np.array(node.get("translation", [0, 0, 0]), float)
            turn = quat_matrix(node.get("rotation", [0, 0, 0, 1]))
            self.rest[name] = turn
            key = stance.get(name)
            if key:
                turn = quat_matrix(key[:4])
                if any(key[4:7]):
                    place = np.array(key[4:7], float)
            self.local[name] = [place, turn]
        self.posed = set(stance)

    def world(self, bone):
        """The bone's turn and place in the merc's own space (unposed bones above the skeleton are left out)."""
        place, turn = self.local[bone]
        above = self.parent.get(bone)
        if above not in self.posed:
            return turn.copy(), place.copy()
        up_turn, up_place = self.world(above)
        return up_turn @ turn, up_turn @ place + up_place

    def turn_to(self, bone, world_turn):
        above = self.parent.get(bone)
        up_turn = self.world(above)[0] if above in self.posed else np.eye(3)
        self.local[bone][1] = up_turn.T @ world_turn


def cup(rig, grip):
    """Moves the arm and closes the hand round the bar. Answers the bones it turned."""
    upper, lower, hand, helper = "bip_upperArm_L", "bip_lowerArm_L", "bip_hand_L", "hlp_forearm_L"
    gun_turn, gun_place = rig.world("weapon_bone")

    def in_gun(bone):
        return gun_turn.T @ (rig.world(bone)[1] - gun_place)

    # The hand as it is: which way the fingers run, where the index side is,
    # and which way the palm faces (the way the fingers curl).
    wrist = in_gun(hand)
    knuckles = {finger: in_gun(f"bip_{finger}_0_L") for finger in FINGERS}
    middle = np.mean(list(knuckles.values()), 0)
    along = unit(middle - wrist)
    index_side = knuckles["index"] - knuckles["pinky"]
    index_side = unit(index_side - (index_side @ along) * along)
    palm = np.cross(along, index_side)
    was = np.c_[along, index_side, palm]

    # The hand as it should be: palm up, fingers across the bar, index side
    # toward the muzzle.
    to_along = about([0, 1, 0], grip["slant"]) @ np.array([-1.0, 0.0, 0.0])
    to_palm = np.array([0.0, 1.0, 0.0])
    to_index = np.cross(to_palm, to_along)
    turn = np.c_[to_along, to_index, to_palm] @ was.T
    to_wrist = np.array(grip["knuckles"], float) - turn @ (middle - wrist)
    hand_turn = gun_turn @ turn @ gun_turn.T @ rig.world(hand)[0]
    target = gun_turn @ to_wrist + gun_place

    # The arm: the shoulder stays, the elbow keeps its side, the wrist goes to
    # the target.
    upper_turn, shoulder = rig.world(upper)
    lower_turn, elbow = rig.world(lower)
    old_wrist = rig.world(hand)[1]
    first, second = np.linalg.norm(elbow - shoulder), np.linalg.norm(old_wrist - elbow)
    reach = np.linalg.norm(target - shoulder)
    if reach > (first + second) * 0.995:
        raise SystemExit(f"{hand}: the grip is {reach - first - second:.2f} units out of the arm's reach")
    axis = unit(target - shoulder)
    old_axis = unit(old_wrist - shoulder)
    out = (elbow - shoulder) - ((elbow - shoulder) @ old_axis) * old_axis
    out = between(old_axis, axis) @ out
    out = unit(out - (out @ axis) * axis)
    near = (first * first - second * second + reach * reach) / (2 * reach)
    new_elbow = shoulder + axis * near + out * np.sqrt(max(first * first - near * near, 0))
    new_upper = between(elbow - shoulder, new_elbow - shoulder) @ upper_turn
    carried = new_upper @ upper_turn.T
    new_lower = between(carried @ (old_wrist - elbow), target - new_elbow) @ carried @ lower_turn

    hand_before = rig.local[hand][1].copy()
    rig.turn_to(upper, new_upper)
    rig.turn_to(lower, new_lower)
    rig.turn_to(hand, hand_turn)
    turned = [upper, lower, hand]

    # The forearm helper takes its share of the wrist's new turn about the
    # forearm, as TF2's own rig does, so the wrist does not wring.
    if helper in rig.local:
        extra = matrix_quat(rig.local[hand][1] @ hand_before.T)
        bone = unit(rig.local[hand][0])
        angle = 2 * np.degrees(np.arctan2(extra[:3] @ bone, extra[3]))
        angle = (angle + 180) % 360 - 180
        rig.local[helper][1] = about(bone, angle * grip["forearm"]) @ rig.local[helper][1]
        turned.append(helper)

    def aim(bone, child, direction):
        """Turns a bone the short way, so that its child lies along a direction in gun space."""
        bone_turn, at = rig.world(bone)
        to = rig.world(child)[1]
        rig.turn_to(bone, between(to - at, gun_turn @ unit(np.array(direction, float))) @ bone_turn)
        turned.append(bone)

    # Fingers: flat under the bar, up its far side, the tip bent on toward it.
    for finger in FINGERS:
        base, mid, tip = (f"bip_{finger}_{part}_L" for part in range(3))
        aim(base, mid, to_along)
        joint = in_gun(mid)
        length = np.linalg.norm(in_gun(tip) - joint)
        across = np.clip(grip["far"] - grip["finger"] - joint[0], -length * 0.6, length * 0.85)
        aim(mid, tip, [across, np.sqrt(length * length - across * across), 0])
        mid_turn = rig.world(mid)[0]
        curl = (mid_turn @ rig.rest[tip]).T @ gun_turn @ to_index
        rig.local[tip][1] = rig.rest[tip] @ about(curl, -grip["tip"])
        turned.append(tip)

    # Thumb: forward along the near side.
    aim("bip_thumb_0_L", "bip_thumb_1_L", grip["thumb"][0])
    aim("bip_thumb_1_L", "bip_thumb_2_L", grip["thumb"][1])
    return list(dict.fromkeys(turned))


def main():
    check = "--check" in sys.argv
    stale = False
    for class_id in sorted({grip["class"] for grip in GRIPS}):
        path = os.path.join(ASSETS, "stances", f"{class_id}.json")
        with open(path, encoding="utf8") as handle:
            stances = json.load(handle)
        moved = 0.0
        for grip in (g for g in GRIPS if g["class"] == class_id):
            stance = stances[grip["slot"]]
            rig = Rig(os.path.join(ASSETS, "models", f"{class_id}.glb"), stance)
            for bone in cup(rig, grip):
                quat = matrix_quat(rig.local[bone][1])
                # One sign per turn, so a second run writes the same numbers.
                if quat[3] < 0:
                    quat = -quat
                was = np.array(stance[bone][:4], float)
                moved = max(moved, float(min(np.abs(quat - was).max(), np.abs(quat + was).max())))
                stance[bone] = [round(float(v), 4) + 0.0 for v in quat] + stance[bone][4:]
        # A second run lands on the same pose to within the file's rounding.
        if moved < 0.002:
            print(f"{class_id}: already re-posed")
            continue
        stale = True
        if check:
            print(f"{class_id}: not re-posed")
            continue
        with open(path, "w", encoding="utf8", newline="") as handle:
            handle.write(json.dumps(stances, separators=(",", ":")))
        print(f"{class_id}: re-posed")
    if check and stale:
        raise SystemExit(1)


main()

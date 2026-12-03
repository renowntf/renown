# Ranks a map's spectator cameras for the lobby: a good shot looks out over
# the map, a poor one stares at a wall from a metre away. Each camera casts a
# small fan of rays into the world; the shot's score is how far its rays
# travel before they hit something (the median, so one post in the way does
# not sink it). Shots that open on a wall are dropped.

import numpy as np

# Scene units (50 map units each). A shot must see this far, as a median.
MIN_OPEN = 14.0
FAR = 80.0


def _triangles(meshes) -> np.ndarray:
    parts = []
    for mesh in meshes.values():
        parts.append(mesh["positions"][mesh["indices"].reshape(-1, 3)])
    return np.concatenate(parts) if parts else np.zeros((0, 3, 3))


def _hit(origin: np.ndarray, direction: np.ndarray, tris: np.ndarray) -> float:
    """Distance to the nearest triangle along the ray (Moller-Trumbore)."""
    v0, v1, v2 = tris[:, 0], tris[:, 1], tris[:, 2]
    e1, e2 = v1 - v0, v2 - v0
    p = np.cross(direction, e2)
    det = np.einsum("ij,ij->i", e1, p)
    ok = np.abs(det) > 1e-9
    inv = np.where(ok, 1.0 / np.where(ok, det, 1.0), 0.0)
    s = origin - v0
    u = np.einsum("ij,ij->i", s, p) * inv
    q = np.cross(s, e1)
    v = (q @ direction) * inv
    t = np.einsum("ij,ij->i", e2, q) * inv
    hits = ok & (u >= 0) & (v >= 0) & (u + v <= 1) & (t > 1e-4)
    return float(t[hits].min()) if hits.any() else FAR


def rank_shots(cameras: list, meshes: dict) -> list:
    tris = _triangles(meshes)
    if not len(tris) or not cameras:
        return cameras
    up = np.array([0.0, 1.0, 0.0])
    scored = []
    for camera in cameras:
        origin = np.array(camera["position"])
        forward = np.array(camera["target"]) - origin
        forward /= np.linalg.norm(forward) or 1.0
        side = np.cross(forward, up)
        side /= np.linalg.norm(side) or 1.0
        lift = np.cross(side, forward)
        distances = []
        for yaw in (-0.45, -0.2, 0.0, 0.2, 0.45):
            for pitch in (-0.15, 0.0, 0.12):
                ray = forward + side * yaw + lift * pitch
                distances.append(min(FAR, _hit(origin, ray / np.linalg.norm(ray), tris)))
        score = float(np.median(distances))
        centre = distances[7]  # straight ahead
        scored.append((score if centre > 3.0 else 0.0, camera))
    scored.sort(key=lambda entry: -entry[0])
    good = [camera | {"open": round(score, 1)} for score, camera in scored if score >= MIN_OPEN]
    return good if len(good) >= 2 else [camera | {"open": round(score, 1)} for score, camera in scored[:3]]

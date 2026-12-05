# Reads a TF2 model (.mdl with its .vvd vertices and .dx90.vtx triangles) into
# meshes by material, for the map's props and model entities. Every body
# part in its default choice (model 0), as the game shows it, at full detail
# and in the model's rest pose; no bones, since the backdrop never animates
# them.
#
# Formats: https://developer.valvesoftware.com/wiki/MDL_(Source)

import struct

import numpy as np


def _string(data: bytes, offset: int) -> str:
    end = data.index(b"\0", offset)
    return data[offset:end].decode("latin-1")


def _read(fsys, path: str) -> bytes | None:
    try:
        file = fsys[path]
    except FileNotFoundError:
        return None
    with file.open_bin() as handle:
        return handle.read()


def load_model(fsys, path: str):
    """{'materials': [names by skin 0..n], 'meshes': [(texture index,
    positions, normals, uvs, triangles)]} or None."""
    path = path.lower().replace("\\", "/")
    base = path.removesuffix(".mdl")
    mdl = _read(fsys, base + ".mdl")
    vvd = _read(fsys, base + ".vvd")
    vtx = _read(fsys, base + ".dx90.vtx") or _read(fsys, base + ".vtx")
    if not (mdl and vvd and vtx) or mdl[:4] != b"IDST":
        return None

    # Textures, their folders and the skin table.
    tex_count, tex_offset, dir_count, dir_offset = struct.unpack_from("<4i", mdl, 204)
    skin_refs, skin_families, skin_index = struct.unpack_from("<3i", mdl, 220)
    textures = []
    for index in range(tex_count):
        start = tex_offset + index * 64
        (name_offset,) = struct.unpack_from("<i", mdl, start)
        textures.append(_string(mdl, start + name_offset).lower().replace("\\", "/"))
    folders = []
    for index in range(dir_count):
        (offset,) = struct.unpack_from("<i", mdl, dir_offset + index * 4)
        folders.append(_string(mdl, offset).lower().replace("\\", "/"))
    skins = []
    for family in range(max(1, skin_families)):
        row = struct.unpack_from(f"<{skin_refs}h", mdl, skin_index + family * skin_refs * 2) if skin_refs else ()
        skins.append(list(row) or list(range(tex_count)))

    # Vertices of the full-detail model, after the fix-up table.
    num_fixups, fixup_start, vertex_start = struct.unpack_from("<3i", vvd, 48)
    (lod0_count,) = struct.unpack_from("<i", vvd, 16)
    all_count = (len(vvd) - vertex_start) // 48
    raw = np.frombuffer(vvd, dtype=np.uint8, count=all_count * 48, offset=vertex_start).reshape(-1, 48)
    if num_fixups:
        rows = []
        for index in range(num_fixups):
            lod, source, count = struct.unpack_from("<3i", vvd, fixup_start + index * 12)
            if lod >= 0:
                rows.append(raw[source : source + count])
        raw = np.concatenate(rows) if rows else raw[:lod0_count]
    else:
        raw = raw[:lod0_count]
    floats = raw[:, 16:48].copy().view("<f4")
    positions = floats[:, 0:3].astype(np.float64)
    normals = floats[:, 3:6].astype(np.float64)
    uvs = floats[:, 6:8].astype(np.float64)

    # MDL body parts give each model's vertex start; VTX gives triangles.
    body_count, body_offset = struct.unpack_from("<2i", mdl, 232)
    vtx_body_count, vtx_body_offset = struct.unpack_from("<2i", vtx, 28)
    meshes = []
    for body in range(min(body_count, vtx_body_count)):
        mdl_body = body_offset + body * 16
        _name, model_count, _base, model_offset = struct.unpack_from("<4i", mdl, mdl_body)
        vtx_body = vtx_body_offset + body * 8
        vtx_model_count, vtx_model_offset = struct.unpack_from("<2i", vtx, vtx_body)
        if not model_count or not vtx_model_count:
            continue
        mdl_model = mdl_body + model_offset  # model 0 of the body part
        mesh_count, mesh_offset, _vert_count, vertex_index = struct.unpack_from("<4i", mdl, mdl_model + 72)
        model_vertex_start = vertex_index // 48
        vtx_model = vtx_body + vtx_model_offset
        _lods, lod_offset = struct.unpack_from("<2i", vtx, vtx_model)
        vtx_lod = vtx_model + lod_offset
        vtx_mesh_count, vtx_mesh_offset = struct.unpack_from("<2i", vtx, vtx_lod)
        for mesh in range(min(mesh_count, vtx_mesh_count)):
            mdl_mesh = mdl_model + mesh_offset + mesh * 116
            material, _model_index, _num_verts, vertex_offset = struct.unpack_from("<4i", mdl, mdl_mesh)
            vtx_mesh = vtx_lod + vtx_mesh_offset + mesh * 9
            group_count, group_offset = struct.unpack_from("<2i", vtx, vtx_mesh)
            tris = []
            for group in range(group_count):
                vtx_group = vtx_mesh + group_offset + group * 25
                n_verts, verts_off, n_idx, idx_off = struct.unpack_from("<4i", vtx, vtx_group)
                vrows = np.frombuffer(vtx, dtype=np.uint8, count=n_verts * 9, offset=vtx_group + verts_off).reshape(-1, 9)
                orig = vrows[:, 4:6].copy().view("<u2").reshape(-1).astype(np.int64)
                indices = np.frombuffer(vtx, dtype="<u2", count=n_idx, offset=vtx_group + idx_off).astype(np.int64)
                tris.append(orig[indices] + model_vertex_start + vertex_offset)
            if tris:
                meshes.append((material, np.concatenate(tris).reshape(-1, 3)))

    if not meshes:
        return None
    return {
        "folders": folders,
        "textures": textures,
        "skins": skins,
        "positions": positions,
        "normals": normals,
        "uvs": uvs,
        "meshes": meshes,
    }


def material_names(model, skin: int, library) -> list:
    """The material path for each texture slot of a skin, as the game finds
    it: the first model folder that has the material."""
    row = model["skins"][skin if 0 <= skin < len(model["skins"]) else 0]
    names = []
    for slot in range(len(model["textures"])):
        texture = model["textures"][row[slot] if slot < len(row) else slot]
        found = None
        for folder in model["folders"] or [""]:
            candidate = (folder + texture).strip("/")
            if library.material_exists(candidate):
                found = candidate
                break
        names.append(found)
    return names

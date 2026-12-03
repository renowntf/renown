"""TF2 item models and backpack icons, from the game's VPKs to web files.

  python -I pipeline.py --models out/models-starter.txt --icons out/icons-starter.txt \
      --out <folder> [--game E:\\tf2ds\\tf] [--work E:\\renown-3d] [--jobs 3] [--chunk 80]

For every model in the list (a path under models/, without .mdl) it

  1. pulls the model, its materials and their base textures out of
     tf2_misc_dir.vpk and tf2_textures_dir.vpk into <work>/tf,
  2. has Blender (convert_items.py) write a raw GLB into <work>/items-raw,
  3. shrinks it with gltf-transform (meshopt, WebP) into <out>/models.

Icons go to <out>/icons as WebP. Finished files are skipped, so a stopped run
picks up where it left off. The lists come from `bun tools/tf-items.ts`.
A report is written to <out>/manifest.json.
"""

import argparse
import concurrent.futures
import json
import os
import re
import struct
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))

parser = argparse.ArgumentParser()
# Each may be given more than once (starter, weapons, common cosmetics); the
# manifest then covers them all.
parser.add_argument("--models", action="append", default=[])
parser.add_argument("--icons", action="append", default=[])
parser.add_argument("--out", required=True)
parser.add_argument("--game", default=r"E:\tf2ds\tf")
# A dedicated server ships tf2_textures_dir.vpk without its archives; then the
# textures come from a full client install.
parser.add_argument("--textures", default=r"E:\SteamLibrary\steamapps\common\Team Fortress 2\tf")
parser.add_argument("--work", default=r"E:\renown-3d")
parser.add_argument("--blender", default=r"E:\renown-3d\blender-4.5.17-windows-x64\blender.exe")
parser.add_argument("--blender-scripts", default=r"E:\renown-3d\bscripts")
parser.add_argument("--node", default=r"D:\wt\renown-effect-scratch\node\node-v22.23.5-win-x64")
parser.add_argument(
    "--gltf",
    default=r"C:\Users\jiawei\OpenBot\Agents\agent-a0a6b016-b343-438a-81d5-f5c9030e09ac\tools\gltf\node_modules\.bin\gltf-transform.cmd",
)
parser.add_argument("--jobs", type=int, default=3)
parser.add_argument("--chunk", type=int, default=80)
parser.add_argument("--limit", type=int, default=0)
parser.add_argument("--texture", type=int, default=512)
args = parser.parse_args()

TF = os.path.join(args.work, "tf")
RAW = os.path.join(args.work, "items-raw")
CHUNKS = os.path.join(args.work, "items-chunks")
OUT_MODELS = os.path.join(args.out, "models")
OUT_ICONS = os.path.join(args.out, "icons")
for folder in (TF, RAW, CHUNKS, OUT_MODELS, OUT_ICONS):
    os.makedirs(folder, exist_ok=True)

started = time.time()


def log(*parts):
    print(f"[{time.time() - started:7.1f}s]", *parts, flush=True)


def read_list(paths):
    out = []
    for path in paths:
        if path:
            with open(path, encoding="utf-8") as handle:
                out += [line.strip() for line in handle if line.strip()]
    return list(dict.fromkeys(out))


# ---------- VPK ----------


def read_cstr(handle):
    out = bytearray()
    while True:
        c = handle.read(1)
        if c in (b"\0", b""):
            return out.decode("utf-8", "replace")
        out += c


def index_vpk(dir_path, index):
    base = dir_path[: -len("_dir.vpk")]
    with open(dir_path, "rb") as handle:
        signature, version, tree = struct.unpack("<III", handle.read(12))
        if signature != 0x55AA1234:
            raise ValueError(f"not a vpk: {dir_path}")
        if version == 2:
            handle.read(16)
        data_start = handle.tell() + tree
        while True:
            ext = read_cstr(handle)
            if not ext:
                break
            while True:
                path = read_cstr(handle)
                if not path:
                    break
                while True:
                    name = read_cstr(handle)
                    if not name:
                        break
                    _crc, pre, arch, off, length, _term = struct.unpack("<IHHIIH", handle.read(18))
                    preload = handle.read(pre)
                    folder = path.strip()
                    full = (folder + "/" if folder else "") + name + "." + ext
                    index[full.lower()] = (dir_path, base, arch, off, length, preload, data_start)


INDEX = {}
index_vpk(os.path.join(args.game, "tf2_misc_dir.vpk"), INDEX)
_textures = os.path.join(args.game, "tf2_textures_dir.vpk")
if not os.path.exists(os.path.join(args.game, "tf2_textures_000.vpk")):
    _textures = os.path.join(args.textures, "tf2_textures_dir.vpk")
index_vpk(_textures, INDEX)
log("vpk index", len(INDEX), "files")


def vpk_bytes(path):
    entry = INDEX.get(path.lower())
    if entry is None:
        return None
    dir_path, base, arch, off, length, preload, data_start = entry
    if length == 0:
        return preload
    if arch == 0x7FFF:
        with open(dir_path, "rb") as handle:
            handle.seek(data_start + off)
            return preload + handle.read(length)
    with open(f"{base}_{arch:03d}.vpk", "rb") as handle:
        handle.seek(off)
        return preload + handle.read(length)


def extract(path):
    """Writes one game file under <work>/tf; answers its bytes, or None."""
    path = path.lower()
    dest = os.path.join(TF, *path.split("/"))
    if os.path.exists(dest):
        with open(dest, "rb") as handle:
            return handle.read()
    data = vpk_bytes(path)
    if data is None:
        return None
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "wb") as handle:
        handle.write(data)
    return data


# ---------- What a model needs ----------


def cstr(data, offset):
    end = data.find(b"\0", offset)
    return data[offset:end].decode("utf-8", "replace")


def mdl_materials(data):
    count, index, dir_count, dir_index = struct.unpack_from("<4i", data, 204)
    names = []
    for i in range(count):
        base = index + i * 64
        names.append(cstr(data, base + struct.unpack_from("<i", data, base)[0]))
    folders = [cstr(data, struct.unpack_from("<i", data, dir_index + i * 4)[0]) for i in range(dir_count)]
    return names, folders


def clean_path(path):
    return re.sub(r"/+", "/", path.replace("\\", "/").lower().strip().strip("/"))


def extract_material(vmt_path, depth=0):
    data = extract(vmt_path)
    if data is None:
        return False
    text = re.sub(r"//[^\n]*", "", data.decode("utf-8", "replace"))
    include = re.search(r'^\s*"?include"?\s+"?([^"\n]+?)"?\s*$', text, re.I | re.M)
    if include and depth < 4:
        extract_material(clean_path(include.group(1)), depth + 1)
    for quoted, bare in re.findall(r'^\s*"?\$basetexture"?\s+(?:"([^"\n]*)"|([^\s{}"]+))', text, re.I | re.M):
        texture = clean_path(quoted or bare)
        if texture.endswith(".vtf"):
            texture = texture[:-4]
        if texture.startswith("materials/"):
            texture = texture[len("materials/") :]
        if texture:
            extract(f"materials/{texture}.vtf")
    return True


def extract_model(key):
    data = extract(f"models/{key}.mdl")
    if data is None:
        return "not in the game files"
    if extract(f"models/{key}.vvd") is None:
        return "no .vvd"
    if not any(extract(f"models/{key}{ext}") for ext in (".dx90.vtx", ".dx80.vtx", ".sw.vtx", ".vtx")):
        return "no .vtx"
    names, folders = mdl_materials(data)
    for name in names:
        for folder in folders:
            if extract_material(clean_path(f"materials/{folder}/{name}.vmt")):
                break
    return None


def extract_icon(key):
    found = False
    for suffix in ("_large", ""):
        if extract(f"materials/{key}{suffix}.vtf") is not None:
            found = True
            break
    return None if found else "not in the game files"


# ---------- Work list ----------

models = read_list(args.models)
icons = read_list(args.icons)
if args.limit:
    models = models[: args.limit]
    icons = icons[: args.limit]


def web_model(key):
    return os.path.join(OUT_MODELS, *key.split("/")) + ".glb"


def raw_model(key):
    return os.path.join(RAW, *key.split("/")) + ".glb"


def web_icon(key):
    return os.path.join(OUT_ICONS, *key.split("/")) + ".webp"


report = {"failed": {}, "icons": 0, "models": 0}
todo = []
for key in models:
    if os.path.exists(web_model(key)):
        report["models"] += 1
        continue
    if os.path.exists(raw_model(key)):
        continue
    problem = extract_model(key)
    if problem:
        report["failed"][f"model {key}"] = problem
    else:
        todo.append(("model", key))
for key in icons:
    if os.path.exists(web_icon(key)):
        report["icons"] += 1
        continue
    problem = extract_icon(key)
    if problem:
        report["failed"][f"icon {key}"] = problem
    else:
        todo.append(("icon", key))
log("extracted; to convert:", len(todo), "already done:", report["models"], "models", report["icons"], "icons")

# ---------- Blender ----------

env = dict(os.environ)
env["BLENDER_USER_SCRIPTS"] = args.blender_scripts
env["PATH"] = args.node + os.pathsep + env.get("PATH", "")


def run_chunk(number, jobs):
    list_path = os.path.join(CHUNKS, f"chunk-{number:04d}.txt")
    with open(list_path, "w", encoding="utf-8") as handle:
        handle.write("".join(f"{kind} {key}\n" for kind, key in jobs))
    log_path = os.path.join(CHUNKS, f"chunk-{number:04d}.log")
    with open(log_path, "w", encoding="utf-8", errors="replace") as out:
        subprocess.run(
            [
                args.blender,
                "-b",
                "--factory-startup",
                "--python",
                os.path.join(HERE, "convert_items.py"),
                "--",
                TF,
                list_path,
                RAW,
                OUT_ICONS,
                str(args.texture),
            ],
            env=env,
            stdout=out,
            stderr=subprocess.STDOUT,
            check=False,
        )
    done, failed = [], {}
    with open(log_path, encoding="utf-8", errors="replace") as handle:
        for line in handle:
            if line.startswith("OK "):
                done.append(line.rstrip().split(None, 2)[1:])
            elif line.startswith("FAIL "):
                parts = line.rstrip().split(None, 3)
                failed[f"{parts[1]} {parts[2]}"] = parts[3] if len(parts) > 3 else "failed"
    seen = {tuple(pair) for pair in done} | {tuple(k.split(None, 1)) for k in failed}
    for kind, key in jobs:
        if (kind, key) not in seen:
            failed[f"{kind} {key}"] = f"Blender stopped before it (see {os.path.basename(log_path)})"
    return len(done), failed


chunks = [todo[i : i + args.chunk] for i in range(0, len(todo), args.chunk)]
with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.jobs)) as pool:
    futures = {pool.submit(run_chunk, number, jobs): number for number, jobs in enumerate(chunks)}
    for count, future in enumerate(concurrent.futures.as_completed(futures), 1):
        done, failed = future.result()
        report["failed"].update(failed)
        log(f"blender chunk {count}/{len(chunks)}: {done} ok, {len(failed)} failed")

# ---------- Shrinking ----------


def shrink(key):
    src, dst = raw_model(key), web_model(key)
    if not os.path.exists(src):
        return key, "no raw glb"
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    result = subprocess.run(
        [
            "cmd",
            "/c",
            args.gltf,
            "optimize",
            src,
            dst,
            "--compress",
            "meshopt",
            "--texture-compress",
            "webp",
            "--texture-size",
            str(args.texture),
        ],
        env=env,
        capture_output=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )
    if not os.path.exists(dst):
        return key, (result.stderr or result.stdout or "gltf-transform failed").strip()[-300:]
    os.remove(src)
    return key, None


pending = [key for key in models if not os.path.exists(web_model(key)) and os.path.exists(raw_model(key))]
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    for count, (key, problem) in enumerate(pool.map(shrink, pending), 1):
        if problem:
            report["failed"][f"model {key}"] = problem
        if count % 50 == 0:
            log("shrunk", count, "of", len(pending))

report["models"] = sum(1 for key in models if os.path.exists(web_model(key)))
report["icons"] = sum(1 for key in icons if os.path.exists(web_icon(key)))
report["bytes"] = sum(os.path.getsize(web_model(key)) for key in models if os.path.exists(web_model(key)))
report["wanted"] = {"icons": len(icons), "models": len(models)}
with open(os.path.join(args.out, "manifest.json"), "w", encoding="utf-8") as handle:
    json.dump(report, handle, indent="\t", sort_keys=True)
log(
    "done:",
    report["models"],
    "of",
    len(models),
    "models,",
    report["icons"],
    "of",
    len(icons),
    "icons,",
    f"{report['bytes'] / 1e6:.1f} MB,",
    len(report["failed"]),
    "failed",
)
for name, problem in list(report["failed"].items())[:40]:
    log("  FAILED", name, "->", problem)

"""Découpe le modèle « MILES » en 5 lettres animables séparément.

Le GLB d'origine contient un seul maillage (MILES soudé). On calcule les
composantes connexes (une par lettre), on recentre chaque lettre sur son
propre centre et on écrit un GLB avec 5 nœuds nommés M, I, L, E, S.
"""

from __future__ import annotations

import json
import struct
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "public" / "assets" / "models" / "miles-text.glb"
NAMES = ["M", "I", "L", "E", "S"]


def read_glb(path: Path):
    data = path.read_bytes()
    magic, version, _length = struct.unpack("<4sII", data[:12])
    if magic != b"glTF" or version != 2:
        raise SystemExit("GLB attendu (version 2)")
    offset = 12
    chunks = []
    while offset < len(data):
        size, kind = struct.unpack("<II", data[offset : offset + 8])
        chunks.append((kind, data[offset + 8 : offset + 8 + size]))
        offset += 8 + size
    doc = json.loads(chunks[0][1].decode("utf-8"))
    blob = chunks[1][1]
    return doc, blob


def accessor_array(doc, blob, index, dtype, count):
    acc = doc["accessors"][index]
    view = doc["bufferViews"][acc["bufferView"]]
    start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    return np.frombuffer(blob, dtype=dtype, count=count, offset=start)


def pad4(value: bytes, fill: bytes = b"\x00") -> bytes:
    return value + fill * ((4 - len(value) % 4) % 4)


def main() -> None:
    doc, blob = read_glb(MODEL)
    primitive = doc["meshes"][0]["primitives"][0]
    pos_count = doc["accessors"][primitive["attributes"]["POSITION"]]["count"]
    idx_count = doc["accessors"][primitive["indices"]]["count"]
    pos = accessor_array(doc, blob, primitive["attributes"]["POSITION"], "<f4", pos_count * 3).reshape(-1, 3).astype(np.float64)
    nrm = accessor_array(doc, blob, primitive["attributes"]["NORMAL"], "<f4", pos_count * 3).reshape(-1, 3).astype(np.float64)
    tris = accessor_array(doc, blob, primitive["indices"], "<u4", idx_count).reshape(-1, 3)

    # Composantes connexes par les arêtes des triangles.
    edges_a = np.concatenate([tris[:, 0], tris[:, 1], tris[:, 2]])
    edges_b = np.concatenate([tris[:, 1], tris[:, 2], tris[:, 0]])
    graph = coo_matrix((np.ones(len(edges_a), dtype=np.int8), (edges_a, edges_b)), shape=(pos_count, pos_count))
    count, labels = connected_components(graph, directed=False)
    if count != 5:
        raise SystemExit(f"5 lettres attendues, {count} composantes trouvées")

    order = sorted(range(count), key=lambda label: pos[labels == label, 0].min())
    names = NAMES

    # Centre global du mot.
    center = (pos.min(axis=0) + pos.max(axis=0)) * 0.5
    pos -= center

    out_blob = bytearray()
    buffer_views = []
    accessors = []
    meshes = []
    nodes = []
    triangle_owner = labels[tris[:, 0]]

    for node_index, (label, name) in enumerate(zip(order, names)):
        vertex_mask = labels == label
        indices_global = np.where(vertex_mask)[0]
        remap = np.full(pos_count, -1, dtype=np.int64)
        remap[indices_global] = np.arange(len(indices_global))
        local_pos = pos[indices_global]
        local_nrm = nrm[indices_global]
        local_tris = remap[tris[triangle_owner == label]]

        letter_center = (local_pos.min(axis=0) + local_pos.max(axis=0)) * 0.5
        local_pos = local_pos - letter_center

        def add_view(raw: bytes, target: int | None) -> int:
            raw = pad4(raw)
            offset = len(out_blob)
            out_blob.extend(raw)
            view = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
            if target is not None:
                view["target"] = target
            buffer_views.append(view)
            return len(buffer_views) - 1

        pos_bytes = local_pos.astype("<f4").tobytes()
        nrm_bytes = local_nrm.astype("<f4").tobytes()
        idx_bytes = local_tris.astype("<u4").tobytes()
        pos_view = add_view(pos_bytes, 34962)
        nrm_view = add_view(nrm_bytes, 34962)
        idx_view = add_view(idx_bytes, 34963)

        pos_acc = len(accessors)
        accessors.append(
            {
                "bufferView": pos_view,
                "componentType": 5126,
                "count": len(local_pos),
                "type": "VEC3",
                "min": [float(v) for v in local_pos.min(axis=0)],
                "max": [float(v) for v in local_pos.max(axis=0)],
            }
        )
        nrm_acc = len(accessors)
        accessors.append({"bufferView": nrm_view, "componentType": 5126, "count": len(local_nrm), "type": "VEC3"})
        idx_acc = len(accessors)
        accessors.append({"bufferView": idx_view, "componentType": 5125, "count": int(local_tris.size), "type": "SCALAR"})

        mesh_index = len(meshes)
        meshes.append(
            {
                "name": name,
                "primitives": [
                    {
                        "attributes": {"POSITION": pos_acc, "NORMAL": nrm_acc},
                        "indices": idx_acc,
                        "material": 0,
                    }
                ],
            }
        )
        nodes.append({"name": name, "mesh": mesh_index, "translation": [float(v) for v in letter_center]})
        print(
            f"{name}: {len(local_pos)} sommets, {len(local_tris)} triangles, "
            f"centre ({letter_center[0]:+.3f}, {letter_center[1]:+.3f}, {letter_center[2]:+.3f})"
        )

    out_blob.extend(b"\x00" * ((4 - len(out_blob) % 4) % 4))
    gltf = {
        "asset": {"version": "2.0", "generator": "MILES split-miles-text.py"},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": [
            {
                "name": "MILES",
                "pbrMetallicRoughness": {
                    "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                    "metallicFactor": 0.0,
                    "roughnessFactor": 1.0,
                },
                "emissiveFactor": [0.0, 0.0, 0.0],
                "doubleSided": False,
            }
        ],
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(out_blob)}],
    }
    json_bytes = pad4(json.dumps(gltf, separators=(",", ":")).encode("utf-8"), b" ")
    total = 12 + 8 + len(json_bytes) + 8 + len(out_blob)
    out = bytearray()
    out.extend(struct.pack("<4sII", b"glTF", 2, total))
    out.extend(struct.pack("<II", len(json_bytes), 0x4E4F534A))
    out.extend(json_bytes)
    out.extend(struct.pack("<II", len(out_blob), 0x004E4942))
    out.extend(out_blob)
    MODEL.write_bytes(out)
    print(f"Écrit {MODEL} ({len(out):,} octets)")


if __name__ == "__main__":
    main()

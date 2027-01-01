#!/usr/bin/env python3
"""
Render a crisp white side-profile weapon silhouette PNG directly from a glTF 2.0 (.glb) model.
Uses only Python stdlib + ImageMagick `convert` (zero pip dependencies).

Usage:
  python3 scripts/render_weapon_icon.py <input.glb> <output.png> [--exclude SUBSTR ...]
"""
import json
import math
import struct
import subprocess
import sys
import tempfile
import os


def mat4_identity():
    return [
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        0.0, 0.0, 0.0, 1.0,
    ]


def mat4_mul(a, b):
    """Column-major 4x4 matrix multiply (glTF convention): a * b."""
    out = [0.0] * 16
    for col in range(4):
        bc0 = b[col * 4 + 0]
        bc1 = b[col * 4 + 1]
        bc2 = b[col * 4 + 2]
        bc3 = b[col * 4 + 3]
        out[col * 4 + 0] = a[0] * bc0 + a[4] * bc1 + a[8] * bc2 + a[12] * bc3
        out[col * 4 + 1] = a[1] * bc0 + a[5] * bc1 + a[9] * bc2 + a[13] * bc3
        out[col * 4 + 2] = a[2] * bc0 + a[6] * bc1 + a[10] * bc2 + a[14] * bc3
        out[col * 4 + 3] = a[3] * bc0 + a[7] * bc1 + a[11] * bc2 + a[15] * bc3
    return out


def node_local_matrix(node):
    if 'matrix' in node:
        return list(node['matrix'])
    tx, ty, tz = node.get('translation', [0.0, 0.0, 0.0])
    qx, qy, qz, qw = node.get('rotation', [0.0, 0.0, 0.0, 1.0])
    sx, sy, sz = node.get('scale', [1.0, 1.0, 1.0])

    x2, y2, z2 = qx + qx, qy + qy, qz + qz
    xx, xy, xz = qx * x2, qx * y2, qx * z2
    yy, yz, zz = qy * y2, qy * z2, qz * z2
    wx, wy, wz = qw * x2, qw * y2, qw * z2

    return [
        (1.0 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0.0,
        (xy - wz) * sy, (1.0 - (xx + zz)) * sy, (yz + wx) * sy, 0.0,
        (xz + wy) * sz, (yz - wx) * sz, (1.0 - (xx + yy)) * sz, 0.0,
        tx, ty, tz, 1.0,
    ]


def transform_pt(m, x, y, z):
    return (
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
    )


def read_accessor(gltf, bin_data, idx):
    acc = gltf['accessors'][idx]
    bv = gltf['bufferViews'][acc['bufferView']]
    offset = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    count = acc['count']
    comp_type = acc['componentType']
    acc_type = acc['type']

    n_comps = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[acc_type]
    fmt_char, comp_size = {
        5121: ('B', 1),
        5123: ('H', 2),
        5125: ('I', 4),
        5126: ('f', 4),
    }[comp_type]
    stride = bv.get('byteStride', n_comps * comp_size)

    unpack = struct.Struct('<' + fmt_char * n_comps).unpack_from
    out = []
    for i in range(count):
        out.append(unpack(bin_data, offset + i * stride))
    return out


def extract_triangles(glb_path, excludes):
    with open(glb_path, 'rb') as f:
        data = f.read()
    magic, version, _length = struct.unpack_from('<III', data, 0)
    if magic != 0x46546C67 or version != 2:
        raise ValueError('Not a valid glTF 2.0 binary (.glb)')
    json_len, _json_type = struct.unpack_from('<II', data, 12)
    gltf = json.loads(data[20:20 + json_len].decode('utf-8'))
    bin_start = 20 + json_len
    bin_len, _bin_type = struct.unpack_from('<II', data, bin_start)
    bin_data = data[bin_start + 8:bin_start + 8 + bin_len]

    nodes = gltf.get('nodes', [])
    meshes = gltf.get('meshes', [])
    scene_idx = gltf.get('scene', 0)
    roots = gltf['scenes'][scene_idx]['nodes']

    tris = []

    def visit(node_idx, parent_mat, skip_subtree):
        node = nodes[node_idx]
        name = node.get('name', '')
        should_skip = skip_subtree or any(ex in name for ex in excludes)
        world = mat4_mul(parent_mat, node_local_matrix(node))

        if not should_skip and 'mesh' in node:
            mesh = meshes[node['mesh']]
            for prim in mesh.get('primitives', []):
                if prim.get('mode', 4) != 4:
                    continue
                pos_idx = prim['attributes'].get('POSITION')
                if pos_idx is None:
                    continue
                positions = read_accessor(gltf, bin_data, pos_idx)
                world_pts = [transform_pt(world, p[0], p[1], p[2]) for p in positions]
                if 'indices' in prim:
                    indices = [row[0] for row in read_accessor(gltf, bin_data, prim['indices'])]
                else:
                    indices = list(range(len(world_pts)))
                for i in range(0, len(indices) - 2, 3):
                    a = world_pts[indices[i]]
                    b = world_pts[indices[i + 1]]
                    c = world_pts[indices[i + 2]]
                    # Side profile orthographic projection: X (length, muzzle right), Y (up)
                    tris.append((a[0], a[1], b[0], b[1], c[0], c[1]))

        for child in node.get('children', []):
            visit(child, world, should_skip)

    identity = mat4_identity()
    for r in roots:
        visit(r, identity, False)
    return tris


def rasterize_silhouette(tris, out_w, out_h, pad_px=24):
    if not tris:
        raise ValueError('No triangles extracted from GLB')

    min_x = min(min(t[0], t[2], t[4]) for t in tris)
    max_x = max(max(t[0], t[2], t[4]) for t in tris)
    min_y = min(min(t[1], t[3], t[5]) for t in tris)
    max_y = max(max(t[1], t[3], t[5]) for t in tris)

    span_x = max(1e-6, max_x - min_x)
    span_y = max(1e-6, max_y - min_y)

    scale = min((out_w - pad_px * 2) / span_x, (out_h - pad_px * 2) / span_y)
    draw_w = span_x * scale
    draw_h = span_y * scale
    off_x = (out_w - draw_w) * 0.5
    off_y = (out_h - draw_h) * 0.5

    buf = bytearray(out_w * out_h)

    for (ax, ay, bx, by, cx, cy) in tris:
        # Map GLB X -> left-to-right (buttstock left, muzzle right), Y -> top-to-bottom
        x0 = off_x + (ax - min_x) * scale
        y0 = out_h - 1 - (off_y + (ay - min_y) * scale)
        x1 = off_x + (bx - min_x) * scale
        y1 = out_h - 1 - (off_y + (by - min_y) * scale)
        x2 = off_x + (cx - min_x) * scale
        y2 = out_h - 1 - (off_y + (cy - min_y) * scale)

        # Sort vertices by y ascending
        pts = sorted(((x0, y0), (x1, y1), (x2, y2)), key=lambda p: p[1])
        (px0, py0), (px1, py1), (px2, py2) = pts
        total_h = py2 - py0
        if total_h < 1e-4:
            # Degenerate horizontal sliver: stamp a line so thin barrels/sights never vanish
            iy = max(0, min(out_h - 1, int(round(py0))))
            ix_min = max(0, int(math.floor(min(px0, px1, px2))))
            ix_max = min(out_w - 1, int(math.ceil(max(px0, px1, px2))))
            row_off = iy * out_w
            for ix in range(ix_min, ix_max + 1):
                buf[row_off + ix] = 255
            continue

        iy_start = max(0, int(math.floor(py0)))
        iy_end = min(out_h - 1, int(math.ceil(py2)))
        for iy in range(iy_start, iy_end + 1):
            y = iy + 0.5
            if y < py0:
                y = py0
            elif y > py2:
                y = py2
            alpha = (y - py0) / total_h
            xa = px0 + (px2 - px0) * alpha
            if y < py1 and (py1 - py0) > 1e-5:
                beta = (y - py0) / (py1 - py0)
                xb = px0 + (px1 - px0) * beta
            elif (py2 - py1) > 1e-5:
                beta = (y - py1) / (py2 - py1)
                xb = px1 + (px2 - px1) * beta
            else:
                xb = px1
            if xa > xb:
                xa, xb = xb, xa
            ix_min = max(0, int(math.floor(xa)))
            ix_max = min(out_w - 1, int(math.ceil(xb)))
            row_off = iy * out_w
            for ix in range(ix_min, ix_max + 1):
                buf[row_off + ix] = 255

    return buf


def main():
    if len(sys.argv) < 3:
        print(__doc__.strip())
        sys.exit(1)

    glb_path = sys.argv[1]
    out_path = sys.argv[2]
    excludes = []
    i = 3
    while i < len(sys.argv):
        if sys.argv[i] == '--exclude' and i + 1 < len(sys.argv):
            excludes.append(sys.argv[i + 1])
            i += 2
        else:
            i += 1

    supersample_w = 1600
    supersample_h = 400
    final_w = 512
    final_h = 128

    tris = extract_triangles(glb_path, excludes)
    alpha = rasterize_silhouette(tris, supersample_w, supersample_h, pad_px=40)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix='.pgm', delete=False) as tmp:
        pgm_path = tmp.name
        tmp.write(f'P5\n{supersample_w} {supersample_h}\n255\n'.encode('ascii'))
        tmp.write(alpha)

    try:
        # Turn the grayscale silhouette mask into a razor-sharp pure white transparent PNG
        subprocess.run([
            'convert',
            pgm_path,
            '-resize', f'{final_w}x{final_h}!',
            '-background', 'white',
            '-alpha', 'shape',
            '-trim', '+repage',
            '-bordercolor', 'none',
            '-border', '8x6',
            out_path,
        ], check=True)
    finally:
        if os.path.exists(pgm_path):
            os.unlink(pgm_path)

    print(f'Rendered {len(tris)} triangles -> {out_path}')


if __name__ == '__main__':
    main()

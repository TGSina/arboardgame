import json
import math
import struct
from pathlib import Path

SEGMENTS = 24


class Mesh:
    def __init__(self):
        self.positions = []
        self.normals = []
        self.colors = []

    def triangle(self, a, b, c, normals=None, expected=None):
        ux, uy, uz = (b[i] - a[i] for i in range(3))
        vx, vy, vz = (c[i] - a[i] for i in range(3))
        face = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
        if expected and sum(face[i] * expected[i] for i in range(3)) < 0:
            b, c = c, b
            if normals:
                normals = (normals[0], normals[2], normals[1])
        if normals is None:
            length = math.sqrt(sum(value * value for value in face)) or 1
            normal = tuple(value / length for value in face)
            normals = (normal, normal, normal)
        for point, normal in zip((a, b, c), normals):
            self.positions.extend(point)
            self.normals.extend(normal)

    def quad(self, a, b, c, d, normals=None, expected=None):
        if normals:
            self.triangle(a, b, c, (normals[0], normals[1], normals[2]), expected)
            self.triangle(a, c, d, (normals[0], normals[2], normals[3]), expected)
        else:
            self.triangle(a, b, c, expected=expected)
            self.triangle(a, c, d, expected=expected)

    def box(self, center, size):
        x, y, z = center
        sx, sy, sz = (value / 2 for value in size)
        faces = [
            ((x - sx, y - sy, z + sz), (x + sx, y - sy, z + sz), (x + sx, y + sy, z + sz), (x - sx, y + sy, z + sz), (0, 0, 1)),
            ((x + sx, y - sy, z - sz), (x - sx, y - sy, z - sz), (x - sx, y + sy, z - sz), (x + sx, y + sy, z - sz), (0, 0, -1)),
            ((x - sx, y - sy, z - sz), (x - sx, y - sy, z + sz), (x - sx, y + sy, z + sz), (x - sx, y + sy, z - sz), (-1, 0, 0)),
            ((x + sx, y - sy, z + sz), (x + sx, y - sy, z - sz), (x + sx, y + sy, z - sz), (x + sx, y + sy, z + sz), (1, 0, 0)),
            ((x - sx, y + sy, z + sz), (x + sx, y + sy, z + sz), (x + sx, y + sy, z - sz), (x - sx, y + sy, z - sz), (0, 1, 0)),
            ((x - sx, y - sy, z - sz), (x + sx, y - sy, z - sz), (x + sx, y - sy, z + sz), (x - sx, y - sy, z + sz), (0, -1, 0)),
        ]
        for a, b, c, d, normal in faces:
            self.quad(a, b, c, d, expected=normal)

    def sphere(self, center, radii, rings=8, segments=16):
        cx, cy, cz = center
        rx, ry, rz = radii
        grid = []
        normals = []
        for row in range(rings + 1):
            latitude = -math.pi / 2 + math.pi * row / rings
            grid_row, normal_row = [], []
            for col in range(segments + 1):
                longitude = math.tau * col / segments
                nx = math.cos(latitude) * math.cos(longitude)
                ny = math.sin(latitude)
                nz = math.cos(latitude) * math.sin(longitude)
                grid_row.append((cx + rx * nx, cy + ry * ny, cz + rz * nz))
                normal = (nx / rx, ny / ry, nz / rz)
                length = math.sqrt(sum(value * value for value in normal))
                normal_row.append(tuple(value / length for value in normal))
            grid.append(grid_row)
            normals.append(normal_row)
        for row in range(rings):
            for col in range(segments):
                a, b = grid[row][col], grid[row][col + 1]
                c, d = grid[row + 1][col + 1], grid[row + 1][col]
                na, nb = normals[row][col], normals[row][col + 1]
                nc, nd = normals[row + 1][col + 1], normals[row + 1][col]
                self.quad(a, b, c, d, (na, nb, nc, nd), expected=((a[0] + c[0]) / 2 - cx, (a[1] + c[1]) / 2 - cy, (a[2] + c[2]) / 2 - cz))

    def lathe(self, profile):
        grid = []
        for radius, y in profile:
            grid.append([(radius * math.cos(math.tau * col / SEGMENTS), y, radius * math.sin(math.tau * col / SEGMENTS)) for col in range(SEGMENTS + 1)])
        profile_normals = []
        for index, (radius, _) in enumerate(profile):
            candidates = []
            for slope_index in (index - 1, index):
                if 0 <= slope_index < len(profile) - 1:
                    r0, y0 = profile[slope_index]
                    r1, y1 = profile[slope_index + 1]
                    dr, dy = r1 - r0, y1 - y0
                    length = math.hypot(dr, dy) or 1
                    candidates.append((dy / length, -dr / length))
            nr = sum(value[0] for value in candidates) / len(candidates)
            ny = sum(value[1] for value in candidates) / len(candidates)
            length = math.hypot(nr, ny) or 1
            profile_normals.append((nr / length, ny / length))
        for row in range(len(profile) - 1):
            for col in range(SEGMENTS):
                a, b = grid[row][col], grid[row][col + 1]
                c, d = grid[row + 1][col + 1], grid[row + 1][col]
                angle_a = math.tau * col / SEGMENTS
                angle_b = math.tau * (col + 1) / SEGMENTS
                nr0, ny0 = profile_normals[row]
                nr1, ny1 = profile_normals[row + 1]
                normals = (
                    (nr0 * math.cos(angle_a), ny0, nr0 * math.sin(angle_a)),
                    (nr0 * math.cos(angle_b), ny0, nr0 * math.sin(angle_b)),
                    (nr1 * math.cos(angle_b), ny1, nr1 * math.sin(angle_b)),
                    (nr1 * math.cos(angle_a), ny1, nr1 * math.sin(angle_a)),
                )
                radius = (profile[row][0] + profile[row + 1][0]) / 2
                angle = (angle_a + angle_b) / 2
                dr = profile[row + 1][0] - profile[row][0]
                dy = profile[row + 1][1] - profile[row][1]
                expected = (dy * math.cos(angle), -dr, dy * math.sin(angle))
                if radius == 0:
                    continue
                self.quad(a, b, c, d, normals, expected)

    def plane_quad(self, x0, z0, x1, z1, y):
        self.quad((x0, y, z0), (x0, y, z1), (x1, y, z1), (x1, y, z0), expected=(0, 1, 0))

    def colored_plane_quad(self, x0, z0, x1, z1, y, color):
        start = len(self.positions)
        self.plane_quad(x0, z0, x1, z1, y)
        vertex_count = (len(self.positions) - start) // 3
        self.colors.extend(color * vertex_count)


def piece_mesh(kind):
    mesh = Mesh()
    profiles = {
        'pawn': [(0.0, 0), (0.012, 0), (0.015, 0.002), (0.016, 0.004), (0.011, 0.009), (0.007, 0.015), (0.008, 0.019), (0.006, 0.024), (0.0, 0.025)],
        'rook': [(0.0, 0), (0.014, 0), (0.018, 0.002), (0.018, 0.005), (0.011, 0.01), (0.009, 0.028), (0.014, 0.03), (0.015, 0.034), (0.015, 0.038), (0.0, 0.038)],
        'knight': [(0.0, 0), (0.014, 0), (0.017, 0.002), (0.017, 0.005), (0.011, 0.009), (0.0, 0.01)],
        'bishop': [(0.0, 0), (0.014, 0), (0.017, 0.002), (0.017, 0.005), (0.01, 0.01), (0.007, 0.019), (0.009, 0.023), (0.007, 0.03), (0.004, 0.037), (0.0, 0.043)],
        'queen': [(0.0, 0), (0.015, 0), (0.018, 0.002), (0.018, 0.005), (0.011, 0.01), (0.007, 0.024), (0.009, 0.028), (0.006, 0.036), (0.0, 0.043)],
        'king': [(0.0, 0), (0.015, 0), (0.018, 0.002), (0.018, 0.005), (0.011, 0.01), (0.008, 0.025), (0.011, 0.029), (0.006, 0.037), (0.004, 0.045), (0.0, 0.046)],
    }
    mesh.lathe(profiles[kind])
    if kind == 'pawn':
        mesh.sphere((0, 0.029, 0), (0.0075, 0.0075, 0.0075))
    elif kind == 'rook':
        for x in (-0.009, 0.009):
            for z in (-0.009, 0.009):
                mesh.box((x, 0.041, z), (0.008, 0.007, 0.008))
    elif kind == 'knight':
        mesh.sphere((0, 0.023, 0), (0.009, 0.012, 0.009))
        mesh.sphere((0, 0.029, 0.008), (0.0065, 0.005, 0.009))
        mesh.box((-0.004, 0.036, 0), (0.003, 0.01, 0.003))
        mesh.box((0.004, 0.036, 0), (0.003, 0.01, 0.003))
    elif kind == 'bishop':
        mesh.sphere((0, 0.038, 0), (0.004, 0.004, 0.004))
        mesh.sphere((0, 0.046, 0), (0.003, 0.003, 0.003))
    elif kind == 'queen':
        mesh.sphere((0, 0.044, 0), (0.0045, 0.0045, 0.0045))
        for x in (-0.007, 0.007):
            for z in (-0.007, 0.007):
                mesh.sphere((x, 0.044, z), (0.0028, 0.003, 0.0028))
    elif kind == 'king':
        mesh.box((0, 0.052, 0), (0.004, 0.014, 0.004))
        mesh.box((0, 0.053, 0), (0.014, 0.004, 0.004))
    return mesh


def board_meshes():
    frame = Mesh()
    frame.box((0, 0.006, 0), (0.44, 0.012, 0.44))
    surface = Mesh()
    colors = {
        'light': tuple(srgb_to_linear(value / 255) for value in (245, 236, 208)),
        'dark': tuple(srgb_to_linear(value / 255) for value in (63, 125, 58)),
    }
    for row in range(8):
        for col in range(8):
            x0 = (col - 4) * 0.05
            z0 = (row - 4) * 0.05
            color = colors['dark'] if (col + row) % 2 else colors['light']
            surface.colored_plane_quad(x0, z0, x0 + 0.05, z0 + 0.05, 0.0121, color)
    return frame, surface


def srgb_to_linear(value):
    if value <= 0.04045:
        return value / 12.92
    return ((value + 0.055) / 1.055) ** 2.4


def add_primitive(mesh, material, binary, views, accessors):
    while len(binary) % 4:
        binary.append(0)
    position_offset = len(binary)
    binary.extend(struct.pack(f'<{len(mesh.positions)}f', *mesh.positions))
    position_view = len(views)
    views.append({'buffer': 0, 'byteOffset': position_offset, 'byteLength': len(mesh.positions) * 4, 'target': 34962})
    points = list(zip(*(iter(mesh.positions),) * 3))
    position_accessor = len(accessors)
    accessors.append({'bufferView': position_view, 'componentType': 5126, 'count': len(points), 'type': 'VEC3',
                      'min': [min(p[axis] for p in points) for axis in range(3)],
                      'max': [max(p[axis] for p in points) for axis in range(3)]})

    while len(binary) % 4:
        binary.append(0)
    normal_offset = len(binary)
    binary.extend(struct.pack(f'<{len(mesh.normals)}f', *mesh.normals))
    normal_view = len(views)
    views.append({'buffer': 0, 'byteOffset': normal_offset, 'byteLength': len(mesh.normals) * 4, 'target': 34962})
    normal_accessor = len(accessors)
    accessors.append({'bufferView': normal_view, 'componentType': 5126, 'count': len(points), 'type': 'VEC3'})
    attributes = {'POSITION': position_accessor, 'NORMAL': normal_accessor}
    if mesh.colors:
        while len(binary) % 4:
            binary.append(0)
        color_offset = len(binary)
        binary.extend(struct.pack(f'<{len(mesh.colors)}f', *mesh.colors))
        color_view = len(views)
        views.append({'buffer': 0, 'byteOffset': color_offset, 'byteLength': len(mesh.colors) * 4, 'target': 34962})
        attributes['COLOR_0'] = len(accessors)
        accessors.append({'bufferView': color_view, 'componentType': 5126, 'count': len(points), 'type': 'VEC3'})
    return {'attributes': attributes, 'mode': 4, 'material': material}


def main():
    materials = [
        {'name': 'Ivory', 'pbrMetallicRoughness': {'baseColorFactor': [0.94, 0.87, 0.70, 1], 'metallicFactor': 0.02, 'roughnessFactor': 0.38}},
        {'name': 'Dark wood frame', 'pbrMetallicRoughness': {'baseColorFactor': [0.28, 0.16, 0.08, 1], 'metallicFactor': 0, 'roughnessFactor': 0.72}},
        {'name': 'Chess squares', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 0.7}},
    ]
    binary, views, accessors = bytearray(), [], []
    meshes, nodes = [], []
    frame, surface = board_meshes()
    meshes.append({'name': 'board-frame', 'primitives': [add_primitive(frame, 1, binary, views, accessors)]})
    meshes.append({'name': 'board-surface', 'primitives': [add_primitive(surface, 2, binary, views, accessors)]})
    nodes.extend([
        {'name': 'board', 'children': [1, 2]},
        {'name': 'frame', 'mesh': 0},
        {'name': 'surface', 'mesh': 1},
    ])
    roots = [0]
    triangle_counts = {'board': len(frame.positions) // 9 + len(surface.positions) // 9}
    for kind in ('pawn', 'rook', 'knight', 'bishop', 'queen', 'king'):
        mesh = piece_mesh(kind)
        mesh_index = len(meshes)
        node_index = len(nodes)
        meshes.append({'name': kind, 'primitives': [add_primitive(mesh, 0, binary, views, accessors)]})
        nodes.append({'name': kind, 'mesh': mesh_index})
        roots.append(node_index)
        triangle_counts[kind] = len(mesh.positions) // 9

    document = {
        'asset': {'version': '2.0', 'generator': 'AR Board Game original chess set generator'},
        'scene': 0,
        'scenes': [{'nodes': roots}],
        'nodes': nodes,
        'meshes': meshes,
        'materials': materials,
        'buffers': [{'byteLength': len(binary)}],
        'bufferViews': views,
        'accessors': accessors,
    }
    json_chunk = json.dumps(document, separators=(',', ':')).encode('utf-8')
    json_chunk += b' ' * ((4 - len(json_chunk) % 4) % 4)
    binary.extend(b'\0' * ((4 - len(binary) % 4) % 4))
    total_length = 12 + 8 + len(json_chunk) + 8 + len(binary)
    output = struct.pack('<4sII', b'glTF', 2, total_length)
    output += struct.pack('<I4s', len(json_chunk), b'JSON') + json_chunk
    output += struct.pack('<I4s', len(binary), b'BIN\0') + binary

    destination = Path('assets/models/chess-set.glb')
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(output)
    assert output[:4] == b'glTF' and struct.unpack_from('<I', output, 4)[0] == 2
    assert struct.unpack_from('<I', output, 8)[0] == len(output)
    assert len(output) < 5 * 1024 * 1024
    print(f'Generated {destination} ({len(output)} bytes)')
    print('Triangles: ' + ', '.join(f'{name} {count}' for name, count in triangle_counts.items()))


if __name__ == '__main__':
    main()

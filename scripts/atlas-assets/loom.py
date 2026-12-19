"""Blender batch build for WarmRelay's textile miniatures. Run from repository root."""

from pathlib import Path
import sys
from math import sin, cos, pi, exp, copysign
from functools import lru_cache
import bpy
from mathutils import Vector
import numpy as np
from PIL import Image

if not bpy.app.background:
    raise RuntimeError("Use a separate Python process to avoid overwriting an interactive scene.")

ROOT = Path(__file__).resolve().parents[2]
WORK = ROOT / ".local" / "atlas-assets"
WORK.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
TAU = 2 * pi


def weave():
    """Tile a 2/2 twill, complete with twisted yarn, shadows and short fibres."""
    rng = np.random.default_rng(23)
    y, x = np.mgrid[0:256, 0:256] / 16.0
    x += 0.028 * np.sin(TAU * y / 4)
    y += 0.045 * np.sin(TAU * x / 8)
    sx, sy = np.rint(x), np.rint(y)
    t = np.cos((x - y - 0.5) * pi * 0.5)
    a = np.sqrt(np.maximum(0, 1 - (x - sx) ** 2 * 3.9)) * (0.42 + 0.32 * t)
    b = np.sqrt(np.maximum(0, 1 - (y - sy) ** 2 * 3.9)) * (0.42 - 0.32 * t)
    ax, by = np.cos(TAU * (x * 3 + y * 1.5)), np.cos(TAU * (x * 1.5 - y * 3))
    fuzz = rng.normal(0, 1, x.shape)
    h = np.maximum(a, b) + np.where(a > b, ax, by) * 0.046 + fuzz * 0.022
    albedo = np.clip(175 + 94 * h + fuzz * 8 + np.where(a > b, np.sin(sx * TAU / 8) * 10, 0), 0, 255)
    Image.fromarray(np.uint8(albedo)).convert("RGB").save(WORK / "twill.jpg", quality=89)
    n = np.stack(
        [
            np.roll(h, 1, 1) - np.roll(h, -1, 1),
            np.roll(h, -1, 0) - np.roll(h, 1, 0),
            np.full_like(h, 0.32),
        ],
        axis=2,
    )
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    Image.fromarray(np.uint8(127.5 + 127.5 * n)).save(WORK / "twill-normal.png")


weave()
base = bpy.data.images.load(str(WORK / "twill.jpg"))
norm = bpy.data.images.load(str(WORK / "twill-normal.png"))
norm.colorspace_settings.name = "Non-Color"


@lru_cache(None)
def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    b = t.nodes.get("Principled BSDF")
    b.inputs["Roughness"].default_value = 0.91
    if name in ("Porch", "Window"):
        b.inputs["Base Color"].default_value = (1, 0.59, 0.18, 1)
        b.inputs["Emission Color"].default_value = (1, 0.45, 0.105, 1)
        b.inputs["Emission Strength"].default_value = 1.8
    else:
        tx = t.nodes.new("ShaderNodeTexImage")
        tx.image = base
        t.links.new(tx.outputs[0], b.inputs["Base Color"])
        nn = t.nodes.new("ShaderNodeNormalMap")
        tx = t.nodes.new("ShaderNodeTexImage")
        tx.image = norm
        nn.inputs[0].default_value = 0.64
        t.links.new(tx.outputs[0], nn.inputs["Color"])
        t.links.new(nn.outputs[0], b.inputs["Normal"])
    return m


@lru_cache(None)
def col(s):
    return tuple((v / 255) ** 2.2 for v in bytes.fromhex(s))


def tint(s, f):
    return tuple(min(1, max(0, x * f)) for x in (col(s) if type(s) == str else s))


def blender(p):
    return (p[0], -p[2], p[1])


class Cloth:
    def __init__(self, name, mat="Twill", keys=()):
        self.name, self.mat, self.keys = name, mat, keys
        self.points, self.uv, self.colors, self.faces = [], [], [], []
        self.deltas = [[] for _ in keys]

    def grid(self, n, m, fn, shade, tile=(1, 1), flip=False):
        start = len(self.points)
        for j in range(m + 1):
            for i in range(n + 1):
                u, v = i / n, j / m
                p, *shapes = fn(u, v)
                self.points.append(blender(p))
                self.colors.append((*tint(shade(u, v) if callable(shade) else shade, 1), 1))
                self.uv.append((u * tile[0], v * tile[1]))
                for a, b in zip(self.deltas, shapes):
                    a.append(blender(b))
                if i * j:
                    k = start + j * (n + 1) + i
                    q = (k - n - 2, k - n - 1, k, k - 1)
                    self.faces.append(q[::-1] if flip else q)

    def lid(self, n, ring, center, dye, flip=False):
        # Planar caps. One shared center vertex keeps the cover watertight.
        start = len(self.uv)
        for i in range(n + 1):
            p, *shapes = center if i == n else ring(i / n)
            self.points.append(blender(p))
            self.colors.append((*tint(dye, 1), 1))
            self.uv.append((p[0] * 1.21, -p[2] * 1.21))
            for a, b in zip(self.deltas, shapes):
                a.append(blender(b))
            if i < n:
                q = (start + i, start + (i + 1) % n, start + n)
                self.faces.append(q[::-1] if flip else q)

    def save(self, parent):
        mesh = bpy.data.meshes.new(self.name)
        mesh.from_pydata(self.points, [], self.faces)
        mesh.materials.append(material(self.mat))
        mesh.polygons.foreach_set("use_smooth", np.ones(len(self.faces), dtype=bool))
        if self.mat == "Twill":
            uv = mesh.uv_layers.new()
            uv.data.foreach_set(
                "uv", np.float32(self.uv)[[i for face in self.faces for i in face]].ravel()
            )
            colors = mesh.color_attributes.new(name="Wool", type="FLOAT_COLOR", domain="POINT")
            colors.data.foreach_set("color", np.float32(self.colors).ravel())
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent = parent
        if self.keys:
            obj.shape_key_add(name="Basis")
            for key, shape in zip(self.keys, self.deltas):
                obj.shape_key_add(name=key).data.foreach_set("co", np.float32(shape).ravel())
        return obj


def group(name):
    obj = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(obj)
    return obj


def contour(u, a, b, r):
    """Rounded rectangle parametrized by linear distance around its edge."""
    d = (u % 1) * (4 * (a + b - 2 * r) + TAU * r)
    for side in range(4):
        width = 2 * ((a if side % 2 == 0 else b) - r)
        if d <= width:
            p = d - width / 2
            return ((p, b), (a, -p), (-p, -b), (-a, p))[side]
        d -= width
        if d <= pi * r / 2:
            t = side * pi / 2 + d / r
            return (
                (a - r) * (1 if side < 2 else -1) + r * sin(t),
                (b - r) * (1 if side in (0, 3) else -1) + r * cos(t),
            )
        d -= pi * r / 2
    return (-a + r, b)


def pad(c, pos, size, color, b=0.04, r=0.08, n=32, sculpt=None):
    """Rolled felt panel. Six courses turn flat faces into a rolled hem."""
    a, h, d = size[0] / 2, size[1], size[2] / 2
    b = min(b, a * 0.56, d * 0.56, h * 0.43)
    r = min(r, a, d)
    profile = [
        (a - b, d - b, 0, 0.62),
        (a - b * 0.22, d - b * 0.22, b * 0.33, 0.8),
        (a, d, b, 0.92),
        (a, d, h - b, 1),
        (a - b * 0.24, d - b * 0.24, h - b * 0.26, 1.08),
        (a - b, d - b, h, 1.15),
    ]

    def pos_on(u, v):
        w, l, y, _ = profile[round(v * 5)]
        return (*contour(u, w, l, min(r, w, l)), y)

    def shape(u, v):
        x, z, y = pos_on(u, v)
        p = (pos[0] + x, pos[1] + y, pos[2] + z)
        return sculpt(*p) if sculpt else [p]

    def paint(u, v):
        return tint(color, profile[round(v * 5)][3])

    # Side wrap unrolled around the edge. Caps have planar UVs to avoid
    # stretching multiple courses into a single vertex at the center.
    start = len(c.uv)
    c.grid(n, 5, shape, paint)
    for j in range(6):
        for i in range(n + 1):
            v = profile[j][2]
            c.uv[start + j * (n + 1) + i] = (i / n * (a + d) * 5, 1.36 * (v + 0.26 * b * j))
    for j in (0, 1):
        mid = (pos[0], pos[1] + j * h, pos[2])
        center = sculpt(*mid) if sculpt else [mid]
        c.lid(n, lambda u: shape(u, j), center, paint(0, j), flip=j == 0)


def textile(c, x, y, z, scale, dye, trim, angle=0):
    """Paired curled panels, crossing woven band, border stitching."""

    def lay(a, h, t):
        def bend(spread):
            j = h - 0.092
            u = a * (1 + 0.72 * spread) + 0.018 * spread * sin(5 * t)
            v = t * (1 + 0.25 * spread)
            y1 = (
                0.09
                + j * (1 - 0.48 * spread)
                + 0.0025 * sin(u * 7 + v * 2)
                + 0.002 * sin(v * 13 + 0.4 * u)
            )
            y1 += spread * 0.03 * a * a
            # The lid spans a curved edge with planar triangles. As the cover
            # opens, preserve clearance for dyed bands and stitch overlays.
            if h > 0.183:
                y1 += spread * 0.01 * (1 - t * t)
            return (
                x + scale * (u * cos(angle) + v * sin(angle)),
                y + scale * y1,
                z + scale * (v * cos(angle) - u * sin(angle)),
            )

        return [bend(0), bend(1)] if c.keys else [bend(0)]

    for j in range(2):
        pad(
            c,
            (0, 0.086 * j, 0),
            (1.395, 0.097, 0.93),
            tint(dye, 0.86 + j * 0.14),
            0.041,
            0.13,
            52,
            sculpt=lay,
        )
    # Broad contrasting bound selvage on top, overstitched.
    for at, width, co in [(0.48, 0.085, trim), (0.41, 0.023, trim), (-0.51, 0.037, trim)]:
        # Bend each dyed band down the rolled hems at both ends.
        def strap(u, v):
            row = round(v * 18)
            if 3 <= row <= 15:
                y, z = 0.19, 0.42 * (1 - 2 * (row - 3) / 12)
            else:
                y, z = [(0.121, 0.469), (0.159, 0.467), (0.181, 0.454)][min(row, 18 - row)]
                z = copysign(z, 9 - row)
            return lay(at + (u - 0.5) * width, y, z)

        c.grid(2, 18, strap, co, (width, 1.26))
    for i in range(15):
        c.grid(
            2,
            2,
            lambda u, v: lay((i - 7) * 0.081 + 0.026 * u, 0.192, 0.365 - 0.015 * v),
            "f2e3c3",
            (0.05, 0.02),
        )
    # Broken strand at the front edge.
    for i in range(12):
        c.grid(
            2,
            2,
            lambda u, v: lay((i - 5.5) * 0.093 + 0.043 * u, 0.127 + 0.012 * v, 0.468),
            "dcc699",
            (0.075, 0.02),
        )


def pane(c, x, y, z, width, height, dye="ffffff", side=0):
    # Flat inlay. Casing and window mullions remain sculpted.
    def pt(u, v):
        d = width * (u - 0.5)
        return [(x + (0 if side else d), y + height * v, z - side * d)]

    c.grid(1, 1, pt, dye, (width * 1.29, height * 1.29))


def rooftop(c, x, z, w, h, d):
    # Continuous low-detail profile for the ten repeated apartment clusters.
    # Integrate the overhanging felt lip with the wall to save a draw layer.
    rows = [
        (-0.036, 0, "464e56"),
        (h - 0.036, 0, "596c7b"),
        (h, 0.018, "747f87"),
        (h + 0.05, 0.008, "98a2a6"),
        (h + 0.066, -0.024, "87949c"),
    ]
    n = 16

    def profile(u, v):
        y, inset, _ = rows[round(v * 4)]
        a, b = contour(u, w / 2 + inset, d / 2 + inset, 0.049)
        return [(x + a, y, z + b)]

    start = len(c.uv)
    c.grid(n, 4, profile, lambda u, v: rows[round(v * 4)][2])
    for j in range(5):
        for i in range(n + 1):
            c.uv[start + j * (n + 1) + i] = (i / n * (w + d) * 2.43, 1.27 * rows[j][0])
    c.lid(n, lambda u: profile(u, 1), [(x, h + 0.066, z)], "87949c")


def miniature(name):
    parent = group(name)
    c = Cloth(name + "Cloth")
    if name == "Hall":
        light = Cloth("HallLight", "Window")
        # A community gathering pavilion made of nested fabric ribs.
        pad(c, (0, 0, 0), (1.76, 0.128, 1.254), "a29885", 0.045, 0.092, 48)
        for i in range(3):
            pad(c, (0, 0.042 * i, 0.72 - 0.063 * i), (0.73, 0.044, 0.133), "cbb796", 0.011, 0.025, 20)
        # High transom across the entrance, side windows and a lit doorway.
        pad(c, (0, 0.125, -0.089), (1.438, 0.34, 0.9), "575259", 0.019, 0.052, 32)
        for side in (-1, 1):

            def face(u, v):
                a = pi * (u - 0.5)
                return [(0.724 * sin(a), 0.444 + 0.451 * cos(a) * v, side * 0.448 - 0.089)]

            c.grid(24, 6, face, lambda u, v: tint("827366", 0.84 - 0.33 * v), (2, 0.5), flip=side < 0)
        for x in (-0.724, 0.724):
            for i in range(4):
                pane(light, x, 0.214, -0.405 + i * 0.204, 0.083, 0.18, side=copysign(1, x))
        for i in range(-3, 4):
            pane(light, i * 0.086, 0.136, 0.396, 0.074, 0.414 + 0.156 * cos(i * 0.395))
        for y in (0.37, 0.51):
            pad(c, (0, y, 0.405), (0.607, 0.02, 0.027), "654733", 0.008, 0.01, 12)
        for side in (-1, 1):
            for a in [0.414, 0.534]:
                pane(light, a * side, 0.207, 0.378, 0.062, 0.155)

        # Barrel vault woven across five soft raised folds. Copper bands
        # run along two courses and a scalloped lip casts shade over the entry.
        def vault(u, v):
            a = pi * (u - 0.5)
            phase = 0.013 * sin(TAU * 5 * v) + 0.009 * sin(6 * a + 2 * v)
            return [((0.812 + phase) * sin(a), 0.443 + (0.54 + phase) * cos(a), 0.528 - 1.151 * v)]

        def vault_paint(u, v):
            band = round(v * 40)
            dye = "bf6c49" if band in (4, 6, 32) else ("99897a" if band in (0, 1, 39, 40) else "bcb8ab")
            return tint(dye, 0.95 + 0.14 * sin(TAU * 5 * v))

        c.grid(28, 40, vault, vault_paint, (3.65, 1.73))
        for side in (-1, 1):
            pad(c, (side * 0.768, 0.091, -0.05), (0.09, 0.357, 1.14), "b3a08c", 0.022, 0.031, 26)
        for offset, dye in [(0.0, "8a7560"), (0.056, "d1bb97"), (0.12, "9e7855")]:

            def rib(u, v):
                a = pi * (u - 0.5)
                w = 0.814 - offset - v * 0.064
                depth = 0.521 + 0.032 * sin(v * pi) - offset * 0.636
                return [(w * sin(a), 0.444 + (w * 0.67) * cos(a), depth)]

            c.grid(30, 4, rib, dye, (3.5, 0.13))
            for side in (-1, 1):
                pad(
                    c,
                    (side * (0.782 - offset), 0.109, 0.424 - offset * 0.59),
                    (0.069, 0.341, 0.225),
                    dye,
                    0.018,
                    0.019,
                    14,
                )
        c.grid(
            30,
            4,
            lambda u, v: [(0.814 * sin(pi * (u - 0.5)), 0.444 + 0.543 * cos(pi * (u - 0.5)) * v, -0.62)],
            "91887a",
            (1.6, 0.56),
            flip=True,
        )
        c.grid(
            28,
            4,
            lambda u, v: [
                (0.633 * sin(pi * (u - 0.5)), 0.444 + 0.42 * cos(pi * (u - 0.5)), 0.433 - 0.086 * v)
            ],
            "78695d",
            (2.33, 0.15),
        )
        for side in (-1, 1):
            pad(c, (side * 0.597, 0.24, 0.615), (0.014, 0.559, 0.014), "91785f", 0.005, 0.005, 10)
            pad(c, (side * 0.597, 0.35, 0.633), (0.139, 0.349, 0.023), "b44e31", 0.009, 0.01, 12)
            pad(c, (side * 0.597, 0.69, 0.626), (0.211, 0.024, 0.039), "d5b17f", 0.009, 0.01, 12)
            pad(c, (side * 0.597, 0.49, 0.647), (0.066, 0.029, 0.015), "dfcd9e", 0.004, 0.006, 12)
        light.save(parent)
    elif name == "Depot":
        light = Cloth("Lantern", "Porch")
        pad(c, (0, 0.005, -0.2), (1.67, 0.106, 0.994), "767976")
        for x in (-0.74, 0.74):
            for z in (-0.55, 0.14):
                pad(c, (x, 0.093, z), (0.066, 0.78, 0.066), "deb88e", 0.019, 0.032, 12)
        pad(c, (0, 0.117, -0.52), (1.48, 0.575, 0.095), "768890")
        for i in (-1, 0, 1):
            pane(light, i * 0.37, 0.23, -0.435, 0.29, 0.345)

        def canopy(u, v):
            x = (u - 0.5) * 1.77
            y = 0.84 + 0.254 * exp(-((x * 2.7) ** 2)) + 0.026 * abs(2 * v - 1) + 0.022 * sin(9 * x + v)
            return [(x, y, 0.236 - v * 1.02)]

        c.grid(
            36,
            8,
            canopy,
            lambda u, v: "bc623e" if round(u * 36) in (3, 4, 31, 33) else "e4d4b1",
            (2.34, 1.44),
        )
        for side in (0, 1):

            def hem(u, v):
                x, y, z = canopy(u, side)[0]
                return [(x, y - v * (0.073 + 0.017 * cos(TAU * 12 * u)), z + 0.01 * sin(v * pi))]

            c.grid(42, 3, hem, "ae9270", (2.3, 0.11), flip=side == 0)
        for x in (-0.725, 0.725):
            pad(c, (x, 0.26, 0.178), (0.103, 0.135, 0.103), "be6f40", 0.016, 0.015, 12)
            pad(light, (x, 0.289, 0.19), (0.119, 0.079, 0.104), "ffffff", 0.016, 0.015, 12)
        textile(c, 0, 0, 0.31, 0.75, "8d95a4", "dcc5ae", -0.046)
        textile(c, 0, 0.134, 0.31, 0.75, "c05b3f", "f8e0b0", 0.05)
        pad(c, (0, 0.267, 0.31), (1.02, 0.098, 0.645), "efdfa3", 0.049, 0.067, 36)
        light.save(parent)
    elif name == "Grove":
        # Three different scales in a cluster. Rows of creases in the felt
        # follow the taper so these read as pleated textile from above.
        for x, z, w, h, dye in [
            (-0.179, 0.086, 0.149, 0.48, "597379"),
            (0.013, -0.078, 0.191, 0.666, "415e66"),
            (0.218, 0.074, 0.124, 0.365, "617b7c"),
        ]:
            pad(c, (x, -0.021, z), (0.056, 0.189, 0.055), "785849", 0.016, 0.027, 8)

            def frond(u, v):
                t = u * TAU
                r = w * (0.057 + 0.93 * sin(v * pi) ** 0.61) * (1.28 - 0.68 * v)
                r *= 1 + 0.11 * sin(t * 7 + 2 * v) + 0.043 * sin(t * 4 - v)
                return [(x + cos(t) * r + 0.044 * v, h * (0.164 + 0.834 * v), z - sin(t) * r)]

            c.grid(
                14,
                10,
                frond,
                lambda u, v: tint(dye, 0.53 + 0.825 * v + 0.13 * cos(u * TAU * 7)),
                (1.6, 0.83),
            )
            c.lid(14, lambda u: frond(u, 1), [(x + 0.044, h, z)], dye)
    elif name == "District":
        for i, (x, z, w, h, d) in enumerate(
            [
                (-0.53, 0.09, 0.58, 0.42, 0.68),
                (0.03, -0.172, 0.655, 0.79, 0.595),
                (0.544, -0.09, 0.366, 0.527, 0.56),
                (0.23, 0.257, 0.63, 0.27, 0.355),
            ]
        ):
            rooftop(c, x, z, w, h, d)
            if i in (0, 1):
                pad(
                    c,
                    (x - w * 0.12, h + 0.057, z - d * 0.13),
                    (w * 0.482, 0.082, d * 0.48),
                    "647480",
                    0.019,
                    0.036,
                    16,
                )
                pad(
                    c,
                    (x - w * 0.12, h + 0.125, z - d * 0.14),
                    (w * 0.354, 0.03, d * 0.352),
                    "9aa4a9",
                    0.01,
                    0.021,
                    16,
                )
            for j in range(int(h / 0.202)):
                pane(c, x, 0.119 + j * 0.195, z + d / 2 + 0.005, w * 0.71, 0.073, "394754")
                if (j * 2 + i) % 3 == 0:
                    c.grid(
                        1,
                        1,
                        lambda u, v: [
                            (x + w * (0.2 * u - 0.24), 0.123 + j * 0.195 + v * 0.062, z + d / 2 + 0.013)
                        ],
                        "e7a05a",
                        (0.1, 0.1),
                    )
    elif name == "Stack":
        textile(c, 0, 0, 0, 1, "687f8a", "c1d0c7", -0.064)
        textile(c, 0.025, 0.179, 0, 1, "db9a5a", "a04132", 0.055)
        textile(c, 0, 0.357, -0.008, 1, "e3ccb2", "cc5d3f", -0.022)
    elif name == "Bundle":
        c.keys = ("Open",)
        c.deltas = [[]]
        textile(c, 0, 0, 0, 1, "e2c193", "b44725")
    c.save(parent)


def cloth_xyz(x, z, drop=0):
    """Three shapes in scene units. Pleat relief, lapped fold, intermediate crest."""
    sign = copysign(1, x)
    a = abs(x)
    rolled = max(0, a - 2.79)
    rough = 0.012 * sin(x * 2.6 + z * 3) + 0.006 * sin(x * 8 - z * 1.44) + 0.006 * sin(z * 12)
    # Rounded corners and softly imperfect edges.
    xx = x - sign * max(0, a - 5.42) * max(0, abs(z) - 3.34) * 0.58
    zz = z - copysign(1, z) * max(0, a - 5.42) * max(0, abs(z) - 3.34) * 0.45
    xx += 0.033 * cos(z * 2.2 + x * 0.46)
    zz += 0.039 * sin(x * 2.4 - z * 0.61)
    roll = exp(-(((zz - 3.88) / 0.39) ** 2)) + 1.5 * exp(-(((abs(xx) - 5.95) / 0.52) ** 2))
    hill = exp(-(((zz + 3.89) / 0.57) ** 2))
    dy = (0.24 + 0.21 * cos(x * 2.25 + z * 1.6) + 0.023 * cos(z * 12 - x * 5)) * roll
    dy += hill * (0.88 + 0.29 * sin(x * 2.1 + z * 1.15) + 0.36 * sin(x * 1.73 + z * 2))
    dy += 0.073 * sin(2.1 * x + 0.91 * z) * sin(z * 2.51 + sin(0.51 * x)) + 0.019 * sin(
        4 * x + 4 * z + sin(2 * x + z)
    )
    y = dy + rough - drop
    # An S bend changes the normal smoothly over four courses at each hinge.
    lift = 0.301 * (0.5 + 0.5 * np.tanh((a - 3.03) / 0.098))
    fx = xx - 2 * sign * max(0, a - 3.03)
    fy = lift + rough * 0.75 + 0.014 * cos(zz * 3.6) + drop * (2 * lift / 0.301 - 1)
    crest = max(0, a - 2.74) * 0.78 + 0.25 * sin(0.98 * z + 0.74 * x) * min(1, rolled)
    return [(xx, y, zz), (fx, fy, zz), (xx, y + crest, zz)]


def cloth_map(c, parent):
    def shade(u, v):
        x, z = 12 * (u - 0.5), 8 * (0.5 - v)
        edge = round(10 * min(6 - abs(x), 4 - abs(z)))
        dx = 1 + 0.08 * sin(4 * x + z * 2) + 0.11 * sin(3 * z + 2.17 * x)
        if edge in (0, 1):
            return "826e5e"
        if edge in (2, 5):
            return "c6ab87"
        if edge == 3:
            return "b55938"
        if edge == 4:
            return "87503a"
        if edge in (7,):
            return "777168"
        c = 1.15 + 0.2 * cos(x * 1.19 + z * 0.9) + 0.26 * sin(x * 0.7 - z * 1.21)
        d = 0.06 * cos(x * 5 - z) + 0.13 * cos(z * 2 + x)
        return tint("5c6873", dx * (c + d + 0.08 * ((int(u * 24) + int(v * 16)) % 2)))

    c.grid(120, 80, lambda u, v: cloth_xyz((u - 0.5) * 12, (0.5 - v) * 8), shade, (15, 10))
    for x, z, dx, dz, n in [
        (-6, 4, 12, 0, 120),
        (6, 4, 0, -8, 80),
        (6, -4, -12, 0, 120),
        (-6, -4, 0, 8, 80),
    ]:

        def edge(u, v):
            thick = 0.15 * (1 - v)
            push = 0.051 * sin(v * pi)
            return cloth_xyz(x + dx * u - push * dz / 8, z + dz * u + push * dx / 12, thick)

        c.grid(
            n, 4, edge, lambda u, v: tint("bb9a74", 0.38 + 0.25 * sin(v * 8) + 0.43 * v), (n / 9, 0.2)
        )
        # Interrupted blanket stitch crossing the bound selvage.
        for i in range(n // 2):

            def stitch(u, v):
                offset = 0.03 * sin(u * pi) + 0.015
                t = TAU * v
                along = (2 * i + 0.55 + 0.33 * sin(t)) / n
                cross = 0.34 * u - 0.027
                return cloth_xyz(
                    x + dx * along + cross * dz / 8,
                    z + dz * along - cross * dx / 12,
                    -offset - 0.021 * cos(t),
                )

            c.grid(3, 4, stitch, "dfbf92")
    c.save(parent)


cloth_map(Cloth("Loom", "Twill", ("Fold", "Crest")), group("Terrain"))
for name in ("Hall", "Depot", "Bundle", "District", "Grove"):
    miniature(name)
bpy.ops.export_scene.gltf(
    filepath=str(WORK / "loom.glb"),
    export_format="GLB",
    export_animations=False,
    export_morph=True,
    export_morph_normal=True,
    export_vertex_color="ACTIVE",
    export_yup=True,
    export_image_format="AUTO",
)


def atelier():
    """Editable lighting study. The application owns its camera and lighting."""
    # Only the authoring scene uses the extra stack. The two fixed blankets
    # and one free top layer already make a stack on the runtime canopy.
    miniature("Stack")
    for name, x, z, yaw in [
        ("Hall", 1.18, -0.81, -0.29),
        ("Depot", -1.23, -0.71, 0.25),
        ("Stack", -0.89, 1, -0.22),
        ("Bundle", 1.13, 0.97, 0.17),
        ("District", -1.53, -2.1, 0.39),
        ("Grove", 0.05, -1.69, -0.084),
    ]:
        obj = bpy.data.objects[name]
        floor = cloth_xyz(x, z)[0][1]
        obj.location = blender((x, floor if name == "Grove" else 0.021, z))
        obj.rotation_euler.z = yaw
    # glTF multiplies the vertex colour and base map. Mirror this in Blender
    # after export so neither the map nor the dye is applied twice.
    tree = material("Twill").node_tree
    b = tree.nodes.get("Principled BSDF")
    vertex = tree.nodes.new("ShaderNodeVertexColor")
    vertex.layer_name = "Wool"
    mix = tree.nodes.new("ShaderNodeMixRGB")
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1
    tree.links.new(b.inputs["Base Color"].links[0].from_socket, mix.inputs[1])
    tree.links.new(vertex.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], b.inputs["Base Color"])
    base.pack()
    norm.pack()

    def point(obj, position, target=(0, 0.24, 0)):
        obj.location = blender(position)
        obj.rotation_euler = (Vector(blender(target)) - obj.location).to_track_quat("-Z", "Y").to_euler()

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 8
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1024
    scene.render.resolution_y = 684
    scene.render.resolution_percentage = 100
    scene.world = bpy.data.worlds.new("Blue hour")
    scene.world.color = (0.125, 0.167, 0.218)
    camera = bpy.data.cameras.new("Weaving table")
    camera.lens = 52
    scene.camera = bpy.data.objects.new("Weaving table", camera)
    scene.collection.objects.link(scene.camera)
    point(scene.camera, (0.35, 3.79, 6.22))

    for name, p, color, energy, size in [
        ("Lantern key", (-3, 4, 1.5), (1, 0.74, 0.44), 274, 2.08),
        ("Blue rim", (1.5, 2.5, -3), (0.56, 0.74, 1), 213, 1.21),
        ("Fill", (2, 1.8, 2), (0.85, 0.93, 1), 85, 3),
    ]:
        light = bpy.data.lights.new(name, "AREA")
        light.energy = energy
        light.color = color
        light.size = size
        obj = bpy.data.objects.new(name, light)
        scene.collection.objects.link(obj)
        point(obj, p)
    scene.render.filepath = str(WORK / "study.png")
    bpy.ops.wm.save_as_mainfile(filepath=str(WORK / "loom.blend"), check_existing=False)
    if "--study" in sys.argv:
        bpy.ops.render.render(write_still=True)


atelier()

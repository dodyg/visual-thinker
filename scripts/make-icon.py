"""Generates src/VisualThinker.Desktop/Icons/app.ico (PNG-compressed, 16/32/48/256 px). No dependencies.
The mark: a blue rounded square with two white nodes joined by a connector. Run: python scripts/make-icon.py"""
import struct, zlib, os

def render(n):
    px = bytearray()
    r = n * 0.2
    def inside_round(x, y):
        cx = min(max(x, r), n - 1 - r); cy = min(max(y, r), n - 1 - r)
        return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
    a = (n * 0.30, n * 0.34, n * 0.13); b = (n * 0.70, n * 0.66, n * 0.13)
    for y in range(n):
        px.append(0)
        for x in range(n):
            if not inside_round(x + .5, y + .5):
                px += bytes((0, 0, 0, 0)); continue
            col = (37, 99, 235, 255)
            for (cx, cy, rad) in (a, b):
                if (x + .5 - cx) ** 2 + (y + .5 - cy) ** 2 <= rad * rad:
                    col = (255, 255, 255, 255)
            # connector: thick segment between the nodes
            dx, dy = b[0] - a[0], b[1] - a[1]
            t = max(0, min(1, ((x + .5 - a[0]) * dx + (y + .5 - a[1]) * dy) / (dx * dx + dy * dy)))
            if (x + .5 - a[0] - t * dx) ** 2 + (y + .5 - a[1] - t * dy) ** 2 <= (n * 0.035) ** 2 + 0.3:
                col = (255, 255, 255, 255)
            px += bytes(col)
    def chunk(t, d):
        c = struct.pack(">I", len(d)) + t + d
        return c + struct.pack(">I", zlib.crc32(t + d))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", n, n, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(bytes(px), 9)) + chunk(b"IEND", b""))

sizes = [16, 32, 48, 256]
imgs = [render(s) for s in sizes]
out = struct.pack("<HHH", 0, 1, len(sizes))
off = 6 + 16 * len(sizes)
for s, d in zip(sizes, imgs):
    out += struct.pack("<BBBBHHII", s % 256, s % 256, 0, 0, 1, 32, len(d), off)
    off += len(d)
out += b"".join(imgs)
path = os.path.join(os.path.dirname(__file__), "..", "src", "VisualThinker.Desktop", "Icons", "app.ico")
open(path, "wb").write(out)
print("wrote", os.path.normpath(path), len(out), "bytes")

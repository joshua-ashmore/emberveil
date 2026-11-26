# Draws the app icon (a pixel ember over the dark valley) as PNGs, with no libraries: python3 src/tools/icons.py
import struct, zlib, os

ART = [
    "................",
    "................",
    ".......o........",
    "......oo........",
    "......oyo.......",
    ".....oyyo..o....",
    ".....oyyoo.oo...",
    "....oyywyoooo...",
    "....oyywwyyyo...",
    "...ooyywwwyyoo..",
    "...oyyywwwyyyo..",
    "...oyyyywyyyyo..",
    "....ooyyyyyoo...",
    ".....ooooooo....",
    "...ssssssssss...",
    "................",
]
COL = {".": (20, 16, 38), "o": (226, 103, 60), "y": (247, 194, 92), "w": (255, 241, 184), "s": (85, 86, 106)}

def png(size, path):
    k = size // 16
    rows = []
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            row += bytes(COL[ART[min(15, y // k)][min(15, x // k)]])
        rows.append(bytes(row))
    raw = b"".join(rows)
    def chunk(t, d):
        return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    data = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    open(path, "wb").write(data)

here = os.path.join(os.path.dirname(__file__), "..", "..", "web")
for s in (192, 512, 180):
    png(s, os.path.join(here, f"icon-{s}.png"))
print("icons written")

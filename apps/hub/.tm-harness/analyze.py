"""Text-only screenshot inspector (no image display available in this session)."""
import sys
from PIL import Image

CHARS = " .:-=+*#%@"

def ascii_view(img, crop=None, width=150, invert=False):
    if crop:
        img = img.crop(crop)
    w, h = img.size
    ratio = 0.5
    height = max(1, int(width * (h / w) * ratio))
    small = img.convert("L").resize((width, height), Image.LANCZOS)
    px = small.load()
    out = []
    for y in range(height):
        row = []
        for x in range(width):
            v = px[x, y] / 255.0
            if invert:
                v = 1 - v
            row.append(CHARS[min(len(CHARS) - 1, int(v * len(CHARS)))])
        out.append("".join(row))
    return "\n".join(out)

def region_stats(img, rect, label):
    r = img.crop(rect).convert("RGB")
    px = list(r.getdata())
    n = len(px)
    avg = tuple(round(sum(c[i] for c in px) / n, 1) for i in range(3))
    lum = [0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] for c in px]
    dark = sum(1 for v in lum if v < 12) / n * 100
    bright = sum(1 for v in lum if v > 160) / n * 100
    print(f"{label:24s} rect={rect} avgRGB={avg} lum min/avg/max={min(lum):.0f}/{sum(lum)/n:.0f}/{max(lum):.0f} dark%={dark:.1f} bright%={bright:.1f}")

def top_colors(img, rect, label, k=6):
    r = img.crop(rect).convert("RGB")
    q = r.quantize(colors=k, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()
    counts = sorted(q.getcolors(), reverse=True)
    total = sum(c for c, _ in counts)
    parts = []
    for c, idx in counts:
        rgb = pal[idx * 3: idx * 3 + 3]
        parts.append(f"#{rgb[0]:02x}{rgb[1]:02x}{rgb[2]:02x}:{c / total * 100:.0f}%")
    print(f"{label:24s} top colors: " + " ".join(parts))

if __name__ == "__main__":
    path = sys.argv[1]
    mode = sys.argv[2] if len(sys.argv) > 2 else "all"
    img = Image.open(path).convert("RGB")
    W, H = img.size
    print("image", path, W, H)
    if mode in ("all", "stats"):
        region_stats(img, (0, 0, W, 100), "header")
        region_stats(img, (20, 115, 916, 758), "terminal card")
        region_stats(img, (37, 130, 899, 743), "term content")
        region_stats(img, (930, 115, 1260, 758), "memory panel")
        region_stats(img, (0, 770, W, 800), "status bar")
        top_colors(img, (0, 0, W, 100), "header")
        top_colors(img, (20, 115, 916, 758), "terminal card", 8)
        top_colors(img, (930, 115, 1260, 758), "memory panel", 8)
    if mode in ("all", "ascii"):
        print("\n--- full view (150 cols) ---")
        print(ascii_view(img, width=int(sys.argv[3]) if len(sys.argv) > 3 else 150))
    if mode == "crop":
        # python analyze.py file x0 y0 x1 y1 width
        x0, y0, x1, y1, w = [int(v) for v in sys.argv[3:8]]
        print(ascii_view(img, crop=(x0, y0, x1, y1), width=w))
    if mode == "color":
        x0, y0, x1, y1 = [int(v) for v in sys.argv[3:7]]
        top_colors(img, (x0, y0, x1, y1), "region", 10)

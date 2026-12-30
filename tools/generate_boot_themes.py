#!/usr/bin/env python3
"""Renders boot-time artwork: GRUB backgrounds (installed + live) and Plymouth sprites.

Everything is drawn from code with Pillow so the repo carries only PNG results.
"""
from __future__ import annotations

import math
import pathlib

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
THEMES = ROOT / "packaging" / "rootfs" / "usr" / "share" / "grub" / "themes"
LIVE_BOOT = ROOT / "iso" / "config" / "bootloaders" / "grub-pc" / "live-theme"
PLYMOUTH = ROOT / "packaging" / "rootfs" / "usr" / "share" / "plymouth" / "themes" / "winly"
W, H = 1920, 1080


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = [
        "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    for path in candidates:
        if pathlib.Path(path).exists():
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def vgradient(size: tuple[int, int], top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    w, h = size
    img = Image.new("RGB", size)
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        color = tuple(int(top[i] * (1 - t) + bottom[i] * t) for i in range(3))
        for x in range(w):
            px[x, y] = color
    return img


def add_radial_glow(img: Image.Image, center: tuple[int, int], radius: int, color: tuple[int, int, int], strength: float) -> None:
    layer = Image.new("RGB", img.size, (0, 0, 0))
    draw = ImageDraw.Draw(layer)
    steps = 26
    for i in range(steps, 0, -1):
        r = int(radius * i / steps)
        alpha = strength * (1 - i / steps) ** 2
        draw.ellipse(
            (center[0] - r, center[1] - r * 0.72, center[0] + r, center[1] + r * 0.72),
            fill=tuple(int(c * alpha) for c in color),
        )
    layer = layer.filter(ImageFilter.GaussianBlur(radius // 4))
    blended = Image.blend(img, Image.new("RGB", img.size, (0, 0, 0)), 0.0)
    base = blended.load()
    glow = layer.load()
    for y in range(img.size[1]):
        for x in range(img.size[0]):
            b = base[x, y]
            g = glow[x, y]
            base[x, y] = (min(255, b[0] + g[0]), min(255, b[1] + g[1]), min(255, b[2] + g[2]))


def draw_mark(img: Image.Image, cx: int, cy: int, size: int) -> None:
    """Draws the Winly W mark (gradient rounded tile + white polyline) centred at cx, cy."""
    tile = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    grad = Image.new("RGBA", (size, size))
    gpx = grad.load()
    c0, c1, c2 = (61, 220, 255), (29, 124, 255), (51, 70, 223)
    for y in range(size):
        for x in range(size):
            t = (x + y) / max(1, 2 * (size - 1))
            if t < 0.5:
                k = t / 0.5
                c = tuple(int(c0[i] * (1 - k) + c1[i] * k) for i in range(3))
            else:
                k = (t - 0.5) / 0.5
                c = tuple(int(c1[i] * (1 - k) + c2[i] * k) for i in range(3))
            gpx[x, y] = c + (255,)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=int(size * 0.24), fill=255)
    tile.paste(grad, (0, 0), mask)
    d = ImageDraw.Draw(tile)
    w = max(2, int(size * 0.095))
    pts = [(int(size * f), int(size * g)) for f, g in ((0.17, 0.31), (0.33, 0.71), (0.50, 0.42), (0.67, 0.71), (0.83, 0.31))]
    for a, b in zip(pts, pts[1:]):
        d.line([a, b], fill="white", width=w)
        r = w // 2
        d.ellipse((a[0] - r, a[1] - r, a[0] + r, a[1] + r), fill="white")
    r = w // 2
    d.ellipse((pts[-1][0] - r, pts[-1][1] - r, pts[-1][0] + r, pts[-1][1] + r), fill="white")
    d.ellipse((int(size * 0.76), int(size * 0.14), int(size * 0.86), int(size * 0.24)), fill="white")
    img.paste(tile, (cx - size // 2, cy - size // 2), tile)


def text_center(draw: ImageDraw.ImageDraw, cx: int, y: int, text: str, fnt: ImageFont.FreeTypeFont, fill: tuple[int, int, int]) -> None:
    box = draw.textbbox((0, 0), text, font=fnt)
    draw.text((cx - (box[2] - box[0]) // 2, y), text, font=fnt, fill=fill)


def draw_waves(img: Image.Image, colors: list[tuple[int, int, int]], y_base: int, alpha: float) -> None:
    w, h = img.size
    layer = Image.new("RGB", img.size, (0, 0, 0))
    d = ImageDraw.Draw(layer)
    for index, color in enumerate(colors):
        pts = []
        amp = 70 + index * 26
        phase = index * 0.9
        for x in range(0, w + 20, 20):
            t = x / w
            y = y_base + index * 46 + amp * math.sin(t * (4.2 + index * 0.6) + phase) * (0.35 + 0.65 * t)
            pts.append((x, y))
        d.line(pts, fill=tuple(int(c * alpha) for c in color), width=3 + index)
    layer = layer.filter(ImageFilter.GaussianBlur(2))
    base = img.load()
    glow = layer.load()
    for y in range(h):
        for x in range(w):
            b = base[x, y]
            g = glow[x, y]
            base[x, y] = (min(255, b[0] + g[0]), min(255, b[1] + g[1]), min(255, b[2] + g[2]))


def installed_background() -> Image.Image:
    img = vgradient((W, H), (7, 12, 24), (14, 28, 52))
    add_radial_glow(img, (1440, 180), 760, (40, 118, 220), 0.55)
    add_radial_glow(img, (360, 940), 680, (26, 150, 156), 0.38)
    draw_waves(img, [(52, 150, 255), (64, 214, 255), (110, 132, 255), (46, 190, 170)], 820, 0.55)
    # Subtle grid of dots in the corners, never behind the menu.
    d = ImageDraw.Draw(img)
    for gx in range(60, 340, 40):
        for gy in range(60, 380, 40):
            d.ellipse((gx, gy, gx + 3, gy + 3), fill=(90, 130, 190))
    draw_mark(img, W // 2, 210, 112)
    text_center(d, W // 2, 288, "Winly 1.0", font(64, True), (244, 248, 255))
    text_center(d, W // 2, 372, "Debian 13.8 · рабочий стол", font(26), (150, 175, 210))
    return img


def live_background() -> Image.Image:
    img = vgradient((W, H), (5, 14, 26), (9, 34, 48))
    add_radial_glow(img, (960, 900), 900, (24, 190, 176), 0.5)
    add_radial_glow(img, (300, 140), 620, (36, 104, 214), 0.42)
    draw_waves(img, [(52, 214, 196), (64, 160, 255), (86, 220, 190), (44, 120, 210)], 880, 0.5)
    draw_mark(img, W // 2, 236, 128)
    d = ImageDraw.Draw(img)
    text_center(d, W // 2, 322, "Установка Winly", font(64, True), (245, 250, 255))
    text_center(d, W // 2, 408, "Winly 1.0 · Debian 13.8 trixie · установка на диск", font(26), (150, 185, 205))
    return img


def plymouth_sprites() -> None:
    PLYMOUTH.mkdir(parents=True, exist_ok=True)
    logo = Image.new("RGBA", (240, 240), (0, 0, 0, 0))
    draw_mark(logo, 120, 120, 208)
    logo.save(PLYMOUTH / "logo.png")

    word = Image.new("RGBA", (720, 120), (0, 0, 0, 0))
    wd = ImageDraw.Draw(word)
    fnt = font(64, True)
    box = wd.textbbox((0, 0), "Winly", font=fnt)
    wd.text((360 - (box[2] - box[0]) // 2, 20), "Winly", font=fnt, fill=(240, 246, 255, 255))
    word.save(PLYMOUTH / "wordmark.png")

    bar_bg = Image.new("RGBA", (420, 10), (0, 0, 0, 0))
    ImageDraw.Draw(bar_bg).rounded_rectangle((0, 0, 419, 9), radius=5, fill=(36, 58, 88, 220))
    bar_bg.save(PLYMOUTH / "bar-bg.png")

    bar_fg = Image.new("RGBA", (420, 10), (0, 0, 0, 0))
    fg = ImageDraw.Draw(bar_fg)
    for x in range(420):
        t = x / 419
        color = (int(53 + (76 - 53) * t), int(214 + (140 - 214) * t), int(196 + (255 - 196) * t), 255)
        fg.line([(x, 0), (x, 9)], fill=color)
    mask = Image.new("L", (420, 10), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, 419, 9), radius=5, fill=255)
    bar_fg.putalpha(mask)
    bar_fg.save(PLYMOUTH / "bar-fg.png")


def main() -> None:
    THEMES.mkdir(parents=True, exist_ok=True)
    (THEMES / "winly").mkdir(parents=True, exist_ok=True)
    (THEMES / "winly-live").mkdir(parents=True, exist_ok=True)
    LIVE_BOOT.mkdir(parents=True, exist_ok=True)
    installed = installed_background()
    installed.save(THEMES / "winly" / "background.png", optimize=True)
    live = live_background()
    live.save(LIVE_BOOT / "background.png", optimize=True)
    live.save(THEMES / "winly-live" / "background.png", optimize=True)
    plymouth_sprites()
    print("Generated GRUB backgrounds and Plymouth sprites")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Generate Winly's original, clean-room visual and audio assets.

All artwork here is created from code and is licensed CC-BY-SA-4.0.
It intentionally does not copy any Microsoft logo, icon file, wallpaper or sound.
"""
from __future__ import annotations

import math
import pathlib
import random

from PIL import Image, ImageDraw, ImageFilter

try:
    from soundgen import generate_sounds
except ImportError:  # When imported as tools.generate_assets
    from tools.soundgen import generate_sounds

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "assets" / "public"
BRAND = ROOT / "assets" / "brand"
SOUNDS = PUBLIC / "sounds"

for directory in (
    PUBLIC / "wallpapers",
    PUBLIC / "logo",
    PUBLIC / "icons",
    BRAND,
    SOUNDS,
):
    directory.mkdir(parents=True, exist_ok=True)


def write(path: pathlib.Path, text: str) -> None:
    path.write_text(text.strip() + "\n", encoding="utf-8")


# ---------------------------------------------------------------------------
# Wallpapers
# ---------------------------------------------------------------------------


def win11_wallpaper(dark: bool) -> str:
    if dark:
        stops = ("#050b1a", "#0a1834", "#102958")
        accent = ("#1e5dff", "#42c8ff", "#8c7bff", "#0f3cc9")
        glow = "#2e7dff"
        highlight = "#bfe6ff"
    else:
        stops = ("#f7fbff", "#e7f2ff", "#d4e6ff")
        accent = ("#1c65e8", "#2c9bf0", "#5d7df2", "#0d4bc4")
        glow = "#4a9cff"
        highlight = "#ffffff"
    petals: list[str] = []
    gradients = "\n".join(
        f'<linearGradient id="p{i}" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="{accent[i % len(accent)]}"/>'
        f'<stop offset="0.55" stop-color="{accent[(i + 1) % len(accent)]}"/>'
        f'<stop offset="1" stop-color="{accent[(i + 2) % len(accent)]}"/>'
        "</linearGradient>"
        for i in range(8)
    )
    for layer, (scale, opacity, offset) in enumerate(
        ((1.0, 0.92, -18), (0.72, 0.88, 26), (0.46, 0.9, -10))
    ):
        for i in range(8):
            angle = i * 45 + offset + layer * 9
            c = [
                accent[(i + layer) % len(accent)],
                accent[(i + layer + 1) % len(accent)],
                highlight,
            ]
            grad = (
                f'<linearGradient id="l{layer}{i}" x1="0" y1="0" x2="1" y2="0.9">'
                f'<stop offset="0" stop-color="{c[0]}" stop-opacity="0.96"/>'
                f'<stop offset="0.58" stop-color="{c[1]}" stop-opacity="0.84"/>'
                f'<stop offset="1" stop-color="{c[2]}" stop-opacity="0.42"/>'
                "</linearGradient>"
            )
            petals.append(grad)
            petals.append(
                f'<g transform="rotate({angle}) scale({scale})">'
                '<path d="M0 4 C78 -154 228 -330 474 -318 C430 -176 326 -42 0 4 Z" '
                f'fill="url(#l{layer}{i})" opacity="{opacity}"/>'
                '<path d="M24 -18 C126 -145 260 -245 432 -277" fill="none" '
                f'stroke="{highlight}" stroke-opacity="0.36" stroke-width="7" stroke-linecap="round"/>'
                '<path d="M51 -21 C167 -108 266 -166 372 -222" fill="none" '
                f'stroke="{highlight}" stroke-opacity="0.16" stroke-width="3" stroke-linecap="round"/>'
                "</g>"
            )
    halo = "#4ba6ff" if dark else "#6db7ff"
    svg = f"""
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{stops[0]}"/>
      <stop offset="0.52" stop-color="{stops[1]}"/>
      <stop offset="1" stop-color="{stops[2]}"/>
    </linearGradient>
    <radialGradient id="halo" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="{halo}" stop-opacity="{0.42 if dark else 0.28}"/>
      <stop offset="1" stop-color="{halo}" stop-opacity="0"/>
    </radialGradient>
    <filter id="soft" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="42"/>
    </filter>
    <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="16"/>
    </filter>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <ellipse cx="960" cy="545" rx="690" ry="610" fill="url(#halo)"/>
  <g opacity="{0.9 if dark else 0.6}" filter="url(#soft)" transform="translate(960 548) scale(0.96)">
    {"".join(f'<path d="M0 4 C78 -154 228 -330 474 -318 C430 -176 326 -42 0 4 Z" transform="rotate({i * 45 - 16})" fill="{accent[i % 4]}" opacity="0.65"/>' for i in range(8))}
  </g>
  <g transform="translate(960 548) scale(0.9)" filter="url(#shadow)">
    {"".join(petals)}
  </g>
  <ellipse cx="960" cy="550" rx="118" ry="106" fill="{highlight}" opacity="{0.12 if dark else 0.4}" filter="url(#shadow)"/>
  <circle cx="960" cy="548" r="30" fill="{highlight}" opacity="{0.16 if dark else 0.7}" filter="url(#shadow)"/>
  <g opacity="{0.26 if dark else 0.5}" fill="none" stroke="{highlight}" stroke-width="1">
    <circle cx="960" cy="548" r="440"/>
    <circle cx="960" cy="548" r="560"/>
  </g>
</svg>
"""
    return svg


def win10_wallpaper(dark: bool) -> str:
    if dark:
        base = ("#03152f", "#073d7b", "#0a66b8")
        ray = "#66c8ff"
        line = "#9fdcff"
    else:
        base = ("#dff0ff", "#9fd0ff", "#4e9fe9")
        ray = "#ffffff"
        line = "#ffffff"
    rays = []
    for i, (x, w, alpha, skew) in enumerate(
        ((-260, 210, 0.26, 165), (70, 150, 0.32, 165), (330, 260, 0.18, 165), (770, 130, 0.2, 165), (1110, 240, 0.14, 165))
    ):
        rays.append(
            f'<path d="M{x} -80 L{x + w} -80 L{x + w + 1250 + skew * 2:.0f} 1160 L{x + 1250:.0f} 1160 Z" '
            f'fill="{ray}" opacity="{alpha}"/>'
        )
    panes = "".join(
        f'<rect x="{260 + dx}" y="{188 + dy}" width="{620 - gap}" height="{330 - gap}" '
        f'rx="4" fill="url(#glass)" opacity="{0.18 + (i % 2) * 0.035}" '
        f'transform="skewY(-6)"/>'
        for i, (dx, dy, gap) in enumerate(((0, 0, 18), (640, 0, 18), (0, 348, 18), (640, 348, 18)))
    )
    svg = f"""
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{base[0]}"/>
      <stop offset="0.48" stop-color="{base[1]}"/>
      <stop offset="1" stop-color="{base[2]}"/>
    </linearGradient>
    <radialGradient id="glow" cx="42%" cy="45%" r="65%">
      <stop offset="0" stop-color="{ray}" stop-opacity="{0.5 if dark else 0.7}"/>
      <stop offset="0.58" stop-color="{base[1]}" stop-opacity="0.18"/>
      <stop offset="1" stop-color="{base[0]}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="white" stop-opacity="0.92"/>
      <stop offset="0.45" stop-color="{ray}" stop-opacity="0.34"/>
      <stop offset="1" stop-color="{ray}" stop-opacity="0.04"/>
    </linearGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="{ray}" stop-opacity="0"/>
      <stop offset="0.45" stop-color="{ray}" stop-opacity="0.42"/>
      <stop offset="1" stop-color="{ray}" stop-opacity="0"/>
    </linearGradient>
    <filter id="blur" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="66"/>
    </filter>
    <filter id="rays" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="18"/>
    </filter>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <rect width="1920" height="1080" fill="url(#glow)"/>
  <ellipse cx="510" cy="520" rx="520" ry="470" fill="{ray}" opacity="{0.16 if dark else 0.25}" filter="url(#blur)"/>
  <g filter="url(#rays)">{"".join(rays)}</g>
  <g filter="url(#rays)" transform="translate(90 40)">{panes}</g>
  <rect x="0" y="0" width="1920" height="1080" fill="none" stroke="{line}" stroke-opacity="0.2" stroke-width="2"/>
  <g opacity="{0.32 if dark else 0.45}" fill="none" stroke="{line}" stroke-width="1.5">
    <path d="M0 870 C450 700 890 900 1920 590"/>
    <path d="M0 940 C560 760 1020 960 1920 690"/>
    <path d="M1060 0 C1410 210 1640 300 1920 310"/>
  </g>
</svg>
"""
    return svg


write(PUBLIC / "wallpapers/win11-light.svg", win11_wallpaper(False))
write(PUBLIC / "wallpapers/win11-dark.svg", win11_wallpaper(True))
write(PUBLIC / "wallpapers/win10-light.svg", win10_wallpaper(False))
write(PUBLIC / "wallpapers/win10-dark.svg", win10_wallpaper(True))

# ---------------------------------------------------------------------------
# 30 additional original wallpapers
# ---------------------------------------------------------------------------

EXTRA_WALLPAPERS: list[dict] = [
    {"id": "aurora-bloom", "name": "Северное сияние", "edition": "11", "mode": "dark"},
    {"id": "sakura-bloom", "name": "Сакура", "edition": "11", "mode": "light"},
    {"id": "solar-bloom", "name": "Солнечный лепесток", "edition": "11", "mode": "light"},
    {"id": "emerald-bloom", "name": "Изумруд", "edition": "11", "mode": "dark"},
    {"id": "violet-bloom", "name": "Ультрафиолет", "edition": "11", "mode": "dark"},
    {"id": "arctic-bloom", "name": "Арктика", "edition": "11", "mode": "light"},
    {"id": "ember-bloom", "name": "Закатный лепесток", "edition": "11", "mode": "dark"},
    {"id": "mono-bloom", "name": "Графит и золото", "edition": "11", "mode": "light"},
    {"id": "sapphire-glass", "name": "Сапфир", "edition": "10", "mode": "dark"},
    {"id": "cyan-glass", "name": "Лазурь", "edition": "10", "mode": "dark"},
    {"id": "amethyst-glass", "name": "Аметист", "edition": "10", "mode": "dark"},
    {"id": "ruby-glass", "name": "Рубин", "edition": "10", "mode": "dark"},
    {"id": "amber-glass", "name": "Янтарь", "edition": "10", "mode": "dark"},
    {"id": "jade-glass", "name": "Нефрит", "edition": "10", "mode": "dark"},
    {"id": "frost-glass", "name": "Морозное стекло", "edition": "10", "mode": "light"},
    {"id": "rose-glass", "name": "Розовый кварц", "edition": "10", "mode": "light"},
    {"id": "dunes", "name": "Дюны", "edition": "any", "mode": "light"},
    {"id": "ocean-tide", "name": "Океанский прилив", "edition": "any", "mode": "dark"},
    {"id": "lavender-hills", "name": "Лавандовые холмы", "edition": "any", "mode": "light"},
    {"id": "forest-mist", "name": "Лесной туман", "edition": "any", "mode": "light"},
    {"id": "sunset-ribbon", "name": "Закатная лента", "edition": "any", "mode": "dark"},
    {"id": "glacier", "name": "Ледник", "edition": "any", "mode": "light"},
    {"id": "nocturne", "name": "Ноктюрн", "edition": "any", "mode": "dark"},
    {"id": "topography-light", "name": "Теплография", "edition": "any", "mode": "light"},
    {"id": "topography-dark", "name": "Тёмная топография", "edition": "any", "mode": "dark"},
    {"id": "starlight", "name": "Звёздная ночь", "edition": "any", "mode": "dark"},
    {"id": "horizon", "name": "Горизонт", "edition": "any", "mode": "dark"},
    {"id": "prism", "name": "Призма", "edition": "any", "mode": "light"},
    {"id": "paperfold", "name": "Бумажный фолд", "edition": "any", "mode": "light"},
    {"id": "neon-bloom", "name": "Неон", "edition": "any", "mode": "dark"},
]


def bloom_variant(index: int, dark: bool, palette: list[str], bg: list[str]) -> str:
    count = [7, 8, 9, 10, 8, 6, 12, 8][index % 8]
    petals = []
    highlight = "#ffffff" if not dark else "#e9f6ff"
    for layer, (scale, opacity) in enumerate(((1.08, 0.84), (0.82, 0.8), (0.56, 0.9), (0.32, 0.88))):
        for i in range(count):
            angle = i * 360 / count + layer * 17 + index * 11
            c0 = palette[(i + layer) % len(palette)]
            c1 = palette[(i + layer + 1) % len(palette)]
            c2 = palette[(i + layer + 2) % len(palette)]
            grad = (
                f'<linearGradient id="b{layer}{i}" x1="0" y1="0" x2="1" y2="0.95">'
                f'<stop offset="0" stop-color="{c0}" stop-opacity="0.95"/>'
                f'<stop offset="0.52" stop-color="{c1}" stop-opacity="0.8"/>'
                f'<stop offset="1" stop-color="{c2}" stop-opacity="0.28"/>'
                "</linearGradient>"
            )
            if index % 3 == 0:
                d = "M0 6 C64 -150 216 -298 460 -306 C422 -170 310 -52 0 6 Z"
            elif index % 3 == 1:
                d = "M0 0 C98 -108 244 -268 482 -242 C408 -140 342 -16 0 0 Z"
            else:
                d = "M0 12 C46 -122 190 -320 440 -324 C390 -212 286 -78 0 12 Z"
            petals.append(grad)
            petals.append(
                f'<g transform="rotate({angle:.1f}) scale({scale})">'
                f'<path d="{d}" fill="url(#b{layer}{i})" opacity="{opacity}"/>'
                '<path d="M28 -24 C122 -130 264 -230 416 -274" fill="none" '
                f'stroke="{highlight}" stroke-opacity="0.3" stroke-width="6" stroke-linecap="round"/>'
                "</g>"
            )
    cx, cy = [(960, 540), (890, 505), (1030, 560), (930, 530)][index % 4]
    dmax = 640 if count >= 10 else 590
    blur = "#6fd8ff" if dark else "#ffffff"
    return f"""
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{bg[0]}"/><stop offset="0.52" stop-color="{bg[1]}"/><stop offset="1" stop-color="{bg[2]}"/>
    </linearGradient>
    <radialGradient id="halo" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="{palette[0]}" stop-opacity="{0.48 if dark else 0.3}"/>
      <stop offset="1" stop-color="{palette[0]}" stop-opacity="0"/>
    </radialGradient>
    <filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="48"/></filter>
    <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="18"/></filter>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <ellipse cx="{cx}" cy="{cy}" rx="{dmax}" ry="{dmax * 0.92:.0f}" fill="url(#halo)"/>
  <g opacity="{0.78 if dark else 0.5}" filter="url(#soft)" transform="translate({cx} {cy}) scale(0.92)">
    {"".join(f'<path d="M0 4 C78 -154 228 -330 474 -318 C430 -176 326 -42 0 4 Z" transform="rotate({i * 360 / count + 9})" fill="{palette[i % len(palette)]}" opacity=".62"/>' for i in range(count))}
  </g>
  <g transform="translate({cx} {cy}) scale(0.88)" filter="url(#shadow)">{"".join(petals)}</g>
  <circle cx="{cx}" cy="{cy}" r="24" fill="{highlight}" opacity="{0.22 if dark else 0.82}" filter="url(#shadow)"/>
  <circle cx="{cx}" cy="{cy}" r="42" fill="none" stroke="{highlight}" stroke-opacity=".25" stroke-width="2"/>
  <g fill="{blur}" opacity="{0.35 if dark else 0.28}">
    <circle cx="{cx - 520}" cy="180" r="3"/><circle cx="{cx + 610}" cy="840" r="2"/><circle cx="{cx + 520}" cy="170" r="2"/>
    <circle cx="{cx - 660}" cy="780" r="2"/><circle cx="{cx + 120}" cy="920" r="1.8"/><circle cx="{cx - 180}" cy="120" r="1.6"/>
  </g>
</svg>
"""


def glass_variant(index: int, dark: bool, palette: list[str], bg: list[str]) -> str:
    ray = palette[0]
    light = "#ffffff"
    rays = []
    rnd = random.Random(100 + index)
    for _ in range(6):
        x = rnd.uniform(-300, 1350)
        w = rnd.uniform(70, 240)
        rays.append(
            f'<path d="M{x:.0f} -80 L{x + w:.0f} -80 L{x + w + 1200:.0f} 1160 L{x + 1200:.0f} 1160 Z" '
            f'fill="{ray}" opacity="{rnd.uniform(0.08, 0.24):.2f}"/>'
        )
    shapes = []
    if index in (0, 1, 2, 3):
        for row in range(2):
            for col in range(2):
                dx, dy = col * 560 + 180, row * 340 + 170
                shapes.append(
                    f'<rect x="{dx}" y="{dy}" width="520" height="300" rx="12" fill="url(#glass)" '
                    f'opacity="{0.18 + 0.05 * ((row + col) % 2)}" transform="skewY(-7)"/>'
                )
    elif index in (4, 5, 6, 7):
        for i in range(5):
            x = 160 + i * 330
            shapes.append(
                f'<path d="M{x} 840 L{x + 195} 210 L{x + 290} 240 L{x + 104} 900 Z" fill="url(#glass)" '
                f'opacity="{0.11 + (i % 3) * 0.055}" transform="rotate({(i - 2) * 2.5:.1f} 960 540)"/>'
            )
    cx, cy = [(620, 510), (980, 500), (760, 490), (520, 560)][index % 4]
    return f"""
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{bg[0]}"/><stop offset="0.5" stop-color="{bg[1]}"/><stop offset="1" stop-color="{bg[2]}"/>
    </linearGradient>
    <radialGradient id="glow" cx="42%" cy="44%" r="62%">
      <stop offset="0" stop-color="{ray}" stop-opacity="{0.5 if dark else 0.55}"/>
      <stop offset="0.58" stop-color="{bg[1]}" stop-opacity="0.12"/>
      <stop offset="1" stop-color="{bg[0]}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{light}" stop-opacity="0.94"/>
      <stop offset="0.42" stop-color="{palette[1]}" stop-opacity="0.38"/>
      <stop offset="1" stop-color="{palette[2]}" stop-opacity="0.05"/>
    </linearGradient>
    <filter id="rays" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="16"/></filter>
    <filter id="blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="74"/></filter>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <rect width="1920" height="1080" fill="url(#glow)"/>
  <ellipse cx="{cx}" cy="{cy}" rx="540" ry="470" fill="{ray}" opacity="{0.16 if dark else 0.22}" filter="url(#blur)"/>
  <g filter="url(#rays)">{"".join(rays)}</g>
  <g filter="url(#rays)">{"".join(shapes)}</g>
  <g fill="none" stroke="{light}" stroke-opacity="{0.18 if dark else 0.4}" stroke-width="1.5">
    <path d="M0 900 C420 720 940 940 1920 590"/>
    <path d="M0 980 C560 810 1100 1020 1920 720"/>
    <path d="M1050 0 C1390 190 1630 290 1920 300"/>
  </g>
  <g opacity="{0.36 if dark else 0.45}" fill="{palette[1]}">
    <circle cx="{cx - 420}" cy="{cy - 270}" r="3"/><circle cx="{cx + 560}" cy="{cy + 230}" r="2.5"/>
    <circle cx="{cx + 240}" cy="{cy - 330}" r="2"/><circle cx="{cx - 600}" cy="{cy + 280}" r="2"/>
  </g>
</svg>
"""


def wave_variant(index: int, dark: bool, palette: list[str], bg: list[str]) -> str:
    layers = []
    rnd = random.Random(300 + index)
    for layer in range(6):
        base_y = 520 + layer * 96
        amp = rnd.uniform(55, 150)
        phase = rnd.uniform(0, 900)
        d = f"M0 {base_y:.0f} C320 {base_y - amp:.0f} 520 {base_y + amp:.0f} 840 {base_y + amp * 0.2:.0f} C1180 {base_y - amp * 0.6:.0f} 1410 {base_y + amp * 1.1:.0f} 1920 {base_y - amp * 0.15:.0f} L1920 1080 L0 1080 Z"
        c0 = palette[(layer + index) % len(palette)]
        c1 = palette[(layer + index + 1) % len(palette)]
        grad = (
            f'<linearGradient id="w{layer}" x1="0" y1="0" x2="1" y2="0.4">'
            f'<stop offset="0" stop-color="{c0}" stop-opacity="{0.96 - layer * 0.08:.2f}"/>'
            f'<stop offset="1" stop-color="{c1}" stop-opacity="{0.92 - layer * 0.08:.2f}"/>'
            "</linearGradient>"
        )
        layers.append((grad, f'<path d="{d}" fill="url(#w{layer})"/>'))
    sun_x, sun_y = [(1460, 260), (460, 270), (1420, 300), (780, 220), (1350, 390)][index % 5]
    return f"""
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{bg[0]}"/><stop offset="1" stop-color="{bg[2]}"/>
    </linearGradient>
    <radialGradient id="sun" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="{palette[0]}" stop-opacity="0.9"/>
      <stop offset="0.35" stop-color="{palette[0]}" stop-opacity="0.34"/>
      <stop offset="1" stop-color="{palette[0]}" stop-opacity="0"/>
    </radialGradient>
    <filter id="glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="34"/></filter>
    {"".join(g[0] for g in layers)}
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <circle cx="{sun_x}" cy="{sun_y}" r="230" fill="url(#sun)"/>
  <circle cx="{sun_x}" cy="{sun_y}" r="72" fill="{palette[0]}" opacity="{0.88 if not dark else 0.78}"/>
  <circle cx="{sun_x}" cy="{sun_y}" r="104" fill="none" stroke="{palette[0]}" stroke-opacity=".28" stroke-width="2"/>
  <ellipse cx="960" cy="1040" rx="1160" ry="260" fill="{palette[-1]}" opacity=".36" filter="url(#glow)"/>
  {"".join(g[1] for g in layers)}
  <g fill="none" stroke="{palette[0]}" stroke-opacity="{0.22 if dark else 0.34}" stroke-width="1.6">
    <path d="M0 470 C360 350 660 520 1020 430 C1380 340 1620 490 1920 400"/>
    <path d="M0 770 C440 640 760 790 1160 700 C1500 620 1710 700 1920 660"/>
  </g>
</svg>
"""


def contour_variant(dark: bool) -> str:
    bg = ("#1b1b1f", "#2a2a31", "#17171a") if dark else ("#fbf6ea", "#efe4d0", "#f7f1e4")
    ink = "#d5b06a" if dark else "#735c3a"
    lines = []
    for ring in range(26):
        rx = 90 + ring * 46
        ry = 64 + ring * 31
        cx = 960 + math.sin(ring * 0.7) * 48
        cy = 550 + math.cos(ring * 0.55) * 26
        pts = []
        for step in range(97):
            a = step / 96 * math.tau
            wob = 1 + 0.085 * math.sin(a * 3 + ring * 0.33) + 0.04 * math.cos(a * 5 - ring * 0.21)
            x = cx + math.cos(a) * rx * wob
            y = cy + math.sin(a) * ry * wob
            pts.append((x, y))
        d = "M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + " Z"
        lines.append(f'<path d="{d}" fill="none" stroke="{ink}" stroke-width="{1.5 if ring % 4 else 2.2}" opacity="{0.72 - ring * 0.02:.2f}"/>')
    return f"""
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{bg[0]}"/><stop offset="0.6" stop-color="{bg[1]}"/><stop offset="1" stop-color="{bg[2]}"/>
    </linearGradient>
    <radialGradient id="halo" cx="50%" cy="50%" r="55%">
      <stop offset="0" stop-color="{ink}" stop-opacity="{0.16 if dark else 0.1}"/>
      <stop offset="1" stop-color="{ink}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <rect width="1920" height="1080" fill="url(#halo)"/>
  {"".join(lines)}
  <circle cx="960" cy="550" r="8" fill="{ink}" opacity=".7"/>
</svg>
"""


def starlight_wallpaper() -> str:
    rnd = random.Random(777)
    stars = []
    for _ in range(220):
        x = rnd.uniform(0, 1920)
        y = rnd.uniform(0, 1080)
        r = rnd.choice((0.8, 1.0, 1.2, 1.5, 2.1)) * (1.4 if y < 380 else 0.9)
        stars.append(f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}" fill="#ffffff" opacity="{rnd.uniform(0.25, 0.92):.2f}"/>')
    return f"""
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.6" y2="1">
      <stop offset="0" stop-color="#050816"/><stop offset="0.5" stop-color="#0d173c"/><stop offset="1" stop-color="#17104a"/>
    </linearGradient>
    <radialGradient id="neb1" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#3f67ff" stop-opacity=".56"/><stop offset="1" stop-color="#3f67ff" stop-opacity="0"/></radialGradient>
    <radialGradient id="neb2" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ff49bd" stop-opacity=".32"/><stop offset="1" stop-color="#ff49bd" stop-opacity="0"/></radialGradient>
    <radialGradient id="neb3" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#38e1ff" stop-opacity=".28"/><stop offset="1" stop-color="#38e1ff" stop-opacity="0"/></radialGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="55"/></filter>
    <linearGradient id="hills" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#121538"/><stop offset="1" stop-color="#050612"/></linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <ellipse cx="1250" cy="320" rx="600" ry="320" fill="url(#neb1)" filter="url(#blur)"/>
  <ellipse cx="520" cy="470" rx="520" ry="300" fill="url(#neb2)" filter="url(#blur)"/>
  <ellipse cx="1020" cy="620" rx="620" ry="290" fill="url(#neb3)" filter="url(#blur)"/>
  {"".join(stars)}
  <g fill="none" stroke="#b7d6ff" stroke-linecap="round" opacity=".55">
    <path d="M1420 150 L1130 275" stroke-width="2.2"/>
    <path d="M1380 164 L1310 195" stroke-width="5" opacity=".6"/>
  </g>
  <path d="M0 910 C340 790 670 880 980 810 C1310 730 1600 810 1920 760 L1920 1080 L0 1080 Z" fill="url(#hills)"/>
  <path d="M0 960 C420 850 760 970 1120 900 C1450 840 1700 890 1920 860 L1920 1080 L0 1080 Z" fill="#03040c" opacity=".8"/>
</svg>
"""


def horizon_wallpaper() -> str:
    return """
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0a1230"/><stop offset="0.38" stop-color="#4e2c77"/><stop offset="0.62" stop-color="#e25e74"/><stop offset="0.8" stop-color="#ffb15c"/><stop offset="1" stop-color="#ffd99b"/>
    </linearGradient>
    <radialGradient id="sun" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff4cd" stop-opacity="1"/><stop offset="0.4" stop-color="#ffc45a" stop-opacity=".85"/><stop offset="1" stop-color="#ff8a5b" stop-opacity="0"/></radialGradient>
    <filter id="glow"><feGaussianBlur stdDeviation="22"/></filter>
    <linearGradient id="m1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6e356e"/><stop offset="1" stop-color="#2a163c"/></linearGradient>
    <linearGradient id="m2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3d225a"/><stop offset="1" stop-color="#140d28"/></linearGradient>
  </defs>
  <rect width="1920" height="1080" fill="url(#sky)"/>
  <circle cx="1240" cy="635" r="290" fill="url(#sun)"/>
  <circle cx="1240" cy="635" r="104" fill="#fff1c4" opacity=".92" filter="url(#glow)"/>
  <g fill="#ffe8bb" opacity=".5">
    <circle cx="360" cy="160" r="2"/><circle cx="520" cy="230" r="1.6"/><circle cx="760" cy="120" r="2"/><circle cx="1560" cy="180" r="2"/><circle cx="1740" cy="120" r="1.7"/><circle cx="1620" cy="290" r="1.4"/>
  </g>
  <path d="M0 690 C260 620 410 650 620 700 C810 745 970 655 1200 675 C1430 695 1630 620 1920 660 L1920 1080 L0 1080 Z" fill="url(#m1)" opacity=".86"/>
  <path d="M0 790 C290 720 540 800 780 780 C1040 758 1220 700 1460 745 C1680 786 1810 760 1920 735 L1920 1080 L0 1080 Z" fill="url(#m2)"/>
  <path d="M0 900 C320 840 610 900 910 870 C1250 836 1510 890 1920 852 L1920 1080 L0 1080 Z" fill="#0c081b"/>
  <g fill="none" stroke="#ffdba6" stroke-opacity=".25" stroke-width="2">
    <path d="M980 720 C1200 740 1450 730 1740 690"/><path d="M1010 760 C1210 780 1480 766 1820 724"/>
  </g>
</svg>
"""


def prism_wallpaper() -> str:
    return """
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbfdff"/><stop offset="0.55" stop-color="#e8f0ff"/><stop offset="1" stop-color="#f6eaff"/></linearGradient>
    <linearGradient id="ray" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset="1" stop-color="#78b6ff" stop-opacity=".05"/></linearGradient>
    <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#57c8ff"/><stop offset="1" stop-color="#4f6dff"/></linearGradient>
    <linearGradient id="g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffb35c"/><stop offset="1" stop-color="#ff6e9a"/></linearGradient>
    <linearGradient id="g3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7ce8c0"/><stop offset="1" stop-color="#5ca8ff"/></linearGradient>
    <filter id="blur"><feGaussianBlur stdDeviation="22"/></filter>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <ellipse cx="540" cy="240" rx="440" ry="280" fill="#aacbff" opacity=".5" filter="url(#blur)"/>
  <ellipse cx="1460" cy="780" rx="420" ry="260" fill="#f2c1ff" opacity=".45" filter="url(#blur)"/>
  <g opacity=".88">
    <path d="M180 0 L440 0 L1340 1080 L980 1080 Z" fill="url(#ray)"/>
    <path d="M500 0 L610 0 L1560 1080 L1400 1080 Z" fill="url(#ray)" opacity=".7"/>
    <path d="M50 100 L230 100 L1010 1080 L760 1080 Z" fill="url(#ray)" opacity=".55"/>
  </g>
  <g transform="translate(830 180)">
    <path d="M250 0 L510 430 L20 500 Z" fill="url(#g1)" opacity=".86"/>
    <path d="M510 430 L1040 240 L1090 800 Z" fill="url(#g2)" opacity=".7"/>
    <path d="M510 430 L1090 800 L330 880 Z" fill="url(#g3)" opacity=".62"/>
    <path d="M20 500 L510 430 L330 880 Z" fill="#5a74ff" opacity=".42"/>
    <path d="M250 0 L1040 240 L510 430 Z" fill="#7ad9ff" opacity=".22"/>
    <path d="M250 0 L510 430 L1040 240" fill="none" stroke="white" stroke-opacity=".72" stroke-width="3"/>
  </g>
  <g fill="none" stroke="#71a4e5" stroke-opacity=".25" stroke-width="1.5">
    <circle cx="960" cy="540" r="380"/><circle cx="960" cy="540" r="480"/>
  </g>
</svg>
"""


def paperfold_wallpaper() -> str:
    rnd = random.Random(42)
    polys = []
    shades = ("#f5b45a", "#f08b67", "#55bfd2", "#4a77d8", "#8f8ae6", "#f2d28d", "#4a9b9d", "#ec6e8a")
    for i in range(18):
        cx = rnd.uniform(120, 1800)
        cy = rnd.uniform(100, 980)
        r = rnd.uniform(90, 280)
        a = rnd.uniform(0, math.tau)
        pts = [(cx + math.cos(a + k * math.tau / 3) * r, cy + math.sin(a + k * math.tau / 3) * r) for k in range(3)]
        col = shades[i % len(shades)]
        polys.append(f'<path d="M{pts[0][0]:.0f} {pts[0][1]:.0f} L{pts[1][0]:.0f} {pts[1][1]:.0f} L{pts[2][0]:.0f} {pts[2][1]:.0f} Z" fill="{col}" opacity="{rnd.uniform(.28, .62):.2f}"/>')
        polys.append(f'<path d="M{(pts[0][0]+pts[1][0])/2:.0f} {(pts[0][1]+pts[1][1])/2:.0f} L{pts[1][0]:.0f} {pts[1][1]:.0f} L{pts[2][0]:.0f} {pts[2][1]:.0f} Z" fill="#ffffff" opacity=".24"/>')
    return f"""
<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffaf1"/><stop offset="0.55" stop-color="#f5efe5"/><stop offset="1" stop-color="#e9eff8"/></linearGradient>
    <filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="20"/></filter>
  </defs>
  <rect width="1920" height="1080" fill="url(#bg)"/>
  <ellipse cx="960" cy="560" rx="780" ry="480" fill="#ffffff" opacity=".65" filter="url(#soft)"/>
  <g transform="rotate(-4 960 540)">{"".join(polys)}</g>
  <g fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="2">
    <path d="M0 820 L1920 640"/><path d="M420 0 L980 1080"/>
  </g>
</svg>
"""


BLOOM_PALETTES = [
    (["#19d4b5", "#3897ff", "#8467ff", "#34d6ff", "#2563eb"], ["#04121e", "#09203a", "#10183d"], True),
    (["#ff9ec4", "#ffc3a8", "#d38bff", "#ff7cae", "#8bb9ff"], ["#fff8fc", "#ffeaf3", "#f3e8ff"], False),
    (["#ffbe45", "#ff8a4c", "#ff6b6b", "#ffd66e", "#f89b52"], ["#fffbf2", "#fff0da", "#ffe7d1"], False),
    (["#20c997", "#27d3c2", "#2787f5", "#7ee787", "#0e9f8a"], ["#041713", "#072822", "#071b2d"], True),
    (["#a970ff", "#e05dff", "#ff5bb0", "#6d7cff", "#ca7bff"], ["#0d0722", "#1b0b36", "#27103f"], True),
    (["#7bd5ff", "#a5e4ff", "#dff5ff", "#5eaeff", "#91c8ff"], ["#f6fbff", "#e5f4ff", "#eaf0ff"], False),
    (["#ff785a", "#ff4f8b", "#ad52ff", "#ffb347", "#ff6f61"], ["#1a0820", "#34102b", "#1b103a"], True),
    (["#998b7c", "#e7d8be", "#c8a86a", "#6d645a", "#e0cfa9"], ["#fbf8f2", "#eee8dd", "#e7e1d7"], False),
]
GLASS_PALETTES = [
    (["#56b8ff", "#63d9ff", "#1c59d8"], ["#03122e", "#082b67", "#0a57a8"], True),
    (["#47e0e8", "#53c0ff", "#1568c9"], ["#031b26", "#06354b", "#075b78"], True),
    (["#b585ff", "#7f78ff", "#d36bff"], ["#160a33", "#2a1760", "#48237a"], True),
    (["#ff6d83", "#ff8f6c", "#d73a68"], ["#240812", "#511126", "#711b2e"], True),
    (["#ffc15c", "#ff9d4d", "#e36e36"], ["#231306", "#4a2a0d", "#663713"], True),
    (["#5fe4b3", "#34c5b4", "#179780"], ["#041b18", "#08372f", "#0a4d45"], True),
    (["#bfe4ff", "#e9f7ff", "#7fb9ff"], ["#f7fbff", "#daedff", "#bfdcff"], False),
    (["#ffb4cb", "#ffd4dc", "#d6a6ff"], ["#fff9fb", "#ffe9ef", "#f1e6ff"], False),
]
WAVE_PALETTES = [
    (["#ffd08a", "#f6a75c", "#e27c68", "#c66b79", "#925a7d", "#5e496d"], ["#fff7eb", "#fbe3c7", "#f4c6a2"], False),  # dunes
    (["#45d4d0", "#2c9cd9", "#2467d8", "#193f9e", "#142c74", "#0a1b4c"], ["#031a33", "#062f5c", "#072356"], True),  # ocean
    (["#e8c8ff", "#c9a7ff", "#ffb6dc", "#9e95ee", "#7c7bda", "#5d6bc4"], ["#fbf7ff", "#f0e7ff", "#e8e9ff"], False),  # lavender
    (["#b8e4c8", "#74bfa5", "#3b9d8f", "#2c7f7b", "#225d68", "#173f55"], ["#f6fbf5", "#e2f2e9", "#cfe7df"], False),  # forest
    (["#ffc36b", "#ff8a6b", "#f25588", "#b2469c", "#5b2f8f", "#1f205a"], ["#1e0b2c", "#3b123b", "#141637"], True),  # sunset ribbon
    (["#f4fbff", "#caebff", "#9dd7ff", "#72b9f0", "#5799db", "#3d7cc9"], ["#f8fcff", "#e2f2ff", "#c4e4ff"], False),  # glacier
    (["#d7b46a", "#8f7c5c", "#5d587d", "#323b66", "#1b264d", "#0b1230"], ["#060a1c", "#0c1530", "#141b3b"], True),  # nocturne
]


for i, spec in enumerate(EXTRA_WALLPAPERS):
    wid = spec["id"]
    if i < 8:
        palette, bg, dark = BLOOM_PALETTES[i]
        svg = bloom_variant(i, dark, palette, bg)
    elif i < 16:
        palette, bg, dark = GLASS_PALETTES[i - 8]
        svg = glass_variant(i - 8, dark, palette, bg)
    elif i < 23:
        palette, bg, dark = WAVE_PALETTES[i - 16]
        svg = wave_variant(i - 16, dark, palette, bg)
    elif wid == "topography-light":
        svg = contour_variant(False)
    elif wid == "topography-dark":
        svg = contour_variant(True)
    elif wid == "starlight":
        svg = starlight_wallpaper()
    elif wid == "horizon":
        svg = horizon_wallpaper()
    elif wid == "prism":
        svg = prism_wallpaper()
    elif wid == "paperfold":
        svg = paperfold_wallpaper()
    elif wid == "neon-bloom":
        palette, bg, dark = ["#00f5ff", "#ff3df2", "#6e6bff", "#38ffc7", "#ff5ca8"], ["#050318", "#150a33", "#1d0a40"], True
        svg = bloom_variant(7, dark, palette, bg)
    else:
        raise RuntimeError(f"unhandled wallpaper {wid}")
    write(PUBLIC / "wallpapers" / f"{wid}.svg", svg)

WALLPAPER_MANIFEST = [
    {"id": "win11-auto", "name": "Winly 11 — по умолчанию", "edition": "11", "mode": "auto", "file": "", "default": True},
    {"id": "win10-auto", "name": "Winly 10 — по умолчанию", "edition": "10", "mode": "auto", "file": "", "default": True},
] + [
    {"id": item["id"], "name": item["name"], "edition": item["edition"], "mode": item["mode"], "file": f"{item['id']}.svg", "default": False}
    for item in EXTRA_WALLPAPERS
]
import json as _json

_manifest_text = _json.dumps(WALLPAPER_MANIFEST, ensure_ascii=False, indent=2) + "\n"
(ROOT / "catalog").mkdir(exist_ok=True)
(ROOT / "catalog" / "wallpapers.json").write_text(_manifest_text, encoding="utf-8")
(PUBLIC / "wallpapers" / "manifest.json").write_text(_manifest_text, encoding="utf-8")
(ROOT / "apps" / "hub" / "src" / "generated").mkdir(parents=True, exist_ok=True)
(ROOT / "apps" / "hub" / "src" / "generated" / "wallpapers.json").write_text(_manifest_text, encoding="utf-8")


# ---------------------------------------------------------------------------
# Logo
# ---------------------------------------------------------------------------


LOGO_SVG = """
<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#3ddcff"/>
      <stop offset="0.5" stop-color="#1d7cff"/>
      <stop offset="1" stop-color="#3346df"/>
    </linearGradient>
    <linearGradient id="shine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="white" stop-opacity="0.42"/>
      <stop offset="1" stop-color="white" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect x="8" y="8" width="240" height="240" rx="56" fill="url(#g)"/>
  <path d="M24 64 C24 36 36 24 64 24 H192 C220 24 232 36 232 64 V98 C180 134 86 122 24 154 Z" fill="url(#shine)"/>
  <g fill="none" stroke="white" stroke-width="24" stroke-linecap="round" stroke-linejoin="round">
    <path d="M48 78 L86 184 L128 108 L170 184 L208 78"/>
  </g>
  <circle cx="204" cy="54" r="10" fill="white" opacity="0.92"/>
</svg>
"""
write(PUBLIC / "logo/winly-mark.svg", LOGO_SVG)
write(
    PUBLIC / "logo/winly-wordmark.svg",
    """
<svg xmlns="http://www.w3.org/2000/svg" width="420" height="112" viewBox="0 0 420 112">
  <rect x="4" y="8" width="96" height="96" rx="24" fill="url(#g)"/>
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#3ddcff"/><stop offset="0.5" stop-color="#1d7cff"/><stop offset="1" stop-color="#3346df"/>
  </linearGradient></defs>
  <path d="M20 40 L35 80 L52 50 L69 80 L84 40" fill="none" stroke="white" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="120" y="76" font-family="Inter, sans-serif" font-size="62" font-weight="600" letter-spacing="-1.5" fill="#142033">Winly</text>
</svg>
""",
)


def render_logo_png(size: int, path: pathlib.Path) -> None:
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    # diagonal gradient
    grad = Image.new("RGBA", (s, s))
    px = grad.load()
    c0, c1, c2 = (61, 220, 255), (29, 124, 255), (51, 70, 223)
    for y in range(s):
        for x in range(s):
            t = (x + y) / (2 * (s - 1))
            if t < 0.5:
                k = t / 0.5
                c = tuple(int(c0[i] * (1 - k) + c1[i] * k) for i in range(3))
            else:
                k = (t - 0.5) / 0.5
                c = tuple(int(c1[i] * (1 - k) + c2[i] * k) for i in range(3))
            px[x, y] = c + (255,)
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (int(s * 0.03), int(s * 0.03), int(s * 0.97), int(s * 0.97)),
        radius=int(s * 0.22),
        fill=255,
    )
    img.paste(grad, (0, 0), mask)
    draw = ImageDraw.Draw(img)
    w = int(s * 0.095)
    pts = [
        (int(s * 0.185), int(s * 0.305)),
        (int(s * 0.335), int(s * 0.72)),
        (int(s * 0.50), int(s * 0.42)),
        (int(s * 0.665), int(s * 0.72)),
        (int(s * 0.815), int(s * 0.305)),
    ]
    draw.line(pts, fill="white", width=w, joint="curve")
    for p in pts:
        draw.ellipse((p[0] - w // 2, p[1] - w // 2, p[0] + w // 2, p[1] + w // 2), fill="white")
    draw.ellipse((int(s * 0.76), int(s * 0.14), int(s * 0.86), int(s * 0.24)), fill="white")
    img = img.resize((size, size), Image.Resampling.LANCZOS)
    img.save(path)


for sz in (64, 256, 512):
    render_logo_png(sz, BRAND / f"winly-{sz}.png")


# ---------------------------------------------------------------------------
# Application icons (clean-room colored tiles)
# ---------------------------------------------------------------------------

APP_ICON_SPECS: dict[str, tuple[tuple[str, str, str], str]] = {
    "files": (("#FFE08A", "#F8B232", "#E07A0C"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFD978"/><stop offset="1" stop-color="#F2A21F"/></linearGradient>
        <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF0BE"/><stop offset="1" stop-color="#FFC94A"/></linearGradient>
        <linearGradient id="g3" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DDE6F2"/></linearGradient>
      </defs>
      <path d="M30 82a18 18 0 0 1 18-18h56l22 24h80a18 18 0 0 1 18 18v78a20 20 0 0 1-20 20H50a20 20 0 0 1-20-20Z" fill="#B46A08" opacity=".55" transform="translate(0 6)"/>
      <path d="M30 82a18 18 0 0 1 18-18h56l22 24h80a18 18 0 0 1 18 18v24H30Z" fill="url(#g1)"/>
      <rect x="72" y="52" width="104" height="124" rx="10" fill="url(#g3)" transform="rotate(-5 124 114)"/>
      <path d="M92 84h58M92 106h66M92 128h44" stroke="#9FB2CC" stroke-width="8" stroke-linecap="round" transform="rotate(-5 124 114)"/>
      <path d="M30 108h204v72a24 24 0 0 1-24 24H54a24 24 0 0 1-24-24Z" fill="url(#g2)"/>
      <path d="M30 108h204v14H30Z" fill="#FFFFFF" opacity=".4"/>
      <path d="M52 140h160" stroke="#FFFFFF" stroke-width="5" stroke-linecap="round" opacity=".35"/>
    '''),
    "explorer": (("#8FD8FF", "#2F8CF0", "#1A4FC4"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7CCBFF"/><stop offset="1" stop-color="#2B7BE8"/></linearGradient>
        <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE28C"/><stop offset="1" stop-color="#F6AE2D"/></linearGradient>
      </defs>
      <rect x="38" y="64" width="188" height="140" rx="20" fill="url(#g1)"/>
      <rect x="52" y="80" width="160" height="92" rx="12" fill="#0E2E66" opacity=".35"/>
      <path d="M72 150l28-34 24 22 22-28 36 40Z" fill="#9FE0FF" opacity=".85"/>
      <circle cx="160" cy="112" r="11" fill="#FFE28C"/>
      <path d="M28 96a18 18 0 0 1 18-18h54l20 22h78a18 18 0 0 1 18 18v10H28Z" fill="url(#g2)"/>
      <path d="M28 112h216v62a24 24 0 0 1-24 24H52a24 24 0 0 1-24-24Z" fill="#FFD35F" opacity=".28"/>
      <rect x="96" y="62" width="40" height="34" rx="8" fill="#2B7BE8"/>
    '''),
    "browser": (("#5BE7E0", "#1E8BFF", "#1741C9"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4BE8D2"/><stop offset=".5" stop-color="#1B9CFF"/><stop offset="1" stop-color="#1B45D8"/></linearGradient>
      </defs>
      <circle cx="132" cy="132" r="96" fill="#0B2A6B" opacity=".22" transform="translate(0 8)"/>
      <circle cx="132" cy="132" r="94" fill="url(#g1)"/>
      <path d="M42 110c24-44 78-66 128-46 34 14 52 44 48 78-10-30-40-50-78-52-44-3-76 12-98 20Z" fill="#FFFFFF" opacity=".92"/>
      <path d="M220 152c-26 42-82 62-130 40-34-16-50-46-44-80 10 30 40 50 78 52 44 3 74-10 96-12Z" fill="#B9F4FF" opacity=".72"/>
      <circle cx="176" cy="96" r="12" fill="#FFFFFF" opacity=".8"/>
      <path d="M84 172c26 16 62 18 92 2" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round" fill="none" opacity=".5"/>
    '''),
    "store": (("#69E0FF", "#2B7BF0", "#1B3FC4"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#D6E8FF"/></linearGradient>
      </defs>
      <rect x="78" y="52" width="108" height="60" rx="14" fill="#0E2B7A" opacity=".28"/>
      <rect x="66" y="78" width="132" height="122" rx="22" fill="url(#g1)"/>
      <rect x="88" y="98" width="40" height="40" rx="10" fill="#2B7BF0"/>
      <rect x="136" y="98" width="40" height="40" rx="10" fill="#1DBF9A"/>
      <rect x="88" y="146" width="40" height="40" rx="10" fill="#FF9F43"/>
      <rect x="136" y="146" width="40" height="40" rx="10" fill="#8B5CF6"/>
      <path d="M94 94V82a38 38 0 0 1 76 0v12" fill="none" stroke="#FFFFFF" stroke-width="14" stroke-linecap="round"/>
      <path d="M92 80V70a40 40 0 0 1 80 0v10" fill="none" stroke="#FFFFFF" stroke-width="10" stroke-linecap="round" opacity=".55"/>
      <path d="M66 102a22 22 0 0 1 22-22h88a22 22 0 0 1 22 22v10H66Z" fill="#FFFFFF" opacity=".55"/>
    '''),
    "settings": (("#B7C8E4", "#6D84AC", "#3C4F78"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F4F8FF"/><stop offset="1" stop-color="#B8C8E2"/></linearGradient>
      </defs>
      <g fill="#1F2C4A" opacity=".35" transform="translate(0 6)">
        <circle cx="132" cy="132" r="76"/>
      </g>
      <g fill="url(#g1)">
        <circle cx="132" cy="132" r="72"/>
        <g>
          <rect x="116" y="42" width="32" height="40" rx="9"/><rect x="116" y="182" width="32" height="40" rx="9"/>
          <rect x="42" y="116" width="40" height="32" rx="9"/><rect x="182" y="116" width="40" height="32" rx="9"/>
          <rect x="116" y="42" width="32" height="40" rx="9" transform="rotate(45 132 132)"/><rect x="116" y="182" width="32" height="40" rx="9" transform="rotate(45 132 132)"/>
          <rect x="116" y="42" width="32" height="40" rx="9" transform="rotate(90 132 132)"/><rect x="116" y="182" width="32" height="40" rx="9" transform="rotate(90 132 132)"/>
          <rect x="116" y="42" width="32" height="40" rx="9" transform="rotate(135 132 132)"/><rect x="116" y="182" width="32" height="40" rx="9" transform="rotate(135 132 132)"/>
        </g>
      </g>
      <circle cx="132" cy="132" r="44" fill="#2A3C63"/>
      <circle cx="132" cy="132" r="32" fill="url(#g1)"/>
      <circle cx="132" cy="132" r="16" fill="#2A3C63"/>
      <circle cx="132" cy="132" r="9" fill="#7FD2FF"/>
    '''),
    "terminal": (("#5A6B86", "#222E45", "#0B1121"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2E3A52"/><stop offset="1" stop-color="#141C2E"/></linearGradient>
        <linearGradient id="g2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5EF2C0"/><stop offset="1" stop-color="#3BC7FF"/></linearGradient>
      </defs>
      <rect x="34" y="58" width="196" height="150" rx="18" fill="#050912" opacity=".4" transform="translate(0 7)"/>
      <rect x="34" y="58" width="196" height="150" rx="18" fill="url(#g1)"/>
      <path d="M34 76a18 18 0 0 1 18-18h160a18 18 0 0 1 18 18v16H34Z" fill="#3A4864"/>
      <circle cx="60" cy="75" r="6" fill="#FF6B6B"/><circle cx="80" cy="75" r="6" fill="#FFD166"/><circle cx="100" cy="75" r="6" fill="#5EE6A8"/>
      <path d="M68 122l30 24-30 24" fill="none" stroke="url(#g2)" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M118 172h58" stroke="#F2F7FF" stroke-width="14" stroke-linecap="round"/>
    '''),
    "notepad": (("#7FD0FF", "#3C8DF2", "#1F55C4"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#E4EEFB"/></linearGradient>
      </defs>
      <rect x="62" y="48" width="140" height="174" rx="16" fill="#0E2E66" opacity=".28" transform="translate(4 7)"/>
      <rect x="62" y="48" width="140" height="174" rx="16" fill="url(#g1)"/>
      <rect x="62" y="48" width="140" height="34" rx="16" fill="#2F7BE8"/>
      <g fill="#DDE8F7" stroke="#32507F" stroke-width="7">
        <rect x="84" y="36" width="18" height="34" rx="9"/><rect x="126" y="36" width="18" height="34" rx="9"/><rect x="168" y="36" width="18" height="34" rx="9"/>
      </g>
      <path d="M90 112h84M90 140h84M90 168h56" stroke="#7C93B8" stroke-width="11" stroke-linecap="round"/>
    '''),
    "photos": (("#C0A2FF", "#7A52F0", "#4426B8"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6FD6FF"/><stop offset="1" stop-color="#2B6BE8"/></linearGradient>
      </defs>
      <rect x="52" y="58" width="160" height="128" rx="18" fill="#FFFFFF" opacity=".55" transform="rotate(-7 132 122)"/>
      <rect x="52" y="72" width="160" height="132" rx="18" fill="#FFFFFF" transform="rotate(4 132 138)"/>
      <rect x="66" y="86" width="132" height="104" rx="12" fill="url(#g1)" transform="rotate(4 132 138)"/>
      <circle cx="104" cy="116" r="14" fill="#FFE07A"/>
      <path d="M72 180l34-40 26 26 20-20 32 34Z" fill="#8FEA9A"/>
      <path d="M72 180l30-30 28 22Z" fill="#3BB273"/>
    '''),
    "music": (("#FF9AA8", "#F0468C", "#A61E74"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FFE4EF"/></linearGradient>
      </defs>
      <g fill="#FFFFFF" opacity=".75">
        <rect x="44" y="150" width="18" height="50" rx="9"/><rect x="70" y="126" width="18" height="74" rx="9"/><rect x="176" y="138" width="18" height="62" rx="9"/><rect x="202" y="110" width="18" height="90" rx="9"/>
      </g>
      <path d="M104 178V88l76-18v94" fill="none" stroke="url(#g1)" stroke-width="16" stroke-linejoin="round" stroke-linecap="round"/>
      <ellipse cx="90" cy="184" rx="26" ry="20" fill="url(#g1)" transform="rotate(-12 90 184)"/>
      <ellipse cx="166" cy="168" rx="26" ry="20" fill="url(#g1)" transform="rotate(-12 166 168)"/>
      <circle cx="176" cy="76" r="8" fill="#FFE07A"/>
    '''),
    "mail": (("#7FE0FF", "#2F86F0", "#1D45C0"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DDE9FB"/></linearGradient>
        <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5AC8FF"/><stop offset="1" stop-color="#2172E5"/></linearGradient>
      </defs>
      <rect x="86" y="46" width="112" height="92" rx="10" fill="#F2F7FF" transform="rotate(6 142 92)"/>
      <path d="M108 72h58M108 92h68M108 112h40" stroke="#9DB4D6" stroke-width="8" stroke-linecap="round" transform="rotate(6 142 92)"/>
      <rect x="38" y="86" width="188" height="126" rx="20" fill="#0E2E66" opacity=".28" transform="translate(0 7)"/>
      <rect x="38" y="82" width="188" height="126" rx="20" fill="url(#g1)"/>
      <path d="M46 98l80 64a10 10 0 0 0 12 0l80-64v6a18 18 0 0 1-18 18h-8l-54 42a12 12 0 0 1-12 0l-54-42h-8a18 18 0 0 1-18-18Z" fill="url(#g2)"/>
      <path d="M48 92l78 60a10 10 0 0 0 12 0l78-60" fill="none" stroke="#FFFFFF" stroke-width="7" stroke-linecap="round" opacity=".6"/>
      <circle cx="206" cy="78" r="20" fill="#FF5A5F"/>
      <path d="M206 70v16M206 92h.1" stroke="#FFFFFF" stroke-width="7" stroke-linecap="round"/>
    '''),
    "calculator": (("#8FA3C4", "#445A82", "#1F2B48"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7FAFF"/><stop offset="1" stop-color="#CBD8EE"/></linearGradient>
      </defs>
      <rect x="62" y="38" width="140" height="188" rx="24" fill="#0A1226" opacity=".4" transform="translate(0 7)"/>
      <rect x="62" y="38" width="140" height="188" rx="24" fill="url(#g1)"/>
      <rect x="80" y="58" width="104" height="42" rx="10" fill="#1E2A46"/>
      <path d="M156 90h14" stroke="#7FE0FF" stroke-width="8" stroke-linecap="round"/>
      <g fill="#3F6BC4">
        <circle cx="94" cy="128" r="12"/><circle cx="132" cy="128" r="12"/><circle cx="170" cy="128" r="12"/>
        <circle cx="94" cy="164" r="12"/><circle cx="132" cy="164" r="12"/><circle cx="170" cy="164" r="12"/>
        <circle cx="94" cy="200" r="12"/><circle cx="132" cy="200" r="12"/>
      </g>
      <rect x="158" y="188" width="24" height="24" rx="8" fill="#FF8A3D"/>
    '''),
    "calendar": (("#FFB08A", "#F25A66", "#C22A55"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#E8EEF8"/></linearGradient>
      </defs>
      <rect x="50" y="60" width="164" height="156" rx="22" fill="#5A1028" opacity=".3" transform="translate(0 7)"/>
      <rect x="50" y="56" width="164" height="156" rx="22" fill="url(#g1)"/>
      <path d="M50 78a22 22 0 0 1 22-22h120a22 22 0 0 1 22 22v30H50Z" fill="#E9485A"/>
      <rect x="82" y="40" width="14" height="38" rx="7" fill="#7A1C35"/><rect x="168" y="40" width="14" height="38" rx="7" fill="#7A1C35"/>
      <text x="132" y="182" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-weight="800" font-size="72" fill="#22314F">31</text>
      <circle cx="86" cy="196" r="5" fill="#E9485A"/><circle cx="178" cy="196" r="5" fill="#E9485A"/>
    '''),
    "clock": (("#7FE2FF", "#2F7BE8", "#1A3FB8"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DCE8F8"/></linearGradient>
      </defs>
      <circle cx="132" cy="136" r="92" fill="#081A4A" opacity=".35"/>
      <circle cx="132" cy="132" r="94" fill="#1F4FC4" opacity=".65"/>
      <circle cx="132" cy="132" r="82" fill="url(#g1)"/>
      <g stroke="#8197BF" stroke-width="6" stroke-linecap="round">
        <path d="M132 62v12M132 190v12M62 132h12M190 132h12M82 82l9 9M182 182l9 9M82 182l9-9M182 82l9 9"/>
      </g>
      <path d="M132 84v50l36 22" fill="none" stroke="#1E56C8" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="132" cy="132" r="9" fill="#E9485A"/>
    '''),
    "camera": (("#C4D4EC", "#617897", "#2A3854"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7FAFF"/><stop offset="1" stop-color="#C4D2E8"/></linearGradient>
        <radialGradient id="g2" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#8FE3FF"/><stop offset=".45" stop-color="#2B6FD8"/><stop offset="1" stop-color="#0D1E45"/></radialGradient>
      </defs>
      <rect x="40" y="84" width="184" height="132" rx="28" fill="#0B1428" opacity=".4" transform="translate(0 7)"/>
      <path d="M96 86l14-26h52l14 26Z" fill="url(#g1)"/>
      <rect x="40" y="78" width="184" height="130" rx="28" fill="url(#g1)"/>
      <rect x="178" y="94" width="30" height="16" rx="8" fill="#FFD166"/>
      <circle cx="132" cy="146" r="52" fill="#2A3854"/>
      <circle cx="132" cy="146" r="44" fill="#51678C"/>
      <circle cx="132" cy="146" r="34" fill="url(#g2)"/>
      <circle cx="118" cy="132" r="9" fill="#FFFFFF" opacity=".8"/>
      <path d="M64 104h20" stroke="#9FB2CC" stroke-width="7" stroke-linecap="round"/>
    '''),
    "weather": (("#8FE0FF", "#3B8AF0", "#1C50C4"), '''
      <defs>
        <radialGradient id="g1" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#FFF4A8"/><stop offset=".6" stop-color="#FFC43D"/><stop offset="1" stop-color="#FF8A1F"/></radialGradient>
        <linearGradient id="g2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#D6E6FA"/></linearGradient>
      </defs>
      <circle cx="100" cy="104" r="48" fill="url(#g1)"/>
      <g stroke="#FFD166" stroke-width="9" stroke-linecap="round">
        <path d="M100 36v14M100 158v14M32 104h14M154 104h14M52 56l10 10M138 142l10 10M52 152l10-10M138 66l10-10"/>
      </g>
      <path d="M84 196a44 44 0 0 1 6-88 58 58 0 0 1 110 16 38 38 0 0 1-8 72Z" fill="#1D4FB8" opacity=".35" transform="translate(0 6)"/>
      <path d="M84 190a44 44 0 0 1 6-88 58 58 0 0 1 110 16 38 38 0 0 1-8 72Z" fill="url(#g2)"/>
      <path d="M104 168c20 8 46 8 66 0" stroke="#B9D2F2" stroke-width="8" stroke-linecap="round" fill="none"/>
    '''),
    "news": (("#9AD8FF", "#3B7FE8", "#1C44B8"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#E3EBF7"/></linearGradient>
      </defs>
      <rect x="46" y="60" width="168" height="150" rx="16" fill="#0A1E4A" opacity=".35" transform="translate(0 7)"/>
      <rect x="46" y="58" width="168" height="148" rx="16" fill="url(#g1)"/>
      <rect x="64" y="76" width="70" height="52" rx="8" fill="#2F7BE8"/>
      <circle cx="86" cy="98" r="12" fill="#FFE07A"/>
      <path d="M66 128l24-24 20 16 14-10 10 18Z" fill="#7FEA9A"/>
      <rect x="146" y="76" width="50" height="12" rx="6" fill="#E9485A"/>
      <path d="M146 100h50M146 116h42" stroke="#7C93B8" stroke-width="9" stroke-linecap="round"/>
      <path d="M64 150h132M64 172h132M64 192h86" stroke="#5E769E" stroke-width="9" stroke-linecap="round"/>
    '''),
    "maps": (("#7FEFC8", "#1FB58A", "#0C6E64"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DDF7E8"/></linearGradient>
      </defs>
      <path d="M40 78l58-22 68 22 58-22v126l-58 22-68-22-58 22Z" fill="#0A3A3A" opacity=".3" transform="translate(0 7)"/>
      <path d="M40 74l58-22 68 22 58-22v126l-58 22-68-22-58 22Z" fill="#B7F0C9"/>
      <path d="M98 52l68 22v126l-68-22Z" fill="#E9FBEF"/>
      <path d="M166 74l58-22v126l-58 22Z" fill="#8FE0CF"/>
      <path d="M62 150c26-6 34-30 54-34 22-4 28 18 48 12 18-6 26-26 38-38" fill="none" stroke="#2B7BE8" stroke-width="10" stroke-linecap="round" stroke-dasharray="2 22"/>
      <path d="M150 62a40 40 0 0 0-40 40c0 32 40 74 40 74s40-42 40-74a40 40 0 0 0-40-40Z" fill="#FF5A5F"/>
      <circle cx="150" cy="102" r="15" fill="#FFFFFF"/>
    '''),
    "office": (("#FFA590", "#E9485A", "#B2234A"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#E5ECF8"/></linearGradient>
      </defs>
      <rect x="62" y="44" width="140" height="180" rx="16" fill="#4A0F22" opacity=".3" transform="translate(0 7)"/>
      <rect x="62" y="42" width="140" height="180" rx="16" fill="url(#g1)"/>
      <path d="M166 42l36 36h-36Z" fill="#FFC9BC"/>
      <rect x="86" y="150" width="20" height="42" rx="5" fill="#5B8DEF"/>
      <rect x="114" y="126" width="20" height="66" rx="5" fill="#E9485A"/>
      <rect x="142" y="106" width="20" height="86" rx="5" fill="#FFB020"/>
      <rect x="86" y="82" width="52" height="16" rx="8" fill="#E9485A"/>
      <rect x="86" y="106" width="34" height="10" rx="5" fill="#9FB2CC"/>
    '''),
    "games": (("#B7A4FF", "#6B5CF0", "#3430B8"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DDE4FF"/></linearGradient>
      </defs>
      <path d="M76 86h112a54 54 0 0 1 52 60l-4 28a26 26 0 0 1-46 12l-22-26h-72l-22 26a26 26 0 0 1-46-12l-4-28a54 54 0 0 1 52-60Z" fill="#1A1460" opacity=".38" transform="translate(0 7)"/>
      <path d="M76 86h112a54 54 0 0 1 52 60l-4 28a26 26 0 0 1-46 12l-22-26h-72l-22 26a26 26 0 0 1-46-12l-4-28a54 54 0 0 1 52-60Z" fill="url(#g1)"/>
      <path d="M98 118v44M76 140h44" stroke="#4753C8" stroke-width="14" stroke-linecap="round"/>
      <circle cx="172" cy="126" r="11" fill="#FF5E7A"/><circle cx="194" cy="150" r="11" fill="#2FB8FF"/><circle cx="172" cy="150" r="11" fill="#FFC43D"/><circle cx="194" cy="126" r="11" fill="#37D692"/>
      <path d="M120 98h24" stroke="#FFFFFF" stroke-width="8" stroke-linecap="round" opacity=".7"/>
    '''),
    "paint": (("#FFA2D4", "#D05AE0", "#7E2AB8"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#F2E4FF"/></linearGradient>
      </defs>
      <path d="M132 50a84 84 0 1 0 0 168c22 0 26-16 14-30-10-14 2-32 24-32h20c20 0 34-16 34-40a82 82 0 0 0-92-66Z" fill="#4A1060" opacity=".35" transform="translate(0 6)"/>
      <path d="M132 46a84 84 0 1 0 0 168c22 0 26-16 14-30-10-14 2-32 24-32h20c20 0 34-16 34-40a82 82 0 0 0-92-66Z" fill="url(#g1)"/>
      <circle cx="88" cy="108" r="16" fill="#FF5A6E"/><circle cx="128" cy="84" r="16" fill="#FFC43D"/><circle cx="172" cy="102" r="16" fill="#2FB8FF"/><circle cx="88" cy="152" r="16" fill="#37D692"/>
      <path d="M166 174l40 46" stroke="#B26B3A" stroke-width="12" stroke-linecap="round"/>
      <path d="M150 160l26 18-20 14Z" fill="#3B4A66"/>
    '''),
    "snipping": (("#8FD8FF", "#2F86F0", "#1B45C4"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DCE9FB"/></linearGradient>
      </defs>
      <rect x="54" y="68" width="156" height="128" rx="14" fill="none" stroke="#FFFFFF" stroke-width="8" stroke-dasharray="20 16" opacity=".85"/>
      <path d="M92 76l86 104M172 76L86 180" stroke="url(#g1)" stroke-width="15" stroke-linecap="round"/>
      <circle cx="78" cy="64" r="22" fill="none" stroke="#FFFFFF" stroke-width="12"/>
      <circle cx="186" cy="64" r="22" fill="none" stroke="#FFFFFF" stroke-width="12"/>
      <circle cx="132" cy="132" r="9" fill="#FFC43D"/>
    '''),
    "chat": (("#6FE6FF", "#2F8CF0", "#1B45C4"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DDEAFF"/></linearGradient>
      </defs>
      <path d="M92 62h104a26 26 0 0 1 26 26v62a26 26 0 0 1-26 26h-46l-30 24v-24h-28a26 26 0 0 1-26-26V88a26 26 0 0 1 26-26Z" fill="#FFFFFF" opacity=".45"/>
      <circle cx="106" cy="92" r="9" fill="#FFFFFF" opacity=".8"/><circle cx="142" cy="92" r="9" fill="#FFFFFF" opacity=".8"/><circle cx="178" cy="92" r="9" fill="#FFFFFF" opacity=".8"/>
      <path d="M54 86h112a22 22 0 0 1 22 22v56a22 22 0 0 1-22 22h-48l-32 26v-26H54a22 22 0 0 1-22-22v-56a22 22 0 0 1 22-22Z" fill="url(#g1)"/>
      <circle cx="72" cy="136" r="10" fill="#2F8CF0"/><circle cx="104" cy="136" r="10" fill="#2F8CF0"/><circle cx="136" cy="136" r="10" fill="#2F8CF0"/>
    '''),
    "video": (("#FFA08A", "#E9506A", "#9C1E4A"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FFE1DC"/></linearGradient>
      </defs>
      <rect x="40" y="96" width="184" height="108" rx="24" fill="#3A0818" opacity=".35" transform="translate(0 7)"/>
      <rect x="40" y="92" width="184" height="108" rx="24" fill="url(#g1)"/>
      <path d="M106 92h52l-20-26-16 26Z" fill="#FFFFFF" opacity=".8"/>
      <path d="M104 146l52 26v-52Z" fill="#E9506A"/>
      <path d="M60 122h26M60 146h18M176 122h28M182 146h22" stroke="#F2A5AE" stroke-width="8" stroke-linecap="round"/>
    '''),
    "phone": (("#8FF0BE", "#2DBE85", "#0E7A62"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DDFBEA"/></linearGradient>
      </defs>
      <circle cx="132" cy="136" r="92" fill="#063A30" opacity=".35"/>
      <circle cx="132" cy="132" r="92" fill="url(#g1)"/>
      <circle cx="132" cy="132" r="76" fill="#2DBE85"/>
      <path d="M92 82l24 34-18 22a120 120 0 0 0 44 44l22-18 34 24-10 26c-8 16-28 16-46 10-46-18-72-46-88-92-6-18-2-36 10-44Z" fill="#FFFFFF" transform="translate(6 4) scale(.92)"/>
    '''),
    "trash": (("#C4D2E8", "#6E84A8", "#34456A"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#D5E0F2"/></linearGradient>
      </defs>
      <path d="M74 82h116l-12 130a16 16 0 0 1-16 14H102a16 16 0 0 1-16-14Z" fill="url(#g1)"/>
      <path d="M58 74h148a10 10 0 0 1 0 20H58a10 10 0 0 1 0-20Z" fill="#FFFFFF"/>
      <path d="M106 56h52a12 12 0 0 1 12 12v6h-76v-6a12 12 0 0 1 12-12Z" fill="#FFFFFF"/>
      <path d="M106 112v78M132 112v78M158 112v78" stroke="#7C93B8" stroke-width="12" stroke-linecap="round"/>
    '''),
    "apps": (("#7FE0FF", "#2F7BE8", "#1B3FC4"), '''
      <rect x="52" y="52" width="68" height="68" rx="20" fill="#2F7BE8" transform="translate(4 5)" opacity=".45"/>
      <rect x="144" y="52" width="68" height="68" rx="20" fill="#1DBF9A" transform="translate(4 5)" opacity=".45"/>
      <rect x="52" y="144" width="68" height="68" rx="20" fill="#FF9F43" transform="translate(4 5)" opacity=".45"/>
      <rect x="144" y="144" width="68" height="68" rx="20" fill="#8B5CF6" transform="translate(4 5)" opacity=".45"/>
      <rect x="52" y="52" width="68" height="68" rx="20" fill="#F7FBFF"/>
      <rect x="144" y="52" width="68" height="68" rx="20" fill="#F7FBFF"/>
      <rect x="52" y="144" width="68" height="68" rx="20" fill="#F7FBFF"/>
      <rect x="144" y="144" width="68" height="68" rx="20" fill="#F7FBFF"/>
      <rect x="72" y="72" width="28" height="28" rx="8" fill="#2F7BE8"/>
      <circle cx="178" cy="86" r="16" fill="#1DBF9A"/>
      <path d="M70 190l16-24 16 24Z" fill="#FF9F43"/>
      <rect x="164" y="164" width="28" height="28" rx="8" fill="#8B5CF6"/>
    '''),
    "generic": (("#B7CBEA", "#5A78B8", "#2F4488"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DDE8F8"/></linearGradient>
      </defs>
      <path d="M62 46h88l44 44v126a16 16 0 0 1-16 16H70a16 16 0 0 1-16-16V62a16 16 0 0 1 8-16Z" fill="url(#g1)" transform="translate(0 6)"/>
      <path d="M150 46l44 44h-32a12 12 0 0 1-12-12Z" fill="#A9C2E8"/>
      <circle cx="132" cy="146" r="28" fill="#5A78B8"/>
      <circle cx="132" cy="146" r="12" fill="#F7FBFF"/>
      <g stroke="#5A78B8" stroke-width="8" stroke-linecap="round">
        <path d="M132 100v10M132 182v10M86 146h10M168 146h10M100 114l7 7M164 171l7 7M100 178l7-7M164 121l7-7"/>
      </g>
      <path d="M86 92h34" stroke="#9FB2CC" stroke-width="10" stroke-linecap="round"/>
    '''),
    "powershell": (("#6FA2E8", "#1D4FA8", "#0B2260"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#234F9E"/><stop offset="1" stop-color="#0A2258"/></linearGradient>
      </defs>
      <rect x="34" y="58" width="196" height="150" rx="20" fill="#040C24" opacity=".45" transform="translate(0 7)"/>
      <rect x="34" y="58" width="196" height="150" rx="20" fill="url(#g1)"/>
      <path d="M34 78a20 20 0 0 1 20-20h156a20 20 0 0 1 20 20v14H34Z" fill="#3D7BD9"/>
      <path d="M68 116l32 26-32 26" fill="none" stroke="#FFFFFF" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M116 170h62" stroke="#FFFFFF" stroke-width="15" stroke-linecap="round"/>
      <path d="M170 116l18 18M188 116l-18 18" stroke="#8FD4FF" stroke-width="9" stroke-linecap="round"/>
    '''),
    "taskmanager": (("#A8BEE0", "#5572A8", "#2A3E70"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#D9E4F5"/></linearGradient>
      </defs>
      <rect x="40" y="54" width="184" height="140" rx="20" fill="#081430" opacity=".4" transform="translate(0 7)"/>
      <rect x="40" y="50" width="184" height="140" rx="20" fill="url(#g1)"/>
      <rect x="56" y="66" width="152" height="108" rx="12" fill="#16325C"/>
      <g stroke="#2B4F86" stroke-width="2"><path d="M56 96h152M56 124h152M56 152h152M94 66v108M132 66v108M170 66v108"/></g>
      <path d="M66 150l24-28 22 14 26-40 24 22 28-32" fill="none" stroke="#4CE0B3" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M112 190h40M132 190v18M104 208h56" stroke="#6E84A8" stroke-width="11" stroke-linecap="round"/>
    '''),
    "download": (("#5FE8DC", "#1FA0E8", "#1450C0"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DDF6FF"/></linearGradient>
      </defs>
      <circle cx="132" cy="136" r="92" fill="#062A4A" opacity=".35"/>
      <circle cx="132" cy="132" r="92" fill="url(#g1)"/>
      <circle cx="132" cy="132" r="74" fill="#1FA0E8"/>
      <path d="M132 78v74M96 124l36 36 36-36" fill="none" stroke="#FFFFFF" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M88 186h88" stroke="#FFFFFF" stroke-width="16" stroke-linecap="round"/>
    '''),
    "network": (("#7FE0FF", "#2F86F0", "#1B45C4"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#DDEEFF"/></linearGradient>
      </defs>
      <circle cx="132" cy="136" r="92" fill="#081A4A" opacity=".35"/>
      <circle cx="132" cy="132" r="92" fill="url(#g1)"/>
      <circle cx="132" cy="132" r="74" fill="#2F86F0"/>
      <path d="M84 122a68 68 0 0 1 96 0M100 144a46 46 0 0 1 64 0M116 164a24 24 0 0 1 32 0" fill="none" stroke="#FFFFFF" stroke-width="13" stroke-linecap="round"/>
      <circle cx="132" cy="186" r="10" fill="#FFFFFF"/>
    '''),
    "security": (("#FFE08A", "#F0A81E", "#B45E0A"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF6D2"/><stop offset="1" stop-color="#FFD25A"/></linearGradient>
      </defs>
      <path d="M132 36l84 32v68c0 52-38 84-84 104-46-20-84-52-84-104V68Z" fill="#4A2606" opacity=".35" transform="translate(0 7)"/>
      <path d="M132 36l84 32v68c0 52-38 84-84 104-46-20-84-52-84-104V68Z" fill="url(#g1)"/>
      <path d="M132 52l68 26v58c0 42-30 68-68 86-38-18-68-44-68-86V78Z" fill="#F0A81E"/>
      <path d="M98 134l24 24 46-52" fill="none" stroke="#FFFFFF" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
    '''),
    "code": (("#B7A4FF", "#6E58F0", "#3428B8"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#222C4E"/><stop offset="1" stop-color="#0D1430"/></linearGradient>
      </defs>
      <rect x="34" y="60" width="196" height="146" rx="20" fill="#0A0A2A" opacity=".4" transform="translate(0 7)"/>
      <rect x="34" y="56" width="196" height="146" rx="20" fill="url(#g1)"/>
      <path d="M34 76a20 20 0 0 1 20-20h156a20 20 0 0 1 20 20v16H34Z" fill="#3A3A7A"/>
      <circle cx="60" cy="74" r="6" fill="#FF6B6B"/><circle cx="80" cy="74" r="6" fill="#FFD166"/><circle cx="100" cy="74" r="6" fill="#5EE6A8"/>
      <path d="M98 122l-26 26 26 26" fill="none" stroke="#7FE0FF" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M166 122l26 26-26 26" fill="none" stroke="#FFB86B" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M146 108l-28 80" stroke="#FFFFFF" stroke-width="13" stroke-linecap="round"/>
    '''),
    "cloud": (("#9FE2FF", "#3B8EF0", "#1B4FC4"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#D6E9FF"/></linearGradient>
      </defs>
      <path d="M78 192a48 48 0 0 1 8-94 62 62 0 0 1 118 16 40 40 0 0 1-8 78Z" fill="#071E52" opacity=".35" transform="translate(0 7)"/>
      <path d="M78 188a48 48 0 0 1 8-94 62 62 0 0 1 118 16 40 40 0 0 1-8 78Z" fill="url(#g1)"/>
      <path d="M132 104v58M106 132l26-28 26 28" fill="none" stroke="#2F7BE8" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>
    '''),
    "education": (("#FFD98A", "#F0A030", "#B45A0A"), '''
      <defs>
        <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#E3ECFB"/></linearGradient>
      </defs>
      <path d="M132 44L34 92l98 48 98-48Z" fill="url(#g1)"/>
      <path d="M34 92l98 48 98-48-16-8-82 40-82-40Z" fill="#C4D4EE"/>
      <path d="M70 122v46c36 28 88 28 124 0v-46l-62 30Z" fill="#FFFFFF" opacity=".92"/>
      <path d="M210 104v62" stroke="#F0A030" stroke-width="10" stroke-linecap="round"/>
      <circle cx="210" cy="172" r="12" fill="#F0A030"/>
      <path d="M132 132l-24 12v36c16 8 32 8 48 0v-36Z" fill="#FFD166" opacity=".55"/>
    '''),
}


def app_icon_svg(name: str, edition: str) -> str:
    (c1, c2, c3), glyph = APP_ICON_SPECS[name]
    if edition == "11":
        radius = 60
        tile = (
            f'<rect x="10" y="10" width="244" height="244" rx="{radius}" fill="url(#tile)"/>'
            f'<rect x="10" y="10" width="244" height="128" rx="{radius}" fill="url(#gloss)" opacity=".45"/>'
            f'<rect x="11.5" y="11.5" width="241" height="241" rx="{radius - 1.5}" fill="none" stroke="#FFFFFF" stroke-opacity=".34" stroke-width="3"/>'
        )
        inset = f'<g transform="translate(14 14) scale(0.895)">{glyph}</g>'
    else:
        radius = 14
        tile = (
            f'<rect x="10" y="10" width="244" height="244" rx="{radius}" fill="url(#tile)"/>'
            f'<rect x="10" y="10" width="244" height="70" rx="{radius}" fill="#FFFFFF" opacity=".14"/>'
            f'<rect x="10.5" y="10.5" width="243" height="243" rx="{radius}" fill="none" stroke="#FFFFFF" stroke-opacity=".24" stroke-width="2"/>'
        )
        inset = f'<g transform="translate(16 16) scale(0.88)">{glyph}</g>'
    return f'''
<svg xmlns="http://www.w3.org/2000/svg" width="264" height="264" viewBox="0 0 264 264">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{c1}"/><stop offset=".52" stop-color="{c2}"/><stop offset="1" stop-color="{c3}"/>
    </linearGradient>
    <linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity=".9"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect x="10" y="16" width="244" height="244" rx="{radius}" fill="#000" opacity=".22"/>
  {tile}
  {inset}
</svg>
'''


for app in APP_ICON_SPECS:
    for ed in ("11", "10"):
        write(PUBLIC / "icons" / f"{app}-{ed}.svg", app_icon_svg(app, ed))


# 20 system events, each rendered in distinct Windows 10 and Windows 11 styles.
generate_sounds(ROOT, PUBLIC)

print("Generated wallpapers, logo, app icons and 40 original stereo system sounds.")

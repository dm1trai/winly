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

APP_ICON_SPECS: dict[str, tuple[tuple[str, str], str]] = {
    "files": (("#ffd45a", "#f2a900"), '<path d="M36 76h70l18 22h74a14 14 0 0 1 14 14v68a14 14 0 0 1-14 14H50a14 14 0 0 1-14-14V90a14 14 0 0 1 14-14Z" fill="#855b00" opacity=".32"/><path d="M38 88h66l18 22h92a12 12 0 0 1 12 12v60a12 12 0 0 1-12 12H50a12 12 0 0 1-12-12V100a12 12 0 0 1 12-12Z" fill="#fff" opacity=".94"/>'),
    "browser": (("#38bdf8", "#1b6ef3"), '<circle cx="132" cy="132" r="86" fill="none" stroke="white" stroke-width="14"/><ellipse cx="132" cy="132" rx="38" ry="86" fill="none" stroke="white" stroke-width="12"/><path d="M48 132h168M61 94h142M61 170h142" stroke="white" stroke-width="12" fill="none"/>'),
    "store": (("#4dd7ff", "#2167f0"), '<path d="M65 94h126l15 104a12 12 0 0 1-12 14H64a12 12 0 0 1-12-14l13-104Z" fill="white" opacity=".95"/><path d="M96 100V84a36 36 0 0 1 72 0v16" fill="none" stroke="white" stroke-width="15" stroke-linecap="round"/><path d="M98 148h68M132 114v68" stroke="#2167f0" stroke-width="15" stroke-linecap="round"/>'),
    "settings": (("#8da4c4", "#4d6485"), '<circle cx="130" cy="131" r="38" fill="none" stroke="white" stroke-width="15"/><path d="M130 45v26M130 191v26M44 131h26M190 131h26M71 72l19 19M170 170l19 19M71 190l19-19M170 92l19-19" stroke="white" stroke-width="17" stroke-linecap="round"/>'),
    "terminal": (("#3a4659", "#121b2c"), '<path d="M62 82l48 48-48 48M124 184h68" fill="none" stroke="#70f0c0" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/>'),
    "notepad": (("#72c5ff", "#2f78e8"), '<path d="M76 54h112v154H76z" fill="white" opacity=".95"/><path d="M98 94h68M98 126h68M98 158h46" stroke="#2f78e8" stroke-width="13" stroke-linecap="round"/><path d="M168 46l28 28h-28V46Z" fill="#c8e6ff"/>'),
    "photos": (("#b18cff", "#6b3fe8"), '<rect x="48" y="62" width="168" height="142" rx="20" fill="white" opacity=".95"/><circle cx="94" cy="106" r="17" fill="#f3b94f"/><path d="M62 186l45-52 34 35 25-23 46 40Z" fill="#607cff"/>'),
    "music": (("#ff8d85", "#e23d74"), '<path d="M102 178V76l82-20v98" fill="none" stroke="white" stroke-width="15" stroke-linejoin="round"/><ellipse cx="86" cy="184" rx="26" ry="20" fill="white"/><ellipse cx="168" cy="160" rx="26" ry="20" fill="white"/>'),
    "mail": (("#64d8ff", "#2b6ff0"), '<rect x="46" y="76" width="172" height="116" rx="16" fill="white" opacity=".95"/><path d="M52 88l80 62 80-62" fill="none" stroke="#2b6ff0" stroke-width="14" stroke-linejoin="round"/>'),
    "calculator": (("#8492a7", "#3c4a60"), '<rect x="66" y="42" width="132" height="180" rx="18" fill="white" opacity=".95"/><rect x="86" y="64" width="92" height="34" rx="6" fill="#56657d"/><g fill="#2f6fd0"><circle cx="98" cy="130" r="11"/><circle cx="132" cy="130" r="11"/><circle cx="166" cy="130" r="11"/><circle cx="98" cy="166" r="11"/><circle cx="132" cy="166" r="11"/></g><rect x="154" y="156" width="24" height="48" rx="8" fill="#ff8a3d"/>'),
    "calendar": (("#ff9d74", "#e94c5d"), '<rect x="50" y="64" width="164" height="152" rx="20" fill="white" opacity=".95"/><path d="M50 84a20 20 0 0 1 20-20h124a20 20 0 0 1 20 20v28H50V84Z" fill="#e94c5d"/><text x="132" y="190" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-weight="700" font-size="74" fill="#26364b">31</text>'),
    "clock": (("#7ad9ff", "#2c6bdb"), '<circle cx="132" cy="132" r="88" fill="white" opacity=".95"/><circle cx="132" cy="132" r="72" fill="none" stroke="#8eb4ef" stroke-width="7"/><path d="M132 84v52l38 24" fill="none" stroke="#285cc4" stroke-width="13" stroke-linecap="round"/>'),
    "camera": (("#b5c6dc", "#53657e"), '<rect x="42" y="78" width="180" height="126" rx="24" fill="white" opacity=".95"/><path d="M88 78l14-22h60l14 22Z" fill="white"/><circle cx="132" cy="140" r="42" fill="#3c506a"/><circle cx="132" cy="140" r="24" fill="#7bd5ff"/>'),
    "weather": (("#65ccff", "#3582e6"), '<circle cx="104" cy="108" r="42" fill="#ffd15c"/><path d="M84 178a40 40 0 0 1 4-80 54 54 0 0 1 102 14 34 34 0 0 1-6 66H84Z" fill="white" opacity=".96"/>'),
    "news": (("#8fd3ff", "#3678d9"), '<rect x="52" y="60" width="160" height="148" rx="14" fill="white" opacity=".96"/><rect x="74" y="84" width="116" height="50" rx="6" fill="#4f8ee8"/><path d="M74 154h114M74 176h82" stroke="#415675" stroke-width="11" stroke-linecap="round"/>'),
    "maps": (("#6be3b8", "#1b9a7a"), '<path d="M132 42a62 62 0 0 0-62 62c0 48 62 112 62 112s62-64 62-112a62 62 0 0 0-62-62Z" fill="white" opacity=".96"/><circle cx="132" cy="106" r="24" fill="#1b9a7a"/>'),
    "office": (("#ff8f76", "#dd3e46"), '<path d="M76 48h86l42 42v118H76z" fill="white" opacity=".96"/><path d="M160 48v44h44" fill="#ffc5b8"/><path d="M104 128h74M104 158h58" stroke="#dd3e46" stroke-width="13" stroke-linecap="round"/>'),
    "games": (("#a088ff", "#5257d8"), '<path d="M80 94h104a52 52 0 0 1 50 58l-6 30a24 24 0 0 1-42 12l-20-24h-60l-20 24a24 24 0 0 1-42-12l-6-30a52 52 0 0 1 42-58Z" fill="white" opacity=".96"/><path d="M98 122v40M78 142h40" stroke="#5257d8" stroke-width="13" stroke-linecap="round"/><circle cx="172" cy="132" r="9" fill="#ff6f78"/><circle cx="192" cy="152" r="9" fill="#49c6ff"/>'),
    "paint": (("#ff90c8", "#b345c9"), '<path d="M132 48a86 86 0 1 0 0 172c20 0 24-14 14-28-8-15 3-30 24-30h18c18 0 30-16 30-38a78 78 0 0 0-86-76Z" fill="white" opacity=".96"/><circle cx="94" cy="114" r="14" fill="#ff6c77"/><circle cx="136" cy="92" r="14" fill="#ffd34f"/><circle cx="176" cy="118" r="14" fill="#4bc7ff"/><circle cx="102" cy="158" r="14" fill="#63d48d"/>'),
    "snipping": (("#72c9ff", "#3178e0"), '<path d="M78 70l104 112M172 70L68 182" stroke="white" stroke-width="15" stroke-linecap="round"/><circle cx="72" cy="62" r="22" fill="none" stroke="white" stroke-width="13"/><circle cx="178" cy="62" r="22" fill="none" stroke="white" stroke-width="13"/>'),
    "chat": (("#5fddff", "#2c85e8"), '<path d="M54 68h156a18 18 0 0 1 18 18v86a18 18 0 0 1-18 18h-80l-42 30v-30H54a18 18 0 0 1-18-18V86a18 18 0 0 1 18-18Z" fill="white" opacity=".96"/><circle cx="94" cy="128" r="10" fill="#2c85e8"/><circle cx="132" cy="128" r="10" fill="#2c85e8"/><circle cx="170" cy="128" r="10" fill="#2c85e8"/>'),
    "video": (("#ff9882", "#db496c"), '<rect x="44" y="78" width="134" height="108" rx="22" fill="white" opacity=".96"/><path d="M178 116l48-28v86l-48-28Z" fill="white" opacity=".96"/><path d="M104 110v44l38-22Z" fill="#db496c"/>'),
    "phone": (("#7ce3ae", "#26936e"), '<path d="M86 54l28 42-24 28a150 150 0 0 0 54 54l28-24 42 28-16 36c-8 18-32 20-54 12C86 208 54 176 32 118c-8-22-6-46 12-54Z" fill="white" opacity=".96" transform="translate(10 2)"/>'),
    "trash": (("#b7c3d5", "#66768d"), '<path d="M82 86h100l-10 126H92Z" fill="white" opacity=".96"/><path d="M68 76h128M108 58h48M116 112v72M148 112v72" stroke="white" stroke-width="14" stroke-linecap="round" fill="none"/>'),
    "apps": (("#5ad8ff", "#2b72ed"), '<g fill="white" opacity=".96"><rect x="60" y="60" width="62" height="62" rx="15"/><rect x="142" y="60" width="62" height="62" rx="15"/><rect x="60" y="142" width="62" height="62" rx="15"/><rect x="142" y="142" width="62" height="62" rx="15"/></g>'),
    "generic": (("#9db9e8", "#4a6ab8"), '<rect x="66" y="54" width="132" height="156" rx="18" fill="white" opacity=".94"/><path d="M94 102h76M94 136h76M94 170h46" stroke="#4a6ab8" stroke-width="13" stroke-linecap="round"/>'),
    "explorer": (("#59c7ff", "#2667de"), '<path d="M52 76h66l20 24h70a14 14 0 0 1 14 14v72a16 16 0 0 1-16 16H58a18 18 0 0 1-18-18V92a16 16 0 0 1 12-16Z" fill="white" opacity=".95"/><path d="M90 114h92a12 12 0 0 1 12 12v86H58v-84a14 14 0 0 1 14-14Z" fill="#5cc9ff"/>'),
    "powershell": (("#4a5c8a", "#17254a"), '<path d="M64 82l50 48-50 48M126 180h66" fill="none" stroke="#cfe8ff" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/>'),
    "taskmanager": (("#a3b7d8", "#4c648b"), '<rect x="48" y="62" width="168" height="140" rx="18" fill="white" opacity=".93"/><path d="M70 164l30-34 24 18 30-50 34 24 26-28" fill="none" stroke="#3d7de0" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>'),
    "download": (("#46d5d0", "#1977d1"), '<path d="M132 56v112M82 124l50 50 50-50M68 204h128" fill="none" stroke="white" stroke-width="17" stroke-linecap="round" stroke-linejoin="round"/>'),
    "network": (("#6bcfff", "#2769db"), '<path d="M64 94a94 94 0 0 1 136 0M88 124a62 62 0 0 1 88 0M112 154a30 30 0 0 1 40 0" fill="none" stroke="white" stroke-width="15" stroke-linecap="round"/><circle cx="132" cy="184" r="12" fill="white"/>'),
    "security": (("#ffd166", "#ca7b24"), '<path d="M132 42l76 28v62c0 48-34 78-76 98-42-20-76-50-76-98V70Z" fill="white" opacity=".96"/><rect x="104" y="120" width="56" height="48" rx="9" fill="#b86a1a"/><path d="M116 120v-10a16 16 0 0 1 32 0v10" fill="none" stroke="#b86a1a" stroke-width="12"/>'),
    "code": (("#a38cff", "#4c50cf"), '<path d="M92 88L48 132l44 44M172 88l44 44-44 44M148 68l-32 128" fill="none" stroke="white" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>'),
    "cloud": (("#9adfff", "#3b8de8"), '<path d="M84 188a44 44 0 0 1 6-88 58 58 0 0 1 110 16 38 38 0 0 1-6 72H84Z" fill="white" opacity=".96"/><path d="M132 116v52M108 146l24 24 24-24" fill="none" stroke="#3b8de8" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>'),
    "education": (("#ffc96b", "#c87922"), '<path d="M42 98l90-42 90 42-90 42Z" fill="white" opacity=".97"/><path d="M76 122v46c30 22 82 22 112 0v-46l-56 28Z" fill="white" opacity=".84"/><path d="M206 110v58" stroke="white" stroke-width="10" stroke-linecap="round"/>'),
}


def app_icon_svg(name: str, edition: str) -> str:
    (c1, c2), glyph = APP_ICON_SPECS[name]
    radius = 53 if edition == "11" else 20
    if edition == "11":
        tile = f'<rect x="8" y="8" width="248" height="248" rx="{radius}" fill="url(#tile)"/><rect x="12" y="12" width="240" height="118" rx="{radius}" fill="url(#shine)" opacity=".24"/>'
        inset = f'<g transform="translate(16 16) scale(0.92)">{glyph}</g>'
    else:
        tile = f'<rect x="8" y="8" width="248" height="248" rx="{radius}" fill="url(#tile)"/>'
        inset = f'<g transform="translate(16 16) scale(0.92)">{glyph}</g>'
    return f"""
<svg xmlns="http://www.w3.org/2000/svg" width="264" height="264" viewBox="0 0 264 264">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/>
    </linearGradient>
    <linearGradient id="shine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="white" stop-opacity=".85"/><stop offset="1" stop-color="white" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect x="12" y="16" width="240" height="240" rx="{radius}" fill="#000" opacity=".16"/>
  {tile}
  {inset}
</svg>
"""


for app in APP_ICON_SPECS:
    for ed in ("11", "10"):
        write(PUBLIC / "icons" / f"{app}-{ed}.svg", app_icon_svg(app, ed))


# 20 system events, each rendered in distinct Windows 10 and Windows 11 styles.
generate_sounds(ROOT, PUBLIC)

print("Generated wallpapers, logo, app icons and 40 original stereo system sounds.")

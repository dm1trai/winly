#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
OUT="$ROOT/dist/debs"
WORK="$ROOT/build/packaging"
VERSION="0.1.0"
rm -rf "$WORK"
rm -f "$OUT"/winly-*.deb
mkdir -p "$OUT" "$WORK"

make_deb() {
    local name="$1" version="$2" arch="$3" deps="$4" root="$5" desc="$6"
    mkdir -p "$root/DEBIAN"
    local installed_size
    installed_size="$(du -sk "$root" | cut -f1)"
    {
        printf 'Package: %s\n' "$name"
        printf 'Version: %s\n' "$version"
        printf 'Architecture: %s\n' "$arch"
        printf 'Maintainer: Winly Project <packages@winly.local>\n'
        printf 'Section: misc\n'
        printf 'Priority: optional\n'
        printf 'Installed-Size: %s\n' "$installed_size"
        if [ -n "$deps" ]; then printf 'Depends: %s\n' "$deps"; fi
        printf 'Description: %s\n' "$desc"
    } > "$root/DEBIAN/control"
    find "$root/DEBIAN" -type f -name 'post*' -o -name 'pre*' | while read -r script; do chmod 0755 "$script"; done
    dpkg-deb --build --root-owner-group "$root" "$OUT/${name}_${version}_${arch}.deb" >/dev/null
    echo "[pkg] ${name}_${version}_${arch}.deb"
}

echo "=== winly-hub ==="
RUST_TARGET="$ROOT/apps/hub/src-tauri/target/release"
for binary in winly-hub winly-helper winly-installer-helper winly-term-hist; do
    if [ ! -x "$RUST_TARGET/$binary" ]; then
        echo "ERROR: missing Rust binary $RUST_TARGET/$binary" >&2
        exit 1
    fi
done
HUB_ROOT="$WORK/hub-root"
mkdir -p "$HUB_ROOT/usr/bin" "$HUB_ROOT/usr/lib/winly"
install -m 0755 "$RUST_TARGET/winly-hub" "$HUB_ROOT/usr/bin/winly-hub"
install -m 0755 "$RUST_TARGET/winly-helper" "$HUB_ROOT/usr/lib/winly/winly-helper"
install -m 0755 "$RUST_TARGET/winly-installer-helper" "$HUB_ROOT/usr/lib/winly/winly-installer-helper"
install -m 0755 "$RUST_TARGET/winly-term-hist" "$HUB_ROOT/usr/lib/winly/winly-term-hist"
make_deb winly-hub "$VERSION" amd64 \
    "libwebkit2gtk-4.1-0, libgtk-3-0t64 | libgtk-3-0, xdg-utils, zenity, network-manager, wireplumber, x11-xserver-utils, x11-utils, power-profiles-daemon, pkexec, libayatana-appindicator3-1, librsvg2-2" \
    "$HUB_ROOT" "Winly Hub: installer, OOBE, Settings, App Store, .deb installer and terminal"

echo "=== winly-shell ==="
ELECTRON_DIST="$ROOT/apps/shell/node_modules/electron/dist"
if [ ! -x "$ELECTRON_DIST/electron" ]; then
    node "$ROOT/apps/shell/node_modules/electron/install.js"
fi
if [ ! -x "$ELECTRON_DIST/electron" ]; then
    echo "ERROR: Electron binary is missing at $ELECTRON_DIST/electron" >&2
    exit 1
fi
if [ ! -f "$ROOT/apps/shell/dist/index.html" ]; then
    echo "ERROR: shell frontend dist is missing" >&2
    exit 1
fi
SHELL_ROOT="$WORK/shell-root"
mkdir -p "$SHELL_ROOT/opt/winly-shell/resources/app/electron" \
    "$SHELL_ROOT/opt/winly-shell/resources/app/dist" \
    "$SHELL_ROOT/usr/bin"
cp -a "$ELECTRON_DIST/." "$SHELL_ROOT/opt/winly-shell/"
rm -f "$SHELL_ROOT/opt/winly-shell/resources/default_app.asar"
cp "$ROOT/apps/shell/package.json" "$SHELL_ROOT/opt/winly-shell/resources/app/package.json"
cp -a "$ROOT/apps/shell/electron/." "$SHELL_ROOT/opt/winly-shell/resources/app/electron/"
cp -a "$ROOT/apps/shell/dist/." "$SHELL_ROOT/opt/winly-shell/resources/app/dist/"
cat > "$SHELL_ROOT/usr/bin/winly-shell" <<'LAUNCHER'
#!/bin/sh
exec env WINLY_SHELL_X11=1 /opt/winly-shell/electron /opt/winly-shell/resources/app "$@"
LAUNCHER
chmod 0755 "$SHELL_ROOT/usr/bin/winly-shell"
mkdir -p "$SHELL_ROOT/DEBIAN"
cat > "$SHELL_ROOT/DEBIAN/postinst" <<'POSTINST'
#!/bin/sh
set -e
if [ -f /opt/winly-shell/chrome-sandbox ]; then
    chown root:root /opt/winly-shell/chrome-sandbox || true
    chmod 4755 /opt/winly-shell/chrome-sandbox || true
fi
POSTINST
make_deb winly-shell "$VERSION" amd64 \
    "libgtk-3-0t64 | libgtk-3-0, libnotify4, libnss3, libxss1, libxtst6, xdg-utils, libatspi2.0-0t64 | libatspi2.0-0, libdrm2, libgbm1, libasound2t64 | libasound2, libcups2t64 | libcups2, libxrandr2, libxdamage1, libxcomposite1, libxfixes3, libxkbcommon0, libpango-1.0-0, libcairo2, libglib2.0-0t64 | libglib2.0-0, libdbus-1-3, libexpat1, libx11-xcb1, libxcb1, ca-certificates, fonts-inter, wmctrl, xdotool, x11-utils, x11-xserver-utils, i3lock, libgtk-3-bin, libglib2.0-bin" \
    "$SHELL_ROOT" "Winly Shell: taskbar, Start menu, notifications, quick settings and Win11/Win10 desktop"

echo "=== winly-themes ==="
THEMES_ROOT="$WORK/themes-root"
mkdir -p "$THEMES_ROOT/usr/share/winly" "$THEMES_ROOT/usr/share/backgrounds/winly" "$THEMES_ROOT/usr/share/doc/winly-themes"
for directory in wallpapers icons logo sounds; do
    if [ -d "$ROOT/assets/public/$directory" ]; then
        cp -a "$ROOT/assets/public/$directory" "$THEMES_ROOT/usr/share/winly/$directory"
    fi
done
if [ -d "$ROOT/assets/brand" ]; then
    cp -a "$ROOT/assets/brand" "$THEMES_ROOT/usr/share/winly/brand"
fi
if ! command -v rsvg-convert >/dev/null 2>&1; then
    echo "ERROR: rsvg-convert not found (apt install librsvg2-bin)" >&2
    exit 1
fi
for theme in win11-light win11-dark win10-light win10-dark; do
    src="$ROOT/assets/public/wallpapers/$theme.svg"
    if [ -f "$src" ]; then
        rsvg-convert -w 1920 -h 1080 "$src" -o "$THEMES_ROOT/usr/share/backgrounds/winly/$theme.png"
    fi
done
if [ -f "$ROOT/LICENSE" ]; then cp "$ROOT/LICENSE" "$THEMES_ROOT/usr/share/doc/winly-themes/copyright"; fi
if [ -d "$ROOT/LICENSES" ]; then cp -a "$ROOT/LICENSES" "$THEMES_ROOT/usr/share/doc/winly-themes/"; fi
make_deb winly-themes "$VERSION" all "" "$THEMES_ROOT" "Winly wallpapers, icons, logos and original system sounds"

echo "=== winly-decoration ==="
if [ -f "$ROOT/native/winly-decoration/CMakeLists.txt" ]; then
    DEC_BUILD="$ROOT/build/decoration"
    DEC_STAGE="$ROOT/build/decoration-stage"
    rm -rf "$DEC_BUILD" "$DEC_STAGE"
    cmake -S "$ROOT/native/winly-decoration" -B "$DEC_BUILD" \
        -DCMAKE_BUILD_TYPE=Release -DCMAKE_INSTALL_PREFIX=/usr
    cmake --build "$DEC_BUILD" -j"$(nproc)"
    DESTDIR="$DEC_STAGE" cmake --install "$DEC_BUILD"
    DEC_ROOT="$WORK/decoration-root"
    mkdir -p "$DEC_ROOT"
    cp -a "$DEC_STAGE/." "$DEC_ROOT/"
    if ! find "$DEC_ROOT" -name '*.so' | grep -q .; then
        echo "ERROR: decoration plugin .so was not installed" >&2
        find "$DEC_BUILD" -maxdepth 3 -type f | head -40 >&2 || true
        exit 1
    fi
    chmod -R u+rwX,go+rX,go-w "$DEC_ROOT"
    make_deb winly-decoration "$VERSION" amd64 \
        "libkdecorations3-6, libqt6core6t64 | libqt6core6, libqt6gui6t64 | libqt6gui6, libkf6coreaddons6, libstdc++6" \
        "$DEC_ROOT" "Winly window decorations for KWin (Windows 11 and Windows 10 styles)"
else
    echo "WARN: native/winly-decoration/CMakeLists.txt not found; skipping decoration package" >&2
fi

echo "=== winly-wine ==="
WINE_ROOT="$WORK/wine-root"
mkdir -p "$WINE_ROOT"
WINE_FILES=(
    usr/bin/winly-wine-setup
    usr/bin/winly-wine-run
    usr/share/mime/packages/winly-wine.xml
    usr/share/applications/winly-wine.desktop
)
WINE_FOUND=0
for file in "${WINE_FILES[@]}"; do
    if [ -e "$ROOT/packaging/rootfs/$file" ]; then
        install -D -m 0644 "$ROOT/packaging/rootfs/$file" "$WINE_ROOT/$file"
        WINE_FOUND=1
    fi
done
if [ "$WINE_FOUND" = "1" ]; then
    chmod 0755 "$WINE_ROOT/usr/bin/"* 2>/dev/null || true
    mkdir -p "$WINE_ROOT/DEBIAN"
    cat > "$WINE_ROOT/DEBIAN/postinst" <<'POSTINST'
#!/bin/sh
set -e
update-mime-database /usr/share/mime >/dev/null 2>&1 || true
update-desktop-database /usr/share/applications >/dev/null 2>&1 || true
POSTINST
cp "$WINE_ROOT/DEBIAN/postinst" "$WINE_ROOT/DEBIAN/postrm"
make_deb winly-wine "$VERSION" all "wine, wine64, winetricks, cabextract, winly-themes" \
        "$WINE_ROOT" "Wine integration for Winly: .exe/.msi handlers and DXVK/VKD3D-Proton setup"
else
    echo "WARN: wine rootfs files not found; skipping winly-wine package" >&2
fi

echo "=== built packages ==="
ls -lh "$OUT"
for package in "$OUT"/*.deb; do
    dpkg-deb -I "$package" | sed -n '1,18p'
done

#!/usr/bin/env bash
# Быстрая сборка только ISO: переиспользует кэш тулчейна и cargo target,
# не запускает QEMU-смоук и не публикует релиз. Используется workflow iso.yml.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
export DEBIAN_FRONTEND=noninteractive
export PATH="/cache/node/bin:/cache/cargo/bin:/cache/rustup/bin:$PATH"
export CARGO_HOME=/cache/cargo
export RUSTUP_HOME=/cache/rustup
export npm_config_cache=/cache/npm
export PNPM_HOME=/cache/pnpm-home
export XDG_CACHE_HOME=/cache/xdg-cache
mkdir -p /cache/node /cache/cargo /cache/rustup /cache/npm /cache/pnpm-store /cache/pnpm-home /cache/xdg-cache

echo ">>> Installing build dependencies"
apt-get update
apt-get install -y --no-install-recommends \
    ca-certificates curl wget git xz-utils zstd file build-essential cmake pkg-config \
    python3 python3-numpy python3-pil librsvg2-bin \
    libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev libssl-dev \
    libsoup-3.0-dev \
    qt6-base-dev qt6-base-dev-tools libkdecorations3-dev libkf6coreaddons-dev extra-cmake-modules \
    dpkg-dev fakeroot debhelper rsync squashfs-tools xorriso live-build debootstrap debian-archive-keyring \
    syslinux-common syslinux-efi isolinux grub-pc-bin grub-efi-amd64-bin grub-efi-amd64-signed shim-signed \
    mtools dosfstools qemu-utils ovmf genisoimage cpio zip unzip aria2 fonts-dejavu-core unifont

echo ">>> Installing Node.js 26.15.1 and pnpm 11.28.5 (from cache when available)"
if [ ! -x /cache/node/bin/node ]; then
    curl -fsSL "https://nodejs.org/dist/v26.15.1/node-v26.15.1-linux-x64.tar.xz" -o /tmp/node.tar.xz
    tar -xJf /tmp/node.tar.xz -C /cache/node --strip-components=1
    rm -f /tmp/node.tar.xz
fi
export PATH="/cache/node/bin:$PATH"
if ! command -v pnpm >/dev/null 2>&1; then
    npm install -g pnpm@11.28.5 --prefix /cache/npm-global
    export PATH="/cache/npm-global/bin:$PATH"
fi

echo ">>> Installing Rust 1.101.0 (from cache when available)"
if [ ! -x "$CARGO_HOME/bin/cargo" ]; then
    curl -fsSL https://sh.rustup.rs -o /tmp/rustup.sh
    sh /tmp/rustup.sh -y --default-toolchain 1.101.0 --profile minimal --no-modify-path
    rm -f /tmp/rustup.sh
fi
export PATH="$CARGO_HOME/bin:$PATH"
node --version
pnpm --version
rustc --version
cargo --version

if [ "${WINLY_LOCAL_SOUNDS:-0}" = "1" ] && [ -d "$ROOT/overlays/windows-real-sounds" ]; then
    echo ">>> Applying local licensed Windows sound overlay"
    cp -a "$ROOT/overlays/windows-real-sounds/." "$ROOT/assets/public/sounds/"
fi

echo ">>> Installing frontend dependencies"
pnpm install --frozen-lockfile --store-dir /cache/pnpm-store

echo ">>> Building frontends"
pnpm --filter @winly/shell build
pnpm --filter @winly/hub build

echo ">>> Ensuring Electron binary"
if [ ! -x apps/shell/node_modules/electron/dist/electron ]; then
    node apps/shell/node_modules/electron/install.js
fi

echo ">>> Building Rust backend (incremental, target restored from cache)"
(
    cd apps/hub/src-tauri
    cargo build --release --bins --features custom-protocol
)

echo ">>> Building Debian packages"
bash packaging/build-packages.sh

echo ">>> Fetching Wine DXVK/VKD3D-Proton runtime"
bash scripts/fetch-wine-runtime.sh "$ROOT/iso/config/includes.chroot/usr/share/winly/wine" || echo "WARN: Wine runtime fetch failed, continuing without it" >&2

echo ">>> Building Winly ISO (QEMU smoke skipped)"
WINLY_ISO_BUILD="$ROOT/build/iso" bash iso/build-iso.sh

echo ">>> ISO artifact ready:"
ls -lh "$ROOT/dist/Winly-13.8-amd64.iso" "$ROOT/dist/Winly-13.8-amd64.iso.sha256"
cat "$ROOT/dist/Winly-13.8-amd64.iso.sha256"

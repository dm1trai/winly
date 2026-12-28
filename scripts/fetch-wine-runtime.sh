#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="${1:-$ROOT/iso/config/includes.chroot/usr/share/winly/wine}"
mkdir -p "$DEST"

# Pinned upstream releases (checked 2026-12-28). DXVK digest comes from GitHub Releases API.
DXVK_URL="https://github.com/doitsujin/dxvk/releases/download/v3.2.1/dxvk-3.2.1.tar.gz"
DXVK_SHA256="18798917339c189a6b310f7f72a52fb85bbffc3b2c947b7934b5d271e522405c"
VKD3D_URL="${VKD3D_PROTON_URL:-https://github.com/HansKristian-Work/vkd3d-proton/releases/download/v3.2/vkd3d-proton-3.2.tar.zst}"
VKD3D_SHA256="48c7bec7ce0846d045d97998a66a9d1a34bc7643ef6dae75a3cb81e810d08d9b"

fetch() {
    local url="$1" file="$2" expected="${3:-}"
    if [ ! -f "$DEST/$file" ]; then
        echo ">>> downloading $file"
        curl -fL --retry 3 --connect-timeout 20 "$url" -o "$DEST/$file.part"
        mv "$DEST/$file.part" "$DEST/$file"
    fi
    if [ -n "$expected" ]; then
        echo "$expected  $DEST/$file" | sha256sum -c -
    fi
}

fetch "$DXVK_URL" "dxvk-3.2.1.tar.gz" "$DXVK_SHA256"
fetch "$VKD3D_URL" "vkd3d-proton-3.2.tar.zst" "$VKD3D_SHA256"
ls -lh "$DEST"

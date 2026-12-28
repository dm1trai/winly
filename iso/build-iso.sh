#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD="${WINLY_ISO_BUILD:-$ROOT/build/iso}"
OUT="$ROOT/dist"
ISO_NAME="Winly-13.8-amd64.iso"

mkdir -p "$OUT"
rm -rf "$BUILD"
mkdir -p "$BUILD/config/includes.chroot" "$BUILD/config/packages.chroot"
cp -a "$ROOT/iso/config/." "$BUILD/config/"
cp -a "$ROOT/packaging/rootfs/." "$BUILD/config/includes.chroot/"
find "$BUILD/config/includes.chroot" -name '*.pyc' -delete 2>/dev/null || true
find "$BUILD/config/includes.chroot" -type d -name '__pycache__' -prune -exec rm -rf {} + 2>/dev/null || true

if [ ! -d "$ROOT/dist/debs" ] || [ -z "$(ls -A "$ROOT/dist/debs"/*.deb 2>/dev/null || true)" ]; then
    echo "ERROR: dist/debs is empty. Run packaging/build-packages.sh first." >&2
    exit 1
fi
cp -a "$ROOT/dist/debs/"*.deb "$BUILD/config/packages.chroot/"

# Optional licensed local Windows-media overlay. It is never present in CI and is gitignored.
if [ -d "$ROOT/overlays/windows-real-sounds" ] && [ "${WINLY_PUBLIC_BUILD:-0}" != "1" ]; then
    if [ "${WINLY_LOCAL_SOUNDS:-0}" = "1" ]; then
        echo "Using local licensed sound overlay in this personal build." >&2
        cp -a "$ROOT/overlays/windows-real-sounds/." "$BUILD/config/includes.chroot/usr/share/winly/sounds/" 2>/dev/null || true
    fi
fi

cd "$BUILD"
export DEBIAN_FRONTEND=noninteractive
export SOURCE_DATE_EPOCH="${SOURCE_DATE_EPOCH:-$(date +%s)}"

lb config noauto \
    --mode debian \
    --distribution trixie \
    --architectures amd64 \
    --binary-images iso-hybrid \
    --debian-installer none \
    --archive-areas "main contrib non-free non-free-firmware" \
    --linux-flavours amd64 \
    --linux-packages "linux-image" \
    --bootloaders "syslinux grub-efi" \
    --apt-recommends false \
    --iso-application "Winly" \
    --iso-preparer "Winly Project" \
    --iso-publisher "Winly Project" \
    --iso-volume "WINLY_13_8_AMD64" \
    --bootappend-live "boot=live components username=winly user-fullname=Winly hostname=winly locales=ru_RU.UTF-8 keyboard-layouts=us,ru timezone=Asia/Novosibirsk live-config.nocomponents=sddm,xinit quiet splash console=tty0 console=ttyS0,115200 loglevel=4"

echo ">>> lb build started at $(date -u +%FT%TZ)"
lb build 2>&1 | tee "$ROOT/build/iso-build.log"

ISO_FILE="$(find . -maxdepth 1 -name '*.hybrid.iso' -print -quit)"
if [ -z "$ISO_FILE" ] || [ ! -f "$ISO_FILE" ]; then
    echo "ERROR: live-build did not produce a hybrid ISO." >&2
    exit 1
fi
cp -f "$ISO_FILE" "$OUT/$ISO_NAME"
(
    cd "$OUT"
    sha256sum "$ISO_NAME" > "$ISO_NAME.sha256"
)
echo ">>> ISO ready: $OUT/$ISO_NAME ($(du -h "$OUT/$ISO_NAME" | cut -f1))"

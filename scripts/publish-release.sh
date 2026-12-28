#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
TAG="${TAG_NAME:?TAG_NAME is required}"
RELEASE="$ROOT/dist/release"
ISO="$ROOT/dist/Winly-13.8-amd64.iso"
rm -rf "$RELEASE"
mkdir -p "$RELEASE"

if [ ! -f "$ISO" ]; then
    echo "ISO not found: $ISO" >&2
    exit 1
fi
if ! command -v zstd >/dev/null 2>&1; then
    sudo apt-get update && sudo apt-get install -y zstd
fi

echo ">>> Compressing ISO with zstd"
zstd -T0 -12 -q -f "$ISO" -o "$RELEASE/Winly-13.8-amd64.iso.zst"
echo ">>> Splitting compressed ISO into parts < 2 GiB"
(cd "$RELEASE" && split -b 1800M --numeric-suffixes=1 --suffix-length=2 "Winly-13.8-amd64.iso.zst" "Winly-13.8-amd64.iso.zst.part-")
rm -f "$RELEASE/Winly-13.8-amd64.iso.zst"
cp "$ROOT/dist/debs/"*.deb "$RELEASE/"
cp "$ROOT/catalog/apps.json" "$RELEASE/Winly-apps-catalog.json" 2>/dev/null || true
cp "$ROOT/catalog/components.json" "$RELEASE/Winly-components.json" 2>/dev/null || true
cp "$ROOT/docs/ISO-ASSEMBLY.md" "$RELEASE/ISO-ASSEMBLY.md" 2>/dev/null || true

(
    cd "$RELEASE"
    sha256sum * > SHA256SUMS
)

echo ">>> Signing SHA256SUMS with Sigstore keyless"
cosign sign-blob --yes --bundle "$RELEASE/SHA256SUMS.sigstore.json" "$RELEASE/SHA256SUMS"

echo ">>> Publishing GitHub Release $TAG"
if gh release view "$TAG" >/dev/null 2>&1; then
    gh release upload "$TAG" "$RELEASE"/* --clobber
else
    gh release create "$TAG" "$RELEASE"/* \
        --title "Winly ${TAG#v}" \
        --notes-file "$ROOT/docs/RELEASE_NOTES.md" \
        --latest
fi
gh release view "$TAG" --json url,assets --jq '.url, (.assets[] | "\(.name) \(.size)")'

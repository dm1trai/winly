#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
TAG="${TAG_NAME:?TAG_NAME is required}"
RELEASE="$ROOT/dist/release"
ISO_NAME="Winly-13.8-amd64.iso"
ISO="$ROOT/dist/$ISO_NAME"
ARCHIVE_NAME="$ISO_NAME.tar.gz"
rm -rf "$RELEASE"
mkdir -p "$RELEASE"

if [ ! -f "$ISO" ]; then
    echo "ISO not found: $ISO" >&2
    exit 1
fi

echo ">>> Compressing ISO as tar.gz (tgz), gzip -9"
# ISO уже содержит squashfs, поэтому важнее совместимость: обычный .tar.gz
# распаковывается везде (tar -xzf / 7-Zip) и не требует zstd.
tar -C "$ROOT/dist" -I 'gzip -9' -cf - "$ISO_NAME" | split -b 1800M --numeric-suffixes=1 --suffix-length=2 - "$RELEASE/$ARCHIVE_NAME.part-"
if ! ls "$RELEASE/$ARCHIVE_NAME.part-"* >/dev/null 2>&1; then
    echo "ERROR: tar.gz archive was not created" >&2
    exit 1
fi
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

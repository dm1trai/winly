#!/usr/bin/env bash
# Personal/local use only: substitutes sounds from YOUR licensed Windows copy.
# The overlay directory is gitignored and must never be committed or published.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [ ! -d "$ROOT/overlays/windows-real-sounds" ]; then
    echo "Overlay not found. Run: python tools/import_windows_media.py --source /path/to/Windows/Media" >&2
    exit 1
fi
cp -a "$ROOT/overlays/windows-real-sounds/." "$ROOT/assets/public/sounds/"
echo "Copied real Windows WAV overlay into assets/public/sounds."
echo "Rebuild frontends/packages locally; do not commit these binary changes."

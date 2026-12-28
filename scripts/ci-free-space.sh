#!/usr/bin/env bash
set -euo pipefail
sudo rm -rf /usr/share/dotnet /usr/local/lib/android /opt/ghc /opt/hostedtoolcache/CodeQL \
    /usr/local/share/boost /usr/local/share/chromium /usr/lib/jvm /usr/local/.ghcup 2>/dev/null || true
sudo apt-get clean || true
docker system prune -af >/dev/null 2>&1 || true
df -h /

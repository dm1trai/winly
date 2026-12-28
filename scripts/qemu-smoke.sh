#!/usr/bin/env bash
set -euo pipefail
ISO="${1:?usage: qemu-smoke.sh <iso> <bios|uefi>}"
MODE="${2:?usage: qemu-smoke.sh <iso> <bios|uefi>}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
python3 "$ROOT/scripts/qemu_smoke.py" "$ISO" "$MODE"

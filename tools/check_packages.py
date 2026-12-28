#!/usr/bin/env python3
"""Check Debian package names against downloaded trixie Packages indexes.

Usage: python tools/check_packages.py package1 package2 ...
"""
from __future__ import annotations

import lzma
import pathlib
import sys


def load_indexes(cache: pathlib.Path) -> dict[str, dict[str, str]]:
    result: dict[str, dict[str, str]] = {}
    for area in ("main", "contrib", "non-free", "non-free-firmware"):
        path = cache / f"Packages-{area}.xz"
        if not path.exists():
            continue
        fields: dict[str, str] = {}
        with lzma.open(path, "rt", encoding="utf-8", errors="replace") as handle:
            for line in handle:
                if not line.strip():
                    package = fields.get("Package")
                    if package:
                        fields["Area"] = area
                        result[package] = fields
                    fields = {}
                    continue
                if line.startswith((" ", "\t")):
                    continue
                if ": " in line:
                    key, value = line.rstrip("\n").split(": ", 1)
                    fields[key] = value
    return result


def main() -> int:
    cache = pathlib.Path(__file__).resolve().parent.parent / ".cache"
    index = load_indexes(cache)
    args = sys.argv[1:]
    missing = []
    for package in args:
        entry = index.get(package)
        if not entry:
            missing.append(package)
            print(f"MISSING {package}")
            continue
        print(
            f"OK {package:32} {entry.get('Area', '?'):8} "
            f"{entry.get('Version', '?')[:28]:28} {entry.get('Installed-Size', '?'):>8} KiB"
        )
    if missing:
        print(f"\nMissing {len(missing)}: {' '.join(missing)}")
        return 1
    print(f"\nAll {len(args)} packages exist in trixie.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

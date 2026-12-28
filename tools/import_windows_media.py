#!/usr/bin/env python3
"""Import real Windows Media WAVs from a locally licensed Windows installation.

This is for personal/local use only. Microsoft's WAV files are proprietary and
must never be committed to the public repository or bundled in public releases.
Output defaults to overlays/windows-real-sounds/ (gitignored).
"""
from __future__ import annotations

import argparse
import pathlib
import shutil
import sys

EVENT_FILES = {
    "startup": "Windows Logon.wav",
    "shutdown": "Windows Shutdown.wav",
    "logon": "Windows Foreground.wav",
    "logoff": "Windows Logoff Sound.wav",
    "unlock": "Windows Unlock.wav",
    "lock": "Windows Restore.wav",
    "notification": "Windows Notify System Generic.wav",
    "reminder": "Windows Notify Calendar.wav",
    "mail": "Windows Notify Email.wav",
    "message": "Windows Notify Messaging.wav",
    "error": "Windows Critical Stop.wav",
    "warning": "Windows Exclamation.wav",
    "question": "Windows Ding.wav",
    "battery-low": "Windows Battery Low.wav",
    "battery-critical": "Windows Battery Critical.wav",
    "power-connect": "Windows Proximity Connection.wav",
    "device-connect": "Windows Hardware Insert.wav",
    "device-disconnect": "Windows Hardware Remove.wav",
    "print-complete": "Windows Print complete.wav",
    "new-hardware": "Windows Feed Discovered.wav",
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", default=r"C:\Windows\Media", help="licensed Windows Media directory")
    parser.add_argument("--win11-source", default=None, help="optional directory with <event>-11.wav / same media names")
    parser.add_argument("--output", default=str(pathlib.Path(__file__).resolve().parent.parent / "overlays" / "windows-real-sounds"))
    args = parser.parse_args()
    source = pathlib.Path(args.source)
    output = pathlib.Path(args.output)
    win11 = pathlib.Path(args.win11_source) if args.win11_source else None
    output.mkdir(parents=True, exist_ok=True)
    copied = 0
    missing: list[str] = []
    for event, filename in EVENT_FILES.items():
        src = source / filename
        if not src.exists():
            missing.append(filename)
            continue
        shutil.copy2(src, output / f"{event}-10.wav")
        copied += 1
        elevens = None
        if win11:
            for candidate in (win11 / f"{event}-11.wav", win11 / filename):
                if candidate.exists():
                    elevens = candidate
                    break
        if elevens is None:
            elevens = src
        shutil.copy2(elevens, output / f"{event}-11.wav")
    print(f"Imported {copied} events from {source} -> {output}")
    if win11 is None:
        print("NOTE: Win11 slots currently reuse the real Win10 files; pass --win11-source for licensed Win11 sounds.")
    if missing:
        print("Missing: " + ", ".join(missing), file=sys.stderr)
    if copied == 0:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

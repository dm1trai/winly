#!/usr/bin/env python3
"""Boot the built Winly ISO under QEMU (TCG), log in on ttyS0 and verify the shell."""
from __future__ import annotations

import os
import pathlib
import re
import select
import shutil
import socket
import subprocess
import sys
import tempfile
import time


def find_ovmf() -> tuple[str, str]:
    candidates = [
        ("/usr/share/OVMF/OVMF_CODE_4M.fd", "/usr/share/OVMF/OVMF_VARS_4M.fd"),
        ("/usr/share/OVMF/OVMF_CODE.fd", "/usr/share/OVMF/OVMF_VARS.fd"),
        ("/usr/share/ovmf/OVMF_CODE_4M.fd", "/usr/share/ovmf/OVMF_VARS_4M.fd"),
        ("/usr/share/ovmf/OVMF_CODE.fd", "/usr/share/ovmf/OVMF_VARS.fd"),
        ("/usr/share/ovmf/OVMF.fd", "/usr/share/ovmf/OVMF.fd"),
    ]
    for code, variables in candidates:
        if pathlib.Path(code).exists() and pathlib.Path(variables).exists():
            return code, variables
    raise SystemExit("OVMF firmware is not installed (apt install ovmf)")


def wait_socket(path: pathlib.Path, proc: subprocess.Popen[bytes], timeout: float) -> socket.socket:
    deadline = time.time() + timeout
    while time.time() < deadline:
        if proc.poll() is not None:
            raise RuntimeError(f"QEMU exited early with code {proc.returncode}")
        if path.exists():
            sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            try:
                sock.connect(str(path))
                return sock
            except OSError:
                sock.close()
        time.sleep(0.25)
    raise TimeoutError(f"QEMU socket {path.name} did not appear")


def main() -> int:
    if len(sys.argv) != 3 or sys.argv[2] not in ("bios", "uefi"):
        print("usage: qemu_smoke.py <iso> <bios|uefi>", file=sys.stderr)
        return 2
    iso = pathlib.Path(sys.argv[1]).resolve()
    mode = sys.argv[2]
    if not iso.exists():
        print(f"ISO not found: {iso}", file=sys.stderr)
        return 2
    qemu = shutil.which("qemu-system-x86_64")
    if not qemu:
        print("qemu-system-x86_64 is not installed", file=sys.stderr)
        return 2
    tmp = pathlib.Path(tempfile.mkdtemp(prefix=f"winly-smoke-{mode}-"))
    serial_path = tmp / "serial.sock"
    monitor_path = tmp / "monitor.sock"
    serial_log_path = tmp / "serial.log"
    screenshot_path = tmp / f"winly-{mode}.ppm"
    qemu_log_path = tmp / "qemu.log"

    serial_chardev = f"socket,id=winly_serial,path={serial_path},server=on,wait=off"
    monitor_chardev = f"socket,id=winly_monitor,path={monitor_path},server=on,wait=off"
    args = [
        qemu,
        "-accel",
        "tcg,thread=multi",
        "-cpu",
        "max",
        "-smp",
        "2",
        "-m",
        "3072",
        "-display",
        "none",
        "-vga",
        "qxl",
        "-chardev", serial_chardev,
        "-serial", "chardev:winly_serial",
        "-chardev", monitor_chardev,
        "-monitor", "chardev:winly_monitor",
        "-nic",
        "user,model=e1000",
        "-no-reboot",
        "-rtc",
        "base=utc",
    ]
    if mode == "uefi":
        code, variables = find_ovmf()
        vars_copy = tmp / "OVMF_VARS.fd"
        shutil.copyfile(variables, vars_copy)
        args += [
            "-drive",
            f"if=pflash,format=raw,readonly=on,file={code}",
            "-drive",
            f"if=pflash,format=raw,file={vars_copy}",
            "-drive",
            f"file={iso},media=cdrom,readonly=on",
            "-boot",
            "order=d,menu=on",
        ]
    else:
        args += ["-cdrom", str(iso), "-boot", "order=d,menu=on"]

    print(f">>> [{mode}] Starting QEMU TCG: {' '.join(args)}", flush=True)
    qemu_log = qemu_log_path.open("wb")
    serial_log = serial_log_path.open("wb")
    proc = subprocess.Popen(args, stdout=qemu_log, stderr=subprocess.STDOUT)
    started = time.time()
    serial: socket.socket | None = None
    monitor: socket.socket | None = None
    transcript = bytearray()
    try:
        try:
            serial = wait_socket(serial_path, proc, 30)
        except Exception as exc:
            qemu_log.flush()
            diagnostic = qemu_log_path.read_text(encoding="utf-8", errors="replace") if qemu_log_path.exists() else ""
            serial_diag = serial_log_path.read_text(encoding="utf-8", errors="replace") if serial_log_path.exists() else ""
            print(f"!!! [{mode}] QEMU failed before serial socket: {exc}", flush=True)
            print("!!! qemu stderr/stdout:\n" + diagnostic[-4000:], flush=True)
            if serial_diag:
                print("!!! partial serial:\n" + serial_diag[-3000:], flush=True)
            raise
        monitor = wait_socket(monitor_path, proc, 30)
        serial.setblocking(False)
        monitor.setblocking(False)

        def monitor_cmd(text: str) -> None:
            assert monitor is not None
            try:
                monitor.sendall((text + "\n").encode())
            except OSError:
                pass

        def send_shell(text: str) -> None:
            assert serial is not None
            serial.sendall(text.encode() + b"\n")

        deadline = time.time() + int(os.environ.get("WINLY_SMOKE_TIMEOUT", "780"))
        boot_seen = False
        last_enter = 0.0
        last_keepalive = time.time()
        login_seen_at: float | None = None
        nudged = False
        stage = "boot"
        stage_at = time.time()
        attempts = 0
        initial_end_count = 0
        checks_text = ""
        checks_done = False
        ok = False
        commands = (
            "export TERM=linux; echo '===WINLY-SMOKE==='; "
            "echo SDDM=$(systemctl is-active sddm 2>&1); "
            "echo SHELL_PROCS=$(pgrep -f '/opt/winly-shell/electron' 2>/dev/null | wc -l); "
            "echo INSTALLER_PROCS=$(pgrep -f 'winly-hub --mode installer' 2>/dev/null | wc -l); "
            "echo SESSION=$(pgrep -fa 'winly-session' | head -n 1 | cut -c1-140); "
            "echo USER=$(id -un winly 2>&1); "
            "echo HUB=$(which winly-hub); "
            "echo X11=$(ls /tmp/.X11-unix 2>/dev/null | tr '\\n' ','); "
            "echo WM=$(DISPLAY=:0 xprop -root _NET_SUPPORTING_WM_CHECK 2>/dev/null | head -n1); "
            "echo WINS=$(DISPLAY=:0 wmctrl -l 2>/dev/null | wc -l); "
            "echo OOBE_MARKER=$(test -f /home/winly/.config/winly/oobe-done && echo yes || echo no); "
            "echo SDDM_CONF=$(grep -hE '^(User|Session)=' /etc/sddm.conf /etc/sddm.conf.d/*.conf 2>/dev/null | tr '\\n' '|'); "
            "echo LIVE_LOG=$(tail -n 3 /var/log/live/config.log 2>/dev/null | tr '\\n' '|'); "
            "echo SESSION_LOG=$(tail -n 10 /home/winly/.cache/winly-session.log 2>/dev/null | tr '\\n' '|'); "
            "echo JOURNAL=$(journalctl -b -p err --no-pager 2>/dev/null | tail -n 12 | tr '\\n' '|'); "
            "echo '===WINLY-SMOKE-END==='\n"
        )
        while time.time() < deadline:
            if proc.poll() is not None:
                break
            now = time.time()
            chunks: list[bytes] = []
            try:
                readable, _, _ = select.select([serial, monitor], [], [], 0.5)
            except (OSError, ValueError):
                break
            for sock in readable:
                try:
                    data = sock.recv(65536)
                except BlockingIOError:
                    continue
                except OSError:
                    continue
                if not data:
                    continue
                if sock is serial:
                    chunks.append(data)
                    transcript.extend(data)
                    serial_log.write(data)
                    serial_log.flush()
                # Drain QEMU monitor output only.
            joined = b"".join(chunks).decode("utf-8", "replace")
            text_all = transcript.decode("utf-8", "replace")
            low_all = text_all.lower()
            if not boot_seen and any(token in low_all for token in ("linux version", "systemd[1]", "winly login", "root@winly")):
                boot_seen = True
                print(f">>> [{mode}] kernel/userspace output seen ({now - started:.0f}s)", flush=True)
            if login_seen_at is None and "winly login:" in low_all:
                login_seen_at = now
                print(f">>> [{mode}] getty auto-login prompt seen ({now - started:.0f}s)", flush=True)
            if login_seen_at is not None and stage == "boot" and not nudged and now - login_seen_at > 4:
                send_shell("")
                nudged = True

            if stage == "boot" and re.search(r"root@winly:[^\r\n]*#", text_all):
                stage = "stty"
                stage_at = now
                send_shell("stty -echo")
                print(f">>> [{mode}] serial root shell prompt is ready ({now - started:.0f}s after QEMU start)", flush=True)

            if stage == "stty" and now - stage_at >= 1.5:
                initial_end_count = text_all.count("===WINLY-SMOKE-END===")
                send_shell(commands)
                attempts += 1
                stage = "checks"
                stage_at = now
                print(f">>> [{mode}] smoke checks sent (attempt {attempts})", flush=True)

            if stage == "checks":
                end_count = text_all.count("===WINLY-SMOKE-END===")
                if end_count > initial_end_count and "===WINLY-SMOKE===" in text_all and "\nSDDM=" in text_all.rsplit("===WINLY-SMOKE===", 1)[1]:
                    block = text_all.rsplit("===WINLY-SMOKE===", 1)[1].split("===WINLY-SMOKE-END===", 1)[0]
                    checks_text = block
                    sddm_ok = "SDDM=active" in block
                    procs = 0
                    installer_procs = 0
                    for line in block.splitlines():
                        stripped = line.strip()
                        if stripped.startswith("SHELL_PROCS="):
                            try:
                                procs = int(stripped.split("=", 1)[1].strip())
                            except ValueError:
                                procs = 0
                        if stripped.startswith("INSTALLER_PROCS="):
                            try:
                                installer_procs = int(stripped.split("=", 1)[1].strip())
                            except ValueError:
                                installer_procs = 0
                    hub_ok_attempt = "HUB=/usr/bin/winly-hub" in block
                    # Live-режим Winly 1.0 загружается сразу в полноэкранный установщик
                    # (без оболочки рабочего стола), поэтому ждём процесс установщика.
                    if sddm_ok and installer_procs >= 1 and hub_ok_attempt:
                        ok = True
                        checks_done = True
                        print(f">>> [{mode}] smoke checks passed on attempt {attempts}", flush=True)
                        break
                    print(
                        f">>> [{mode}] attempt {attempts}: sddm={sddm_ok} installer_procs={installer_procs} shell_procs={procs} hub={hub_ok_attempt}",
                        flush=True,
                    )
                    if attempts < 8 and now - stage_at < 40:
                        time.sleep(10)
                        initial_end_count = text_all.count("===WINLY-SMOKE-END===")
                        send_shell(commands)
                        attempts += 1
                        stage_at = time.time()
                        print(f">>> [{mode}] smoke checks resent (attempt {attempts})", flush=True)
                    else:
                        checks_done = True
                        break
                elif now - stage_at > 45:
                    print(f">>> [{mode}] attempt {attempts}: no smoke response within 45s", flush=True)
                    if attempts < 8:
                        initial_end_count = text_all.count("===WINLY-SMOKE-END===")
                        send_shell(commands)
                        attempts += 1
                        stage_at = now
                        print(f">>> [{mode}] smoke checks resent after timeout (attempt {attempts})", flush=True)
                    else:
                        checks_done = True
                        break

            # Press Enter on the firmware/bootloader menu until the kernel is booting.
            if not boot_seen and now - last_enter > 5:
                monitor_cmd("sendkey ret")
                last_enter = now
            if stage == "boot" and now - last_keepalive > 25:
                print(f">>> [{mode}] waiting for serial root shell ({now - started:.0f}s, boot_seen={boot_seen})", flush=True)
                last_keepalive = now

        text = transcript.decode("utf-8", "replace")
        try:
            monitor_cmd("screendump " + str(screenshot_path))
            time.sleep(1)
        except Exception:
            pass
        print(f">>> [{mode}] boot finished after {time.time() - started:.0f}s", flush=True)
        tail = text[-6000:]
        print("----- serial tail -----")
        print(tail)
        print("----- end serial tail -----")
        if not checks_text and "===WINLY-SMOKE===" in text:
            checks_text = text.rsplit("===WINLY-SMOKE===", 1)[1].split("===WINLY-SMOKE-END===", 1)[0]
        if checks_text:
            print("----- smoke checks -----")
            print(checks_text)
            print("----- end smoke checks -----")
        print(f">>> [{mode}] RESULT: ok={ok} checks_done={checks_done} attempts={attempts}")
        if not ok:
            # Print late serial output to help debugging.
            print(text[-5000:])
            return 1
        try:
            send_shell("poweroff")
            proc.wait(timeout=45)
        except Exception:
            pass
        return 0
    finally:
        try:
            if serial is not None:
                serial.close()
            if monitor is not None:
                monitor.close()
        except Exception:
            pass
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except Exception:
                proc.kill()
        qemu_log.close()
        serial_log.close()
        print(f">>> [{mode}] serial log: {serial_log_path}")
        print(f">>> [{mode}] qemu log: {qemu_log_path}")
        if screenshot_path.exists():
            print(f">>> [{mode}] screendump: {screenshot_path} ({screenshot_path.stat().st_size} bytes)")
            docs_dir = pathlib.Path(__file__).resolve().parent.parent / "build" / "smoke"
            docs_dir.mkdir(parents=True, exist_ok=True)
            try:
                from PIL import Image
                Image.open(screenshot_path).save(docs_dir / f"winly-{mode}.png")
                print(f">>> [{mode}] screenshot saved: {docs_dir / f'winly-{mode}.png'}")
            except Exception as exc:
                print(f">>> [{mode}] screenshot conversion skipped: {exc}")


if __name__ == "__main__":
    raise SystemExit(main())

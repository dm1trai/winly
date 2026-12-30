#!/usr/bin/env python3
"""Winly notification daemon: freedesktop Notifications -> runtime JSON for Electron shell."""
from __future__ import annotations

import json
import os
import pathlib
import sys
import time

import gi

gi.require_version("Gio", "2.0")
from gi.repository import Gio, GLib  # noqa: E402

XML = """
<node>
  <interface name="org.freedesktop.Notifications">
    <method name="Notify">
      <arg type="s" name="app_name" direction="in"/>
      <arg type="u" name="replaces_id" direction="in"/>
      <arg type="s" name="app_icon" direction="in"/>
      <arg type="s" name="summary" direction="in"/>
      <arg type="s" name="body" direction="in"/>
      <arg type="as" name="actions" direction="in"/>
      <arg type="a{sv}" name="hints" direction="in"/>
      <arg type="i" name="expire_timeout" direction="in"/>
      <arg type="u" name="id" direction="out"/>
    </method>
    <method name="CloseNotification">
      <arg type="u" name="id" direction="in"/>
    </method>
    <method name="GetCapabilities">
      <arg type="as" name="capabilities" direction="out"/>
    </method>
    <method name="GetServerInformation">
      <arg type="s" name="name" direction="out"/>
      <arg type="s" name="vendor" direction="out"/>
      <arg type="s" name="version" direction="out"/>
      <arg type="s" name="spec_version" direction="out"/>
    </method>
    <signal name="NotificationClosed">
      <arg type="u" name="id"/>
      <arg type="u" name="reason"/>
    </signal>
    <signal name="ActionInvoked">
      <arg type="u" name="id"/>
      <arg type="s" name="action_key"/>
    </signal>
  </interface>
  <interface name="org.winly.Notifications">
    <method name="ClearAll"/>
  </interface>
</node>
"""


def runtime_file() -> pathlib.Path:
    runtime = os.environ.get("XDG_RUNTIME_DIR") or f"/tmp/winly-runtime-{os.getuid()}"
    directory = pathlib.Path(runtime) / "winly"
    directory.mkdir(parents=True, exist_ok=True)
    return directory / "notifications.json"


class NotificationStore:
    def __init__(self) -> None:
        self.path = runtime_file()
        self.items: list[dict] = []
        self.next_id = 1
        self._load()

    def _load(self) -> None:
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            if isinstance(data, list):
                self.items = [item for item in data if isinstance(item, dict)][-80:]
                self.next_id = max([int(item.get("id", 0)) for item in self.items] + [0]) + 1
        except Exception:
            self.items = []

    def _save(self) -> None:
        try:
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps(self.items[-80:], ensure_ascii=False), encoding="utf-8")
            os.replace(tmp, self.path)
        except Exception as exc:
            print(f"notifyd: save failed: {exc}", file=sys.stderr, flush=True)


store = NotificationStore()


class Notifications:
    def __init__(self) -> None:
        self.exported = None

    def Notify(self, app_name, replaces_id, app_icon, summary, body, actions, hints, expire_timeout):
        now = int(time.time() * 1000)
        try:
            replaces = int(replaces_id)
        except Exception:
            replaces = 0
        item = None
        if replaces:
            for existing in store.items:
                if int(existing.get("id", 0)) == replaces:
                    item = existing
                    break
        if item is None:
            item = {"id": store.next_id}
            store.next_id += 1
            store.items.append(item)
        item.update(
            {
                "appName": str(app_name or "Уведомление"),
                "summary": str(summary or ""),
                "body": str(body or ""),
                "icon": str(app_icon or ""),
                "timestamp": now,
            }
        )
        store.items = store.items[-80:]
        store._save()
        return int(item["id"])

    def CloseNotification(self, notification_id):
        target = int(notification_id)
        remaining = []
        closed = False
        for item in store.items:
            if int(item.get("id", 0)) == target:
                closed = True
            else:
                remaining.append(item)
        store.items = remaining
        store._save()
        if closed and self.exported is not None:
            try:
                self.exported.emit_signal("NotificationClosed", GLib.Variant("(uu)", (target, 3)))
            except Exception as exc:
                print(f"notifyd: signal failed: {exc}", file=sys.stderr, flush=True)

    def GetCapabilities(self):
        return ["body", "body-markup", "icon-static", "persistence"]

    def GetServerInformation(self):
        return ("Winly Notifications", "Winly", "1.0.0", "1.2")

    def ClearAll(self):
        ids = [int(item.get("id", 0)) for item in store.items]
        store.items = []
        store._save()
        if self.exported is not None:
            for item_id in ids:
                try:
                    self.exported.emit_signal("NotificationClosed", GLib.Variant("(uu)", (item_id, 2)))
                except Exception:
                    pass


def on_bus_acquired(connection, _name):
    try:
        handler = Notifications()
        exported = Gio.DBusExportedObject.wrapJSObject(XML, handler)
        handler.exported = exported
        path = "/org/freedesktop/Notifications"
        if hasattr(exported, "export"):
            exported.export(connection, path)
        else:
            exported.register(connection, path)
        store._save()
    except Exception as exc:
        print(f"notifyd: export failed: {exc}", file=sys.stderr, flush=True)


def main() -> int:
    Gio.bus_own_name(
        Gio.BusType.SESSION,
        "org.freedesktop.Notifications",
        Gio.BusNameOwnerFlags.ALLOW_REPLACEMENT | Gio.BusNameOwnerFlags.REPLACE,
        on_bus_acquired,
        None,
        None,
    )
    loop = GLib.MainLoop()
    try:
        loop.run()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

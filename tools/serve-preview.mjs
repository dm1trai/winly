#!/usr/bin/env node
// Tiny local static server for the built shell and Hub previews.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const roots = {
  "/shell/": path.join(ROOT, "apps", "shell", "dist"),
  "/hub/": path.join(ROOT, "apps", "hub", "dist"),
};
const mime = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png",
  ".wav": "audio/wav", ".json": "application/json",
};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  const prefix = Object.keys(roots).find((key) => url.pathname.startsWith(key));
  if (!prefix) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><meta charset="utf-8"><title>Winly previews</title>
      <body style="font-family:system-ui;padding:32px;background:#101827;color:#e9f1ff">
      <h1>Winly UI preview</h1>
      <p><a style="color:#6fc7ff" href="/shell/index.html?surface=preview&edition=11&mode=dark&overlay=start">Winly 11 shell — Start</a></p>
      <p><a style="color:#6fc7ff" href="/shell/index.html?surface=preview&edition=10&mode=light&overlay=start">Winly 10 shell — Start</a></p>
      <p><a style="color:#6fc7ff" href="/hub/index.html?mode=settings&section=appearance&edition=11&color=dark">Winly Settings</a></p>
      <p><a style="color:#6fc7ff" href="/hub/index.html?mode=terminal&edition=11&color=dark">Winly Terminal</a></p>
      <p><a style="color:#6fc7ff" href="/hub/index.html?mode=installer&edition=11&color=dark">Winly Installer</a></p>
      <p><a style="color:#6fc7ff" href="/hub/index.html?mode=oobe&edition=11&color=dark">Winly OOBE</a></p>`);
    return;
  }
  let rel = decodeURIComponent(url.pathname.slice(prefix.length)) || "index.html";
  if (rel === "/") rel = "index.html";
  const base = roots[prefix];
  const file = path.resolve(base, rel);
  if (!file.startsWith(base + path.sep) && file !== base) { res.writeHead(403); res.end(); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
  res.writeHead(200, { "Content-Type": mime[path.extname(file).toLowerCase()] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
const port = Number(process.env.PORT || 4173);
server.listen(port, "127.0.0.1", () => console.log(`Winly UI preview: http://127.0.0.1:${port}/`));

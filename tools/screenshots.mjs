#!/usr/bin/env node
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "docs", "screenshots");
fs.mkdirSync(OUT, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".wav": "audio/wav",
  ".json": "application/json",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

const roots = {
  "/shell/": path.join(ROOT, "apps", "shell", "dist"),
  "/hub/": path.join(ROOT, "apps", "hub", "dist"),
};

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    const prefix = Object.keys(roots).find((key) => url.pathname.startsWith(key));
    if (!prefix) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    let rel = decodeURIComponent(url.pathname.slice(prefix.length));
    if (!rel || rel === "/") rel = "index.html";
    const base = roots[prefix];
    const file = path.resolve(base, rel);
    if (!file.startsWith(base + path.sep) && file !== base) {
      res.writeHead(403);
      res.end("forbidden");
      return;
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    fs.createReadStream(file).pipe(res);
  } catch (error) {
    res.writeHead(500);
    res.end(String(error));
  }
});

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate));
}

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;
const chrome = findChrome();
if (!chrome) throw new Error("Chrome/Chromium not found; set CHROME_PATH");
const browser = await chromium.launch({
  executablePath: chrome,
  headless: true,
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--disable-dev-shm-usage"],
});
const allErrors = [];
const results = [];

async function newPage(viewport) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  page.on("pageerror", (error) => allErrors.push(`pageerror: ${error}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !/favicon|404 \(Not Found\)/.test(message.text())) {
      allErrors.push(`console: ${message.text()}`);
    }
  });
  return page;
}

async function openApp(kind, params, viewport) {
  const page = await newPage(viewport);
  const query = new URLSearchParams(params).toString();
  const url = `${base}/${kind}/index.html?${query}`;
  await page.goto(url, { waitUntil: "load" });
  await page.waitForTimeout(450);
  return page;
}

async function snap(page, name, wait = 350) {
  await page.waitForTimeout(wait);
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file });
  const size = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
    sh: document.documentElement.scrollHeight,
    ch: document.documentElement.clientHeight,
  }));
  results.push({ name, overflowX: size.sw > size.cw + 1, size });
  console.log(`screenshot ${name}.png`);
}

async function shellShot(name, params) {
  const page = await openApp("shell", { surface: "preview", ...params }, { width: 1920, height: 1080 });
  await snap(page, name, 550);
  await page.close();
}

async function hubShot(name, params, viewport = { width: 1440, height: 900 }) {
  const page = await openApp("hub", params, viewport);
  await snap(page, name, 500);
  await page.close();
}

try {
  // Shell previews
  await shellShot("win11-dark-start", { edition: "11", mode: "dark", overlay: "start" });
  await shellShot("win11-light-start", { edition: "11", mode: "light", overlay: "start" });
  await shellShot("win11-dark-desktop", { edition: "11", mode: "dark", overlay: "none" });
  await shellShot("win11-light-desktop", { edition: "11", mode: "light", overlay: "none" });
  await shellShot("win11-dark-quicksettings", { edition: "11", mode: "dark", overlay: "quicksettings" });
  await shellShot("win11-dark-calendar", { edition: "11", mode: "dark", overlay: "calendar" });
  await shellShot("win11-dark-taskview", { edition: "11", mode: "dark", overlay: "taskview" });
  await shellShot("win11-dark-snap", { edition: "11", mode: "dark", overlay: "snap" });
  await shellShot("win11-dark-run", { edition: "11", mode: "dark", overlay: "run" });
  await shellShot("win11-dark-quicklink", { edition: "11", mode: "dark", overlay: "quicklink" });
  await shellShot("win11-aurora-start", { edition: "11", mode: "dark", overlay: "start", wallpaper: "aurora-bloom" });
  await shellShot("win10-dark-start", { edition: "10", mode: "dark", overlay: "start" });
  await shellShot("win10-light-start", { edition: "10", mode: "light", overlay: "start" });
  await shellShot("win10-dark-desktop", { edition: "10", mode: "dark", overlay: "none" });
  await shellShot("win10-light-desktop", { edition: "10", mode: "light", overlay: "none" });
  await shellShot("win10-dark-actioncenter", { edition: "10", mode: "dark", overlay: "actioncenter" });
  await shellShot("win10-light-actioncenter", { edition: "10", mode: "light", overlay: "actioncenter" });
  await shellShot("win10-dark-snap", { edition: "10", mode: "dark", overlay: "snap" });
  await shellShot("win10-dark-taskview", { edition: "10", mode: "dark", overlay: "taskview" });

  // Hub: Settings pages
  const pages = [
    ["appearance", "hub-win11-dark-appearance"],
    ["sound", "hub-win11-dark-sound"],
    ["display", "hub-win11-dark-display"],
    ["network", "hub-win11-dark-network"],
    ["power", "hub-win11-dark-power"],
    ["account", "hub-win11-dark-account"],
    ["about", "hub-win11-dark-about"],
    ["store", "hub-win11-dark-store"],
    ["components", "hub-win11-dark-components"],
    ["updates", "hub-win11-dark-updates"],
    ["deb", "hub-win11-dark-deb"],
  ];
  for (const [section, name] of pages) {
    await hubShot(name, { mode: "settings", section, edition: "11", color: "dark" });
  }
  await hubShot("hub-win11-light-store", { mode: "store", section: "store", edition: "11", color: "light" });
  await hubShot("hub-win10-light-appearance", { mode: "settings", section: "appearance", edition: "10", color: "light" });
  await hubShot("hub-win10-dark-store", { mode: "store", section: "store", edition: "10", color: "dark" });
  await hubShot("hub-win10-dark-appearance", { mode: "settings", section: "appearance", edition: "10", color: "dark" });

  // Hub: theme switch via UI
  {
    const page = await openApp("hub", { mode: "settings", section: "appearance", edition: "11", color: "light" }, { width: 1440, height: 900 });
    await page.getByRole("radio", { name: /Winly 10/ }).click();
    await page.waitForTimeout(500);
    const rootClass = await page.locator(".hub-root").getAttribute("class");
    if (!rootClass?.includes("ed-10")) allErrors.push(`theme switch failed: ${rootClass}`);
    await snap(page, "hub-win10-light-appearance-ui");
    await page.close();
  }

  // Hub: .deb installer interactive preview
  {
    const page = await openApp("hub", { mode: "deb-installer", edition: "11", color: "dark" }, { width: 1100, height: 780 });
    const browse = page.getByRole("button", { name: /Обзор|Выбрать/i }).first();
    if (await browse.count()) {
      await browse.click();
      await page.waitForTimeout(650);
    }
    await snap(page, "hub-win11-deb-installer", 450);
    await page.close();
  }

  // Hub: installer wizard steps
  {
    const page = await openApp("hub", { mode: "installer", edition: "11", color: "dark" }, { width: 1240, height: 860 });
    await snap(page, "hub-installer-1-appearance", 500);
    const next = page.getByRole("button", { name: "Далее" }).first();
    if (await next.count()) {
      await next.click();
      await page.waitForTimeout(550);
      const disk = page.locator(".installer-disk").first();
      if (await disk.count()) await disk.click();
      const check = page.locator(".installer-confirm-check input");
      if (await check.count()) await check.check();
      await snap(page, "hub-installer-2-disk", 350);
    }
    await page.close();
  }

  // Hub: OOBE
  {
    const page = await openApp("hub", { mode: "oobe", edition: "11", color: "dark" }, { width: 1280, height: 840 });
    await snap(page, "hub-oobe-1-welcome", 450);
    const start = page.getByRole("button", { name: /Начать настройку/ });
    if (await start.count()) {
      await start.click();
      await page.waitForTimeout(650);
      await snap(page, "hub-oobe-2-network", 350);
      const next = page.getByRole("button", { name: "Далее" }).first();
      if (await next.count()) {
        await next.click();
        await page.waitForTimeout(450);
        await snap(page, "hub-oobe-3-account", 350);
      }
    }
    await page.close();
  }

  // Hub: terminal
  {
    const page = await openApp("hub", { mode: "terminal", edition: "11", color: "dark" }, { width: 1360, height: 860 });
    await page.waitForTimeout(1300);
    await snap(page, "hub-terminal", 300);
    await page.close();
  }
  {
    const page = await openApp("hub", { mode: "terminal", edition: "10", color: "light" }, { width: 1360, height: 860 });
    await page.waitForTimeout(1100);
    await snap(page, "hub-terminal-win10", 250);
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}

console.log("screenshots complete:", results.length);
const overflowing = results.filter((r) => r.overflowX);
if (overflowing.length) console.log("horizontal overflow:", overflowing.map((r) => r.name));
if (allErrors.length) {
  console.log("ERRORS:");
  for (const error of [...new Set(allErrors)]) console.log(" -", error);
  process.exitCode = 1;
}

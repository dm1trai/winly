import { chromium } from "playwright-core";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const shots = path.join(here, "shots");
const url = process.env.TM_URL || "http://127.0.0.1:5199/.tm-harness/index.html";
const scenario = process.argv[2] || "main";

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, locale: "ru-RU" });
const page = await context.newPage();
const logs = [];
page.on("console", (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));

async function shot(name) {
  await page.screenshot({ path: path.join(shots, `${name}.png`) });
}

if (scenario === "main") {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForSelector(".xterm");
  await page.waitForTimeout(700);
  await shot("01-main-1280");

  // metrics
  const metrics = await page.evaluate(() => {
    const de = document.documentElement;
    const q = (s) => document.querySelector(s);
    const rect = (s) => {
      const el = q(s);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    };
    const xterm = q(".xterm");
    const scroller = q(".xterm-scrollable-element");
    return {
      viewport: [window.innerWidth, window.innerHeight],
      docScroll: [de.scrollWidth, de.scrollHeight],
      bodyScroll: [document.body.scrollWidth, document.body.scrollHeight],
      root: rect(".terminal-mode"),
      header: rect(".tm-header"),
      stage: rect(".tm-stage"),
      card: rect(".tm-terminal-card"),
      memory: rect(".tm-memory"),
      host: rect(".tm-term-host"),
      status: rect(".tm-status"),
      xterm: rect(".xterm"),
      viewportEl: rect(".xterm-viewport"),
      scrollerBg: scroller ? getComputedStyle(scroller).backgroundColor : null,
      viewportBg: q(".xterm-viewport") ? getComputedStyle(q(".xterm-viewport")).backgroundColor : null,
      statusText: q(".tm-status")?.textContent,
      tabs: [...document.querySelectorAll(".tm-tab-item")].map((el) => el.textContent),
      cards: document.querySelectorAll(".tm-cmd").length,
      stats: [...document.querySelectorAll(".tm-stat")].map((el) => el.textContent),
      favs: [...document.querySelectorAll(".tm-cmd.is-fav .tm-cmd-text")].map((el) => el.textContent),
      order: [...document.querySelectorAll(".tm-cmd .tm-cmd-text")].map((el) => el.textContent),
      xtermText: q(".xterm-rows")?.textContent?.slice(0, 120),
    };
  });
  console.log(JSON.stringify(metrics, null, 1));
  console.log("LOGS:", logs.join("\n"));
} else if (scenario === "interact") {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForSelector(".xterm");
  await page.waitForTimeout(600);
  await page.click(".tm-term-host");
  await page.keyboard.type("help");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(350);
  await shot("10-typed-help");
  // new tab via button
  await page.click(".tm-newtab");
  await page.waitForTimeout(500);
  await shot("11-new-tab");
  // type in second tab
  await page.keyboard.type("uname -a");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  // keyboard shortcut new tab
  await page.keyboard.press("Control+Shift+T");
  await page.waitForTimeout(450);
  // switch to first tab
  await page.click(".tm-tab-item:nth-child(1) .tm-tab");
  await page.waitForTimeout(350);
  const tabsAfter = await page.evaluate(() => ({
    tabs: [...document.querySelectorAll(".tm-tab-item")].map((el) => ({ text: el.textContent, active: el.classList.contains("is-active") })),
    visiblePanes: [...document.querySelectorAll(".tm-pane")].map((el) => ({ active: el.classList.contains("is-active"), display: getComputedStyle(el).display })),
    status: document.querySelector(".tm-status-dims")?.textContent,
    rows: [...document.querySelectorAll(".tm-pane.is-active .xterm-rows")].map((el) => el.textContent?.slice(0, 100)),
  }));
  console.log("AFTER TABS", JSON.stringify(tabsAfter));
  await shot("12-first-tab-active");
  // memory: insert into terminal
  await page.click(".tm-cmd:nth-child(1) .tm-cmd-actions .tm-btn-ghost");
  await page.waitForTimeout(300);
  await shot("13-inserted");
  const inserted = await page.evaluate(() => document.querySelector(".tm-pane.is-active .xterm-rows")?.textContent?.slice(-160));
  console.log("INSERTED:", JSON.stringify(inserted));
  // run
  await page.click(".tm-cmd:nth-child(1) .tm-cmd-actions .tm-btn-accent");
  await page.waitForTimeout(500);
  await shot("14-ran-command");
  const ran = await page.evaluate(() => document.querySelector(".tm-pane.is-active .xterm-rows")?.textContent?.slice(-220));
  console.log("RAN:", JSON.stringify(ran));
  // search
  await page.fill(".tm-search-input", "git");
  await page.waitForTimeout(250);
  const search = await page.evaluate(() => [...document.querySelectorAll(".tm-cmd .tm-cmd-text")].map((el) => el.textContent));
  console.log("SEARCH git:", JSON.stringify(search));
  await shot("15-search");
  // no results
  await page.fill(".tm-search-input", "zzzzz");
  await page.waitForTimeout(200);
  await shot("16-search-empty");
  await page.fill(".tm-search-input", "");
  await page.waitForTimeout(200);
  // sort recent
  await page.click('.tm-sort-btn:nth-child(2)');
  await page.waitForTimeout(250);
  const recent = await page.evaluate(() => [...document.querySelectorAll(".tm-cmd")].map((el) => ({ cmd: el.querySelector(".tm-cmd-text")?.textContent, time: el.querySelector(".tm-cmd-time")?.textContent, fav: el.classList.contains("is-fav") })));
  console.log("RECENT:", JSON.stringify(recent));
  await shot("17-recent");
  // toggle favorite on first non fav card
  await page.click('.tm-sort-btn:nth-child(1)');
  await page.waitForTimeout(200);
  const before = await page.evaluate(() => [...document.querySelectorAll(".tm-cmd")].map((el) => el.querySelector(".tm-cmd-text")?.textContent));
  console.log("FREQUENT order:", JSON.stringify(before));
  await page.click(".tm-cmd:nth-child(2) .tm-cmd-star");
  await page.waitForTimeout(250);
  const after = await page.evaluate(() => [...document.querySelectorAll(".tm-cmd")].map((el) => el.querySelector(".tm-cmd-text")?.textContent));
  console.log("AFTER STAR order:", JSON.stringify(after));
  await shot("18-favorite-toggled");
  // clear history: 1st click then wait > 4s to test reset
  await page.click(".tm-clear-history");
  await page.waitForTimeout(200);
  await shot("19-clear-confirm");
  await page.waitForTimeout(4300);
  const reset = await page.evaluate(() => document.querySelector(".tm-clear-history")?.textContent);
  console.log("AFTER 4.3s:", JSON.stringify(reset));
  // click twice to confirm
  await page.click(".tm-clear-history");
  await page.waitForTimeout(150);
  await page.click(".tm-clear-history");
  await page.waitForTimeout(500);
  await shot("20-history-cleared");
  const cleared = await page.evaluate(() => ({ cards: document.querySelectorAll(".tm-cmd").length, state: document.querySelector(".tm-mem-state")?.textContent, stats: [...document.querySelectorAll(".tm-stat")].map((el) => el.textContent), disabled: document.querySelector(".tm-clear-history")?.disabled }));
  console.log("CLEARED:", JSON.stringify(cleared));
  // close tabs down to one
  await page.click(".tm-tab-item:nth-child(3) .tm-tab-close");
  await page.waitForTimeout(350);
  await page.click(".tm-tab-item:nth-child(2) .tm-tab-close");
  await page.waitForTimeout(500);
  const tabsEnd = await page.evaluate(() => ({ tabs: [...document.querySelectorAll(".tm-tab-item")].map((el) => el.textContent), closeDisabled: document.querySelector(".tm-tab-close")?.disabled, status: document.querySelector(".tm-status-dims")?.textContent, panes: document.querySelectorAll(".tm-pane").length }));
  console.log("TABS END:", JSON.stringify(tabsEnd));
  await shot("21-one-tab");
  console.log("LOGS:", logs.join("\n"));
} else if (scenario === "variants") {
  // edition 10
  await page.goto(url + "?edition=10", { waitUntil: "networkidle" });
  await page.waitForSelector(".xterm");
  await page.waitForTimeout(700);
  await shot("30-ed10");
  // accent change
  await page.goto(url + "?accent=%23ffb900", { waitUntil: "networkidle" });
  await page.waitForSelector(".xterm");
  await page.waitForTimeout(700);
  await shot("31-amber");
  // 980px wide
  await page.setViewportSize({ width: 980, height: 800 });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForSelector(".xterm");
  await page.waitForTimeout(700);
  await shot("32-980");
  const m980 = await page.evaluate(() => ({ mem: document.querySelector(".tm-memory")?.getBoundingClientRect().width, sw: document.documentElement.scrollWidth, stage: document.querySelector(".tm-stage")?.getBoundingClientRect().width }));
  console.log("980:", JSON.stringify(m980));
  // 760px wide
  await page.setViewportSize({ width: 760, height: 800 });
  await page.waitForTimeout(600);
  await shot("33-760");
  const m760 = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, cols: document.querySelector(".tm-status-dims")?.textContent }));
  console.log("760:", JSON.stringify(m760));
  console.log("LOGS:", logs.join("\n"));
} else if (scenario === "get") {
  await page.goto(url + (process.argv[3] || ""), { waitUntil: "networkidle" });
  await page.waitForSelector(".xterm");
  await page.waitForTimeout(900);
  await shot(process.argv[4] || "screenshot");
  console.log("LOGS:", logs.join("\n"));
}

await browser.close();

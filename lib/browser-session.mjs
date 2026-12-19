import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT } from "./env.mjs";

const DISPLAY = ":99";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let xvfb = null;
let chrome = null;
let conn = null;
let connKey = null;
let challenge = null;

export const getChallenge = () => challenge;
export const setChallenge = (page) => { challenge = { page, since: Date.now() }; };
export const clearChallenge = () => { challenge = null; };

function findChrome() {
  const candidates = process.platform === "win32"
    ? [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"]
    : ["/opt/google/chrome/chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"];
  for (const c of candidates) if (c && existsSync(c)) return c;
  throw new Error("Chrome not found - set CHROME_PATH");
}

/**
 * Launches a real Chrome (not Playwright-launched, so no automation flags) against a persistent
 * profile and connects over CDP. On a headless Linux host it runs under Xvfb. One browser at a
 * time per process: asking for a different profile closes the current one first.
 */
export async function ensureBrowser({ profile, port }) {
  const profileDir = resolve(ROOT, "data", profile);
  const key = profile + ":" + port;
  if (conn && connKey === key) return conn;
  await closeBrowser();
  mkdirSync(profileDir, { recursive: true });

  const env = { ...process.env };
  if (process.platform === "linux" && !env.DISPLAY) {
    if (!xvfb && !existsSync("/tmp/.X11-unix/X99")) {
      xvfb = spawn("Xvfb", [DISPLAY, "-screen", "0", "1280x900x24"], { stdio: "ignore" });
      await sleep(900);
    }
    env.DISPLAY = DISPLAY;
  }

  chrome = spawn(findChrome(), [
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${port}`,
    "--no-first-run", "--no-default-browser-check",
    "--window-size=1200,850", "--window-position=0,0",
    "about:blank",
  ], { stdio: "ignore", env });

  const { chromium } = await import("playwright");
  let lastErr;
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    try {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
      const context = browser.contexts()[0] || await browser.newContext();
      const page = context.pages()[0] || await context.newPage();
      // Do not call page.setViewportSize here: the emulated viewport does not match the real window
      // under Xvfb, and forwarded clicks then land at the wrong spot.
      conn = { browser, context, page };
      connKey = key;
      return conn;
    } catch (e) { lastErr = e; }
  }
  try { chrome.kill(); } catch { /* already gone */ }
  chrome = null;
  throw new Error("Chrome did not start: " + (lastErr?.message || "unknown"));
}

export async function closeBrowser() {
  challenge = null;
  try { await conn?.browser?.close(); } catch { /* already gone */ }
  conn = null;
  connKey = null;
  try { chrome?.kill(); } catch { /* already gone */ }
  chrome = null;
}

export async function challengeScreenshot() {
  if (!challenge) return null;
  return challenge.page.screenshot({ type: "jpeg", quality: 70 });
}

export async function clickChallenge(x, y) {
  if (!challenge) throw new Error("no challenge is active");
  await challenge.page.mouse.click(Number(x), Number(y));
}

export async function reloadChallenge() {
  if (challenge) await challenge.page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
}

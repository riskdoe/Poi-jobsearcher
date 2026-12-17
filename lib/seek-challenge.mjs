import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { ROOT } from "./env.mjs";

const PROFILE = resolve(ROOT, "data/seek-profile");
const PORT = 9333;
const DISPLAY = ":99";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let xvfb = null;
let chrome = null;
let conn = null;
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
 * A real Chrome (not Playwright-launched, so no automation flags), driven over CDP. On a headless
 * Linux host it runs under Xvfb; the scan page streams screenshots and forwards clicks.
 */
export async function ensureSeekBrowser() {
  if (conn) return conn;
  mkdirSync(PROFILE, { recursive: true });

  const env = { ...process.env };
  if (process.platform === "linux" && !env.DISPLAY) {
    if (!xvfb) {
      xvfb = spawn("Xvfb", [DISPLAY, "-screen", "0", "1280x900x24"], { stdio: "ignore" });
      await sleep(900);
    }
    env.DISPLAY = DISPLAY;
  }

  chrome = spawn(findChrome(), [
    `--user-data-dir=${PROFILE}`,
    `--remote-debugging-port=${PORT}`,
    "--no-first-run", "--no-default-browser-check",
    "--window-size=1200,850", "--window-position=0,0",
    "about:blank",
  ], { stdio: "ignore", env });

  const { chromium } = await import("playwright");
  let lastErr;
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    try {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
      const context = browser.contexts()[0] || await browser.newContext();
      const page = context.pages()[0] || await context.newPage();
      // Do not call page.setViewportSize here: the emulated viewport does not match the real window
      // under Xvfb, and forwarded clicks then land at the wrong spot.
      conn = { browser, context, page };
      return conn;
    } catch (e) { lastErr = e; }
  }
  throw new Error("Chrome did not start: " + (lastErr?.message || "unknown"));
}

export async function closeSeekBrowser() {
  challenge = null;
  try { await conn?.browser?.close(); } catch { /* already gone */ }
  conn = null;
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
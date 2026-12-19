import { ensureBrowser, closeBrowser } from "../lib/browser-session.mjs";

// Opens the real Chrome used by the Indeed adapter so a check can be cleared by hand.
const { page } = await ensureBrowser({ profile: "indeed-profile", port: 9334 });
await page.goto("https://nz.indeed.com/jobs?q=developer&l=Wellington", { waitUntil: "domcontentloaded" }).catch(() => {});
console.log("A Chrome window is open on nz.indeed.com. Clear any verification check, then wait for the window to close.");
await new Promise((r) => setTimeout(r, 120000));
await closeBrowser();

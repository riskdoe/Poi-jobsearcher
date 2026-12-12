import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { DatabaseSync } from "node:sqlite";

// Regenerate the README screenshots from the running app.
const BASE = process.env.BASE_URL || "http://localhost:5175";
const OUT = "docs/screenshots";
mkdirSync(OUT, { recursive: true });

const db = new DatabaseSync("data/jobs.db");
const job = db.prepare("select id from jobs where active = 1 order by score desc limit 1").get();
const cv = db.prepare("select id from documents where kind = 'cv' order by id desc limit 1").get();
if (!job) throw new Error("no jobs in the database - run a scan first");

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 880 }, locale: "en-NZ" });

async function shot(path, file, prepare) {
  await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 30000 });
  if (prepare) await prepare();
  await page.screenshot({ path: `${OUT}/${file}` });
  console.log("wrote", `${OUT}/${file}`);
}

await shot("/", "jobs.png", async () => {
  // Keep the personal suburb out of screenshots.
  await page.evaluate(() => {
    const line = [...document.querySelectorAll("main p.muted")].find((p) => / listings/.test(p.textContent));
    if (line) line.textContent = line.textContent.split("·")[0].trim() + " · Wellington region and NZ remote";
  });
});

await shot("/job/" + encodeURIComponent(job.id), "job.png");

await shot("/stats", "stats.png");

if (cv) {
  await shot("/doc/" + cv.id, "cv.png", async () => {
    // The screenshot is illustrative: no real name, contact details or client work.
    await page.evaluate(() => {
      const name = document.querySelector(".doc h1");
      if (name) name.textContent = "Your Name";
      const lines = document.querySelectorAll(".doc .contact");
      if (lines[0]) lines[0].textContent = "Your City · 021 000 0000 · you@example.com";
      if (lines[1]) lines[1].textContent = "linkedin.com/in/your-handle · github.com/your-handle";

      const summary = [...document.querySelectorAll(".doc section")]
        .find((s) => s.querySelector("h2")?.textContent === "Summary")?.querySelector("p");
      if (summary) {
        summary.textContent = "IT graduate with hands-on development experience and a customer service background. "
          + "Comfortable when a problem is not neatly defined: identifying the underlying issue, researching unfamiliar "
          + "systems, and explaining technical detail in plain language. Built and shipped a job-search tool end to end, "
          + "from browser automation and filtering to document generation and its test suite.";
      }

      const role = document.querySelector(".doc .role");
      if (role) {
        const bullets = [
          "Built a job-search app that pulls listings from several NZ job boards, filters them by fields and location, and scores them against a profile.",
          "Generated tailored CVs and cover letters in one AI call, then fact-checked them against the profile so nothing is invented.",
          "Put six AI providers behind one interface, each with its own structured-output mechanism, and tested the request each one builds.",
          "Node 24 with built-in SQLite, server-rendered HTML, no framework; 56 tests covering scoring, filtering and the fact check.",
        ];
        role.innerHTML = '<div class="rolehead"><h3>Personal project | jobsearcher</h3><span>2026</span></div>'
          + '<p class="where">Lower Hutt</p>'
          + "<ul>" + bullets.map((b) => "<li>" + b + "</li>").join("") + "</ul>";
      }
    });
  });
}

await browser.close();

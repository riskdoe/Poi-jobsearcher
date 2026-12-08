import { openIndeed } from "../lib/sources/indeed.mjs";

const session = await openIndeed({ headless: process.env.INDEED_HEADLESS !== "false" });
try {
  const jobs = await session.collect({ queries: ["developer"], where: "Wellington", pages: 1 }, console.log);
  console.log(`\ncollected ${jobs.length} unique cards`);
  console.log(JSON.stringify(jobs.slice(0, 3), null, 1));
  if (jobs.length) {
    const desc = await session.detail(jobs[0]);
    console.log(`\n--- description for "${jobs[0].title}": ${desc.length} chars ---`);
    console.log(desc.slice(0, 400) || "(empty - the detail selector needs updating)");
  }
} finally {
  await session.close();
}
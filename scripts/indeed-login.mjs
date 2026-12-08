import { openIndeed } from "../lib/sources/indeed.mjs";

// Headed on purpose: solve the Cloudflare check (or sign in) once, and the profile keeps the cookies.
const session = await openIndeed({ headless: false });
console.log("A Chrome window is open on nz.indeed.com. Clear any verification check, then close the window.");
await new Promise((r) => setTimeout(r, 120000));
await session.close();
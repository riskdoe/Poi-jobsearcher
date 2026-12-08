import { readFileSync } from "node:fs";
import { TRADEME_CONSUMER_KEY, TRADEME_TOKEN } from "../lib/env.mjs";
import { searchTradeMe, fetchTradeMeListing, normaliseTradeMe, trademeConfigured } from "../lib/sources/trademe.mjs";

const profile = () => { try { return JSON.parse(readFileSync("profile.json", "utf8")); } catch { return null; } };

if (!trademeConfigured()) {
  console.log(`Trade Me is not configured yet. Add all four to .env:

  TRADEME_CONSUMER_KEY=...
  TRADEME_CONSUMER_SECRET=...
  TRADEME_TOKEN=...
  TRADEME_TOKEN_SECRET=...

Get the key and secret from your developer application, then the token and token secret from the
"Generate an access token" form on https://developer.trademe.co.nz/api-overview/authentication
(Environment: Production, Permissions: MyTradeMeRead).`);
  process.exit(1);
}

console.log(`consumer key: ${TRADEME_CONSUMER_KEY.slice(0, 6)}... token: ${TRADEME_TOKEN.slice(0, 6)}...`);

const { totalCount, items } = await searchTradeMe({ searchString: "developer", rows: 3 });
console.log(`\nsearch ok: ${totalCount} results for "developer", ${items.length} returned`);

if (!items.length) {
  console.log("\nNo items. Either the search is empty or the response shape differs - nothing to normalise.");
  process.exit(0);
}

console.log("\n--- raw fields on the first result ---");
console.log(Object.keys(items[0]).join(", "));
console.log("\n--- raw first result ---");
console.log(JSON.stringify(items[0], null, 1).slice(0, 1800));

const job = normaliseTradeMe(items[0]);
console.log("\n--- normalised ---");
console.log(JSON.stringify(job, null, 1).slice(0, 900));

const desc = await fetchTradeMeListing(job.source_id);
console.log(`\n--- listing detail: ${desc.length} characters ---`);
console.log(desc.slice(0, 400) || "(empty - the detail endpoint may differ)");
console.log(`\nlisting url to check: ${job.url}`);
console.log(`profile loaded: ${profile() ? "yes" : "no"}`);
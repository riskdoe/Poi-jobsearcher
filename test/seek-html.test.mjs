import test from "node:test";
import assert from "node:assert/strict";
import { parseSeekHtml, listingDateFromLabel } from "../lib/sources/seek.mjs";
import { seekJob } from "../lib/normalise.mjs";

const card = (id, title, company, location, date, extra = "") => `
<article data-automation="normalJob" data-testid="job-card" data-job-id="${id}" aria-label="${title}">
  <span data-automation="jobTitle">${title}</span>
  <span data-automation="jobCompany">${company}</span>
  <span data-automation="jobCardLocation">${location}</span>
  <span data-automation="jobShortDescription">Short teaser.</span>
  <span data-automation="jobClassification">(Information &amp; Communication Technology)</span>
  <span data-automation="jobSubClassification">Developers/Programmers</span>
  <span data-automation="jobListingDate">${date}</span>
  ${extra}
</article>`;

const html = card(96494154, "Graduate / Junior .Net Developer", "Talent Army", "Wellington", "1d ago") +
  card(111, "Software Developer", "Top care clean Ltd.", "Wellington Central, Wellington", "Listed twenty two days ago",
    "<p>This is a Part time job Wellington Central, Wellington ( Hybrid ) $35 – $40 per hour</p>");

test("SEEK search HTML cards map onto the API item shape", () => {
  const now = Date.parse("2026-12-17T00:00:00Z");
  const items = parseSeekHtml(html, now);
  assert.equal(items.length, 2);

  const first = seekJob(items[0]);
  assert.equal(first.id, "seek:96494154");
  assert.equal(first.title, "Graduate / Junior .Net Developer");
  assert.equal(first.company, "Talent Army");
  assert.equal(first.location, "Wellington");
  assert.equal(first.classification, "Information & Communication Technology / Developers/Programmers");
  assert.equal(first.posted_at, new Date(now - 864e5).toISOString());
  assert.equal(first.work_arrangement, "");

  const second = seekJob(items[1]);
  assert.equal(second.work_arrangement, "Hybrid");
  assert.equal(second.salary, "$35 – $40 per hour");
  assert.equal(second.posted_at, new Date(now - 22 * 864e5).toISOString());
});

test("listing age labels in digits and words", () => {
  const now = Date.parse("2026-12-17T00:00:00Z");
  assert.equal(listingDateFromLabel("30d+ ago", now), new Date(now - 30 * 864e5).toISOString());
  assert.equal(listingDateFromLabel("Listed seven days ago", now), new Date(now - 7 * 864e5).toISOString());
  assert.equal(listingDateFromLabel("Listed twenty two days ago", now), new Date(now - 22 * 864e5).toISOString());
  assert.equal(listingDateFromLabel("Just listed", now), new Date(now).toISOString());
  assert.equal(listingDateFromLabel("", now), null);
});
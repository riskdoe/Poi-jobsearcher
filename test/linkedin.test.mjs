import test from "node:test";
import assert from "node:assert/strict";
import { parseLinkedInCard, normaliseLinkedIn } from "../lib/sources/linkedin.mjs";

const card = `
  <div class="base-card base-search-card job-search-card" data-entity-urn="urn:li:jobPosting:4498652607">
    <a class="base-card__full-link" href="https://nz.linkedin.com/jobs/view/software-developer-4498652607">
      <span class="sr-only"> Software Developer (D365 &amp; Power Platform) </span>
    </a>
    <div class="base-search-card__info">
      <h3 class="base-search-card__title"> Software Developer (D365 &amp; Power Platform) </h3>
      <h4 class="base-search-card__subtitle"><a class="hidden-nested-link" href="/company/randstad">Randstad New Zealand</a></h4>
      <div class="base-search-card__metadata">
        <span class="job-search-card__location"> Wellington, Wellington, New Zealand </span>
        <time class="job-search-card__listdate" datetime="2026-12-07">6 days ago</time>
      </div>
    </div>
  </div>`;

test("a LinkedIn card parses into the job shape", () => {
  const parsed = parseLinkedInCard(card);
  assert.equal(parsed.id, "4498652607");
  assert.equal(parsed.title, "Software Developer (D365 & Power Platform)");
  assert.equal(parsed.company, "Randstad New Zealand");
  assert.equal(parsed.location, "Wellington, Wellington, New Zealand");
  assert.equal(parsed.posted, "2026-12-07");

  const job = normaliseLinkedIn(parsed);
  assert.equal(job.id, "linkedin:4498652607");
  assert.equal(job.url, "https://nz.linkedin.com/jobs/view/4498652607");
  assert.equal(job.posted_at, "2026-12-07T00:00:00.000Z");
  assert.equal(job.work_arrangement, "");
});

test("remote and hybrid locations are recognised", () => {
  assert.equal(normaliseLinkedIn({ id: "1", title: "Dev", location: "New Zealand (Remote)" }).work_arrangement, "Remote");
  assert.equal(normaliseLinkedIn({ id: "2", title: "Dev", location: "Wellington (Hybrid)" }).work_arrangement, "Hybrid");
});
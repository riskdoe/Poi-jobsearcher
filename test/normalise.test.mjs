import test from "node:test";
import assert from "node:assert/strict";
import { seekJob, extractSeekAd, htmlToText } from "../lib/normalise.mjs";

const item = {
  id: 96289954, title: "Android Developer",
  advertiser: { id: 1, description: "OrbitRemit" },
  locations: [{ label: "Wellington Central, Wellington" }],
  workArrangements: { data: [{ id: "2", label: { text: "Hybrid" } }], displayText: "Hybrid" },
  classifications: [{ classification: { description: "Information & Communication Technology" }, subclassification: { description: "Engineering - Software" } }],
  salaryLabel: "", listingDate: "2026-12-03T23:24:11Z", bulletPoints: ["Competitive salary"],
};

test("seek search rows map onto the job shape", () => {
  const j = seekJob(item);
  assert.equal(j.id, "seek:96289954");
  assert.equal(j.source_id, "96289954");
  assert.equal(j.url, "https://www.seek.co.nz/job/96289954");
  assert.equal(j.company, "OrbitRemit");
  assert.equal(j.location, "Wellington Central, Wellington");
  assert.equal(j.work_arrangement, "Hybrid");
  assert.equal(j.classification, "Information & Communication Technology / Engineering - Software");
  assert.deepEqual(j.bullets, ["Competitive salary"]);
});

test("the ad body is pulled out of the page chrome", () => {
  const html = `<div class="nav">Apply now</div>
    <div class="ad" data-automation="jobAdDetails"><p>We build <b>payments</b>.</p><ul><li>Kotlin</li><li>Two &amp; three</li></ul></div>
    <div class="cta">Apply</div>`;
  const text = extractSeekAd(html);
  assert.match(text, /payments/);
  assert.match(text, /- Kotlin/);
  assert.match(text, /Two & three/);
  assert.doesNotMatch(text, /Apply now|<\/|data-automation/);
});

test("html dies, bullets survive", () => {
  assert.equal(htmlToText("<p>a</p><ul><li>b</li></ul>"), "a\n- b");
});
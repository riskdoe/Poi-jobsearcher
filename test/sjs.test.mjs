import test from "node:test";
import assert from "node:assert/strict";
import { normaliseSjs } from "../lib/sources/sjs.mjs";

const item = {
  uuid: "ee45b7f251de77cc49958d379fa0986b",
  title: "Artificial Intelligence Student",
  summary: "Cubro works with aged care providers and wants a student who builds with AI.",
  businessName: "Cubro Limited",
  areaName: "Tauriko",
  regionName: "Tauranga",
  payMin: "29.90",
  payMax: "29.90",
  payType: "hourly",
  jobType: "casual",
  advertStartDateNz: "2026-11-20T00:00:00.000Z",
  classificationTitle: "Information & Communication Technology",
  subClassificationTitle: "Developers/Programmers",
  publicSlug: "artificial-intelligence-student--hchoq7khebdz7g5rdrhy661i75",
  bulletPoints: [],
};

test("an SJS catalogue item maps onto the job shape", () => {
  const job = normaliseSjs(item);
  assert.equal(job.id, "sjs:ee45b7f251de77cc49958d379fa0986b");
  assert.equal(job.url, "https://student.sjs.co.nz/jobs/artificial-intelligence-student--hchoq7khebdz7g5rdrhy661i75");
  assert.equal(job.company, "Cubro Limited");
  assert.equal(job.location, "Tauriko, Tauranga");
  assert.equal(job.salary, "$29.90 per hour");
  assert.equal(job.classification, "Information & Communication Technology / Developers/Programmers");
  assert.match(job.description, /aged care/);
});

test("a pay range prints both ends", () => {
  assert.equal(normaliseSjs({ uuid: "x", payMin: "25.00", payMax: "30.00", payType: "hourly" }).salary, "$25.00 - $30.00 per hour");
  assert.equal(normaliseSjs({ uuid: "y", payMin: "60000", payMax: "70000", payType: "annual" }).salary, "$60000 - $70000 per year");
});

test("a bare item does not produce junk", () => {
  const job = normaliseSjs({ uuid: "z" });
  assert.equal(job.title, "");
  assert.equal(job.salary, "");
  assert.equal(job.location, "");
});
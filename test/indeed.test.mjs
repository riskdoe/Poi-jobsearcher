import test from "node:test";
import assert from "node:assert/strict";
import { normaliseIndeedCard } from "../lib/sources/indeed.mjs";

test("an Indeed card maps onto the job shape", () => {
  const job = normaliseIndeedCard({
    jk: "5cdc79ef8e9c8840",
    title: "Systems Analyst",
    company: "Electoral Commission",
    location: "Wellington City, Wellington",
    text: "Systems Analyst\nElectoral Commission\nWellington City, Wellington\nPermanent",
  });
  assert.equal(job.id, "indeed:5cdc79ef8e9c8840");
  assert.equal(job.url, "https://nz.indeed.com/viewjob?jk=5cdc79ef8e9c8840");
  assert.equal(job.company, "Electoral Commission");
  assert.equal(job.location, "Wellington City, Wellington");
  assert.equal(job.work_arrangement, "");
});

test("hybrid and remote come out of the location line", () => {
  const hybrid = normaliseIndeedCard({ jk: "a", title: "Developer", location: "Hybrid work in Wellington City 6011" });
  assert.equal(hybrid.work_arrangement, "Hybrid");
  assert.equal(hybrid.location, "Wellington City 6011");

  const remote = normaliseIndeedCard({ jk: "b", title: "Developer", location: "Remote in New Zealand" });
  assert.equal(remote.work_arrangement, "Remote");
  assert.equal(remote.location, "New Zealand");
});

test("the salary is read from the card text when there is no salary element", () => {
  const job = normaliseIndeedCard({
    jk: "c", title: "Developer", location: "Wellington",
    text: "Developer\nAcme\nWellington\n$110,000 - $130,000 a year\nPermanent",
  });
  assert.equal(job.salary, "$110,000 - $130,000 a year");
});

test("a card with nothing but an id does not produce junk", () => {
  const job = normaliseIndeedCard({ jk: "d" });
  assert.equal(job.title, "");
  assert.equal(job.company, "");
  assert.equal(job.salary, "");
  assert.deepEqual(job.bullets, []);
});
import test from "node:test";
import assert from "node:assert/strict";
import { classify } from "../lib/rules.mjs";

const base = { title: "", location: "", description: "", work_arrangement: "" };

test("Wellington region towns are local", () => {
  for (const location of ["Wellington Central, Wellington", "Lower Hutt, Wellington", "Petone, Wellington", "Upper Hutt, Wellington", "Porirua, Wellington"]) {
    assert.equal(classify({ ...base, title: "Junior Developer", location }).is_local, true, location);
  }
});

test("Auckland on-site is not local and not remote", () => {
  const c = classify({ ...base, title: "Junior Developer", location: "Auckland CBD, Auckland", description: "Come to the office." });
  assert.equal(c.is_local, false);
  assert.equal(c.is_remote, false);
});

test("Mount Wellington in Auckland is not Wellington", () => {
  const c = classify({ ...base, title: "Software Engineer", location: "Mount Wellington, Auckland", description: "On site." });
  assert.equal(c.is_local, false);
  assert.equal(c.is_remote, false);
});

test("non-IT roles are marked out of scope", () => {
  const c = classify({ ...base, title: "Graduate Logistics Cadet", location: "Mount Wellington, Auckland", description: "Supply chain." });
  assert.equal(c.is_it, false);
  const d = classify({ ...base, title: "Software Developer", location: "Petone, Wellington", description: "" });
  assert.equal(d.is_it, true);
});

test("support means IT support, not support work", () => {
  const care = classify({ ...base, title: "Youth Support Worker", location: "Rongotai, Wellington", classification: "Community Services" });
  assert.equal(care.is_it, false);
  const it = classify({ ...base, title: "IT Support Technician", location: "Wellington", classification: "" });
  assert.equal(it.is_it, true);
  const desk = classify({ ...base, title: "Service Desk Analyst", location: "Wellington", classification: "" });
  assert.equal(desk.is_it, true);
  const app = classify({ ...base, title: "Application Support Analyst", location: "Wellington", classification: "" });
  assert.equal(app.is_it, true);
});

test("locations from the profile widen the local area", () => {
  const job = { ...base, title: "Software Developer", location: "Masterton, Wairarapa", description: "" };
  assert.equal(classify(job).is_local, false);
  assert.equal(classify(job, { locations: ["Wairarapa"] }).is_local, true);
});

test("the profile's fields replace the built-in gate", () => {
  const admin = { ...base, title: "Administration Officer", location: "Wellington", classification: "Administration & Office Support" };
  assert.equal(classify(admin).is_it, false);
  assert.equal(classify(admin, { fields: ["administration"] }).is_it, true);
  // a field term is matched against the classification too, not just the title
  assert.equal(classify({ ...base, title: "Coordinator", location: "Wellington", classification: "Information & Communication Technology" }).is_it, true);
});

test("remote arrangement counts anywhere in NZ", () => {
  const c = classify({ ...base, title: "Software Developer", location: "Auckland", work_arrangement: "Remote", description: "Work from home." });
  assert.equal(c.is_remote, true);
});

test("senior titles are not entry level", () => {
  assert.equal(classify({ ...base, title: "Senior Software Developer", location: "Wellington", description: "" }).is_entry, false);
  assert.equal(classify({ ...base, title: "Team Lead", location: "Wellington", description: "" }).is_entry, false);
});

test("three or more years of experience is not entry level", () => {
  assert.equal(classify({ ...base, title: "Software Developer", location: "Wellington", description: "You have 3+ years of experience." }).is_entry, false);
  assert.equal(classify({ ...base, title: "Software Developer", location: "Wellington", description: "1-2 years of experience is fine." }).is_entry, true);
});

test("junior title with no experience demand is entry level", () => {
  const c = classify({ ...base, title: "Junior Developer", location: "Wellington", description: "We will train the right person." });
  assert.equal(c.is_entry, true);
  assert.deepEqual(c.reasons, []);
});
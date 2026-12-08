import test from "node:test";
import assert from "node:assert/strict";
import { scoreJob } from "../lib/score.mjs";

const profile = {
  skills: [{ category: "Programming", items: ["Python", "C++"] }],
  projects: [],
  preferences: { titles: ["Junior Developer"] },
};

const job = (over = {}) => ({
  id: "seek:1", title: "Junior Python Developer", company: "Acme", location: "Wellington",
  description: "You will write Python. Docker is a bonus.", is_local: true, is_remote: false, is_entry: true, ...over,
});

test("matched terms come from the profile and gaps from the ad", () => {
  const r = scoreJob(profile, job());
  assert.ok(r.matched.includes("Python"));
  assert.ok(r.gaps.includes("docker"));
  assert.ok(!r.gaps.includes("python"), "python is not a gap");
});

test("a better fit scores higher than a worse fit", () => {
  const good = scoreJob(profile, job());
  const bad = scoreJob(profile, job({ title: "Account Manager", description: "Sell things. Salesforce.", is_entry: false, is_local: false, is_remote: false }));
  assert.ok(good.score > bad.score, `${good.score} should beat ${bad.score}`);
});

test("a job read back from the database still scores", () => {
  const r = scoreJob(profile, job({ bullets: JSON.stringify(["Python is used daily"]) }));
  assert.ok(r.score > 0);
});

test("score is bounded", () => {
  const r = scoreJob(profile, job({ description: "python c++ docker kubernetes aws azure react sql" }));
  assert.ok(r.score >= 0 && r.score <= 100);
});
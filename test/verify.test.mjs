import test from "node:test";
import assert from "node:assert/strict";
import { verifyDocuments } from "../lib/docs/verify.mjs";

const profile = {
  identity: { name: "Alex Example", links: [{ label: "Git", url: "https://git.example/user", public: false }] },
  skills: [{ category: "Programming", items: ["Python"] }],
  experience: [{ id: "freelance", title: "Freelance Developer", bullets: [{ id: "b1", text: "Worked with users and developers to identify problems and clarify requirements." }] }],
  projects: [],
};
const job = { title: "Junior Developer", company: "Acme", description: "We use Python and want someone to clarify requirements with users." };

const docs = (bullet) => ({
  cv: { headline: "Junior Developer", summary: "Early career developer.", skills: [], experience: [{ id: "freelance", bullets: [{ src: "b1", text: bullet }] }], gaps: [] },
  letter: { recipient: "Hiring Manager", subject: "Junior Developer", paragraphs: [Array(60).fill("User requirements and problems are what I work with in Python work I do daily.").join(" ")], signOff: "Kind regards" },
});

test("a faithful rewrite passes", () => {
  const r = verifyDocuments(profile, job, docs("Worked with users and developers to clarify requirements and identify problems."));
  assert.equal(r.ok, true, r.violations.join("; "));
});

test("an invented technology or metric fails", () => {
  const r = verifyDocuments(profile, job, docs("Maintained Kubernetes clusters across 12 production servers for users."));
  assert.equal(r.ok, false);
  assert.ok(r.violations.some((v) => v.includes("kubernetes") || v.includes("Kubernetes")) || r.violations.some((v) => v.includes("12")));
});

test("a bullet citing an unknown source fails", () => {
  const d = docs("Worked with users.");
  d.cv.experience[0].bullets[0].src = "made-up";
  const r = verifyDocuments(profile, job, d);
  assert.equal(r.ok, false);
});

test("a private link in a document fails", () => {
  const d = docs("Worked with users.");
  d.cv.summary = "See https://git.example/user";
  const r = verifyDocuments(profile, job, d);
  assert.ok(r.violations.some((v) => v.includes("private link")));
});
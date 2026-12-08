import test from "node:test";
import assert from "node:assert/strict";
import { verifyDocuments } from "../lib/docs/verify.mjs";

const profile = {
  identity: { name: "Alex Example", links: [{ label: "Git", url: "https://git.example/user", public: false }] },
  skills: [{ category: "Programming", items: ["Python"] }],
  experience: [
    {
      id: "winfish",
      title: "Freelance Developer",
      bullets: [
        { id: "winfish-1", text: "Built a Twitch bridge for the WinFish Virtual Tank so channel-point redemptions spawn fish and food in the game for viewers." },
        { id: "winfish-2", text: "Implemented Twitch device-code OAuth and a Helix API client in Python." },
      ],
    },
    {
      id: "msd",
      title: "Customer Service Representative",
      bullets: [
        { id: "msd-2", text: "Identified the underlying issue when clients were unable to clearly explain the problem they were experiencing." },
      ],
    },
  ],
  projects: [{ id: "proxy", name: "Proxy", description: "A protocol proxy.", public: false }],
};
const job = { title: "IT Support", company: "Acme", description: "Support users with Python tooling." };

const docs = ({ bullets = [], projects = [], paragraphs } = {}) => ({
  cv: { headline: "IT Support", summary: "Early career.", skills: [], experience: bullets, projects, gaps: [] },
  letter: {
    recipient: "Hiring Manager",
    subject: "IT Support",
    paragraphs: paragraphs || [Array(25).fill("Support work with users and problems in a contact centre is what I do daily.").join(" ")],
    signOff: "Kind regards",
  },
});

test("a faithful rewrite passes", () => {
  const r = verifyDocuments(profile, job, docs({
    bullets: [{ id: "winfish", bullets: [{ src: "winfish-1", text: "Built the Twitch bridge for the WinFish Virtual Tank so channel-point redemptions spawn fish and food for viewers." }] }],
  }));
  assert.equal(r.ok, true, r.violations.join("; "));
});

test("a word at a sentence boundary is not new wording", () => {
  // The source ends in "experiencing." and the rewrite uses "experiencing" mid-sentence.
  const r = verifyDocuments(profile, job, docs({
    bullets: [{ id: "msd", bullets: [{ src: "msd-2", text: "Worked out the problem a client was experiencing and made it actionable." }] }],
  }));
  assert.equal(r.ok, true, r.violations.join("; "));
});

test("a genuine paraphrase of the source passes", () => {
  const r = verifyDocuments(profile, job, docs({
    bullets: [
      { id: "winfish", bullets: [{ src: "winfish-1", text: "Turned a loosely defined request - channel-point redemptions spawning fish and food in the game for viewers - into a working bridge between Twitch and the game." }] },
      { id: "msd", bullets: [{ src: "msd-2", text: "Turned vague complaints into something that could be acted on." }] },
    ],
  }));
  assert.equal(r.ok, true, r.violations.join("; "));
});

test("a bullet ending in a technology name and a full stop is fine", () => {
  const r = verifyDocuments(profile, job, docs({
    bullets: [{ id: "winfish", bullets: [{ src: "winfish-2", text: "Implemented Twitch device-code OAuth and a Helix API client in Python." }] }],
  }));
  assert.equal(r.ok, true, r.violations.join("; "));
});

test("sentence starts and the pronoun I are not proper nouns", () => {
  const r = verifyDocuments(profile, job, docs({
    bullets: [{ id: "msd", bullets: [{ src: "msd-2", text: "Worked out the problem. Then I made it actionable for the client." }] }],
  }));
  assert.equal(r.ok, true, r.violations.join("; "));
});

test("an invented technology fails", () => {
  const r = verifyDocuments(profile, job, docs({
    bullets: [{ id: "winfish", bullets: [{ src: "winfish-1", text: "Built the Twitch bridge and maintained Kubernetes clusters for the Virtual Tank." }] }],
  }));
  assert.equal(r.ok, false);
  assert.ok(r.violations.some((v) => /Kubernetes/i.test(v)), r.violations.join("; "));
});

test("an invented number fails", () => {
  const r = verifyDocuments(profile, job, docs({
    bullets: [{ id: "winfish", bullets: [{ src: "winfish-1", text: "Built the Twitch bridge for the Virtual Tank, used by 4000 viewers a month." }] }],
  }));
  assert.equal(r.ok, false);
  assert.ok(r.violations.some((v) => v.includes("4000")), r.violations.join("; "));
});

test("a bullet citing an unknown source fails", () => {
  const r = verifyDocuments(profile, job, docs({ bullets: [{ id: "winfish", bullets: [{ src: "made-up", text: "Built the Twitch bridge." }] }] }));
  assert.equal(r.ok, false);
});

test("a bullet filed under the wrong role fails", () => {
  const r = verifyDocuments(profile, job, docs({ bullets: [{ id: "msd", bullets: [{ src: "winfish-1", text: "Built the Twitch bridge for the Virtual Tank." }] }] }));
  assert.ok(r.violations.some((v) => v.includes("different role")), r.violations.join("; "));
});

test("an unknown project fails", () => {
  const r = verifyDocuments(profile, job, docs({ projects: [{ id: "invented" }] }));
  assert.equal(r.ok, false);
});

test("a private link in a document fails", () => {
  const r = verifyDocuments(profile, job, docs({ paragraphs: ["See https://git.example/user for details. " + Array(25).fill("Support work with users and problems in a contact centre.").join(" ")] }));
  assert.ok(r.violations.some((v) => v.includes("private link")), r.violations.join("; "));
});

test("letter length counts real words, not just content words", () => {
  // 25 x 13 words = 325 real words, but only ~125 once stopwords are removed.
  const r = verifyDocuments(profile, job, docs({ paragraphs: [Array(25).fill("I have worked with users and I do the work that is needed.").join(" ")] }));
  assert.equal(r.ok, true, r.violations.join("; "));
});

test("a letter that is too short fails", () => {
  const r = verifyDocuments(profile, job, docs({ paragraphs: ["Too short."] }));
  assert.ok(r.violations.some((v) => v.includes("cover letter")), r.violations.join("; "));
});
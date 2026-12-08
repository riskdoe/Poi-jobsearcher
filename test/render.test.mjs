import test from "node:test";
import assert from "node:assert/strict";
import { renderCv, renderLetter } from "../lib/docs/render.mjs";

const profile = {
  identity: {
    name: "Alex Example",
    headline: "IT Graduate — Support and Development",
    location: "Suburb, City",
    phone: "021 000 0000",
    email: "you@example.com",
    links: [{ label: "GitHub", url: "https://github.com/user", public: true }],
  },
  summary: "A summary — with a dash.",
  skills: [{ category: "Programming", items: ["Python"] }],
  education: [{ qualification: "Bachelor of IT", institution: "Polytechnic — Lower Hutt", location: "", completed: "2025", level: "" }],
  experience: [
    {
      id: "role",
      title: "Freelance Developer",
      org: "WinFish — Virtual Tank",
      location: "Remote",
      start: "2026-11",
      end: "2026-11",
      bullets: [{ id: "role-1", text: "Built a bridge — tested end to end." }],
      achievements: ["Delivered it — on time."],
    },
  ],
  projects: [{ id: "p", name: "Project", description: "Does a thing — well.", tech: [], public: false }],
};

const generatedCv = {
  headline: "Python Engineer — Automated Testing",
  summary: "Early career — keen to learn.",
  skills: [],
  experience: [{ id: "role", bullets: [{ src: "role-1", text: "Built a bridge — tested end to end." }] }],
  projects: [{ id: "p" }],
  gaps: [],
};

test("the CV contains no em or en dashes, even when the model writes them", () => {
  const cv = renderCv(profile, generatedCv);
  assert.doesNotMatch(cv.html, /[\u2014\u2013]/);
  assert.doesNotMatch(cv.text, /[\u2014\u2013]/);
  assert.match(cv.text, /Built a bridge - tested end to end\./);
});

test("the cover letter contains no em or en dashes", () => {
  const letter = renderLetter(profile, { title: "Developer", company: "Acme" }, {
    recipient: "Hiring Manager",
    subject: "Developer — Acme",
    paragraphs: ["I built a bridge — tested end to end.", "Second paragraph."],
    signOff: "Kind regards",
  });
  assert.doesNotMatch(letter.html, /[\u2014\u2013]/);
  assert.doesNotMatch(letter.text, /[\u2014\u2013]/);
});

test("a role line uses a spaced hyphen, not an en dash", () => {
  const cv = renderCv(profile, { ...generatedCv, experience: [] });
  assert.match(cv.text, /Freelance Developer \| WinFish - Virtual Tank \| Nov 2026/);
});
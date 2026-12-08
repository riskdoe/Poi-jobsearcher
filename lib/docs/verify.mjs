import { TECH } from "../score.mjs";

const STOP = new Set(["the","and","for","with","that","this","from","have","has","was","were","are","you","your","their","they","them","its","it's","our","will","can","all","not","but","who","how","when","where","what","been","into","also","more","than","other","using","use","used","within","across","while","both","each","such","about","over","under","after","before","between","through","during","out","off","per","via","able","may","might","must","should","would","could","very","just","only","some","any","many","much","most","same","own","new","one","two"]);

/** Trailing punctuation is not part of a word; "viewers." must equal "viewers". */
const words = (s) =>
  (String(s || "").toLowerCase().match(/[a-z][a-z0-9+#./-]*/g) || [])
    .map((w) => w.replace(/[^a-z0-9+#]+$/, ""))
    .filter((w) => w.length >= 3 && !STOP.has(w));

// Inflection should not count as new wording: spawning/spawn, viewers/viewer.
const stem = (w) => w.replace(/(ations?|ings?|ers?|ed|es|s|ly)$/, "");

// Length is a human measure: every whitespace-separated word counts, not just the content words.
const countWords = (s) => (String(s || "").trim().match(/\S+/g) || []).length;
const numbers = (s) => (String(s || "").match(/\b\d[\d,.]*\b/g) || []).map((n) => n.replace(/[,.]$/, ""));
const FACT_TERMS = new Set(TECH.map((t) => t.toLowerCase()));

/**
 * A rewritten bullet may use new ordinary English. It may not introduce facts:
 * numbers, technologies, or proper nouns that are not in the profile or the ad.
 */
function inspectBullet(src, text, allowedWords, allowedStems) {
  const srcStems = new Set(words(src.text).map(stem));
  const novel = words(text).filter((t) => !srcStems.has(stem(t)) && !allowedStems.has(stem(t)));

  const invented = [];
  // Proper nouns: capitalised mid-sentence, three letters or more, and unknown to the profile or the ad.
  // Sentence starts ("Then...", "I...") and trailing punctuation ("...in Python.") are not evidence.
  const s = String(text);
  for (const m of s.matchAll(/[A-Za-z][A-Za-z0-9+#./-]*/g)) {
    const raw = m[0].replace(/[^A-Za-z0-9+#]+$/, "");
    if (raw.length < 3 || !/^[A-Z]/.test(raw)) continue;
    const before = s.slice(0, m.index).replace(/\s+$/, "");
    if (!before || /[.!?:;"'(\[-–—]/.test(before.slice(-1))) continue;
    const t = raw.toLowerCase();
    if (allowedWords.has(t) || allowedStems.has(stem(t)) || srcStems.has(stem(t))) continue;
    invented.push(raw);
  }
  for (const t of novel) if (/\d/.test(t) || FACT_TERMS.has(t)) invented.push(t);

  return { invented: [...new Set(invented)] };
}

export function verifyDocuments(profile, job, docs) {
  const violations = [];
  const profileText = JSON.stringify(profile).toLowerCase();
  // The ad's own ids and url are legitimate references for a letter.
  const jobText = `${job.title} ${job.company} ${job.url || ""} ${job.id || ""} ${job.description || ""}`.toLowerCase();
  const allowedWords = new Set(words(profileText + " " + jobText));
  const allowedStems = new Set([...allowedWords].map(stem));
  const allowedNumbers = new Set([...numbers(profileText), ...numbers(jobText)]);

  const byId = new Map();
  for (const exp of profile.experience || []) for (const b of exp.bullets || []) byId.set(b.id, { ...b, exp: exp.id });

  for (const exp of docs.cv?.experience || []) {
    if (!(profile.experience || []).some((e) => e.id === exp.id)) {
      violations.push(`unknown experience id "${exp.id}"`);
      continue;
    }
    for (const bullet of exp.bullets || []) {
      const src = byId.get(bullet.src);
      if (!src) { violations.push(`bullet cites unknown source "${bullet.src}"`); continue; }
      if (src.exp !== exp.id) violations.push(`bullet "${bullet.src}" belongs to a different role`);

      // Wording is free to change; facts are not. A paraphrase with no shared words is legitimate
      // (the source says "clients unable to explain", the rewrite says "turned vague complaints
      // into something actionable"), so only invented facts block a document.
      const { invented } = inspectBullet(src, bullet.text, allowedWords, allowedStems);
      if (invented.length) violations.push(`bullet "${bullet.src}" adds facts not in the profile or the ad: ${invented.slice(0, 6).join(", ")}`);
    }
  }

  for (const p of docs.cv?.projects || []) {
    if (p.id && !(profile.projects || []).some((x) => x.id === p.id)) violations.push(`unknown project id "${p.id}"`);
  }

  const generated = JSON.stringify({ cv: docs.cv, letter: docs.letter });
  for (const n of new Set(numbers(generated))) {
    if (!allowedNumbers.has(n)) violations.push(`number "${n}" is not in the profile or the ad`);
  }

  const letterText = (docs.letter?.paragraphs || []).join(" ");
  const letterWords = countWords(letterText);
  if (letterWords < 150 || letterWords > 450) violations.push(`cover letter is ${letterWords} words, outside 150-450`);

  for (const l of profile.identity?.links || []) {
    if (!l.public && l.url && generated.includes(l.url)) violations.push(`private link ${l.url} used in a document`);
  }

  return { ok: violations.length === 0, violations: [...new Set(violations)] };
}
const STOP = new Set(["the","and","for","with","that","this","from","have","has","was","were","are","you","your","their","they","them","its","it's","our","will","can","all","not","but","who","how","when","where","what","been","into","also","more","than","other","using","use","used","within","across","while","both","each","such"]);

const words = (s) => (String(s || "").toLowerCase().match(/[a-z][a-z0-9+#./-]{2,}/g) || []).filter((w) => !STOP.has(w));
const numbers = (s) => (String(s || "").match(/\b\d[\d,.]*\b/g) || []).map((n) => n.replace(/[,.]$/, ""));

/** Every generated claim must be traceable to the profile or the ad. */
export function verifyDocuments(profile, job, docs) {
  const violations = [];
  const profileText = JSON.stringify(profile).toLowerCase();
  // The ad's own ids and url are legitimate references for a letter.
  const jobText = `${job.title} ${job.company} ${job.url || ""} ${job.id || ""} ${job.description || ""}`.toLowerCase();
  const allowed = new Set(words(profileText + " " + jobText));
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
      const srcWords = new Set(words(src.text));
      const novel = words(bullet.text).filter((w) => !srcWords.has(w) && !allowed.has(w));
      const ratio = words(bullet.text).length ? novel.length / words(bullet.text).length : 0;
      if (ratio > 0.3) violations.push(`bullet "${bullet.src}" adds unsupported wording: ${novel.slice(0, 6).join(", ")}`);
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
  const letterWords = words(letterText).length;
  if (letterWords < 150 || letterWords > 420) violations.push(`cover letter is ${letterWords} words, outside 150-420`);

  for (const l of profile.identity?.links || []) {
    if (!l.public && l.url && generated.includes(l.url)) violations.push(`private link ${l.url} used in a document`);
  }

  return { ok: violations.length === 0, violations: [...new Set(violations)] };
}
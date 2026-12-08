const LOCAL_HINTS = [
  "wellington", "lower hutt", "upper hutt", "petone", "porirua", "wainuiomata",
  "eastbourne", "tawa", "johnsonville", "karori", "newtown", "kilbirnie", "miramar",
  "naenae", "stokes valley", "plimmerton", "paremata", "featherston",
];

// Auckland has a suburb called Mount Wellington; a NZ region named in the same label wins.
const OTHER_REGIONS = /\b(auckland|canterbury|waikato|bay of plenty|otago|northland|hawke's bay|manawatu|whanganui|taranaki|gisborne|tasman|nelson|marlborough|southland|west coast)\b/i;
const REMOTE_RE = /\bremote\b/i;
const SENIOR_RE = /\b(senior|sr\.?|lead|principal|architect|head of|director|manager)\b/i;
const IT_CLASS = /information & communication technology|information technology|i\.t\.|software/i;
// "support" on its own catches care and customer roles, so an IT support title has to be qualified.
const IT_TITLE = /\b(developer|software|programmer|analyst|qa|tester|test|web|data|network|systems|security|engineer|devops|cloud)\b|\b(it|desktop|technical|application|systems|software) support\b|\bhelp ?desk\b|\bservice desk\b/i;
// shortcut: a "3+ years" mention anywhere in the ad hides the job even if it is a nice-to-have,
// because entry-level ads rarely say it. Upgrade to sentence-level parsing if it hides too much.
const YEARS_RE = /\b(\d{1,2})\s*(?:\+|plus)?\s*(?:-|to)?\s*\d*\s*years?\b/gi;

const isLocalLabel = (label, hints) => {
  const l = String(label || "").toLowerCase();
  if (!l || OTHER_REGIONS.test(l)) return false;
  return hints.some((h) => l.includes(h));
};

/** options.locations is the user's own list from profile.json; it widens the built-in Wellington set. */
export function classify(job, options = {}) {
  const extra = (options.locations || []).map((s) => String(s).toLowerCase()).filter(Boolean);
  const hints = extra.length ? [...new Set([...LOCAL_HINTS, ...extra])] : LOCAL_HINTS;

  const labels = String(job.location || "").split(";").map((s) => s.trim()).filter(Boolean);
  const isLocal = labels.some((l) => isLocalLabel(l, hints));
  // Trust only the arrangement and the title. Descriptions mention "remote" for all sorts of reasons.
  const isRemote = REMOTE_RE.test(job.work_arrangement || "") || REMOTE_RE.test(job.title || "");
  const isIt = IT_CLASS.test(job.classification || "") || IT_TITLE.test(job.title || "");

  let years = 0;
  for (const m of String(job.description || "").matchAll(YEARS_RE)) years = Math.max(years, Number(m[1]));
  const isEntry = !SENIOR_RE.test(job.title || "") && years < 3;

  const reasons = [];
  if (!isLocal && !isRemote) reasons.push("outside Wellington / not remote");
  if (!isIt) reasons.push("not an IT role");
  if (SENIOR_RE.test(job.title || "")) reasons.push("senior title");
  if (years >= 3) reasons.push(`${years}+ years required`);

  return { is_local: isLocal, is_remote: isRemote, is_it: isIt, is_entry: isEntry, reasons };
}

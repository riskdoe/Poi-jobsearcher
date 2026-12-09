const LOCAL_HINTS = [
  "wellington", "lower hutt", "upper hutt", "petone", "porirua", "wainuiomata",
  "eastbourne", "tawa", "johnsonville", "karori", "newtown", "kilbirnie", "miramar",
  "naenae", "stokes valley", "plimmerton", "paremata", "featherston",
];

// Auckland has a suburb called Mount Wellington; a NZ region named in the same label wins.
const OTHER_REGIONS = /\b(auckland|canterbury|waikato|bay of plenty|otago|northland|hawke's bay|manawatu|whanganui|taranaki|gisborne|tasman|nelson|marlborough|southland|west coast)\b/i;
const REMOTE_RE = /\bremote\b/i;
const SENIOR_RE = /\b(senior|sr\.?|lead|principal|architect|head of|director|manager)\b/i;
// What "in scope" means. A listing passes when any term appears in its title or classification.
// Bare "support" is deliberately absent: it admits care and customer roles.
export const DEFAULT_FIELDS = [
  "information & communication technology", "information technology", "software",
  "developer", "programmer", "engineer", "analyst", "tester", "qa", "web", "data",
  "network", "systems", "security", "devops", "cloud",
  "it support", "desktop support", "application support", "technical support",
  "helpdesk", "help desk", "service desk",
];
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
  const fieldTerms = (options.fields?.length ? options.fields : DEFAULT_FIELDS)
    .map((f) => String(f).toLowerCase().trim()).filter(Boolean);
  const haystack = (String(job.classification || "") + " " + String(job.title || "")).toLowerCase();
  // named is_it for compatibility; it means "matches the fields you asked for".
  const isIt = fieldTerms.some((term) => haystack.includes(term));

  let years = 0;
  for (const m of String(job.description || "").matchAll(YEARS_RE)) years = Math.max(years, Number(m[1]));
  const isEntry = !SENIOR_RE.test(job.title || "") && years < 3;

  const reasons = [];
  if (!isLocal && !isRemote) reasons.push("outside Wellington / not remote");
  if (!isIt) reasons.push("outside the selected job fields");
  if (SENIOR_RE.test(job.title || "")) reasons.push("senior title");
  if (years >= 3) reasons.push(`${years}+ years required`);

  return { is_local: isLocal, is_remote: isRemote, is_it: isIt, is_entry: isEntry, reasons };
}

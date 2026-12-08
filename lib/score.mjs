export const TECH = [
  "python","c++","c#","java","javascript","typescript","php","ruby","go","rust","kotlin","swift","sql",
  "mysql","postgresql","sqlite","mongodb","redis","html","css","react","angular","vue","node","express",
  "django","flask","laravel","spring",".net","docker","kubernetes","aws","azure","gcp","git","github",
  "gitlab","ci/cd","terraform","ansible","linux","windows","active directory","office 365","microsoft 365",
  "powershell","bash","networking","tcp/ip","vpn","firewall","cybersecurity","penetration testing",
  "test automation","selenium","playwright","jest","agile","scrum","jira","confluence","rest","api",
  "microservices","salesforce","power platform","dynamics","sharepoint","excel","power bi","tableau",
  "devops","service desk","helpdesk","itil","troubleshooting","hardware","intune","zendesk","jira service management",
  "machine learning","data analysis","business analysis","requirements gathering","documentation",
];

const cache = new Map();
function hasTerm(text, term) {
  const t = term.toLowerCase().trim();
  if (!t) return false;
  if (/[^a-z0-9]/.test(t)) return text.includes(t);
  let re = cache.get(t);
  if (!re) { re = new RegExp(`(^|[^a-z0-9])${t}([^a-z0-9]|$)`, "i"); cache.set(t, re); }
  return re.test(text);
}

export function profileTerms(profile) {
  const out = new Set();
  for (const s of profile.skills || []) for (const i of s.items || []) out.add(i);
  for (const p of profile.projects || []) for (const t of p.tech || []) out.add(t);
  for (const t of profile.preferences?.titles || []) out.add(t);
  return [...out].filter(Boolean);
}

const TITLE_WORDS = ["developer", "engineer", "programmer", "analyst", "support", "desk", "test", "web", "software", "graduate", "junior"];

export function scoreJob(profile, job) {
  // bullets arrive as an array at scan time and as a JSON string once read back from SQLite
  const bullets = Array.isArray(job.bullets) ? job.bullets : [];
  const text = `${job.title}\n${job.description || ""}\n${bullets.join("\n")}`.toLowerCase();
  const mine = profileTerms(profile);
  const jdTech = TECH.filter((t) => hasTerm(text, t));
  const mineText = " " + mine.join(" ").toLowerCase() + " ";
  const matched = mine.filter((t) => hasTerm(text, t));
  const matchedTech = jdTech.filter((t) => hasTerm(mineText, t));
  const gaps = jdTech.filter((t) => !hasTerm(mineText, t));

  const coverage = jdTech.length ? matchedTech.length / jdTech.length : matched.length ? 0.5 : 0;
  const titleWords = String(job.title || "").toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const titleFit = titleWords.some((w) => TITLE_WORDS.includes(w)) ? 1 : 0;
  const entry = job.is_entry === undefined ? 1 : job.is_entry ? 1 : 0;
  const place = job.is_local || job.is_remote ? 1 : 0;

  const score = Math.round(100 * (0.45 * coverage + 0.25 * titleFit + 0.15 * entry + 0.15 * place));
  return {
    score,
    coverage: Math.round(coverage * 100) / 100,
    matched: [...new Set(matched)].slice(0, 12),
    gaps: gaps.slice(0, 12),
  };
}
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync("data/jobs.db");
for (const r of db.prepare("select id, title, company, score, is_entry, is_remote, length(description) jd from jobs where active=1 order by score desc").all()) {
  console.log([r.score, r.is_entry ? "E" : "-", r.is_remote ? "R" : "-", r.jd, r.id, r.title, "|", r.company].join(" "));
}

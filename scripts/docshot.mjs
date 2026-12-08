import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync("data/jobs.db");
console.log(JSON.stringify(db.prepare("select id, kind, verify_ok, verify_notes from documents order by id desc limit 2").all()));
console.log("top jobs by new score:");
for (const r of db.prepare("select score, title, company from jobs where active=1 and is_entry=1 order by score desc limit 6").all()) console.log(" ", r.score, r.title, "|", r.company);
const cv = db.prepare("select text from documents where kind='cv' order by id desc limit 1").get().text;
const pi = cv.indexOf("PROJECTS");
console.log("\n" + cv.slice(pi, pi + 1200));

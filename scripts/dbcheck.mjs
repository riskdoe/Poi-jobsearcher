import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync("data/jobs.db");
const one = (s) => db.prepare(s).get().n;
console.log(JSON.stringify({
  jobs: one("select count(*) n from jobs"),
  active: one("select count(*) n from jobs where active=1"),
  withJd: one("select count(*) n from jobs where description != ''"),
  entry: one("select count(*) n from jobs where is_entry=1 and active=1"),
  remote: one("select count(*) n from jobs where is_remote=1 and active=1"),
  docs: one("select count(*) n from documents"),
  apps: one("select count(*) n from applications"),
  top: db.prepare("select title, company, score from jobs where active=1 order by score desc limit 5").all(),
}, null, 1));

import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync("data/jobs.db");
console.log(JSON.stringify(db.prepare("select id, kind, verify_ok, verify_notes from documents order by id desc limit 2").all(), null, 1));
const l = db.prepare("select text from documents where kind='cover_letter' order by id desc limit 1").get();
console.log(l.text.split("\n").slice(-8).join("\n"));

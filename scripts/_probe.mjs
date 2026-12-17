import { readFileSync } from "node:fs";
const h = readFileSync("C:/Users/poidoe/AppData/Local/Temp/opencode/seekgrad.html", "utf8");
const arts = [...h.matchAll(/<article[\s\S]*?<\/article>/g)].map((m) => m[0]);
console.log("articles:", arts.length);
const clean = (s) => s.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const field = (a, name) => {
  const m = a.match(new RegExp('data-automation="' + name + '"[^>]*>([\\s\\S]*?)<\\/(span|div|strong|a)>'));
  return m ? clean(m[1]) : "";
};
const first = arts[0];
for (const f of ["jobTitle", "jobCompany", "jobCardLocation", "jobLocation", "jobShortDescription", "jobClassification", "jobSubClassification", "jobListingDate", "jobSalary", "jobWorkType"]) {
  console.log(f, "=>", JSON.stringify(field(first, f)));
}
const hybrid = arts.find((a) => /\bHybrid\b/.test(clean(a)));
console.log("\nhybrid card text:", hybrid ? clean(hybrid).slice(0, 260) : "none in this page");
const sal = arts.find((a) => /\$\d/.test(clean(a)));
console.log("salary card text:", sal ? clean(sal).slice(0, 300) : "none in this page");
const remote = arts.find((a) => /\bRemote\b/.test(clean(a)));
console.log("remote card text:", remote ? clean(remote).slice(0, 220) : "none in this page");

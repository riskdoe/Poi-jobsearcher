// Em and en dashes are a tell for machine-written prose, so they never reach a document.
const tidyDashes = (s) => String(s).replace(/\s*[\u2014\u2013]\s*/g, " - ");

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fmtDate = (iso) => {
  if (!iso) return "Present";
  if (/^\d{4}$/.test(iso)) return iso;
  const [y, m] = iso.split("-");
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  return m ? `${months[Number(m) - 1]} ${y}` : y;
};

const fmtPeriod = (exp) => {
  const a = fmtDate(exp.start), b = fmtDate(exp.end);
  return a === b ? a : `${a} – ${b}`;
};

function cvBullets(profile, generatedCv) {
  const out = [];
  for (const exp of profile.experience || []) {
    const g = (generatedCv.experience || []).find((x) => x.id === exp.id);
    const bullets = g?.bullets?.length
      ? g.bullets.map((b) => b.text)
      : (exp.bullets || []).map((b) => b.text);
    out.push({ exp, bullets });
  }
  return out;
}

export function renderCv(profile, generatedCv) {
  const id = profile.identity;
  const headline = String(generatedCv.headline || id.headline || "").replace(new RegExp("^" + id.name + "\\s*[—–-]\\s*", "i"), "");
  const links = (id.links || []).filter((l) => l.public).map((l) => `<a href="${esc(l.url)}">${esc(l.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a>`);
  const skills = (generatedCv.skills?.length ? generatedCv.skills : profile.skills || [])
    .map((s) => `<li><strong>${esc(s.category)}:</strong> ${esc((s.items || []).join(", "))}</li>`).join("");
  const rows = cvBullets(profile, generatedCv).map(({ exp, bullets }) => `
    <section class="role">
      <div class="rolehead"><h3>${esc(exp.title)} | ${esc(exp.org)}</h3><span>${esc(fmtPeriod(exp))}</span></div>
      <p class="where">${esc(exp.location || "")}</p>
      <ul>${bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>
      ${(exp.achievements || []).length ? `<p class="ach"><strong>Selected achievements:</strong></p><ul>${exp.achievements.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}
    </section>`).join("");
  const chosen = (generatedCv.projects || []).map((p) => p.id).filter(Boolean);
  const selected = chosen.length ? (profile.projects || []).filter((p) => chosen.includes(p.id)) : profile.projects || [];
  const projects = selected.map((p) => `
    <section class="project"><h3>${esc(p.name)}</h3><p>${esc(p.description)}</p></section>`).join("");
  const education = (profile.education || []).map((e) => `
    <section class="edu"><h3>${esc(e.qualification)}</h3><p>${esc(e.institution)} — ${esc(e.location || "")} · Completed ${esc(e.completed)}${e.level ? " · " + esc(e.level) : ""}</p></section>`).join("");

  const html = `
<article class="doc cv">
  <header>
    <h1>${esc(id.name)}</h1>
    <p class="headline">${esc(headline)}</p>
    <p class="contact">${esc(id.location)} · ${esc(id.phone)} · <a href="mailto:${esc(id.email)}">${esc(id.email)}</a></p>
    <p class="contact">${links.join(" · ")}</p>
  </header>
  <section><h2>Summary</h2><p>${esc(generatedCv.summary || profile.summary)}</p></section>
  <section><h2>Technical Skills</h2><ul class="skills">${skills}</ul></section>
  <section><h2>Experience</h2>${rows}</section>
  <section><h2>Education</h2>${education}</section>
  ${projects ? `<section><h2>Projects</h2>${projects}</section>` : ""}
</article>`;

  const text = [
    id.name, headline, `${id.location} | ${id.phone} | ${id.email}`,
    "", "SUMMARY", generatedCv.summary || profile.summary,
    "", "TECHNICAL SKILLS",
    ...(generatedCv.skills?.length ? generatedCv.skills : profile.skills || []).map((s) => `- ${s.category}: ${(s.items || []).join(", ")}`),
    "", "EXPERIENCE",
    ...cvBullets(profile, generatedCv).flatMap(({ exp, bullets }) => [
      `${exp.title} | ${exp.org} | ${fmtPeriod(exp)}`,
      ...bullets.map((b) => `- ${b}`),
      ...(exp.achievements || []).map((a) => `- ${a}`), "",
    ]),
    "EDUCATION", ...(profile.education || []).map((e) => `${e.qualification} | ${e.institution} | ${e.completed}`),
    "", "PROJECTS", ...selected.map((p) => `${p.name}: ${p.description}`),
  ].join("\n");

  return { html: tidyDashes(html), text: tidyDashes(text) };
}

export function renderLetter(profile, job, letter) {
  const id = profile.identity;
  const today = new Date().toLocaleDateString("en-NZ", { day: "numeric", month: "long", year: "numeric" });
  const recipient = letter.recipient?.trim() || "Hiring Manager";
  // Keep only the salutation: models like to paste a whole signature block in here.
  const signOff = (String(letter.signOff || "Kind regards").split("\n")[0].replace(/[,:]$/, "").trim()) || "Kind regards";
  // Models sometimes append the sign-off to the last paragraph; the renderer owns it.
  const paragraphs = (letter.paragraphs || []).map((p, i, all) =>
    i === all.length - 1 ? String(p).replace(/s*(yours (sincerely|faithfully)|kind regards|regards|sincerely)[sS]*$/i, "").trim() : p
  ).filter(Boolean);

  const html = `
<article class="doc letter">
  <p class="date">${esc(today)}</p>
  <p class="to">${esc(recipient)}<br>${esc(job.company)}</p>
  ${letter.subject ? `<p class="subject"><strong>${esc(letter.subject)}</strong></p>` : ""}
  ${paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}
  <p class="sign">${esc(signOff)}</p>
  <p class="sign">${esc(id.name)}<br>${esc(id.phone)} · ${esc(id.email)}</p>
</article>`;

  const text = [
    today, "", recipient, job.company, "",
    letter.subject || "", "",
    ...paragraphs.flatMap((p) => [p, ""]),
    signOff, id.name, `${id.phone} | ${id.email}`,
  ].join("\n");

  return { html: tidyDashes(html), text: tidyDashes(text) };
}
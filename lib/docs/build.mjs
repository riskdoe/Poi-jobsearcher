import { chatJson } from "../llm.mjs";

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["cv", "letter"],
  properties: {
    cv: {
      type: "object",
      additionalProperties: false,
      required: ["headline", "summary", "skills", "experience", "projects", "gaps"],
      properties: {
        headline: { type: "string" },
        summary: { type: "string" },
        skills: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["category", "items"],
            properties: { category: { type: "string" }, items: { type: "array", items: { type: "string" } } },
          },
        },
        experience: {
          type: "array",
          items: {
            type: "object",
            additionalProperties: false,
            required: ["id", "bullets"],
            properties: {
              id: { type: "string" },
              bullets: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["src", "text"],
                  properties: { src: { type: "string" }, text: { type: "string" } },
                },
              },
            },
          },
        },
        gaps: { type: "array", items: { type: "string" } },
        projects: { type: "array", items: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string" } } } },
      },
    },
    letter: {
      type: "object",
      additionalProperties: false,
      required: ["recipient", "subject", "paragraphs", "signOff"],
      properties: {
        recipient: { type: "string" },
        subject: { type: "string" },
        paragraphs: { type: "array", items: { type: "string" } },
        signOff: { type: "string" },
      },
    },
  },
};

const SYSTEM = `You tailor application documents for one job applicant in New Zealand. You are a careful editor, not a writer of fiction.

Hard rules:
- The applicant profile is the only source of facts about them. Never add employers, job titles, dates, qualifications, technologies, metrics, accomplishments or claims that are not in the profile.
- Every CV bullet must be a rewrite of one existing profile bullet, and you must name that source bullet's id in "src". You may drop bullets, reorder them, and reword them to reflect the job ad. You may not merge unrelated bullets or invent new ones.
- Never link to a project or profile marked "public": false. Never imply the employer can view a private repository.
- Cover letter: New Zealand convention, 230-320 words total across the paragraphs, 3-4 paragraphs. Put the sign-off only in "signOff", never inside a paragraph. Open with the role title and any reference number from the ad. Give one specific reason for this employer drawn from the ad, then one or two concrete proof points from the profile. If profile.identity.workRights is null, do not mention work rights or visa status at all. No salary discussion. New Zealand English spelling.
- Address the letter to a named person only if the ad names one. Otherwise use "Hiring Manager".
- Be honest about being an early-career candidate: do not describe the applicant as senior, expert or highly experienced.
- cv.headline must target this ad: 4-8 words naming the role and the strongest relevant skill. Never include the applicant's name.
- cv.projects lists the ids of at most three profile projects worth showing for this ad, most relevant first.
- Never write internal notes, "private", "not public", release status or repository visibility into any document. Those are for the applicant only.
- Never use em dashes (—) or en dashes (–). They read as machine-written. Use a comma, a colon, brackets or a full stop instead. Plain hyphens in compound words are fine.`;

export async function buildDocuments(profile, job, { model } = {}) {
  const payload = {
    job: {
      title: job.title,
      company: job.company,
      location: job.location,
      workArrangement: job.work_arrangement,
      salary: job.salary,
      url: job.url,
      description: String(job.description || job.bullets?.join("\n") || "").slice(0, 6000),
    },
    profile: {
      identity: profile.identity,
      summary: profile.summary,
      skills: profile.skills,
      education: profile.education,
      experience: profile.experience,
      projects: (profile.projects || []).map((p) => ({ id: p.id, name: p.name, description: p.description, tech: p.tech, public: p.public })),
      preferences: profile.preferences,
    },
  };

  return chatJson({
    system: SYSTEM,
    user: JSON.stringify(payload),
    schema: SCHEMA,
    name: "application_documents",
    model,
    temperature: 0.35,
  });
}
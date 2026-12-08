export const seekJob = (item) => {
  const classification = item.classifications?.length
    ? [item.classifications[0].classification?.description, item.classifications[0].subclassification?.description].filter(Boolean).join(" / ")
    : "";
  return {
    id: "seek:" + item.id,
    source: "seek",
    source_id: String(item.id),
    url: "https://www.seek.co.nz/job/" + item.id,
    title: (item.title || "").trim(),
    company: (item.advertiser?.description || item.companyName || "").trim(),
    location: (item.locations || []).map((l) => l.label).filter(Boolean).join("; "),
    work_arrangement: item.workArrangements?.displayText || "",
    // salaryLabel is sometimes marketing copy ("Unlock potential with ..."), so keep it only when it looks like pay.
    salary: /\$|\d|salary/i.test(item.salaryLabel || "") ? item.salaryLabel.trim() : "",
    classification,
    posted_at: item.listingDate || null,
    description: "",
    bullets: item.bulletPoints || [],
  };
};

const ENTITIES = { "&#x27;": "'", "&#39;": "'", "&quot;": '"', "&amp;": "&", "&lt;": "<", "&gt;": ">", "&nbsp;": " " };
export const decodeEntities = (s) =>
  s.replace(/&#x27;|&#39;|&quot;|&amp;|&lt;|&gt;|&nbsp;/g, (m) => ENTITIES[m])
   .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
   .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));

/** HTML fragment -> readable plain text, preserving bullet and paragraph breaks. */
export const htmlToText = (html) =>
  decodeEntities(
    String(html)
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<li[^>]*>/gi, "\n- ")
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\r/g, "")
    .split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\n\n(?=- )/g, "\n")
    .trim();

/**
 * Pull the job ad body out of a SEEK job page. The ad sits in the element carrying
 * data-automation="jobAdDetails"; everything else on the page is chrome.
 */
export function extractSeekAd(html) {
  const attr = 'data-automation="jobAdDetails"';
  const at = html.indexOf(attr);
  if (at < 0) return "";
  const tagStart = html.lastIndexOf("<", at);
  const tagName = (html.slice(tagStart + 1, at).match(/^[a-zA-Z0-9-]+/) || ["div"])[0];
  const openEnd = html.indexOf(">", at);
  const re = new RegExp("<\\/?" + tagName + "\\b[^>]*>", "gi");
  re.lastIndex = openEnd + 1;
  let depth = 1, m;
  while ((m = re.exec(html))) {
    if (m[0][1] === "/") depth--;
    else depth++;
    if (depth === 0) break;
  }
  return htmlToText(html.slice(openEnd + 1, m ? m.index : openEnd + 8000));
}
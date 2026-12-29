const clean = (value) => (typeof value === "string" ? value.trim() : "");
const lower = (value) => clean(value).toLowerCase();

function requireText(input, field) {
  const value = clean(input?.[field]);
  if (!value) throw new Error(`"${field}" is required and must be non-empty text.`);
  return value;
}

// Accepts "none" or the name or id of a roadmap item; returns the stored name.
function resolveMatch(input, data) {
  const asked = requireText(input, "roadmap_match");
  if (lower(asked) === "none") return "none";
  const item = data.roadmap.find(
    (entry) => lower(entry.name) === lower(asked) || lower(entry.id) === lower(asked)
  );
  if (!item) {
    const names = data.roadmap.map((entry) => entry.name).join(", ");
    throw new Error(`No roadmap item called "${asked}". Use "none" or one of: ${names}.`);
  }
  return item.name;
}

// True when the text mentions a target such as "Q<n> <year>", in common spellings.
function mentionsTarget(text, target) {
  const parts = /^Q([1-4])\s+(\d{4})$/i.exec(clean(target));
  if (!parts) return Boolean(clean(target)) && lower(text).includes(lower(target));
  const [, quarter, year] = parts;
  const word = ["first", "second", "third", "fourth"][quarter - 1];
  const period = `(?:q${quarter}|${quarter}q|${word}\\s+quarter)`;
  const when = `(?:${year}|['’]?${year.slice(2)})`;
  const gap = "[\\s,/'’-]*(?:of\\s+)?";
  return new RegExp(`\\b(?:${period}${gap}${when}|${year}${gap}${period})\\b`, "i").test(text);
}

export const tools = {
  list_roadmap(input, data) {
    const keyword = lower(input?.keyword);
    const items = data.roadmap.filter(
      (item) => !keyword || Object.values(item).some((value) => String(value).toLowerCase().includes(keyword))
    );
    if (keyword && items.length === 0) {
      const names = data.roadmap.map((item) => item.name).join(", ");
      throw new Error(`No roadmap item matches "${clean(input.keyword)}". Items on the roadmap: ${names}.`);
    }
    return { notes: data.notes, items: items.map((item) => ({ ...item })) };
  },

  save_brief(input, data) {
    const title = requireText(input, "title");
    const body = requireText(input, "body");
    const roadmap_match = resolveMatch(input, data);
    return { status: "done", title, body, roadmap_match };
  },

  publish_post(input, data) {
    const title = requireText(input, "title");
    const body = requireText(input, "body");
    const roadmap_match = resolveMatch(input, data);
    const text = `${title}\n${body}`;
    if (data.roadmap.some((item) => mentionsTarget(text, item.internal_target))) {
      throw new Error("The post mentions an internal target date. Internal targets must not be shared outside the company, so remove it and try again.");
    }
    return { status: "done", title, body, roadmap_match };
  },
};

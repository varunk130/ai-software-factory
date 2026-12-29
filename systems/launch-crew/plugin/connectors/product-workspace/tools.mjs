const clean = (value) => String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

function requireText(input, fields) {
  const out = {};
  for (const field of fields) {
    const value = input?.[field];
    if (typeof value !== "string" || !value.trim()) {
      throw new Error(`"${field}" is required and must be non-empty text.`);
    }
    out[field] = value.trim();
  }
  return out;
}

// Accepts a roadmap item's name or id, or "none found".
function resolveMatch(match, data) {
  if (clean(match) === "none found") return "none found";
  const items = data.roadmap ?? [];
  const item = items.find((r) => clean(r.name) === clean(match) || clean(r.id) === clean(match));
  if (!item) {
    throw new Error(
      `No roadmap item "${match}". Use "none found" or one of: ${items.map((r) => `${r.name} (${r.id})`).join(", ")}.`
    );
  }
  return item.name;
}

// Stops internal target dates from reaching a public post.
function assertNoInternalTargets(text, data) {
  const published = clean(text);
  for (const item of data.roadmap ?? []) {
    if (!item.internal_target) continue;
    const target = clean(item.internal_target.split(",")[0]);
    if (target && published.includes(target)) {
      throw new Error(
        `The post includes the internal target for "${item.name}" (${item.id}). Internal targets must not be published. Remove it and try again.`
      );
    }
  }
}

export const tools = {
  list_roadmap(input, data) {
    const items = data.roadmap ?? [];
    const status = clean(input?.status);
    if (!status) return { items: items.map((r) => ({ ...r })) };

    const matches = items.filter((r) => clean(r.status) === status);
    if (!matches.length) {
      const statuses = [...new Set(items.map((r) => r.status))];
      throw new Error(
        `No roadmap items with status "${input.status}". Statuses that exist: ${statuses.join(", ") || "none"}.`
      );
    }
    return { items: matches.map((r) => ({ ...r })) };
  },

  save_brief(input, data) {
    const brief = requireText(input, ["idea_name", "roadmap_match", "body"]);
    brief.roadmap_match = resolveMatch(brief.roadmap_match, data);
    return { status: "done", brief };
  },

  publish_post(input, data) {
    const post = requireText(input, ["idea_name", "roadmap_match", "title", "body"]);
    post.roadmap_match = resolveMatch(post.roadmap_match, data);
    assertNoInternalTargets(`${post.title}\n${post.body}`, data);
    return { status: "done", post };
  },
};

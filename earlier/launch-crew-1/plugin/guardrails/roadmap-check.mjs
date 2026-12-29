export function check(tool, input) {
  const guarded = ["product-workspace.save_brief", "product-workspace.publish_post"];
  const stop = (why) => ({
    allow: false,
    reason: `${why}, so this call was stopped; ask the product lead for lab software to review and approve it.`
  });

  if (typeof tool !== "string" || tool.trim() === "") {
    return stop("The tool name could not be read");
  }

  // The rule covers only the brief and the launch post.
  if (!guarded.includes(tool)) {
    return { allow: true };
  }

  try {
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
      return stop("The input could not be read");
    }
    if (!Object.prototype.hasOwnProperty.call(input, "roadmap_match")) {
      return stop("roadmap_match is missing");
    }
    const match = input.roadmap_match;
    if (typeof match !== "string") {
      return stop("roadmap_match is not text");
    }
    if (match !== "none") {
      return stop("roadmap_match is not exactly \"none\", meaning this work may already be on the roadmap");
    }
    return { allow: true };
  } catch {
    return stop("The input could not be read");
  }
}

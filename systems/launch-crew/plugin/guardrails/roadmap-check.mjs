const GUARDED = [
  "product-workspace.save_brief",
  "product-workspace.publish_post",
];

export function check(tool, input) {
  if (typeof tool !== "string" || tool.trim() === "") {
    return {
      allow: false,
      reason: "This call was stopped because the tool name could not be read, and the Product lead can approve it.",
    };
  }

  // The rule covers only saving the brief and publishing the post.
  if (!GUARDED.includes(tool)) {
    return { allow: true };
  }

  const action = tool === "product-workspace.publish_post" ? "Publishing the post" : "Saving the brief";
  const stop = (why) => ({
    allow: false,
    reason: `${action} was stopped because ${why}, so check the roadmap with product-workspace.list_roadmap and ask the Product lead to approve it if it still cannot pass.`,
  });

  try {
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
      return stop("the call details could not be read");
    }

    const match = input.roadmap_match;

    if (typeof match !== "string" || match.trim() === "") {
      return stop("roadmap_match is missing, empty or not text");
    }

    if (match !== "none found") {
      return stop("roadmap_match is not exactly 'none found', which means the idea may already be on the roadmap");
    }

    return { allow: true };
  } catch {
    return stop("the call details could not be read");
  }
}

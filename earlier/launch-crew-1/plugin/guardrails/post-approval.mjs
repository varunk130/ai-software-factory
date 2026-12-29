// Post Approval: holds every launch post for the product lead.
// This check sees only what the agent sends, so it cannot verify an approval.
// It therefore never allows publish_post, whatever the input says.
// Publishing approved text must happen through a step the agent does not control.
export function check(tool, input) {
  if (typeof tool !== "string" || tool.trim() === "") {
    return {
      allow: false,
      reason: "This call was stopped because the tool name could not be read, so ask the product lead to review it.",
    };
  }

  const name = tool.trim().toLowerCase();

  // Other tools are outside this rule.
  if (name !== "product-workspace.publish_post") {
    return { allow: true };
  }

  const readable = (value) => typeof value === "string" && value.trim() !== "";

  if (!input || typeof input !== "object" || !readable(input.title) || !readable(input.body)) {
    return {
      allow: false,
      reason: "Publishing was stopped because the post has no readable title and body, so prepare both and show them to the product lead for approval.",
    };
  }

  return {
    allow: false,
    reason: "Publishing was stopped, so show the exact title and body to the product lead, who must approve that text and publish it through a step outside this agent.",
  };
}

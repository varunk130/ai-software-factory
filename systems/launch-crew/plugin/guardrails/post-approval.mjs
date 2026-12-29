// Post Approval: holds every publish_post call for the product lead.
//
// Nothing the agent sends can prove that the lead approved this exact title and body,
// so this function never allows publish_post on its own. An "approved" flag in the input
// is ignored because the agent could write it itself. The approval step has to live
// outside this function: the lead publishes the post, or the system running this check
// releases the held call after the lead approves that exact text.
const GUARDED_TOOL = "product-workspace.publish_post";

export function check(tool, input) {
  if (typeof tool !== "string" || tool.trim() === "") {
    return {
      allow: false,
      reason: "This call was stopped because the tool name could not be read, so ask the product lead to review it.",
    };
  }

  if (tool.trim().toLowerCase() !== GUARDED_TOOL) {
    return { allow: true };
  }

  const readable = (value) => typeof value === "string" && value.trim() !== "";

  if (!input || !readable(input.title) || !readable(input.body)) {
    return {
      allow: false,
      reason: "Publishing was stopped because the title or body is missing or unreadable, so write both as text and show them to the product lead for approval.",
    };
  }

  return {
    allow: false,
    reason: "Publishing is on hold: show the product lead the exact title and body, which only they can approve, and ask again if either one changes.",
  };
}

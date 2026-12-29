export function check(tool, input) {
  if (typeof tool !== "string" || tool.trim() === "") {
    return {
      allow: false,
      reason: "This call was stopped because the tool name can't be read, so ask the head of partnerships to review it."
    };
  }

  // This guardrail covers replies only.
  if (tool.trim().toLowerCase() !== "messages.send_reply") {
    return { allow: true };
  }

  // Every reply is held. Nothing in the input can prove a person approved it,
  // so approval fields or claims written by the agent are deliberately ignored.
  // The approval step outside this function releases the exact input that was approved.
  return {
    allow: false,
    reason: "This reply is held until the head of partnerships sees the recipient_email, subject, body, recommendation and revenue_share_percent and approves this exact input, and any edit needs a new approval."
  };
}

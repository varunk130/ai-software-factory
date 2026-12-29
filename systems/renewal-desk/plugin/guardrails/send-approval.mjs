// Send Approval: every support-desk.send_offer call is held.
// The check receives only what the agent sent, so nothing in `input` can prove approval
// (an "approved" flag would be the agent vouching for itself). The head of customer success
// must approve and release the held call outside this function.
export function check(tool, input) {
  if (typeof tool !== "string" || tool.trim() === "") {
    return {
      allow: false,
      reason: "This call was stopped because the tool name could not be read, and only the head of customer success can approve a customer message."
    };
  }

  const name = tool.trim().toLowerCase();

  // Only customer sends are covered by this rule.
  if (name !== "support-desk.send_offer") {
    return { allow: true };
  }

  const id = input && typeof input.customer_id === "string" ? input.customer_id.trim() : "";
  const target = id ? " to customer " + JSON.stringify(id) : "";

  return {
    allow: false,
    reason: "Sending the offer" + target + " was stopped until the head of customer success approves this exact customer, discount and message, and any change needs a new approval."
  };
}

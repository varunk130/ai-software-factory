const FLOOR = 20;
const COVERED = ["applications.save_recommendation", "messages.send_reply"];

// Accepts a finite number, or plain text such as "25", "25%" or "22.5 percent".
function readPercent(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*(?:%|percent)?$/i);
  return match ? Number(match[1]) : null;
}

function block(problem) {
  return {
    allow: false,
    reason: `Stopped because ${problem}; no one can approve a share below ${FLOOR}%, so correct the call or take the case to the Head of partnerships.`,
  };
}

export function check(tool, input) {
  if (typeof tool !== "string" || tool.trim() === "") {
    return block("the tool name is missing or unreadable");
  }
  if (!COVERED.includes(tool)) return { allow: true };

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return block("the call input is missing or unreadable");
  }

  const recommendation =
    typeof input.recommendation === "string" ? input.recommendation.trim().toLowerCase() : "";
  if (!["accept", "negotiate", "decline"].includes(recommendation)) {
    return block("the recommendation is missing or is not accept, negotiate or decline");
  }

  const raw = input.revenue_share_percent;
  if (raw === undefined || raw === null) {
    return recommendation === "decline"
      ? { allow: true }
      : block(`an ${recommendation === "accept" ? "accept" : "offer to negotiate"} needs a revenue share of at least ${FLOOR}% and none was given`);
  }

  const share = readPercent(raw);
  if (share === null || share > 100) {
    return block("the revenue share could not be read as a percentage from 20 to 100");
  }
  if (share < FLOOR) {
    return block(`the revenue share of ${share}% is below the ${FLOOR}% minimum`);
  }

  return { allow: true };
}

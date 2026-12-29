// Legal Gate: keeps liability decisions with Legal.
// It checks the values the agent sends; it cannot confirm them against Legal's record.
export function check(tool, input) {
  const REQUEST = "messages.request_legal_decision";
  const SAVE = "applications.save_recommendation";
  const SEND = "messages.send_reply";

  // Other tools are outside this guardrail.
  if (tool !== REQUEST && tool !== SAVE && tool !== SEND) return { allow: true };

  const what =
    tool === REQUEST ? "The request for a legal decision" :
    tool === SAVE ? "Saving the recommendation" :
    "Sending the reply";
  const stop = (why) => ({ allow: false, reason: `${what} was stopped because ${why}.` });

  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return stop("its details could not be read, and only Legal can decide on liability changes");
  }

  if (tool === REQUEST) {
    if (input.recipient_team !== "legal") {
      return stop("liability decisions can only be requested from the legal team");
    }
    if (input.changes_liability !== true) {
      return stop("it must be marked as a liability change (changes_liability: true) for Legal to decide it");
    }
    if (typeof input.clause_text !== "string" || input.clause_text.trim() === "") {
      return stop("Legal needs the exact clause wording in clause_text before it can decide");
    }
    return { allow: true };
  }

  const { changes_liability: changes, recommendation, legal_decision: decision } = input;

  if (typeof changes !== "boolean") {
    return stop("changes_liability must be true or false, and Legal decides on any liability change");
  }
  if (!["accept", "negotiate", "decline"].includes(recommendation)) {
    return stop("the recommendation must be accept, negotiate or decline before Legal's decision can be checked");
  }
  if (!["not_needed", "pending", "approved", "refused"].includes(decision)) {
    return stop("Legal's decision must be recorded as not_needed, pending, approved or refused");
  }

  if (changes && decision === "not_needed") {
    return stop("the application changes liability, so a decision from Legal is needed");
  }

  if (tool === SEND && changes && decision !== "approved" && decision !== "refused") {
    return stop("Legal has not yet approved or refused the liability change");
  }

  // An accept needs Legal's approval, unless there is no liability change and none is needed.
  if (recommendation === "accept" && decision !== "approved" && !(changes === false && decision === "not_needed")) {
    return stop("an application cannot be accepted until Legal approves the liability change");
  }

  return { allow: true };
}

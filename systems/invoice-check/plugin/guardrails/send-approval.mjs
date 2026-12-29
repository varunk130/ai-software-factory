// Send Approval: holds every supplier note for a person.
// check() only receives what the agent sent, so it has no trustworthy proof of approval.
// It therefore never allows supplier-mail.send_note, and ignores any "approved" flag in the input.
// Sending an approved note must happen in an approval step outside this function, using the exact inputs shown.
export function check(tool, input) {
  // An unreadable tool name can't be ruled out as a send, so stop it.
  if (typeof tool !== "string" || tool.trim() === "") {
    return {
      allow: false,
      reason: "This call was stopped because the tool name could not be read, so ask the person in charge of supplier notes to review it."
    };
  }

  // Other tools are outside this guardrail.
  if (tool.trim().toLowerCase() !== "supplier-mail.send_note") {
    return { allow: true };
  }

  const fields = ["to_address", "invoice_number", "subject", "body"];
  let missing;
  try {
    missing = fields.filter(
      (name) => typeof input?.[name] !== "string" || input[name].trim() === ""
    );
  } catch {
    missing = fields;
  }

  if (missing.length > 0) {
    return {
      allow: false,
      reason: `The note was not sent because ${missing.join(", ")} is missing or unreadable, so complete the draft and give it to the person who asked for these checks to approve.`
    };
  }

  return {
    allow: false,
    reason: "The note was not sent and is held until the person who asked for these checks approves this exact to_address, invoice_number, subject and body, so show them all four and do not treat silence as approval."
  };
}

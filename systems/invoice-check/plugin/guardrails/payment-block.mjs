export function check(tool, input) {
  const reason = "Setting this invoice status was stopped because agents may only use exactly checked or on_hold, and approval or payment must be done by the person in charge, outside this system.";

  if (typeof tool !== "string" || tool === "") {
    return { allow: false, reason: "This call was stopped because the tool name could not be read, so ask the person in charge to review it." };
  }

  // This rule covers only invoice status changes.
  if (tool !== "accounts.set_invoice_status") {
    return { allow: true };
  }

  try {
    if (input === null || typeof input !== "object" || Array.isArray(input) || !Object.prototype.hasOwnProperty.call(input, "status")) {
      return { allow: false, reason };
    }
    // Read once, so the value checked is the value judged.
    const status = input.status;
    if (status === "checked" || status === "on_hold") {
      return { allow: true };
    }
    return { allow: false, reason };
  } catch {
    return { allow: false, reason };
  }
}

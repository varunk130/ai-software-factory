export function check(tool, input) {
  // This rule only covers the renewal list; other tools are not its concern.
  if (tool !== "customer-accounts.list_renewals") {
    return { allow: true };
  }

  const raw = input && typeof input === "object" ? input.days_ahead : undefined;

  let days = NaN;
  if (typeof raw === "number") {
    days = raw;
  } else if (typeof raw === "string" && /^\s*\d+(\.0+)?(\s*days?)?\s*$/i.test(raw)) {
    days = parseFloat(raw);
  }

  if (days === 90) {
    return { allow: true };
  }

  return {
    allow: false,
    reason: "The renewal list was stopped because days_ahead must be exactly 90; call it again with 90, or ask the Head of customer success to approve a different window."
  };
}

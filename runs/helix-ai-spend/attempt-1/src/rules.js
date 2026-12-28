// The rules of Tool Budget: monthly AI tool budgets per team, spend, and requests for more.
// Every function takes the current state and returns a new one. Nothing is changed in place.
// Dates are ISO strings such as "2026-12-28". Months are "2026-12". Amounts are whole dollars.

export class RuleError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "RuleError";
    this.code = code;
  }
}

const refuse = (code, message) => {
  throw new RuleError(code, message);
};

const isWhole = (n) => Number.isSafeInteger(n);
const isMonth = (m) => typeof m === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const blank = (value) => String(value ?? "").trim() === "";
const sum = (list) => list.reduce((total, item) => total + item.amount, 0);

export function createState(people, teams = []) {
  for (const t of teams) person({ people }, t.leadId);
  for (const t of teams) {
    if (!isWhole(t.budget) || t.budget < 0) refuse("bad_amount", `The budget for ${t.name} must be a whole number of dollars, zero or more.`);
  }
  for (const t of teams) {
    if (!people.some((p) => p.finance && p.id !== t.leadId)) {
      refuse("bad_setup", `${t.name} needs a finance person other than its lead. Add one before starting.`);
    }
  }
  return {
    people: people.map((p) => ({ ...p })),
    teams: teams.map((t) => ({ ...t })),
    budgets: [],
    spends: [],
    requests: [],
    log: [],
  };
}

export function person(state, id) {
  const found = state.people.find((p) => p.id === id);
  if (!found) refuse("unknown_person", "That person is not known. Choose someone from the list.");
  return found;
}

function team(state, id) {
  const found = state.teams.find((t) => t.id === id);
  if (!found) refuse("unknown_team", "That team is not known. Choose a team from the list.");
  return found;
}

function budgetFor(state, t, month) {
  let best = null;
  for (const entry of state.budgets) {
    if (entry.teamId === t.id && entry.month <= month && (!best || entry.month >= best.month)) best = entry;
  }
  return best ? best.amount : t.budget;
}

const requestsFor = (state, teamId, month) => state.requests.filter((r) => r.teamId === teamId && r.month === month);
const spentIn = (state, teamId, month) => sum(state.spends.filter((s) => s.teamId === teamId && s.month === month));

export function teamStatus(state, teamId, month) {
  const t = team(state, teamId);
  const requests = requestsFor(state, teamId, month);
  const budget = budgetFor(state, t, month);
  const extra = sum(requests.filter((r) => r.status === "approved"));
  const approved = budget + extra;
  const spent = spentIn(state, teamId, month);
  const left = approved - spent;
  const pending = requests.find((r) => r.status === "pending");
  const declined = requests.some((r) => r.status === "declined");
  const holding = pending && !declined ? Math.min(pending.amount, Math.floor(budget / 10)) : 0;
  const level = spent >= approved ? "out" : spent * 5 >= approved * 4 ? "low" : "ok";
  return { budget, extra, approved, spent, left, holding, canSpend: left + holding, level, pendingRequestId: pending ? pending.id : null };
}

const logged = (state, entry) => [...state.log, entry];

export function setBudget(state, { teamId, month, amount, actorId, date }) {
  const actor = person(state, actorId);
  const t = team(state, teamId);
  if (!actor.finance) refuse("not_finance", "Only finance can set budgets. Ask someone in finance.");
  if (t.leadId === actorId) refuse("own_team", "You lead this team, so another finance person has to set its budget.");
  if (!isMonth(month) || month < date.slice(0, 7)) refuse("bad_month", "Choose this month or a later month. Past budgets cannot be changed.");
  if (!isWhole(amount) || amount < 0) refuse("bad_amount", "Enter the budget in whole dollars, zero or more.");
  return {
    ...state,
    budgets: [...state.budgets, { teamId, month, amount, byId: actorId, date }],
    log: logged(state, { date, type: "budget_set", actorId, teamId, month, amount, refId: null, note: "" }),
  };
}

export function logSpend(state, { teamId, month, amount, tool, note, actorId, date }) {
  const actor = person(state, actorId);
  const t = team(state, teamId);
  if (!actor.finance && t.leadId !== actorId) refuse("not_allowed", "Only this team's lead or finance can log its spend.");
  if (!isMonth(month) || month > date.slice(0, 7)) refuse("bad_month", "Choose this month or an earlier month.");
  if (!isWhole(amount) || amount === 0) refuse("bad_amount", "Enter the amount in whole dollars, not zero. Use a minus sign to correct a mistake.");
  if (blank(tool)) refuse("missing_tool", "Name the tool this spend was for.");
  if (amount < 0 && blank(note)) refuse("missing_note", "Add a note saying what this correction fixes.");
  const spent = spentIn(state, teamId, month);
  if (spent + amount < 0) {
    refuse("below_zero", `That would take the month's total below zero. The most you can take off is $${spent.toLocaleString("en-US")}.`);
  }
  const id = `s${state.spends.length + 1}`;
  const entry = { id, teamId, month, amount, tool: String(tool).trim(), note: String(note ?? "").trim(), byId: actorId, date };
  return {
    ...state,
    spends: [...state.spends, entry],
    log: logged(state, { date, type: "spend_logged", actorId, teamId, month, amount, refId: id, note: entry.note }),
  };
}

export function requestMoney(state, { teamId, amount, reason, actorId, date }) {
  person(state, actorId);
  const t = team(state, teamId);
  if (t.leadId !== actorId) refuse("not_lead", "Only the team's lead can ask for extra money.");
  if (!isWhole(amount) || amount <= 0) refuse("bad_amount", "Enter the amount in whole dollars, more than zero.");
  if (blank(reason)) refuse("missing_reason", "Say why the team needs the money.");
  const month = date.slice(0, 7);
  if (requestsFor(state, teamId, month).some((r) => r.status === "pending")) {
    refuse("already_pending", "This team already has a request waiting for this month. Wait for finance to answer it.");
  }
  const id = `r${state.requests.length + 1}`;
  const why = String(reason).trim();
  const request = { id, teamId, month, amount, reason: why, byId: actorId, date, status: "pending", decidedById: null, decidedOn: null, answer: "" };
  return {
    ...state,
    requests: [...state.requests, request],
    log: logged(state, { date, type: "money_requested", actorId, teamId, month, amount, refId: id, note: why }),
  };
}

export function decideRequest(state, { requestId, approve, answer, actorId, date }) {
  const actor = person(state, actorId);
  const request = state.requests.find((r) => r.id === requestId);
  if (!request) refuse("unknown_request", "That request is not known. Choose one from the list.");
  if (!actor.finance) refuse("not_finance", "Only finance can answer requests.");
  if (team(state, request.teamId).leadId === actorId) refuse("own_team", "You lead this team, so another finance person has to answer.");
  if (request.status !== "pending") refuse("not_pending", "This request has already been answered.");
  if (!approve && blank(answer)) refuse("missing_reason", "Give a reason for declining.");
  const said = String(answer ?? "").trim();
  const status = approve ? "approved" : "declined";
  return {
    ...state,
    requests: state.requests.map((r) => (r.id === requestId ? { ...r, status, decidedById: actorId, decidedOn: date, answer: said } : r)),
    log: logged(state, {
      date,
      type: approve ? "request_approved" : "request_declined",
      actorId,
      teamId: request.teamId,
      month: request.month,
      amount: request.amount,
      refId: requestId,
      note: said,
    }),
  };
}

export function todo(state, personId, month) {
  const who = person(state, personId);
  const decide = state.requests
    .filter((r) => r.status === "pending" && who.finance && team(state, r.teamId).leadId !== personId)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => r.id);
  const ask = state.teams
    .filter((t) => {
      if (t.leadId !== personId) return false;
      const status = teamStatus(state, t.id, month);
      return status.level !== "ok" && !status.pendingRequestId;
    })
    .map((t) => t.id);
  return { decide, ask };
}

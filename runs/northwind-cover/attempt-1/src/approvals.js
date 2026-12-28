// The rules: who has to approve a purchase, who can stand in, and what happened to it.
// Every function takes the current state and returns a new one. Nothing is changed in place.
// Dates are ISO strings such as "2026-12-28".

export class ApprovalError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ApprovalError";
    this.code = code;
  }
}

/** people: [{ id, name, title, managerId, limit }]. `limit` is the largest amount the person can approve. */
export function createState(people) {
  return { people, requests: [], covers: [], log: [] };
}

export function person(state, id) {
  const found = state.people.find((p) => p.id === id);
  if (!found) throw new ApprovalError("unknown_person", "That person is not on the list. Choose someone from the list.");
  return found;
}

export function findRequest(state, id) {
  const found = state.requests.find((r) => r.id === id);
  if (!found) throw new ApprovalError("unknown_request", "That purchase could not be found. Choose one from the list.");
  return found;
}

const dollars = (amount) => "$" + Number(amount).toLocaleString("en-US");

const shortDay = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Managers above the requester, up to the first one whose limit covers the amount. */
export function approvalChain(state, requesterId, amount) {
  const chain = [];
  let current = person(state, requesterId);
  while (current.managerId) {
    current = person(state, current.managerId);
    chain.push(current.id);
    if (current.limit >= amount) return chain;
  }
  throw new ApprovalError("no_approver", `Nobody above ${person(state, requesterId).name} can approve ${dollars(amount)}. Check the amount.`);
}

export function submitRequest(state, { id, requesterId, amount, supplier, item, date }) {
  if (!(amount > 0)) throw new ApprovalError("bad_amount", "The amount must be more than zero. Enter the price in dollars.");
  if (state.requests.some((r) => r.id === id)) throw new ApprovalError("duplicate", `Purchase ${id} already exists. Use a new number.`);
  const chain = approvalChain(state, requesterId, amount);
  const request = { id, requesterId, amount, supplier, item, date, chain, approvals: [], status: "waiting" };
  return {
    ...state,
    requests: [...state.requests, request],
    log: [...state.log, { date, type: "submitted", requestId: id, actorId: requesterId }],
  };
}

const isDate = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
};

/** Whether two covers share at least one day, counting only the days before either was ended. */
function sharesDay(cover, from, to) {
  const start = cover.from > from ? cover.from : from;
  const end = cover.to < to ? cover.to : to;
  return start <= end && (cover.endedOn === null || start < cover.endedOn);
}

/** Only the manager being covered, or that person's direct manager, may set or end a cover. */
function checkMayArrange(state, actorId, managerId) {
  const manager = person(state, managerId);
  if (actorId === managerId || actorId === manager.managerId) return;
  throw new ApprovalError("not_allowed", `Only ${manager.name} or their direct manager can set or end this cover. Ask one of them.`);
}

export function setCover(state, { id, managerId, coverId, from, to, actorId, date }) {
  person(state, managerId);
  person(state, coverId);
  person(state, actorId);
  checkMayArrange(state, actorId, managerId);
  if (managerId === coverId) throw new ApprovalError("self_cover", "A person cannot cover for themselves. Choose a different colleague.");
  if (!isDate(from) || !isDate(to) || from < date || to < from) {
    throw new ApprovalError("bad_dates", `Choose a first day of ${shortDay(date)} or later, and a last day that is not before the first day.`);
  }
  if (state.covers.some((c) => c.id === id)) throw new ApprovalError("duplicate", "This cover has already been saved. Check the list of covers.");
  const clash = state.covers.find((c) => c.managerId === managerId && sharesDay(c, from, to));
  if (clash) {
    throw new ApprovalError(
      "overlap",
      `${person(state, managerId).name} already has cover from ${shortDay(clash.from)} to ${shortDay(clash.to)}. End that cover first, or choose other days.`,
    );
  }
  return {
    ...state,
    covers: [...state.covers, { id, managerId, coverId, from, to, endedOn: null }],
    log: [...state.log, { date, type: "cover_set", actorId, managerId, coverId, from, to }],
  };
}

export function endCover(state, { id, actorId, date }) {
  const cover = state.covers.find((c) => c.id === id);
  if (!cover) throw new ApprovalError("unknown_cover", "That cover could not be found. Choose one from the list.");
  person(state, actorId);
  checkMayArrange(state, actorId, cover.managerId);
  if (cover.endedOn !== null || date > cover.to) throw new ApprovalError("cover_over", "This cover is already over, so there is nothing to end.");
  const { managerId, coverId, from, to } = cover;
  return {
    ...state,
    covers: state.covers.map((c) => (c.id === id ? { ...c, endedOn: date } : c)),
    log: [...state.log, { date, type: "cover_ended", actorId, managerId, coverId, from, to }],
  };
}

/** The cover in effect for this manager on this date, or null. A person with one is away. */
export function activeCover(state, managerId, date) {
  person(state, managerId);
  return (
    state.covers.find((c) => c.managerId === managerId && c.from <= date && date <= c.to && (c.endedOn === null || date < c.endedOn)) ?? null
  );
}

/** The person whose turn it is, or null when the request is closed. */
export function currentApprover(request) {
  return request.status === "waiting" ? request.chain[request.approvals.length] : null;
}

/** Who stands in for the away approver of the current step, or null when nobody can. */
function standIn(state, request, date) {
  const approverId = currentApprover(request);
  const cover = activeCover(state, approverId, date);
  if (!cover) return null;

  const step = request.approvals.length;
  const lastStep = step === request.chain.length - 1;
  const canStandIn = (id) =>
    !activeCover(state, id, date) &&
    id !== request.requesterId &&
    !request.approvals.some((a) => a.approverId === id) &&
    !request.chain.slice(step + 1).includes(id) &&
    (!lastStep || person(state, id).limit >= request.amount);

  if (canStandIn(cover.coverId)) return cover.coverId;

  // Otherwise go up the manager line. Another person's cover is never followed.
  const seen = new Set([approverId]);
  let id = person(state, approverId).managerId;
  while (id && !seen.has(id)) {
    if (canStandIn(id)) return id;
    seen.add(id);
    id = person(state, id).managerId;
  }
  return null;
}

/** Everyone who can decide the request on this date: the step's approver, then any stand-in. */
export function approversFor(state, request, date) {
  const approverId = currentApprover(request);
  if (!approverId) return [];
  const other = standIn(state, request, date);
  return other ? [approverId, other] : [approverId];
}

/** decision is "approve" or "reject". */
export function decide(state, { requestId, actorId, decision, date }) {
  const request = findRequest(state, requestId);
  if (request.status !== "waiting") throw new ApprovalError("closed", `Purchase ${requestId} is already ${request.status}. No decision is needed.`);
  if (decision !== "approve" && decision !== "reject") throw new ApprovalError("bad_decision", "Choose approve or reject.");
  const actor = person(state, actorId);
  const allowed = approversFor(state, request, date);
  if (!allowed.includes(actorId)) {
    const names = allowed.map((id) => person(state, id).name).join(" or ");
    throw new ApprovalError("not_your_turn", `${actor.name} cannot decide ${requestId} on this date. It is waiting for ${names}.`);
  }

  const approverId = currentApprover(request);
  const behalf = actorId === approverId ? {} : { onBehalfOf: approverId };
  const approvals = decision === "approve" ? [...request.approvals, { approverId: actorId, date, ...behalf }] : request.approvals;
  const status = decision === "reject" ? "rejected" : approvals.length === request.chain.length ? "approved" : "waiting";
  return {
    ...state,
    requests: state.requests.map((r) => (r.id === requestId ? { ...r, approvals, status } : r)),
    log: [...state.log, { date, type: decision === "approve" ? "approved" : "rejected", requestId, actorId, ...behalf }],
  };
}

/** Requests this person can decide on this date, in the order they were sent. */
export function waitingFor(state, personId, date) {
  person(state, personId);
  return state.requests.filter((r) => approversFor(state, r, date).includes(personId));
}

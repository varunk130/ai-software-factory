// The rules: who has to approve a purchase, and what happened to it.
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
  return { people, requests: [], log: [] };
}

export function person(state, id) {
  const found = state.people.find((p) => p.id === id);
  if (!found) throw new ApprovalError("unknown_person", `No person with id ${id}`);
  return found;
}

export function findRequest(state, id) {
  const found = state.requests.find((r) => r.id === id);
  if (!found) throw new ApprovalError("unknown_request", `No request with id ${id}`);
  return found;
}

/** Managers above the requester, up to the first one whose limit covers the amount. */
export function approvalChain(state, requesterId, amount) {
  const chain = [];
  let current = person(state, requesterId);
  while (current.managerId) {
    current = person(state, current.managerId);
    chain.push(current.id);
    if (current.limit >= amount) return chain;
  }
  throw new ApprovalError("no_approver", `Nobody above ${requesterId} can approve ${amount}`);
}

export function submitRequest(state, { id, requesterId, amount, supplier, item, date }) {
  if (!(amount > 0)) throw new ApprovalError("bad_amount", "The amount must be more than zero");
  if (state.requests.some((r) => r.id === id)) throw new ApprovalError("duplicate", `Request ${id} already exists`);
  const chain = approvalChain(state, requesterId, amount);
  const request = { id, requesterId, amount, supplier, item, date, chain, approvals: [], status: "waiting" };
  return {
    ...state,
    requests: [...state.requests, request],
    log: [...state.log, { date, type: "submitted", requestId: id, actorId: requesterId }],
  };
}

/** The person whose turn it is, or null when the request is closed. */
export function currentApprover(request) {
  return request.status === "waiting" ? request.chain[request.approvals.length] : null;
}

/** decision is "approve" or "reject". */
export function decide(state, { requestId, actorId, decision, date }) {
  const request = findRequest(state, requestId);
  if (request.status !== "waiting") throw new ApprovalError("closed", `Request ${requestId} is already ${request.status}`);
  if (decision !== "approve" && decision !== "reject") throw new ApprovalError("bad_decision", "The decision must be approve or reject");
  if (currentApprover(request) !== actorId) throw new ApprovalError("not_your_turn", `${person(state, actorId).name} is not the current approver`);

  const approvals = decision === "approve" ? [...request.approvals, { approverId: actorId, date }] : request.approvals;
  const status = decision === "reject" ? "rejected" : approvals.length === request.chain.length ? "approved" : "waiting";
  return {
    ...state,
    requests: state.requests.map((r) => (r.id === requestId ? { ...r, approvals, status } : r)),
    log: [...state.log, { date, type: decision === "approve" ? "approved" : "rejected", requestId, actorId }],
  };
}

/** Requests waiting for this person on this date. */
export function waitingFor(state, personId, date) {
  person(state, personId);
  return state.requests.filter((r) => currentApprover(r) === personId);
}

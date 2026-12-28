// Purchase approvals: who has to approve a purchase, and what happened to it.
// Every function takes the current state and returns a new one. Nothing is changed in place.
// Dates are ISO strings such as "2026-12-28".

export class ApprovalError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

/** people: [{ id, name, managerId, limit }] where limit is the largest amount the person can approve. */
export function createState(people) {
  return { people, requests: [], log: [], delegations: [] };
}

export function person(state, id) {
  const found = state.people.find((p) => p.id === id);
  if (!found) throw new ApprovalError("unknown_person", `No person with id ${id}`);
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

export function submitRequest(state, { id, requesterId, amount, supplier, date }) {
  if (!(amount > 0)) throw new ApprovalError("bad_amount", "Amount must be more than zero");
  if (state.requests.some((r) => r.id === id)) throw new ApprovalError("duplicate", `Request ${id} already exists`);
  const chain = approvalChain(state, requesterId, amount);
  const request = { id, requesterId, amount, supplier, date, chain, approvals: [], status: "waiting" };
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

export function decide(state, { requestId, actorId, decision, date }) {
  const request = state.requests.find((r) => r.id === requestId);
  if (!request) throw new ApprovalError("unknown_request", `No request with id ${requestId}`);
  if (request.status !== "waiting") throw new ApprovalError("closed", `Request ${requestId} is already ${request.status}`);
  if (decision !== "approve" && decision !== "reject") throw new ApprovalError("bad_decision", "Decision must be approve or reject");
  const approverId = currentApprover(request);
  let delegation = null;
  if (approverId !== actorId) {
    delegation = canActFor(state, actorId, approverId, date);
    if (!delegation) throw new ApprovalError("not_your_turn", `${actorId} is not the current approver`);
  }
  if (actorId === request.requesterId) throw new ApprovalError("self_approval", `${actorId} cannot decide their own request`);
  if (request.approvals.some((a) => actedBy(a) === actorId)) {
    throw new ApprovalError("self_approval", `${actorId} already approved request ${requestId}`);
  }

  const delegationId = delegation ? delegation.id : null;
  const approvals =
    decision === "approve"
      ? [...request.approvals, { approverId, actedBy: actorId, delegationId, date }]
      : request.approvals;
  // The fix: someone who covered an earlier step can't also approve their own later step,
  // so that step moves to their manager instead of being refused forever.
  const manager = person(state, actorId).managerId;
  const chain =
    delegation && decision === "approve" && manager
      ? request.chain.map((id, i) => (i >= approvals.length && id === actorId ? manager : id))
      : request.chain;
  const status = decision === "reject" ? "rejected" : approvals.length === request.chain.length ? "approved" : "waiting";
  return {
    ...state,
    requests: state.requests.map((r) => (r.id === requestId ? { ...r, chain, approvals, status } : r)),
    log: [
      ...state.log,
      {
        date,
        type: decision === "approve" ? "approved" : "rejected",
        requestId,
        actorId,
        onBehalfOf: delegation ? delegation.delegatorId : null,
        delegationId,
      },
    ],
  };
}

/** Requests waiting for this person on this date, directly or through an active delegation. */
export function waitingFor(state, personId, date) {
  person(state, personId);
  return state.requests.filter((r) => {
    const approverId = currentApprover(r);
    if (approverId === null) return false;
    if (r.requesterId === personId) return false;
    if (r.approvals.some((a) => actedBy(a) === personId)) return false;
    return approverId === personId || canActFor(state, personId, approverId, date) !== null;
  });
}

// ---- Delegation ----

function actedBy(approval) {
  return approval.actedBy ?? approval.approverId;
}

function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function activeDelegations(state, date) {
  return (state.delegations ?? []).filter((d) => d.from <= date && date <= d.to);
}

export function canActFor(state, actorId, approverId, date) {
  return activeDelegations(state, date).find((d) => d.delegatorId === approverId && d.delegateId === actorId) ?? null;
}

export function createDelegation(state, { id, actorId, delegatorId, delegateId, from, to, date }) {
  if (actorId !== delegatorId) throw new ApprovalError("not_delegator", "Only the delegator can create their delegation");
  if (to < from) throw new ApprovalError("bad_dates", "to is earlier than from");
  const delegator = person(state, delegatorId);
  const delegate = person(state, delegateId);
  if (delegatorId === delegateId) throw new ApprovalError("self_delegation", "Cannot delegate to yourself");
  const existing = state.delegations ?? [];
  if (existing.some((d) => d.id === id)) throw new ApprovalError("duplicate", `Delegation ${id} already exists`);
  if (existing.some((d) => d.delegatorId === delegatorId && d.from <= d.to && d.from <= to && from <= d.to)) {
    throw new ApprovalError("delegation_overlap", "Delegator already has a delegation in that range");
  }
  if (delegate.limit < delegator.limit) throw new ApprovalError("delegate_limit_too_low", "Delegate's limit is lower than the delegator's");
  if (from < date) throw new ApprovalError("delegation_start_in_past", "Delegation cannot start in the past");
  return {
    ...state,
    delegations: [...existing, { id, delegatorId, delegateId, from, to }],
    log: [...state.log, { date, type: "delegation_created", actorId, delegationId: id, delegatorId, delegateId, from, to }],
  };
}

export function revokeDelegation(state, { id, actorId, date }) {
  const existing = state.delegations ?? [];
  const found = existing.find((d) => d.id === id);
  if (!found) throw new ApprovalError("unknown_delegation", `No delegation with id ${id}`);
  if (actorId !== found.delegatorId) throw new ApprovalError("not_delegator", "Only the delegator can revoke their delegation");
  if (found.to < date) throw new ApprovalError("delegation_not_active", `Delegation ${id} has already ended`);
  // to = date - 1; when from >= date this leaves an empty range, so it never takes effect.
  const updated = { ...found, to: addDays(date, -1) };
  return {
    ...state,
    delegations: existing.map((d) => (d.id === id ? updated : d)),
    log: [
      ...state.log,
      {
        date,
        type: "delegation_revoked",
        actorId,
        delegationId: id,
        delegatorId: found.delegatorId,
        delegateId: found.delegateId,
        from: updated.from,
        to: updated.to,
      },
    ],
  };
}

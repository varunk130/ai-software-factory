const RECOMMENDATIONS = ["accept", "negotiate", "decline"];
const LEGAL_DECISIONS = ["not_needed", "pending", "approved", "refused"];

const norm = (value) => String(value).trim().toLowerCase();

function requireText(input, name) {
  const value = input?.[name];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${name} is required and must be non-empty text.`);
  }
  return value.trim();
}

function requireBoolean(input, name) {
  if (typeof input?.[name] !== "boolean") {
    throw new Error(`${name} is required and must be true or false.`);
  }
  return input[name];
}

function requireOneOf(input, name, allowed) {
  const value = norm(requireText(input, name));
  if (!allowed.includes(value)) {
    throw new Error(`${name} "${input[name]}" is not valid. Use one of: ${allowed.join(", ")}.`);
  }
  return value;
}

function findThread(input, data) {
  const id = requireText(input, "application_id");
  const thread = data.threads.find((t) => norm(t.application_id) === norm(id));
  if (!thread) {
    const known = data.threads.map((t) => `${t.application_id} (${t.company})`).join(", ");
    throw new Error(`No application "${id}". Applications that exist: ${known}.`);
  }
  return thread;
}

function legalRequestsFor(data, applicationId) {
  return data.legal_requests
    .filter((r) => r.application_id === applicationId)
    .sort((a, b) => a.asked_on.localeCompare(b.asked_on));
}

export const tools = {
  request_legal_decision(input, data) {
    const thread = findThread(input, data);
    const team = requireText(input, "recipient_team");
    if (norm(team) !== "legal") {
      const known = data.teams.map((t) => t.team).join(", ");
      throw new Error(`recipient_team "${team}" is not allowed. It must be legal. Teams that exist: ${known}.`);
    }
    const legal = data.teams.find((t) => norm(t.team) === "legal");
    if (!legal) {
      const known = data.teams.map((t) => t.team).join(", ");
      throw new Error(`No team "legal" on record. Teams that exist: ${known}.`);
    }
    if (!requireBoolean(input, "changes_liability")) {
      throw new Error("changes_liability is false. Legal is only asked to decide clauses that change liability.");
    }
    const clause = requireText(input, "clause_text");
    const question = requireText(input, "question");

    const same = legalRequestsFor(data, thread.application_id)
      .filter((r) => norm(r.clause_text) === norm(clause))
      .pop();
    if (same) {
      const when = same.decided_on ? ` on ${same.decided_on}` : `, asked on ${same.asked_on}`;
      throw new Error(`${same.request_id} already covers this clause for ${thread.application_id}: ${same.status}${when}.`);
    }

    return {
      status: "done",
      application_id: thread.application_id,
      company: thread.company,
      recipient_team: legal.team,
      recipient_email: legal.email,
      changes_liability: true,
      clause_text: clause,
      question,
    };
  },

  send_reply(input, data) {
    const thread = findThread(input, data);
    const id = thread.application_id;
    if (thread.reply_status === "sent") {
      throw new Error(`A reply for ${id} was already sent on ${thread.sent_on}.`);
    }
    const email = requireText(input, "recipient_email");
    if (norm(email) !== norm(thread.contact_email)) {
      throw new Error(`recipient_email "${email}" is not the contact for ${id}. The contact on record is ${thread.contact_email}.`);
    }

    const recommendation = requireOneOf(input, "recommendation", RECOMMENDATIONS);
    const share = input.revenue_share_percent;
    const hasShare = share !== undefined && share !== null;
    if (!hasShare && recommendation !== "decline") {
      throw new Error(`revenue_share_percent is required for ${recommendation}.`);
    }
    if (hasShare && !(Number.isFinite(share) && share >= 0 && share <= 100)) {
      throw new Error("revenue_share_percent must be a number from 0 to 100.");
    }

    const changesLiability = requireBoolean(input, "changes_liability");
    const decision = requireOneOf(input, "legal_decision", LEGAL_DECISIONS);
    const latest = legalRequestsFor(data, id).pop();

    if (changesLiability) {
      if (decision === "not_needed") {
        throw new Error("A liability change needs Legal's decision, so legal_decision cannot be not_needed.");
      }
      if (!latest) {
        throw new Error(`No Legal request is recorded for ${id}. Use request_legal_decision first.`);
      }
      if (decision !== latest.status) {
        throw new Error(`legal_decision "${decision}" does not match ${latest.request_id}, which is ${latest.status}.`);
      }
      if (recommendation === "accept" && decision !== "approved") {
        throw new Error(`Cannot accept a liability change while Legal's decision is ${decision}.`);
      }
    } else {
      if (decision !== "not_needed") {
        throw new Error("With changes_liability false, legal_decision must be not_needed.");
      }
      if (latest && latest.status === "pending") {
        throw new Error(`${latest.request_id} for ${id} is still pending, so changes_liability cannot be false.`);
      }
    }

    const subject = requireText(input, "subject");
    const body = requireText(input, "body");

    return {
      status: "done",
      application_id: id,
      company: thread.company,
      recipient_email: thread.contact_email,
      recommendation,
      revenue_share_percent: hasShare ? share : null,
      changes_liability: changesLiability,
      legal_decision: decision,
      legal_request_id: latest ? latest.request_id : null,
      subject,
      body,
    };
  },
};

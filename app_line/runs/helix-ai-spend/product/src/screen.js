// The screens. `render` turns a view into HTML and `act` handles what a person does.
// Both are plain functions, so they can be tested without a browser.
//
// A view is { state, personId, date, tab, month, open, draft, message }.
// month is the month chosen on Teams (null means the month of the date). open is the form on show.
// Buttons:  <button data-action="approve" data-id="7">
// Forms:    <form data-action="submit"> with named fields. Every field arrives in `act` as a string.
// Fields that act on change: <select data-change="person" name="personId">

import { decideRequest, logSpend, person, requestMoney, RuleError, setBudget, teamStatus, todo } from "./rules.js";

export const PRODUCT = "Tool Budget";
export const TABS = [
  { id: "todo", label: "To do" },
  { id: "teams", label: "Teams" },
  { id: "history", label: "History" },
];

export function openScreen(state, { personId, date }) {
  return { state, personId, date, tab: TABS[0].id, month: null, open: null, draft: null, message: null };
}

/** Always use this for text that came from a person. */
export function text(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export const money = (amount) => (amount < 0 ? "-$" : "$") + Math.abs(Number(amount)).toLocaleString("en-US");

export function day(iso) {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

const monthName = (month) =>
  new Date(month + "-01T00:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

/**
 * "1200", "1,200", "$1,200" and "-$50" are fine. A comma is only accepted between groups of three digits,
 * so "12,50" is never read as 1250. Anything else is left for the rules to refuse.
 */
function dollars(value) {
  const match = /^(-?)\s*\$?\s*(-?)(\d+|[1-9]\d{0,2}(?:,\d{3})+)$/.exec(String(value ?? "").trim());
  if (!match || (match[1] && match[2])) return NaN;
  const amount = Number(match[3].replaceAll(",", ""));
  return match[1] || match[2] ? -amount : amount;
}

const teamOf = (state, id) => state.teams.find((t) => t.id === id);
const nameOf = (state, id) => state.people.find((p) => p.id === id)?.name ?? "Someone";

/** The finance people who can answer for a team, by name. */
function deciders(state, teamId) {
  const names = state.people.filter((p) => p.finance && p.id !== teamOf(state, teamId).leadId).map((p) => p.name);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names[0];
}

/** A refused action returns the same state with a message { kind: "problem", text }. */
export function act(view, action, data = {}) {
  const { state, personId: actorId, date } = view;
  const closed = { open: null, draft: null, message: null };
  const done = (next, message) => ({ ...view, state: next, open: null, draft: null, message: { kind: "done", text: message } });
  try {
    switch (action) {
      case "tab":
        return { ...view, ...closed, tab: data.id };
      case "person":
        return { ...view, ...closed, personId: person(state, data.personId).id };
      case "date":
        return data.date ? { ...view, ...closed, date: data.date, month: null } : view;
      case "month":
        return data.month ? { ...view, ...closed, month: data.month } : view;
      case "open":
        return { ...view, ...closed, open: { form: data.form, id: data.id } };
      case "cancel":
        return { ...view, ...closed };
      case "spend": {
        const amount = dollars(data.amount);
        const next = logSpend(state, { teamId: data.id, month: data.month, amount, tool: data.tool, note: data.note, actorId, date });
        const name = teamOf(state, data.id).name;
        return done(next, `${amount < 0 ? "Correction" : "Spend"} of ${money(amount)} logged for ${name}, ${monthName(data.month)}.`);
      }
      case "ask": {
        const amount = dollars(data.amount);
        const next = requestMoney(state, { teamId: data.id, amount, reason: data.reason, actorId, date });
        return done(next, `Request for ${money(amount)} sent. It is waiting for ${deciders(state, data.id)}.`);
      }
      case "budget": {
        const amount = dollars(data.amount);
        const next = setBudget(state, { teamId: data.id, month: data.month, amount, actorId, date });
        const name = teamOf(state, data.id).name;
        return done(next, `${name}'s monthly budget is ${money(amount)} from ${monthName(data.month)}.`);
      }
      case "approve":
      case "decline": {
        const approve = action === "approve";
        const next = decideRequest(state, { requestId: data.id, approve, answer: data.answer ?? "", actorId, date });
        const request = next.requests.find((r) => r.id === data.id);
        const name = teamOf(state, request.teamId).name;
        return done(next, `${approve ? "Approved" : "Declined"} ${money(request.amount)} for ${name}, ${monthName(request.month)}.`);
      }
      default:
        return view;
    }
  } catch (error) {
    if (error instanceof RuleError) return { ...view, draft: data, message: { kind: "problem", text: error.message } };
    throw error;
  }
}

const button = (label, form, id, main = false) =>
  `<button${main ? ' class="main"' : ""} data-action="open" data-form="${form}" data-id="${text(id)}">${label}</button>`;

const LEVELS = { ok: "On track", low: "Running low", out: "Used up" };
const level = (status) => `<span class="level ${status.level}">${LEVELS[status.level]}</span>`;

const leftText = (left) => (left < 0 ? `${money(-left)} over` : money(left));

const spendLine = (s) =>
  `Spent ${money(s.spent)} of ${money(s.approved)} approved (budget ${money(s.budget)}, extra ${money(s.extra)})`;

const holdingLine = (s) => (s.holding ? `<p>${money(s.holding)} more may be spent while waiting (not approved).</p>` : "");

function age(from, to) {
  const days = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86400000));
  return days === 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
}

function requestCard(view, request) {
  const { state } = view;
  const s = teamStatus(state, request.teamId, request.month);
  return `<div class="card">
  <div>
    <h3>${text(teamOf(state, request.teamId).name)} asks for <span class="amount">${money(request.amount)}</span></h3>
    <p>${text(nameOf(state, request.byId))} asked ${age(request.date, view.date)} (${day(request.date)}), for ${monthName(request.month)}</p>
    <p class="reason">Reason: ${text(request.reason)}</p>
    <p>${spendLine(s)} ${level(s)}</p>
    ${holdingLine(s)}
  </div>
  <div class="actions">
    <button class="main" data-action="approve" data-id="${text(request.id)}">Approve ${money(request.amount)}</button>
    ${button("Decline", "decline", request.id)}
  </div>
</div>`;
}

function todoTab(view) {
  const { state, personId } = view;
  const me = person(state, personId);
  const month = view.date.slice(0, 7);
  const { decide, ask } = todo(state, personId, month);
  const find = (id) => state.requests.find((r) => r.id === id);
  const mine = state.teams.filter((t) => t.leadId === personId);
  const isMine = (r) => mine.some((t) => t.id === r.teamId);
  const waiting = state.requests.filter((r) => r.status === "pending" && isMine(r));
  const answered = state.requests.filter((r) => r.status !== "pending" && r.month === month && isMine(r));
  const parts = [];

  if (decide.length) parts.push(`<h2>Waiting for you to answer (${decide.length})</h2>`, ...decide.map((id) => requestCard(view, find(id))));

  if (ask.length) {
    parts.push("<h2>Budget warnings</h2>");
    for (const id of ask) {
      const s = teamStatus(state, id, month);
      parts.push(`<div class="card">
  <div>
    <h3>${text(teamOf(state, id).name)} ${level(s)}</h3>
    <p>${spendLine(s)} in ${monthName(month)}. ${s.left < 0 ? `${money(-s.left)} over.` : `${money(s.left)} left.`}</p>
  </div>
  <div class="actions">${button("Ask for more", "ask", id, true)}</div>
</div>`);
    }
  }

  if (waiting.length) {
    parts.push("<h2>Your requests waiting for finance</h2>");
    for (const r of waiting) {
      const s = teamStatus(state, r.teamId, r.month);
      parts.push(`<div class="card">
  <div>
    <h3>${text(teamOf(state, r.teamId).name)}: ${money(r.amount)} for ${monthName(r.month)} ${level(s)}</h3>
    <p>Waiting for ${text(deciders(state, r.teamId))}. Asked ${age(r.date, view.date)}.</p>
    <p>${spendLine(s)}</p>
    ${holdingLine(s)}
  </div>
</div>`);
    }
  }

  if (answered.length) {
    parts.push("<h2>Answers this month</h2>");
    for (const r of answered) {
      parts.push(`<div class="card"><div>
    <h3>${text(teamOf(state, r.teamId).name)}: ${money(r.amount)} <span class="status ${r.status === "approved" ? "approved" : "rejected"}">${r.status === "approved" ? "Approved" : "Declined"}</span></h3>
    <p>By ${text(nameOf(state, r.decidedById))} on ${day(r.decidedOn)}${r.answer ? `: ${text(r.answer)}` : ""}</p>
  </div></div>`);
    }
  }

  if (!decide.length && !ask.length) {
    const none = me.finance || mine.length ? "Nothing needs you right now." : "Nothing is waiting for you. You do not lead a team.";
    parts.unshift(`<p class="empty">${none}</p>`);
  }
  return parts.join("\n");
}

function visibleTeams(state, me) {
  return state.teams.filter((t) => me.finance || t.leadId === me.id);
}

function teamsTab(view) {
  const { state, personId } = view;
  const me = person(state, personId);
  const current = view.date.slice(0, 7);
  const month = view.month ?? current;
  const teams = visibleTeams(state, me);
  if (!teams.length) return `<p class="empty">You do not lead a team, so there are no budgets to show.</p>`;
  const rows = teams.map((t) => ({ t, s: teamStatus(state, t.id, month) }));
  const total = (key) => rows.reduce((n, row) => n + row.s[key], 0);
  const hold = (amount) => (amount ? `<small>+ ${money(amount)} not approved</small>` : "");

  const row = ({ t, s }) => {
    const pending = state.requests.filter((r) => r.teamId === t.id && r.status === "pending");
    const askable = t.leadId === me.id && month === current && !s.pendingRequestId;
    return `<tr>
  <th scope="row" class="team">${text(t.name)}<small>Lead: ${text(nameOf(state, t.leadId))}</small>${pending
    .map((r) => `<small>${money(r.amount)} request for ${monthName(r.month)} waiting for ${text(deciders(state, t.id))}</small>`)
    .join("")}</th>
  <td>${money(s.budget)}</td>
  <td>${money(s.extra)}</td>
  <td>${money(s.spent)}</td>
  <td>${leftText(s.left)}${hold(s.holding)}</td>
  <td>${level(s)}</td>
  <td><div class="actions wrap">
    ${button("Log spend", "spend", t.id)}
    ${askable ? button("Ask for more", "ask", t.id) : ""}
    ${me.finance && t.leadId !== me.id ? button("Set budget", "budget", t.id) : ""}
  </div></td>
</tr>`;
  };

  return `<div class="filter"><h2>${monthName(month)}</h2>
  <label>Month <input type="month" data-change="month" name="month" value="${text(month)}"></label></div>
<div class="scroll"><table>
  <thead><tr><th>Team</th><th>Budget</th><th>Extra</th><th>Spent</th><th>Left</th><th>Level</th><th>Actions</th></tr></thead>
  <tbody>${rows.map(row).join("")}</tbody>
  ${
    teams.length > 1
      ? `<tfoot><tr><th scope="row">All ${teams.length} teams</th><td>${money(total("budget"))}</td><td>${money(total("extra"))}</td><td>${money(total("spent"))}</td><td>${leftText(total("left"))}${hold(total("holding"))}</td><td></td><td></td></tr></tfoot>`
      : ""
  }
</table></div>`;
}

function describe(state, entry) {
  const team = text(teamOf(state, entry.teamId).name);
  const when = monthName(entry.month);
  const amount = money(entry.amount);
  const why = entry.note ? text(entry.note) : "";
  switch (entry.type) {
    case "budget_set":
      return `set the monthly budget for ${team} to ${amount} from ${when}`;
    case "spend_logged": {
      const tool = text(state.spends.find((s) => s.id === entry.refId)?.tool);
      const what = entry.amount < 0 ? `corrected ${team} spend on ${tool} by ${amount}` : `logged ${amount} of ${tool} spend for ${team}`;
      return `${what} (${when})${why ? `. Note: ${why}` : ""}`;
    }
    case "money_requested":
      return `asked for ${amount} more for ${team} for ${when}. Reason: ${why}`;
    case "request_approved":
      return `approved ${amount} more for ${team} for ${when}${why ? `. Note: ${why}` : ""}`;
    default:
      return `declined ${amount} more for ${team} for ${when}. Reason: ${why}`;
  }
}

function historyTab(view) {
  const { state, personId } = view;
  const me = person(state, personId);
  const ids = new Set(visibleTeams(state, me).map((t) => t.id));
  const entries = state.log
    .filter((e) => ids.has(e.teamId))
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!entries.length) return `<p class="empty">There is no history to show yet.</p>`;
  return `<h2>History</h2>
<ul class="history">${entries
    .map((e) => {
      const year = e.date.slice(0, 4) === view.date.slice(0, 4) ? "" : `, ${e.date.slice(0, 4)}`;
      return `<li><time datetime="${text(e.date)}">${day(e.date)}${year}</time> <strong>${text(nameOf(state, e.actorId))}</strong> ${describe(state, e)}</li>`;
    })
    .join("")}</ul>`;
}

const field = (label, name, value, extra = "") =>
  `<label>${label} <input name="${name}" value="${text(value)}" ${extra}></label>`;

const form = (action, id, title, body, submit) => `<form class="form" data-action="${action}" data-id="${text(id)}">
  <h2>${title}</h2>
  ${body}
  <div class="actions"><button class="main">${submit}</button><button type="button" data-action="cancel">Cancel</button></div>
</form>`;

/** The open form, only if the signed-in person may use it. */
function openForm(view) {
  const { state, personId, open } = view;
  if (!open) return "";
  const me = person(state, personId);
  const draft = view.draft ?? {};
  const current = view.date.slice(0, 7);
  const chosen = view.month ?? current;

  if (open.form === "decline") {
    const r = state.requests.find((x) => x.id === open.id);
    if (!r || r.status !== "pending" || !me.finance || teamOf(state, r.teamId).leadId === me.id) return "";
    return form(
      "decline",
      r.id,
      `Decline ${money(r.amount)} for ${text(teamOf(state, r.teamId).name)}`,
      field("Reason for declining", "answer", draft.answer),
      "Decline request",
    );
  }

  const t = teamOf(state, open.id);
  if (!t) return "";
  const lead = t.leadId === me.id;
  const name = text(t.name);

  if (open.form === "spend" && (lead || me.finance)) {
    const month = draft.month ?? (chosen < current ? chosen : current);
    const entries = state.spends.filter((s) => s.teamId === t.id && s.month === month);
    return form(
      "spend",
      t.id,
      `Log spend for ${name}`,
      `<p>To correct a mistake, enter a minus amount such as -50 and say why in the note.</p>
  ${field("Month", "month", month, `type="month" max="${text(current)}"`)}
  ${field("Amount in dollars", "amount", draft.amount)}
  ${field("Tool", "tool", draft.tool)}
  ${field("Note (needed for a correction)", "note", draft.note)}
  ${
    entries.length
      ? `<div><h3>Already logged for ${monthName(month)}</h3>${entries.map((s) => `<small>${day(s.date)}: ${text(s.tool)}, ${money(s.amount)}</small>`).join("")}</div>`
      : ""
  }`,
      "Log spend",
    );
  }

  if (open.form === "ask" && lead && !teamStatus(state, t.id, current).pendingRequestId) {
    return form(
      "ask",
      t.id,
      `Ask for more for ${name}`,
      `<p>For ${monthName(current)} only. It will wait for ${text(deciders(state, t.id))}.</p>
  ${field("Amount in dollars", "amount", draft.amount, 'inputmode="numeric"')}
  ${field("Reason", "reason", draft.reason)}`,
      "Send request",
    );
  }

  if (open.form === "budget" && me.finance && !lead) {
    const month = draft.month ?? (chosen > current ? chosen : current);
    return form(
      "budget",
      t.id,
      `Set budget for ${name}`,
      `<p>Repeats every month from the month you choose, until changed.</p>
  ${field("Starting month", "month", month, `type="month" min="${text(current)}"`)}
  ${field("Monthly budget in dollars", "amount", draft.amount ?? teamStatus(state, t.id, month).budget, 'inputmode="numeric"')}`,
      "Save budget",
    );
  }
  return "";
}

export function render(view) {
  const { state, personId, tab } = view;
  const body = tab === "teams" ? teamsTab(view) : tab === "history" ? historyTab(view) : todoTab(view);
  return `
<header class="bar">
  <strong>${text(PRODUCT)}</strong>
  <label>Signed in as
    <select data-change="person" name="personId">${state.people
      .map((p) => `<option value="${text(p.id)}"${p.id === personId ? " selected" : ""}>${text(p.name)}, ${text(p.title)}</option>`)
      .join("")}</select>
  </label>
  <label>Date <input type="date" data-change="date" name="date" value="${text(view.date)}"></label>
</header>
<nav>${TABS.map((t) => `<button data-action="tab" data-id="${t.id}"${t.id === tab ? ' aria-current="page"' : ""}>${t.label}</button>`).join("")}</nav>
${view.message ? `<p class="message ${view.message.kind}" role="status">${text(view.message.text)}</p>` : ""}
<main>${openForm(view)}
${body}</main>`;
}

// The screens. `render` turns a view into HTML and `act` handles what a person does.
// Both are plain functions, so they can be tested without a browser.
//
// A view is { state, personId, date, tab, message, coverFor }.
// Buttons:  <button data-action="approve" data-id="PO-1041">
// Forms:    <form data-action="submit"> with named fields. Every field arrives in `act` as a string.
// Fields that act on change: <select data-change="person" name="personId">

import {
  ApprovalError,
  activeCover,
  approversFor,
  currentApprover,
  decide,
  endCover,
  person,
  setCover,
  submitRequest,
  waitingFor,
} from "./approvals.js";

export const TABS = [
  { id: "waiting", label: "Waiting for me" },
  { id: "new", label: "New purchase" },
  { id: "all", label: "All purchases" },
  { id: "cover", label: "Cover" },
  { id: "history", label: "History" },
];

export function openScreen(state, { personId, date }) {
  return { state, personId, date, tab: "waiting", message: null, coverFor: null };
}

/** Always use this for text that came from a person. */
export function text(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export const money = (amount) => "$" + Number(amount).toLocaleString("en-US");

export function day(iso) {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

const name = (state, id) => text(person(state, id).name);
const plainName = (state, id) => person(state, id).name;
const done = (message) => ({ kind: "done", text: message });

export function act(view, action, data = {}) {
  try {
    switch (action) {
      case "tab":
        return { ...view, tab: data.id, message: null };
      case "person":
        return { ...view, personId: person(view.state, data.personId).id, message: null, coverFor: null };
      case "date":
        return data.date ? { ...view, date: data.date, message: null } : view;
      case "submit": {
        const id = nextId(view.state);
        const state = submitRequest(view.state, {
          id,
          requesterId: view.personId,
          amount: Number(data.amount),
          supplier: data.supplier,
          item: data.item,
          date: view.date,
        });
        return { ...view, state, tab: "all", message: done(`${id} sent for approval`) };
      }
      case "approve":
      case "reject": {
        const state = decide(view.state, { requestId: data.id, actorId: view.personId, decision: action, date: view.date });
        const behalf = state.log.at(-1).onBehalfOf;
        const forWhom = behalf ? ` for ${plainName(state, behalf)}` : "";
        const request = state.requests.find((r) => r.id === data.id);
        const next = request.status === "waiting" ? `. Now waiting for ${plainName(state, currentApprover(request))}` : "";
        return { ...view, state, message: done(`${data.id} ${action === "approve" ? "approved" : "rejected"}${forWhom}${next}`) };
      }
      case "coverFor":
        return { ...view, coverFor: person(view.state, data.managerId).id, message: null };
      case "setCover": {
        const state = setCover(view.state, {
          id: nextCoverId(view.state),
          managerId: data.managerId,
          coverId: data.coverId,
          from: data.from,
          to: data.to,
          actorId: view.personId,
          date: view.date,
        });
        const message = `Cover set: ${plainName(state, data.coverId)} covers for ${plainName(state, data.managerId)}, ${day(data.from)} to ${day(data.to)}`;
        return { ...view, state, message: done(message) };
      }
      case "endCover": {
        const state = endCover(view.state, { id: data.id, actorId: view.personId, date: view.date });
        const { managerId } = state.log.at(-1);
        return { ...view, state, message: done(`Cover for ${plainName(state, managerId)} ended from ${day(view.date)}`) };
      }
      default:
        return view;
    }
  } catch (error) {
    if (error instanceof ApprovalError) return { ...view, message: { kind: "problem", text: error.message } };
    throw error;
  }
}

function nextId(state) {
  return "PO-" + (1041 + state.requests.length);
}

function nextCoverId(state) {
  return "cover-" + (state.covers.length + 1);
}

export function render(view) {
  const { state, personId, tab } = view;
  const waiting = waitingFor(state, personId, view.date).length;
  return `
<header class="bar">
  <strong>Purchase approvals</strong>
  <label>Signed in as
    <select data-change="person" name="personId">${state.people
      .map((p) => `<option value="${text(p.id)}"${p.id === personId ? " selected" : ""}>${text(p.name)}, ${text(p.title)}</option>`)
      .join("")}</select>
  </label>
  <label>Date <input type="date" data-change="date" name="date" value="${text(view.date)}"></label>
</header>
<nav>${TABS.map(
    (t) =>
      `<button data-action="tab" data-id="${t.id}"${t.id === tab ? ' aria-current="page"' : ""}>${t.label}${t.id === "waiting" ? ` (${waiting})` : ""}</button>`,
  ).join("")}</nav>
${view.message ? `<p class="message ${view.message.kind}" role="status">${text(view.message.text)}</p>` : ""}
<main>${body(view)}</main>`;
}

function body(view) {
  switch (view.tab) {
    case "new":
      return newPurchase();
    case "all":
      return allPurchases(view);
    case "cover":
      return coverScreen(view);
    case "history":
      return history(view);
    default:
      return waitingList(view);
  }
}

function waitingList({ state, personId, date }) {
  const list = waitingFor(state, personId, date);
  const own = activeCover(state, personId, date);
  const away = own
    ? `<p>You are marked away until ${day(own.to)}. You can still decide your own purchases.</p>`
    : "";
  if (!list.length) return `${away}<p class="empty">Nothing is waiting for ${name(state, personId)}.</p>`;
  return (
    away +
    list
      .map((r) => {
        const [approver, other] = approversFor(state, r, date);
        const note =
          approver !== personId
            ? `<p><strong>For ${name(state, approver)}</strong>, who is away</p>`
            : other
              ? `<p>${name(state, other)} can also decide this while you are away</p>`
              : "";
        return `<article class="card">
  <div>
    <h3>${text(r.item)}</h3>
    <p>${text(r.id)}: ${text(r.supplier)}, asked for by ${name(state, r.requesterId)} on ${day(r.date)}</p>
    ${note}
  </div>
  <b class="amount">${money(r.amount)}</b>
  <div class="actions">
    <button class="main" data-action="approve" data-id="${text(r.id)}">Approve</button>
    <button data-action="reject" data-id="${text(r.id)}">Reject</button>
  </div>
</article>`;
      })
      .join("")
  );
}

function newPurchase() {
  return `<form data-action="submit" class="form">
  <label>What do you need? <input name="item" required maxlength="80"></label>
  <label>Supplier <input name="supplier" required maxlength="80"></label>
  <label>Amount in dollars <input name="amount" type="number" min="1" step="1" required></label>
  <button class="main">Send for approval</button>
</form>`;
}

function withWhom(state, request, date) {
  const [approver, other] = approversFor(state, request, date);
  if (!approver) return "";
  if (other) return `with ${name(state, approver)}, or ${name(state, other)} covering`;
  const away = activeCover(state, approver, date) ? " (away, and nobody can cover this one)" : "";
  return `with ${name(state, approver)}${away}`;
}

function allPurchases({ state, date }) {
  return `<table>
<thead><tr><th>Number</th><th>Purchase</th><th>Asked for by</th><th>Amount</th><th>Status</th></tr></thead>
<tbody>${state.requests
    .map((r) => {
      const who = withWhom(state, r, date);
      return `<tr><td>${text(r.id)}</td><td>${text(r.item)}<small>${text(r.supplier)}</small></td><td>${name(state, r.requesterId)}</td><td>${money(r.amount)}</td><td><span class="status ${r.status}">${r.status}</span>${who ? `<small>${who}</small>` : ""}</td></tr>`;
    })
    .join("")}</tbody></table>`;
}

function coverScreen(view) {
  const { state, personId, date } = view;
  const mine = state.people.filter((p) => p.id === personId || p.managerId === personId);
  const chosen = mine.some((p) => p.id === view.coverFor) ? view.coverFor : personId;
  const option = (p, selected) => `<option value="${text(p.id)}"${selected ? " selected" : ""}>${text(p.name)}, ${text(p.title)}</option>`;
  // A cover is listed while it still has a day to run on or after the chosen date.
  const running = (c) => c.to >= date && (c.endedOn === null || (date < c.endedOn && c.from < c.endedOn));
  const byStart = (a, b) => a.from.localeCompare(b.from);
  const covers = state.covers.filter((c) => running(c) && mine.some((p) => p.id === c.managerId)).sort(byStart);
  const covering = state.covers.filter((c) => running(c) && c.coverId === personId).sort(byStart);
  const dates = (c) =>
    `${day(c.from)} to ${day(c.to)}${c.endedOn === null ? "" : `, ended early from ${day(c.endedOn)}`}`;
  const when = (c) => (c.from <= date ? "Now" : "Coming up");

  return `<h2>Set cover</h2>
<form data-action="setCover" class="form">
  <label>Who will be away?
    <select name="managerId" data-change="coverFor">${mine.map((p) => option(p, p.id === chosen)).join("")}</select>
  </label>
  <label>Who covers for them?
    <select name="coverId" required><option value="">Choose a colleague</option>${state.people
      .filter((p) => p.id !== chosen)
      .map((p) => option(p, false))
      .join("")}</select>
  </label>
  <label>First day away <input type="date" name="from" min="${text(date)}" required></label>
  <label>Last day away <input type="date" name="to" min="${text(date)}" required></label>
  <p>If the colleague is not allowed to decide a purchase, it goes to someone higher up the manager line who can.</p>
  <button class="main">Set cover</button>
</form>
<h2>Current and upcoming cover</h2>
${
  covers.length
    ? covers
        .map(
          (c) => `<article class="card">
  <div>
    <h3>${name(state, c.managerId)} is away</h3>
    <p>${when(c)}: ${name(state, c.coverId)} covers, ${dates(c)}</p>
  </div>
  ${c.endedOn === null ? `<div class="actions"><button data-action="endCover" data-id="${text(c.id)}">${c.from < date ? `End cover from ${day(date)}` : "Cancel cover"}</button></div>` : ""}
</article>`,
        )
        .join("")
    : `<p class="empty">No cover is set for you or the people who report to you.</p>`
}
${
  covering.length
    ? `<h2>You are covering</h2>${covering
        .map((c) => `<article class="card"><div><h3>For ${name(state, c.managerId)}</h3><p>${when(c)}: ${dates(c)}</p></div></article>`)
        .join("")}`
    : ""
}`;
}

const DONE = { submitted: "asked for", approved: "approved", rejected: "rejected" };

export function historyLine(state, entry) {
  if (entry.type === "cover_set") {
    return `${name(state, entry.actorId)} set cover for ${name(state, entry.managerId)}: ${name(state, entry.coverId)} covers, ${day(entry.from)} to ${day(entry.to)}`;
  }
  if (entry.type === "cover_ended") {
    return `${name(state, entry.actorId)} ended cover for ${name(state, entry.managerId)} by ${name(state, entry.coverId)}, ${day(entry.from)} to ${day(entry.to)}, stopping it from ${day(entry.date)}`;
  }
  const behalf = entry.onBehalfOf ? ` for ${name(state, entry.onBehalfOf)}` : "";
  return `${name(state, entry.actorId)} ${DONE[entry.type] ?? text(entry.type)} ${text(entry.requestId ?? "")}${behalf}`.trim();
}

function history({ state }) {
  return `<ol class="history">${[...state.log]
    .reverse()
    .map((e) => `<li><time>${day(e.date)}</time> ${historyLine(state, e)}</li>`)
    .join("")}</ol>`;
}

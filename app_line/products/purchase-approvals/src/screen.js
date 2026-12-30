// The screens. `render` turns a view into HTML and `act` handles what a person does.
// Both are plain functions, so they can be tested without a browser.
//
// A view is { state, personId, date, tab, message }.
// Buttons:  <button data-action="approve" data-id="PO-1041">
// Forms:    <form data-action="submit"> with named fields. Every field arrives in `act` as a string.
// Fields that act on change: <select data-change="person" name="personId">

import { ApprovalError, currentApprover, decide, person, submitRequest, waitingFor } from "./approvals.js";

export const TABS = [
  { id: "waiting", label: "Waiting for me" },
  { id: "new", label: "New purchase" },
  { id: "all", label: "All purchases" },
  { id: "history", label: "History" },
];

export function openScreen(state, { personId, date }) {
  return { state, personId, date, tab: "waiting", message: null };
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

export function act(view, action, data = {}) {
  try {
    switch (action) {
      case "tab":
        return { ...view, tab: data.id, message: null };
      case "person":
        return { ...view, personId: person(view.state, data.personId).id, message: null };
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
        return { ...view, state, tab: "all", message: { kind: "done", text: `${id} sent for approval` } };
      }
      case "approve":
      case "reject": {
        const state = decide(view.state, { requestId: data.id, actorId: view.personId, decision: action, date: view.date });
        return { ...view, state, message: { kind: "done", text: `${data.id} ${action === "approve" ? "approved" : "rejected"}` } };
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
    case "history":
      return history(view);
    default:
      return waitingList(view);
  }
}

function waitingList({ state, personId, date }) {
  const list = waitingFor(state, personId, date);
  if (!list.length) return `<p class="empty">Nothing is waiting for ${name(state, personId)}.</p>`;
  return list
    .map(
      (r) => `<article class="card">
  <div>
    <h3>${text(r.item)}</h3>
    <p>${text(r.supplier)}, asked for by ${name(state, r.requesterId)} on ${day(r.date)}</p>
  </div>
  <b class="amount">${money(r.amount)}</b>
  <div class="actions">
    <button class="main" data-action="approve" data-id="${text(r.id)}">Approve</button>
    <button data-action="reject" data-id="${text(r.id)}">Reject</button>
  </div>
</article>`,
    )
    .join("");
}

function newPurchase() {
  return `<form data-action="submit" class="form">
  <label>What do you need? <input name="item" required maxlength="80"></label>
  <label>Supplier <input name="supplier" required maxlength="80"></label>
  <label>Amount in dollars <input name="amount" type="number" min="1" step="1" required></label>
  <button class="main">Send for approval</button>
</form>`;
}

function allPurchases({ state }) {
  return `<table>
<thead><tr><th>Number</th><th>Purchase</th><th>Asked for by</th><th>Amount</th><th>Status</th></tr></thead>
<tbody>${state.requests
    .map((r) => {
      const who = currentApprover(r);
      return `<tr><td>${text(r.id)}</td><td>${text(r.item)}<small>${text(r.supplier)}</small></td><td>${name(state, r.requesterId)}</td><td>${money(r.amount)}</td><td><span class="status ${r.status}">${r.status}</span>${who ? `<small>with ${name(state, who)}</small>` : ""}</td></tr>`;
    })
    .join("")}</tbody></table>`;
}

const DONE = { submitted: "asked for", approved: "approved", rejected: "rejected" };

export function historyLine(state, entry) {
  return `${name(state, entry.actorId)} ${DONE[entry.type] ?? text(entry.type)} ${text(entry.requestId ?? "")}`.trim();
}

function history({ state }) {
  return `<ol class="history">${[...state.log]
    .reverse()
    .map((e) => `<li><time>${day(e.date)}</time> ${historyLine(state, e)}</li>`)
    .join("")}</ol>`;
}

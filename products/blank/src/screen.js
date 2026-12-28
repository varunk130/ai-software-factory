// The screens. `render` turns a view into HTML and `act` handles what a person does.
// Both are plain functions, so they can be tested without a browser.
//
// A view is { state, personId, date, tab, message }.
// Buttons:  <button data-action="approve" data-id="7">
// Forms:    <form data-action="submit"> with named fields. Every field arrives in `act` as a string.
// Fields that act on change: <select data-change="person" name="personId">

import { person, RuleError } from "./rules.js";

export const PRODUCT = "New product";
export const TABS = [{ id: "home", label: "Home" }];

export function openScreen(state, { personId, date }) {
  return { state, personId, date, tab: TABS[0].id, message: null };
}

/** Always use this for text that came from a person. */
export function text(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export const money = (amount) => "$" + Number(amount).toLocaleString("en-US");

export function day(iso) {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** A refused action returns the same state with a message { kind: "problem", text }. */
export function act(view, action, data = {}) {
  try {
    switch (action) {
      case "tab":
        return { ...view, tab: data.id, message: null };
      case "person":
        return { ...view, personId: person(view.state, data.personId).id, message: null };
      case "date":
        return data.date ? { ...view, date: data.date, message: null } : view;
      default:
        return view;
    }
  } catch (error) {
    if (error instanceof RuleError) return { ...view, message: { kind: "problem", text: error.message } };
    throw error;
  }
}

export function render(view) {
  const { state, personId, tab } = view;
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
<main><p class="empty">Nothing is built yet.</p></main>`;
}

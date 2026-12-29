const VERDICTS = [
  { name: "Mismatch", tone: "bad" },
  { name: "Needs review", tone: "warn" },
  { name: "Matches", tone: "good" }
];
const FOLD_AT = 6;

function text(value) {
  return value === null || value === undefined ? "" : String(value).trim();
}

function esc(value) {
  return text(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function list(value) {
  return Array.isArray(value) ? value.map((entry) => entry || {}) : [];
}

function readAmount(value) {
  const raw = text(value);
  if (!raw) return { size: null, label: "Unknown" };
  const plain = Number(raw.replace(/,/g, ""));
  if (Number.isFinite(plain)) {
    const digits = Number.isInteger(plain) ? 0 : 2;
    return {
      size: Math.abs(plain),
      label: plain.toLocaleString("en-US", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
      })
    };
  }
  const found = raw.replace(/,/g, "").match(/\d+(\.\d+)?/);
  return { size: found ? Number(found[0]) : null, label: raw };
}

function readRows(result) {
  return list(result && result.items)
    .map((item, index) => {
      const name = text(item.verdict);
      const known = VERDICTS.find((v) => v.name.toLowerCase() === name.toLowerCase());
      return {
        item,
        index,
        verdict: known ? known.name : name || "No verdict",
        tone: known ? known.tone : "warn",
        matched: Boolean(known && known.name === "Matches"),
        amount: readAmount(item.amount_in_question)
      };
    })
    .sort((a, b) => {
      if (a.matched !== b.matched) return a.matched ? 1 : -1;
      const left = a.amount.size === null ? -1 : a.amount.size;
      const right = b.amount.size === null ? -1 : b.amount.size;
      return right - left || a.index - b.index;
    });
}

function readActions(result, state) {
  const approved = (state && state.approved) || {};
  return list(result && result.actions).map((action, index) => {
    const given = text(action.status).toLowerCase();
    const original = given === "done" || given === "blocked" ? given : "waiting";
    return {
      action,
      index,
      original,
      status: original === "waiting" && approved[index] ? "approved" : original
    };
  });
}

function mentions(source, token) {
  const hay = text(source).toLowerCase();
  const needle = text(token).toLowerCase();
  if (!needle) return false;
  const joined = /[\p{L}\p{N}]/u;
  let at = hay.indexOf(needle);
  while (at !== -1) {
    const before = hay.charAt(at - 1);
    const after = hay.charAt(at + needle.length);
    if (!joined.test(before) && !joined.test(after)) return true;
    at = hay.indexOf(needle, at + 1);
  }
  return false;
}

const STATUS = {
  waiting: { label: "Waiting for you", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  done: { label: "Done", tone: "good" },
  blocked: { label: "Blocked", tone: "bad" }
};

function statusMark(status) {
  const view = STATUS[status];
  return `<span class="status ${view.tone}"><i class="dot" aria-hidden="true"></i>${view.label}</span>`;
}

function renderDetail(row, actions, id) {
  const note = text(row.item.supplier_note);
  const same = note ? actions.find((a) => text(a.action.text) === note) : null;
  const linked = same || actions.find((a) =>
    mentions(a.action.title, row.item.invoice_number) ||
    mentions(a.action.text, row.item.invoice_number));
  const evidence = text(row.item.evidence)
    .split(/\s*;\s+|\s*\n+\s*/)
    .filter(Boolean)
    .map((line) => `<span class="line">${esc(line)}</span>`)
    .join("");

  let noteHtml = "";
  if (linked || note) {
    noteHtml = `<div><dt>Supplier note</dt><dd>${linked ? statusMark(linked.status) : ""}${
      note && !same ? `<p class="prose">${esc(note)}</p>` : ""
    }</dd></div>`;
  }
  return `<dl class="detail" id="${id}">
    <div><dt>Evidence</dt><dd>${evidence || '<span class="soft">None given</span>'}</dd></div>
    ${noteHtml}
  </dl>`;
}

function renderRow(row, position, open, max, actions) {
  const id = `detail-${position}`;
  const problem = text(row.item.main_problem);
  const showProblem = problem && problem.toLowerCase() !== "none";
  const size = row.amount.size || 0;
  const width = max > 0 && size > 0 ? Math.max(1.5, (size / max) * 100) : 0;
  const showAmount = !row.matched || size > 0;
  const number = text(row.item.invoice_number);

  return `<li class="row ${row.tone}${open ? " is-open" : ""}">
    <button type="button" class="row-button" data-act="open:${position}" aria-expanded="${open}"${open ? ` aria-controls="${id}"` : ""}>
      <span class="who">
        <span class="supplier">${esc(row.item.supplier) || "Unknown supplier"}</span>
        <span class="number">${esc(number) || "No number"}</span>
      </span>
      <span class="measure">
        <span class="why"><i class="dot" aria-hidden="true"></i><span>${esc(row.verdict)}</span>${
          showProblem ? `<span class="problem">${esc(problem)}</span>` : ""
        }</span>
        ${row.matched && !width ? "" : `<span class="track"><span class="bar" style="width:${width.toFixed(2)}%"></span></span>`}
      </span>
      <span class="amount${row.amount.size === null ? " unknown" : ""}">${showAmount ? esc(row.amount.label) : ""}</span>
      <span class="chevron" aria-hidden="true"></span>
    </button>
    ${open ? renderDetail(row, actions, id) : ""}
  </li>`;
}

function renderBoard(rows, state, actions) {
  if (!rows.length) {
    return '<section class="card empty"><h2>No invoices</h2></section>';
  }
  const counts = VERDICTS.map((v) => ({
    label: v.name,
    tone: v.tone,
    count: rows.filter((row) => row.verdict === v.name).length
  }));
  const other = rows.filter((row) => !VERDICTS.some((v) => v.name === row.verdict)).length;
  if (other) counts.push({ label: "Other", tone: "warn", count: other });

  const max = Math.max(0, ...rows.map((row) => row.amount.size || 0));
  const matches = rows.filter((row) => row.matched).length;
  const flagged = rows.length - matches;
  const folds = flagged > 0 && matches > FOLD_AT;
  const visible = folds && !state.all ? rows.slice(0, flagged) : rows;

  return `<section class="card board" aria-label="Invoices">
    <div class="board-top">
      <ul class="counts">${counts
        .filter((c) => c.count)
        .map((c) => `<li class="${c.tone}"><strong>${c.count}</strong><span><i class="dot" aria-hidden="true"></i>${c.label}</span></li>`)
        .join("")}</ul>
      ${flagged ? '<span class="axis">Amount in question</span>' : ""}
    </div>
    <ol class="rows">${visible
      .map((row, position) => renderRow(row, position, state.open === position, max, actions))
      .join("")}</ol>
    ${folds
      ? `<button type="button" class="fold" data-act="matches" aria-expanded="${Boolean(state.all)}">${
          state.all ? "Hide matches" : `Show ${matches} matches`
        }</button>`
      : ""}
  </section>`;
}

function renderDraft(entry) {
  const { action, index, status } = entry;
  const title = esc(action.title) || "Untitled note";
  const to = esc(action.to);
  return `<li class="card draft">
    <div class="draft-top">
      <div class="draft-name">
        <h3>${title}</h3>
        ${to ? `<p class="to">To ${to}</p>` : ""}
      </div>
      ${statusMark(status)}
    </div>
    ${text(action.text) ? `<p class="prose">${esc(action.text)}</p>` : '<p class="soft">No text</p>'}
    ${status === "waiting"
      ? `<button type="button" class="approve" data-act="approve:${index}" aria-label="Approve ${title}">Approve</button>`
      : ""}
  </li>`;
}

function renderDrafts(actions) {
  if (!actions.length) return "";
  const rank = { waiting: 0, blocked: 1, done: 2 };
  const ordered = actions
    .slice()
    .sort((a, b) => rank[a.original] - rank[b.original] || a.index - b.index);
  return `<section class="drafts">
    <h2>Supplier notes</h2>
    <ul>${ordered.map(renderDraft).join("")}</ul>
  </section>`;
}

export function start(result) {
  return { open: 0, all: false, approved: {} };
}

export function act(result, state, action) {
  const current = state || start(result);
  const [kind, value] = text(action).split(":");

  if (kind === "matches") {
    return { ...current, all: !current.all };
  }

  const index = /^\d+$/.test(value || "") ? Number(value) : -1;
  if (index < 0) return current;

  if (kind === "open") {
    if (index >= list(result && result.items).length) return current;
    return { ...current, open: current.open === index ? null : index };
  }
  if (kind === "approve") {
    const entry = readActions(result, current)[index];
    if (!entry || entry.status !== "waiting") return current;
    return { ...current, approved: { ...(current.approved || {}), [index]: true } };
  }
  return current;
}

export function render(result, state) {
  const current = state || start(result);
  const rows = readRows(result);
  const actions = readActions(result, current);
  const waiting = actions.filter((a) => a.status === "waiting").length;
  const headline = text(result && result.headline) || "Invoice check";

  return `<main class="review">
    <header>
      <div class="top">
        <span class="app">Friday Review</span>
        <span class="waiting" role="status">${waiting ? `${waiting} waiting for you` : "Nothing waiting"}</span>
      </div>
      <h1${headline.length > 110 ? ' class="long"' : ""}>${esc(headline)}</h1>
    </header>
    ${renderBoard(rows, current, actions)}
    ${renderDrafts(actions)}
  </main>`;
}

const VERDICTS = [
  { name: "Accept", tone: "good" },
  { name: "Negotiate", tone: "warn" },
  { name: "Decline", tone: "bad" },
  { name: "No verdict", tone: "none" }
];
const MIN_SHARE = 20;
const SECURITY_TONE = { strong: "good", acceptable: "warn", weak: "bad" };
const LEGAL = {
  "none asked": { short: "None", tone: "none" },
  "waiting for legal": { short: "Waiting", tone: "warn" },
  "approved by legal": { short: "Approved", tone: "good" },
  "refused by legal": { short: "Refused", tone: "bad" }
};

function str(v) {
  return v === null || v === undefined ? "" : String(v).trim();
}

function esc(v) {
  return str(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function num(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = str(v).replace(/[,\s%$€£]/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function list(result, key) {
  const v = result && result[key];
  return Array.isArray(v) ? v.map((x) => (x && typeof x === "object" ? x : {})) : [];
}

function trim1(n) {
  return String(Math.round(n * 10) / 10);
}

function shortMoney(v) {
  const n = num(v);
  if (n === null) return str(v) || "None";
  const a = Math.abs(n);
  if (a >= 999500) return trim1(n / 1e6) + "M";
  if (a >= 10000) return Math.round(n / 1000) + "k";
  if (a >= 1000) return trim1(n / 1000) + "k";
  return trim1(n);
}

function fullMoney(v) {
  const n = num(v);
  return n === null ? str(v) || "None" : Math.round(n).toLocaleString("en-US");
}

function shareText(v) {
  const n = num(v);
  return n === null ? str(v) || "None" : trim1(n) + "%";
}

function verdictOf(item) {
  const r = str(item.recommendation).toLowerCase();
  const i = VERDICTS.findIndex((v) => v.name.toLowerCase() === r);
  return i < 0 ? 3 : i;
}

function legalOf(item) {
  const s = str(item.liability_status);
  return LEGAL[s.toLowerCase()] || { short: s || "Unknown", tone: "none" };
}

function securityTone(item) {
  return SECURITY_TONE[str(item.security_grade).toLowerCase()] || "none";
}

function ordered(items) {
  return items
    .map((item, index) => ({ item, index, verdict: verdictOf(item), income: num(item.yearly_income) }))
    .sort((a, b) =>
      a.verdict - b.verdict ||
      (b.income === null ? -Infinity : b.income) - (a.income === null ? -Infinity : a.income) ||
      a.index - b.index || 0
    );
}

// Pairs a reply with its application by company name.
function itemFor(action, items) {
  if (/\blegal\b/i.test(str(action.to))) return -1;
  const text = (str(action.title) + " " + str(action.to)).toLowerCase();
  let best = -1;
  let size = 2;
  items.forEach((item, i) => {
    const name = str(item.company).toLowerCase();
    if (name.length > size && text.includes(name)) {
      best = i;
      size = name.length;
    }
  });
  return best;
}

function statusOf(action, index, state) {
  const s = str(action.status).toLowerCase();
  if (s === "done") return { key: "done", label: "Done", tone: "good" };
  if (s === "blocked") return { key: "blocked", label: "Blocked", tone: "bad" };
  if (state && state.approved && state.approved[index]) return { key: "approved", label: "Approved", tone: "good" };
  return { key: "waiting", label: "Waiting for you", tone: "warn" };
}

function mark(tone, text) {
  return `<span class="mark t-${tone}"><i class="dot" aria-hidden="true"></i><span>${esc(text)}</span></span>`;
}

export function start(result) {
  const rows = ordered(list(result, "items"));
  return { open: rows.length ? rows[0].index : 0, approved: {}, full: {} };
}

export function act(result, state, action) {
  const s = state || start(result);
  const m = /^(open|approve|full):(\d+)$/.exec(str(action));
  if (!m) return s;
  const i = Number(m[2]);
  if (m[1] === "open") {
    if (i >= list(result, "items").length) return s;
    return { ...s, open: s.open === i ? -1 : i };
  }
  const target = list(result, "actions")[i];
  if (!target) return s;
  if (m[1] === "approve") {
    if (statusOf(target, i, s).key !== "waiting") return s;
    return { ...s, approved: { ...(s.approved || {}), [i]: true } };
  }
  const full = s.full || {};
  return { ...s, full: { ...full, [i]: !full[i] } };
}

function renderShare(item) {
  const n = num(item.revenue_share);
  const text = `<span class="figure">${esc(shareText(item.revenue_share))}</span>`;
  if (n === null) return text;
  const top = n > 50 ? 100 : 50;
  const width = Math.max(0, Math.min(100, (n / top) * 100));
  const low = n < MIN_SHARE;
  return `${text}
    <span class="scale" aria-hidden="true"><span class="fill${low ? " low" : ""}" style="width:${width.toFixed(1)}%"></span><span class="floor" style="left:${(MIN_SHARE / top) * 100}%"></span></span>
    <span class="note">${low ? mark("bad", "Below 20% minimum") : "20% minimum"}</span>`;
}

function renderDetail(row, reply) {
  const { item, index } = row;
  const legal = legalOf(item);
  return `<div class="detail" id="detail-${index}">
    <div class="why">
      <h4>Main reason</h4>
      <p>${esc(item.reason) || "No reason given"}</p>
    </div>
    <dl class="facts">
      <div><dt>Revenue share</dt><dd>${renderShare(item)}</dd></div>
      <div><dt>Yearly income</dt><dd><span class="figure">${esc(fullMoney(item.yearly_income))}</span></dd></div>
      <div><dt>Security</dt><dd>${mark(securityTone(item), str(item.security_grade) || "Unknown")}</dd></div>
      <div><dt>Liability change</dt><dd>${mark(legal.tone, str(item.liability_status) || "Unknown")}</dd></div>
      ${reply ? `<div><dt>Reply</dt><dd>${mark(reply.tone, reply.label)}</dd></div>` : ""}
    </dl>
  </div>`;
}

function renderRow(row, max, open, reply) {
  const { item, index, income } = row;
  const width = income !== null && income > 0 && max > 0 ? Math.max(1, (income / max) * 100) : 0;
  const legal = legalOf(item);
  return `<li class="row${open ? " is-open" : ""}">
    <button type="button" class="line cols" data-act="open:${index}" aria-expanded="${open}"${open ? ` aria-controls="detail-${index}"` : ""}>
      <span class="name">${esc(item.company) || "Unnamed company"}</span>
      <span class="bar" aria-hidden="true"><span style="width:${width.toFixed(1)}%"></span></span>
      <span class="income"><span class="k">Income </span>${esc(shortMoney(item.yearly_income))}</span>
      <span class="share"><span class="k">Share </span>${esc(shareText(item.revenue_share))}</span>
      <span class="sec"><span class="k">Security </span>${mark(securityTone(item), str(item.security_grade) || "Unknown")}</span>
      <span class="legal"><span class="k">Liability </span>${mark(legal.tone, legal.short)}</span>
      <svg class="chev" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    ${open ? renderDetail(row, reply) : ""}
  </li>`;
}

function renderBoard(items, state, replies) {
  if (!items.length) return `<section class="board"><p class="empty">No applications yet</p></section>`;
  const rows = ordered(items);
  const max = rows.reduce((m, r) => Math.max(m, r.income || 0), 0);
  const groups = VERDICTS.map((v, i) => {
    const own = rows.filter((r) => r.verdict === i);
    if (!own.length) return "";
    const known = own.filter((r) => r.income !== null);
    const sum = known.reduce((t, r) => t + r.income, 0);
    return `<section class="group v-${v.tone}">
      <h3><i class="dot" aria-hidden="true"></i><span>${v.name}</span><span class="count">${own.length}</span>${known.length > 1 ? `<span class="sum">${esc(shortMoney(sum))} total</span>` : ""}</h3>
      <ul>${own.map((r) => renderRow(r, max, state.open === r.index, replies[r.index])).join("")}</ul>
    </section>`;
  }).join("");
  return `<section class="board" aria-label="Applications">
    <div class="cols heads" aria-hidden="true"><span>Company</span><span class="wide">Yearly income</span><span class="right">Share</span><span>Security</span><span>Liability</span><span></span></div>
    ${groups}
  </section>`;
}

function renderDraft(action, index, state, items) {
  const status = statusOf(action, index, state);
  const text = str(action.text);
  const long = text.length > 360 || text.split("\n").length > 7;
  const full = !!(state.full && state.full[index]);
  const link = itemFor(action, items);
  const legalOpen = status.key === "waiting" && link >= 0 &&
    str(items[link].liability_status).toLowerCase() === "waiting for legal";
  const title = esc(action.title) || "Untitled draft";
  return `<li class="draft">
    <div class="meta">
      <h3>${title}</h3>
      ${str(action.to) ? `<p class="to">To ${esc(action.to)}</p>` : ""}
      <p class="state">${mark(status.tone, status.label)}</p>
      ${legalOpen ? `<p class="state">${mark("warn", "Legal still deciding")}</p>` : ""}
    </div>
    <div class="body">
      <p class="text${long && !full ? " clamp" : ""}">${esc(text) || "No text"}</p>
      ${long || status.key === "waiting" ? `<div class="tools">
        ${status.key === "waiting" ? `<button type="button" class="approve" data-act="approve:${index}" aria-label="Approve ${title}">Approve</button>` : ""}
        ${long ? `<button type="button" class="more" data-act="full:${index}" aria-expanded="${full}">${full ? "Show less" : "Read all"}</button>` : ""}
      </div>` : ""}
    </div>
  </li>`;
}

export function render(result, state) {
  const s = state || start(result);
  const items = list(result, "items");
  const actions = list(result, "actions");
  const replies = {};
  actions.forEach((a, i) => {
    const link = itemFor(a, items);
    if (link >= 0 && !replies[link]) replies[link] = statusOf(a, i, s);
  });
  const waiting = actions.filter((a, i) => statusOf(a, i, s).key === "waiting").length;
  const rank = (a) => {
    const k = statusOf(a, -1, null).key;
    return k === "waiting" ? 0 : k === "blocked" ? 1 : 2;
  };
  const drafts = actions
    .map((a, i) => ({ a, i }))
    .sort((x, y) => rank(x.a) - rank(y.a) || x.i - y.i);

  return `<main class="app">
    <header class="top">
      <p class="product">Application Review</p>
      <h1>${esc(result && result.headline) || "Applications"}</h1>
    </header>
    ${renderBoard(items, s, replies)}
    <section class="drafts">
      <h2>Drafts${waiting ? ` <span class="count">${waiting} waiting</span>` : ""}</h2>
      ${drafts.length ? `<ul>${drafts.map((d) => renderDraft(d.a, d.i, s, items)).join("")}</ul>` : `<p class="empty">No drafts</p>`}
    </section>
  </main>`;
}

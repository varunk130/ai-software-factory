const DAY = 86400000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const RISKS = ["High", "Medium", "Low"];
const LIMIT = 15;

function str(v) {
  if (v === null || v === undefined) return "";
  if (Array.isArray(v)) return v.map(str).filter(Boolean).join("\n");
  if (typeof v === "object") return "";
  return String(v).trim();
}

function esc(v) {
  return str(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function list(result, key) {
  const v = result && result[key];
  return Array.isArray(v) ? v.map((x) => (x && typeof x === "object" ? x : {})) : [];
}

function parseDate(v) {
  const s = str(v);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) {
    const t = Date.UTC(+iso[1], +iso[2] - 1, +iso[3]);
    return Number.isFinite(t) ? t : null;
  }
  if (!/\d{4}/.test(s)) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

function shortDate(v) {
  const t = parseDate(v);
  if (t === null) return str(v) || "No date";
  const d = new Date(t);
  return d.getUTCDate() + " " + MONTHS[d.getUTCMonth()];
}

function longDate(v) {
  const t = parseDate(v);
  return t === null ? str(v) : shortDate(v) + " " + new Date(t).getUTCFullYear();
}

function riskOf(item) {
  const r = str(item.risk).toLowerCase();
  return RISKS.find((x) => x.toLowerCase() === r) || "Unrated";
}

function discountOf(item) {
  const s = str(item.discount_percent).replace("%", "");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function nameOf(item) {
  return str(item.customer) || "Unnamed";
}

function ranked(items) {
  const order = RISKS.concat("Unrated");
  return items
    .map((item, i) => ({ item, i, risk: riskOf(item), time: parseDate(item.renewal_date) }))
    .sort((a, b) => {
      const byRisk = order.indexOf(a.risk) - order.indexOf(b.risk);
      if (byRisk) return byRisk;
      const at = a.time === null ? Number.MAX_VALUE : a.time;
      const bt = b.time === null ? Number.MAX_VALUE : b.time;
      return at === bt ? a.i - b.i : at - bt;
    });
}

// Index of the renewal an action belongs to, or -1.
function ownerOf(action, items) {
  const text = str(action.text);
  const same = items.findIndex((it) => text && str(it.draft_message) === text);
  if (same >= 0) return same;
  const where = (str(action.to) + "\n" + str(action.title)).toLowerCase();
  let best = -1;
  let size = 0;
  items.forEach((it, i) => {
    const name = str(it.customer).toLowerCase();
    if (name && name.length > size && where.includes(name)) {
      best = i;
      size = name.length;
    }
  });
  return best;
}

function statusOf(action, i, state) {
  const s = str(action.status).toLowerCase();
  if (s === "done" || s === "blocked") return s;
  return state && state.approved && state.approved[i] ? "approved" : "waiting";
}

const STATUS_TEXT = { waiting: "Waiting for you", approved: "Approved", done: "Done", blocked: "Blocked" };

function statusTag(status) {
  return `<span class="status is-${status}"><i aria-hidden="true"></i>${STATUS_TEXT[status]}</span>`;
}

function approveBar(action, i, status) {
  const label = esc("Approve " + (str(action.title) || "draft"));
  const button = status === "waiting"
    ? `<button type="button" class="primary" data-act="approve:${i}" aria-label="${label}">Approve</button>`
    : "";
  return `<div class="bar">${statusTag(status)}${button}</div>`;
}

function makeScale(rows) {
  const times = rows.map((r) => r.time).filter((t) => t !== null);
  if (!times.length) return null;
  const min = Math.min(...times) - 4 * DAY;
  const max = Math.max(...times) + 4 * DAY;
  const at = (t) => Math.round(((t - min) / (max - min)) * 1000) / 10;
  const a = new Date(min);
  const b = new Date(max);
  const first = a.getUTCFullYear() * 12 + a.getUTCMonth() + 1;
  const last = b.getUTCFullYear() * 12 + b.getUTCMonth();
  const step = Math.max(1, Math.ceil((last - first + 1) / 4));
  const ticks = [];
  for (let m = first; m <= last; m += step) {
    ticks.push({ x: at(Date.UTC(Math.floor(m / 12), m % 12, 1)), label: MONTHS[m % 12] });
  }
  return { at, ticks };
}

function axisHtml(scale) {
  const ticks = scale
    ? scale.ticks
        .filter((t) => t.x > 5 && t.x < 95)
        .map((t) => `<span style="left:${t.x}%">${t.label}</span>`)
        .join("")
    : "";
  return `<div class="axis cols"><span>Customer</span><span class="ticks" aria-hidden="true">${ticks}</span><span class="when">Renews</span></div>`;
}

function rowHtml(row, scale, open) {
  const lines = scale ? scale.ticks.map((t) => `<i class="tick" style="left:${t.x}%"></i>`).join("") : "";
  let mark = "";
  if (scale && row.time !== null) {
    const x = scale.at(row.time);
    mark = `<i class="stem" style="width:${x}%"></i><i class="dot" style="left:${x}%"></i>`;
  }
  return `<button type="button" class="row cols risk-${row.risk.toLowerCase()}${open ? " open" : ""}" data-act="open:${row.i}" aria-expanded="${open}">
    <span class="name">${esc(nameOf(row.item))}</span>
    <span class="track" aria-hidden="true">${lines}${mark}</span>
    <span class="when">${esc(shortDate(row.item.renewal_date))}</span>
  </button>`;
}

function detailHtml(row, actions, owners, state) {
  const item = row.item;
  const pct = discountOf(item);
  const offer = str(item.offer);
  const reasons = str(item.reasons).split(/\n+|;\s+/).map((s) => s.replace(/^[-*\u2022]\s+/, "").trim()).filter(Boolean);
  const date = longDate(item.renewal_date);
  const mine = actions.map((a, i) => ({ a, i })).filter((x) => owners[x.i] === row.i);

  let html = `<header><h2>${esc(nameOf(item))}</h2><p class="meta risk-${row.risk.toLowerCase()}"><i class="key" aria-hidden="true"></i>${row.risk === "Unrated" ? "Unrated" : row.risk + " risk"}${date ? `<span>${esc(date)}</span>` : ""}</p></header>`;

  if (reasons.length) {
    html += `<section><h3>Why</h3>${reasons.length > 1
      ? `<ul>${reasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>`
      : `<p>${esc(reasons[0])}</p>`}</section>`;
  }

  if (offer || pct !== null) {
    const big = pct ? `<p class="pct"><strong>${esc(pct)}%</strong> off${pct > LIMIT ? `<span class="over">Over ${LIMIT}% limit</span>` : ""}</p>` : "";
    html += `<section><h3>Offer</h3>${big}${offer ? `<p>${esc(offer)}</p>` : pct ? "" : "<p>No discount</p>"}</section>`;
  }

  if (mine.length) {
    html += mine.map(({ a, i }) => {
      const text = str(a.text) || str(item.draft_message);
      return `<section><h3>Draft</h3>${text ? `<p class="message">${esc(text)}</p>` : ""}${approveBar(a, i, statusOf(a, i, state))}</section>`;
    }).join("");
  } else if (str(item.draft_message)) {
    html += `<section><h3>Draft</h3><p class="message">${esc(item.draft_message)}</p></section>`;
  }
  return `<article class="detail">${html}</article>`;
}

function boardHtml(items, actions, owners, state) {
  if (!items.length) return `<p class="empty">No renewals due</p>`;
  const rows = ranked(items);
  const scale = makeScale(rows);
  let count = 1;
  let html = axisHtml(scale);
  for (const risk of RISKS.concat("Unrated")) {
    const group = rows.filter((r) => r.risk === risk);
    if (!group.length) continue;
    count += 1 + group.length;
    html += `<h2 class="group risk-${risk.toLowerCase()}"><i class="key" aria-hidden="true"></i>${risk}<span>${group.length}</span></h2>`;
    for (const row of group) {
      const open = state.open === row.i;
      html += rowHtml(row, scale, open);
      if (open) html += detailHtml(row, actions, owners, state);
    }
  }
  return `<section class="board" style="--n:${count}" aria-label="Renewals by risk">${html}</section>`;
}

function draftHtml(action, i, item, state) {
  const status = statusOf(action, i, state);
  const text = str(action.text);
  const long = text.length > 150 || text.split("\n").length > 2;
  const read = Boolean(state.read && state.read[i]);
  const pct = item ? discountOf(item) : null;
  const to = str(action.to);
  return `<li class="draft">
    <div class="draft-body">
      <h3>${esc(str(action.title) || "Untitled draft")}</h3>
      ${to || pct > LIMIT ? `<p class="to">${to ? `<span>To ${esc(to)}</span>` : ""}${pct > LIMIT ? `<span class="over">${esc(pct)}% off, over limit</span>` : ""}</p>` : ""}
      ${text ? `<p class="message${long && !read ? " clamp" : ""}">${esc(text)}</p>` : ""}
      ${long ? `<button type="button" class="link" data-act="read:${i}" aria-expanded="${read}">${read ? "Show less" : "Read all"}</button>` : ""}
    </div>
    ${approveBar(action, i, status)}
  </li>`;
}

export function start(result) {
  const rows = ranked(list(result, "items"));
  return { open: rows.length ? rows[0].i : 0, approved: {}, read: {} };
}

export function act(result, state, action) {
  const now = state || start(result);
  const m = /^(open|approve|read):(\d+)$/.exec(String(action));
  if (!m) return now;
  const i = Number(m[2]);
  if (m[1] === "open") {
    return i < list(result, "items").length ? { ...now, open: i } : now;
  }
  const target = list(result, "actions")[i];
  if (!target) return now;
  if (m[1] === "approve") {
    if (statusOf(target, i, now) !== "waiting") return now;
    return { ...now, approved: { ...now.approved, [i]: true } };
  }
  return { ...now, read: { ...now.read, [i]: !(now.read && now.read[i]) } };
}

export function render(result, state) {
  const now = state || start(result);
  const items = list(result, "items");
  const actions = list(result, "actions");
  const owners = actions.map((a) => ownerOf(a, items));
  const waiting = actions.filter((a, i) => statusOf(a, i, now) === "waiting").length;
  const headline = str(result && result.headline);

  const drafts = actions.length
    ? `<ul class="drafts">${actions.map((a, i) => draftHtml(a, i, items[owners[i]], now)).join("")}</ul>`
    : `<p class="empty">No drafts</p>`;

  return `<main class="app">
  <header class="top"><p class="brand">Monday Renewals</p><h1>${esc(headline || "Renewals at risk")}</h1></header>
  ${boardHtml(items, actions, owners, now)}
  <section class="outbox"><div class="outbox-head"><h2>Drafts</h2>${actions.length ? `<span>${waiting} waiting</span>` : ""}</div>${drafts}</section>
</main>`;
}

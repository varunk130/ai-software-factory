const VERDICTS = ["Build next", "Consider later", "Not worth building", "Already on roadmap"];
const TONES = ["next", "later", "no", "roadmap"];
const LEVELS = { strong: 3, moderate: 2, thin: 1 };
const LONG = 420;

const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);

const txt = (v) => (v === null || v === undefined ? "" : String(v).trim());

const esc = (v) =>
  txt(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function num(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const m = txt(v).replace(/,/g, "").match(/(-?\d+(?:\.\d+)?)\s*([kmb])?\b/i);
  if (!m) return null;
  const scale = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] || "").toLowerCase()] || 1;
  return Number(m[1]) * scale;
}

// Keep a currency sign only when the data carries one.
function sign(v) {
  const m = typeof v === "string" ? v.match(/[$€£¥₹]/) : null;
  return m ? m[0] : "";
}

function short(v) {
  const n = num(v);
  if (n === null) return "Not known";
  const trim = (x) => String(Number(x.toFixed(x < 10 ? 2 : x < 100 ? 1 : 0)));
  const a = Math.abs(n);
  const body =
    a >= 999.5e6 ? trim(a / 1e9) + "B" : a >= 999.5e3 ? trim(a / 1e6) + "M" : a >= 1e3 ? trim(a / 1e3) + "K" : trim(a);
  return (n < 0 ? "-" : "") + sign(v) + body;
}

function full(v) {
  const n = num(v);
  return n === null ? "Not known" : sign(v) + n.toLocaleString("en-US");
}

function verdictRank(item) {
  const i = VERDICTS.findIndex((v) => v.toLowerCase() === txt(item.verdict).toLowerCase());
  return i < 0 ? VERDICTS.length : i;
}

function ranked(result) {
  return list(result && result.items)
    .map((item, i) => ({ item, i, rank: verdictRank(item), money: num(item.revenue_behind) }))
    .sort((a, b) => a.rank - b.rank || (b.money ?? -1) - (a.money ?? -1) || a.i - b.i);
}

function statusOf(action, i, state) {
  if (state && state.approved && state.approved[i]) return "approved";
  const s = txt(action.status).toLowerCase();
  return s === "done" || s === "blocked" ? s : "waiting";
}

export function start(result) {
  return { open: 0, approved: {}, full: {} };
}

export function act(result, state, action) {
  const now = state || start(result);
  const m = /^(open|more|approve):(\d+)$/.exec(txt(action));
  if (!m) return now;
  const i = Number(m[2]);
  if (m[1] === "open") {
    return { ...now, open: now.open === i ? -1 : i };
  }
  const draft = list(result && result.actions)[i];
  if (!draft) return now;
  if (m[1] === "more") {
    const was = now.full || {};
    return { ...now, full: { ...was, [i]: !was[i] } };
  }
  if (statusOf(draft, i, now) !== "waiting") return now;
  return { ...now, approved: { ...(now.approved || {}), [i]: true } };
}

function evidence(v) {
  const label = txt(v);
  const level = LEVELS[label.toLowerCase()] || 0;
  const pips = [1, 2, 3].map((n) => `<i class="${n <= level ? "on" : ""}"></i>`).join("");
  return `<span class="pips l${level}" aria-hidden="true">${pips}</span>${esc(label) || "Not known"}`;
}

function detail(item, pos) {
  const need = txt(item.customer_need);
  const reason = txt(item.reason);
  const people = num(item.customers_asking);
  return `<div class="detail" id="detail-${pos}">
    <div class="words">
      <h4>Customer need</h4>
      <p class="need">${esc(need) || "Not given"}</p>
      <h4>Reason</h4>
      <p>${esc(reason) || "Not given"}</p>
    </div>
    <dl>
      <div><dt>Revenue behind it</dt><dd>${esc(full(item.revenue_behind))}</dd></div>
      <div><dt>Customers asking</dt><dd>${people === null ? "Not known" : esc(people.toLocaleString("en-US"))}</dd></div>
      <div><dt>Evidence</dt><dd>${evidence(item.evidence)}</dd></div>
    </dl>
  </div>`;
}

function row(entry, pos, max, state) {
  const { item, money, rank } = entry;
  const isOpen = state.open === pos;
  const width = money !== null && money > 0 && max > 0 ? Math.max(1, (money / max) * 100) : 0;
  return `<li class="row ${TONES[rank] || "other"}${isOpen ? " card open" : ""}">
    <button type="button" class="pick" id="pick-${pos}" data-act="open:${pos}" aria-expanded="${isOpen}"${isOpen ? ` aria-controls="detail-${pos}"` : ""}>
      <span class="name">${esc(item.opportunity) || "Unnamed"}</span>
      <span class="track" aria-hidden="true"><span class="bar" style="width:${width.toFixed(1)}%"></span></span>
      <span class="value${money === null ? " none" : ""}">${esc(short(item.revenue_behind))}</span>
      <span class="chev" aria-hidden="true"></span>
    </button>
    ${isOpen ? detail(item, pos) : ""}
  </li>`;
}

function chart(rows, state) {
  if (!rows.length) return `<p class="empty">No opportunities yet</p>`;
  const max = Math.max(0, ...rows.map((r) => r.money || 0));
  const groups = [];
  rows.forEach((entry, pos) => {
    const last = groups[groups.length - 1];
    const html = row(entry, pos, max, state);
    if (last && last.rank === entry.rank) last.rows.push(html);
    else groups.push({ rank: entry.rank, rows: [html] });
  });
  return groups
    .map(
      (g) => `<div class="group">
      <h3>${VERDICTS[g.rank] || "No verdict"}</h3>
      <ul>${g.rows.join("")}</ul>
    </div>`
    )
    .join("");
}

// Escape first, then allow bold, headings and bullets only.
function prose(v) {
  return esc(v)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => {
      const head = /^\s*#{1,6}\s+(.*)$/.exec(line);
      if (head) return `<b>${head[1].replace(/\*\*/g, "")}</b>`;
      return line.replace(/^(\s*)[-*]\s+/, "$1\u2022 ").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
    })
    .join("\n");
}

const STATUS = { waiting: "Waiting for you", approved: "Approved", done: "Done", blocked: "Blocked" };

function draftCard(action, i, state) {
  const status = statusOf(action, i, state);
  const body = txt(action.text);
  const isLong = body.length > LONG || body.split("\n").length > 8;
  const isFull = !!(state.full && state.full[i]);
  const title = esc(action.title) || "Untitled draft";
  const more = isLong
    ? `<button type="button" class="quiet" id="more-${i}" data-act="more:${i}" aria-expanded="${isFull}" aria-label="${isFull ? "Show less" : "Read all"}: ${title}">${isFull ? "Show less" : "Read all"}</button>`
    : "";
  const approve =
    status === "waiting"
      ? `<button type="button" class="approve" id="approve-${i}" data-act="approve:${i}" aria-label="Approve: ${title}">Approve</button>`
      : "";
  return `<article class="card draft">
    <header>
      <div>
        <h3>${title}</h3>
        ${txt(action.to) ? `<p class="to">To ${esc(action.to)}</p>` : ""}
      </div>
      <p class="status ${status}" role="status">${STATUS[status]}</p>
    </header>
    <div class="text${isLong && !isFull ? " cut" : ""}">${prose(body) || "No text yet"}</div>
    ${more || approve ? `<footer>${approve}${more}</footer>` : ""}
  </article>`;
}

export function render(result, state) {
  const data = result || {};
  const now = state || start(data);
  const rows = ranked(data);
  const actions = list(data.actions);
  const waiting = actions.filter((a, i) => statusOf(a, i, now) === "waiting").length;
  const top = rows.length && rows[0].rank === 0 ? txt(rows[0].item.opportunity) : "";
  const headline = txt(data.headline) || top || "Build next";

  return `<main class="board">
  <header class="top">
    <p class="app">Build Next Board</p>
    <h1>${esc(headline)}</h1>
  </header>
  <section class="chart" aria-labelledby="h-rank">
    <div class="bar-head">
      <h2 id="h-rank">Opportunities</h2>
      ${rows.length ? `<p>Revenue behind it</p>` : ""}
    </div>
    ${chart(rows, now)}
  </section>
  <section class="drafts" aria-labelledby="h-drafts">
    <div class="bar-head">
      <h2 id="h-drafts">Drafts</h2>
      ${waiting ? `<p>${waiting} waiting</p>` : ""}
    </div>
    ${actions.length ? actions.map((a, i) => draftCard(a, i, now)).join("") : `<p class="empty">No drafts yet</p>`}
  </section>
</main>`;
}

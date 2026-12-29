const GROUPS = [
  { name: "Build next", tone: "top" },
  { name: "Consider later", tone: "mid" },
  { name: "Skip", tone: "low" }
];
const LEVELS = { strong: 3, moderate: 2, weak: 1 };

function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function has(value) {
  return value != null && String(value).trim() !== "";
}

function list(value) {
  return Array.isArray(value) ? value.filter((x) => x && typeof x === "object") : [];
}

function toNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (!has(value)) return null;
  const plain = String(value).replace(/[\s,$€£]/g, "");
  return plain !== "" && Number.isFinite(Number(plain)) ? Number(plain) : null;
}

function trim(n) {
  return n.toFixed(1).replace(/\.0$/, "");
}

function short(value) {
  const n = toNumber(value);
  if (n === null) return has(value) ? String(value) : "Unknown";
  const size = Math.abs(n);
  if (size >= 999950000) return trim(n / 1e9) + "B";
  if (size >= 999500) return trim(n / 1e6) + "M";
  if (size >= 10000) return Math.round(n / 1e3) + "K";
  if (size >= 1000) return trim(n / 1e3) + "K";
  return trim(n);
}

function full(value) {
  const n = toNumber(value);
  if (n === null) return has(value) ? String(value) : "Unknown";
  return n.toLocaleString("en-US");
}

function groupOf(item) {
  const verdict = String(item.verdict || "").trim().toLowerCase();
  const at = GROUPS.findIndex((g) => g.name.toLowerCase() === verdict);
  return at < 0 ? GROUPS.length : at;
}

function ranked(result) {
  return list(result && result.items)
    .map((item, order) => {
      const n = toNumber(item.revenue_behind);
      return { item, order, group: groupOf(item), size: n === null ? -1 : n };
    })
    .sort((a, b) => a.group - b.group || b.size - a.size || a.order - b.order);
}

function statusOf(action, index, state) {
  const status = String(action.status || "waiting").toLowerCase();
  if (status === "done" || status === "blocked") return status;
  return ((state && state.approved) || []).includes(index) ? "approved" : "waiting";
}

function bold(line) {
  return line.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function prose(text) {
  const out = [];
  let para = [];
  let points = [];
  const flush = () => {
    if (para.length) out.push("<p>" + para.join("<br>") + "</p>");
    if (points.length) out.push("<ul>" + points.map((p) => "<li>" + p + "</li>").join("") + "</ul>");
    para = [];
    points = [];
  };
  for (const raw of esc(text).split(/\r?\n/)) {
    const line = raw.trim();
    const head = line.match(/^#{1,6}\s+(.+)$/);
    const point = line.match(/^[-*•]\s+(.+)$/);
    if (!line) {
      flush();
    } else if (head) {
      flush();
      out.push("<h4>" + head[1].replace(/\*\*/g, "") + "</h4>");
    } else if (point) {
      if (para.length) flush();
      points.push(bold(point[1]));
    } else {
      if (points.length) flush();
      para.push(bold(line));
    }
  }
  flush();
  return out.join("");
}

function meter(value) {
  const level = LEVELS[String(value || "").trim().toLowerCase()] || 0;
  if (!level) return "";
  return '<span class="pb-meter" aria-hidden="true">' +
    [1, 2, 3].map((n) => '<i class="' + (n <= level ? "on" : "") + '"></i>').join("") +
    "</span>";
}

function fact(label, html) {
  return "<div><dt>" + label + "</dt><dd>" + html + "</dd></div>";
}

function renderRow(row, index, max, open) {
  const item = row.item;
  const width = row.size > 0 && max > 0 ? Math.max(1, (row.size / max) * 100) : 0;
  const tone = row.group < GROUPS.length ? GROUPS[row.group].tone : "low";
  const count = toNumber(item.request_count);
  const meta = [];
  if (has(item.request_count)) {
    meta.push(esc(full(item.request_count)) + (count === 1 ? " request" : " requests"));
  }
  if (has(item.evidence_strength)) meta.push(esc(item.evidence_strength) + " evidence");
  if (String(item.roadmap_status || "").trim().toLowerCase() === "already planned") {
    meta.push("Already planned");
  }

  const button =
    '<button type="button" class="pb-row" data-act="open:' + index + '" aria-expanded="' + open + '"' +
    (open ? ' aria-controls="pb-detail-' + index + '"' : "") + ">" +
    '<span class="pb-label"><span class="pb-name">' +
    (has(item.idea_name) ? esc(item.idea_name) : "Unnamed idea") + "</span>" +
    (meta.length
      ? '<span class="pb-meta">' + meta.map((m) => "<span>" + m + "</span>").join(" ") + "</span>"
      : "") +
    "</span>" +
    '<span class="pb-track" aria-hidden="true"><span class="pb-bar" style="width:' + width.toFixed(1) + '%"></span></span>' +
    '<span class="pb-value">' + esc(short(item.revenue_behind)) + "</span>" +
    '<span class="pb-chevron" aria-hidden="true"></span></button>';

  const detail = !open ? "" :
    '<div class="pb-detail" id="pb-detail-' + index + '">' +
    '<div class="pb-why"><h4>Why</h4><p>' + (has(item.reason) ? esc(item.reason) : "No reason given") + "</p></div>" +
    '<dl class="pb-facts">' +
    fact("Revenue behind it", esc(full(item.revenue_behind))) +
    fact("Requests", esc(full(item.request_count))) +
    fact("Evidence", (has(item.evidence_strength) ? esc(item.evidence_strength) : "Unknown") + meter(item.evidence_strength)) +
    fact("Roadmap", has(item.roadmap_status) ? esc(item.roadmap_status) : "Unknown") +
    "</dl></div>";

  return '<li class="pb-item pb-' + tone + (open ? " is-open" : "") + '">' + button + detail + "</li>";
}

function renderBoard(result, state) {
  const rows = ranked(result);
  if (!rows.length) return '<p class="pb-empty">No ideas yet</p>';
  const max = Math.max(0, ...rows.map((r) => r.size));
  const openAt = state && state.open != null ? state.open : 0;
  let html = "";
  for (let g = 0; g <= GROUPS.length; g++) {
    const inside = rows
      .map((row, index) => ({ row, index }))
      .filter((x) => x.row.group === g);
    if (!inside.length) continue;
    html += '<div class="pb-group"><h3>' + (g < GROUPS.length ? GROUPS[g].name : "No verdict") + "</h3><ol>" +
      inside.map((x) => renderRow(x.row, x.index, max, x.index === openAt)).join("") +
      "</ol></div>";
  }
  return html;
}

function renderDraft(action, index, state) {
  const status = statusOf(action, index, state);
  const words = { waiting: "Waiting for you", approved: "Approved", done: "Done", blocked: "Blocked" };
  const text = has(action.text) ? String(action.text) : "";
  const long = text.length > 700 || text.split("\n").length > 14;
  const expanded = ((state && state.full) || []).includes(index);
  const title = has(action.title) ? esc(action.title) : "Untitled draft";
  const buttons =
    (status === "waiting"
      ? '<button type="button" class="pb-approve" data-act="approve:' + index + '" aria-label="Approve ' + title + '">Approve</button>'
      : "") +
    (long
      ? '<button type="button" class="pb-more" data-act="full:' + index + '" aria-expanded="' + expanded + '">' +
        (expanded ? "Show less" : "Read all") + "</button>"
      : "");

  return '<article class="pb-draft"><header><div><h3>' + title + "</h3>" +
    (has(action.to) ? '<p class="pb-to">To ' + esc(action.to) + "</p>" : "") +
    '</div><span class="pb-status is-' + status + '">' + words[status] + "</span></header>" +
    (text
      ? '<div class="pb-text' + (long && !expanded ? " is-cut" : "") + '">' + prose(text) + "</div>"
      : '<p class="pb-empty">No text</p>') +
    (buttons ? "<footer>" + buttons + "</footer>" : "") +
    "</article>";
}

export function start(result) {
  return { open: 0, approved: [], full: [] };
}

export function act(result, state, action) {
  const now = state || start(result);
  const match = /^(open|approve|full):(\d+)$/.exec(String(action));
  if (!match) return now;
  const index = Number(match[2]);

  if (match[1] === "open") {
    if (index >= list(result && result.items).length) return now;
    return { ...now, open: now.open === index ? -1 : index };
  }

  const draft = list(result && result.actions)[index];
  if (!draft) return now;

  if (match[1] === "approve") {
    if (statusOf(draft, index, now) !== "waiting") return now;
    return { ...now, approved: [...(now.approved || []), index] };
  }

  const shown = now.full || [];
  return {
    ...now,
    full: shown.includes(index) ? shown.filter((n) => n !== index) : [...shown, index]
  };
}

export function render(result, state) {
  const drafts = list(result && result.actions);
  const waiting = drafts.filter((d, i) => statusOf(d, i, state) === "waiting").length;
  const headline = result && has(result.headline) ? esc(result.headline) : "Priority Board";

  return '<main class="pb"><header class="pb-head"><h1>' + headline + "</h1>" +
    (waiting ? '<p class="pb-status is-waiting">' + waiting + (waiting === 1 ? " draft" : " drafts") + " waiting</p>" : "") +
    "</header>" +
    '<section class="pb-board" aria-labelledby="pb-ideas"><div class="pb-section"><h2 id="pb-ideas">Ideas</h2>' +
    (list(result && result.items).length ? "<span>Revenue behind it</span>" : "") + "</div>" +
    renderBoard(result, state) + "</section>" +
    '<section class="pb-drafts" aria-labelledby="pb-drafts"><div class="pb-section"><h2 id="pb-drafts">Drafts</h2></div>' +
    (drafts.length
      ? drafts.map((d, i) => renderDraft(d, i, state)).join("")
      : '<p class="pb-empty">No drafts</p>') +
    "</section></main>";
}

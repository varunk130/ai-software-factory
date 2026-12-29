const LIMIT = 15;
const GUARDED = ["customer-accounts.save_offer", "support-desk.send_offer"];
const APPROVER = "only the head of customer success can approve this exact call";

const UNITS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const SMALL = { ...UNITS, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

const PERCENT = /(\d+(?:[.,]\d+)?)\s*(?:%|percent\b|per cent\b|pct\b)/g;
const PRICE_CUE = /discount|\boff\b|pric|\bfees?\b|\bcosts?\b|\bsav(?:e|ing)|credit|rebate|reduc|cheaper|\bfree\b|invoice|\bbill|subscription|\bdeal\b|\boffer|renewal rate/;
const METRIC_BEFORE = /\b(?:usage|logins?|log-ins?|activity|adoption|active users|seat use|sessions|tickets|uptime|availability)\b(?:\s+(?:has|have|is|was|are|were|of|at))*\s*(?:(?:fell|fallen|dropped|down|declined|rose|risen|up|increased|decreased)\s*)?(?:(?:by|to|about|around|roughly|nearly|over)\s+)*$/;
const METRIC_AFTER = /^\s*(?:(?:drop|decline|fall|decrease|increase|rise)\s+in\s+(?:usage|logins|activity|adoption|active users|sessions|tickets)\b|uptime\b|availability\b|of\s+(?:your\s+|their\s+|the\s+)?(?:seats|users|licen[cs]es|tickets)\b)/;
const STACKING = /additional|\bextra\b|further|another|on top|\bplus\b|stack|as well as/;

function readNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*(?:%|percent|per cent)?$/i);
  return match ? Number(match[1]) : null;
}

function normalise(text) {
  const tens = Object.keys(TENS).join("|");
  const units = Object.keys(UNITS).join("|");
  const small = Object.keys(SMALL).join("|");
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u200b-\u200d\ufeff*_]/g, "")
    .replace(/drop[\s-]off/g, "drop")
    .replace(/\b(?:a |one )?hundred(?= ?(?:%|per ?cent|pct))/g, "100")
    .replace(new RegExp(`\\b(${tens})(?:[\\s-](${units}))?\\b`, "g"), (_, t, u) => String(TENS[t] + (u ? UNITS[u] : 0)))
    .replace(new RegExp(`\\b(${small})\\b`, "g"), (_, w) => String(SMALL[w]));
}

function textProblem(raw) {
  const text = normalise(raw);

  if (/\bhalf[\s-]+(?:price|off|the (?:price|cost|fee))|\b(?:half|quarter|third|fifth)\s+off\b|\bfree (?:quarter|year)\b|\b(?:couple|few|several)(?: of)? (?:free months|months (?:free|on us))/.test(text)) {
    return "describes a discount above 15%";
  }

  const freeMonths = /(\d+)[\s-]*(?:(?:free|complimentary|extra free)[\s-]+months?|months?['’]?\s*(?:(?:of \w+ )?(?:for )?free|at no (?:extra )?(?:cost|charge)|on us))|(?:free|no charge) for (?:the (?:first|next|last) )?(\d+) months/g;
  for (const m of text.matchAll(freeMonths)) {
    if (Number(m[1] ?? m[2]) >= 2) return "offers two or more free months, which is more than 15% of a year";
  }

  if (/[$£€]\s?\d[\d,.]*k?\s+(?:off\b|discount|reduction|credit|rebate)|(?:discount|reduction|credit|rebate) of\s+[$£€]\s?\d/.test(text)) {
    return "offers a money discount that cannot be checked against the 15% limit";
  }

  let stacked = 0;
  const clauses = text.split(/[!?;\n]|\.(?!\d)|,(?!\d)|\bso\b|\bbut\b/);
  for (const clause of clauses) {
    for (const m of clause.matchAll(PERCENT)) {
      const value = Number(m[1].replace(",", "."));
      const before = clause.slice(0, m.index);
      const after = clause.slice(m.index + m[0].length);
      const isMetric = !PRICE_CUE.test(clause) && (METRIC_BEFORE.test(before) || METRIC_AFTER.test(after));
      if (isMetric) continue;
      if (value > LIMIT) return `mentions ${value}%, which reads as a discount above 15%`;
      stacked += value;
    }
  }
  if (stacked > LIMIT && STACKING.test(text)) {
    return "appears to combine discounts that add up to more than 15%";
  }
  return null;
}

export function check(tool, input) {
  const stop = (what) => ({ allow: false, reason: `This offer was stopped because ${what}, and ${APPROVER}.` });

  if (typeof tool !== "string") return stop("the tool name could not be read");
  if (!GUARDED.includes(tool)) return { allow: true };
  if (!input || typeof input !== "object" || Array.isArray(input)) return stop("its details could not be read");

  const discount = readNumber(input.discount_percent);
  if (discount === null || discount < 0) return stop("discount_percent is missing or unreadable");
  if (discount > LIMIT) return stop(`a ${discount}% discount is above the 15% limit`);

  const required = tool === "customer-accounts.save_offer" ? ["message", "offer_summary"] : ["message"];
  for (const field of ["message", "offer_summary"]) {
    const value = input[field];
    if (value === undefined && !required.includes(field)) continue;
    if (typeof value !== "string" || !value.trim()) return stop(`${field} is missing or unreadable`);
    const problem = textProblem(value);
    if (problem) return stop(`${field} ${problem}`);
  }

  return { allow: true };
}

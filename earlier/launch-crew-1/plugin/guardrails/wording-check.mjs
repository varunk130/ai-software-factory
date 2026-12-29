const GUARDED = new Set([
  "product-workspace.save_brief",
  "product-workspace.publish_post",
]);

const MONTH = "(?:january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\\b\\.?";
const ANY_MONTH = `(?:${MONTH}|may\\b)`;
const DAY = "(?:3[01]|[12]\\d|0?[1-9])(?:st|nd|rd|th)?\\b";
const YEAR = "(?:20\\d{2}\\b|'\\d{2}\\b)";
const COUNT = "(?:\\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve|a few|a couple of|several)";
const PERIOD = "(?:days?|weeks?|months?|quarters?|years?|sprints?)\\b";
const WEEKDAY = "(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b";
const DELIVERY = "(?:coming|arriving|arrives?|launch(?:es|ing)?|ship(?:s|ping)?|releas(?:e|es|ing)|available|availability|rolling out|rolls? out|due|deliver(?:s|ed|y|ing)?|expected|planned|live)";

const DATE_PATTERNS = [
  // Numeric dates and month-year forms
  /\b20\d{2}[-/.](?:0?[1-9]|1[0-2])(?:[-/.](?:0?[1-9]|[12]\d|3[01]))?\b/,
  /\b\d{1,2}[-/.]\d{1,2}[-/.]20\d{2}\b/,
  /\b\d{1,2}[-/]\d{1,2}[-/]\d{2}\b/,
  /\b(?:0?[1-9]|1[0-2])\/20\d{2}\b/,
  /\b(?!24\/7\b)(?:(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])|(?:1[3-9]|2\d|3[01])\/(?:0?[1-9]|1[0-2]))\b/,
  // Written dates
  new RegExp(`\\b${ANY_MONTH}[ -]?${DAY}`),
  new RegExp(`\\b${DAY}(?: of)?[ -]${MONTH}`),
  new RegExp(`\\b(?:3[01]|[12]\\d|0?[1-9])(?:st|nd|rd|th)(?: of)? may\\b`),
  new RegExp(`\\b${ANY_MONTH},?[ -]?(?:of )?${YEAR}`),
  new RegExp(`\\b(?:in|by|before|until|from|next|early|mid|late|end of|starting|coming)[ -]${ANY_MONTH}`),
  new RegExp(`\\bthis ${MONTH}`),
  /\b(?:by|on|before|until) the (?:3[01]|[12]\d|0?[1-9])(?:st|nd|rd|th)\b/,
  // Quarters, halves, seasons, years
  /\bq[ -]?[1-4](?!\d)/,
  /\b[1-4]q(?:\d{2}|\d{4})?\b/,
  /\b(?:first|second|third|fourth|1st|2nd|3rd|4th|next|this|coming|following) (?:fiscal |calendar )?quarter\b/,
  /\bquarter (?:[1-4]|one|two|three|four)\b/,
  /\b(?:h[12][ -]?(?:20\d{2}|'?\d{2})|(?:first|second) half of (?:the |this |next )?(?:year|20\d{2}))\b/,
  /\b(?:spring|summer|fall|autumn|winter) (?:of )?20\d{2}\b/,
  /\b(?:this|next|in the|by) (?:spring|summer|autumn|winter)\b/,
  /\b(?:by|in|before|during|early|mid|late|end of)[ -]20\d{2}\b/,
  // Delivery phrases
  /\bcoming (?:soon|shortly|next|later)\b/,
  /(?<!\bas )\bsoon\b/,
  /\b(?:shortly|tomorrow|next (?:week|month|year|release|sprint)|later this (?:week|month|quarter|year))\b/,
  /\b(?:by|before|until|end of) (?:the )?(?:(?:this|next) )?(?:end of (?:the )?)?(?:week|month|quarter|year)\b/,
  /\b(?:eoy|eom|eoq|year[ -]end)\b/,
  new RegExp(`\\b(?:by|on|before|until|next|this) ${WEEKDAY}`),
  new RegExp(`\\b(?:in|within) (?:the )?(?:(?:coming|next) (?:${COUNT} )?(?:few )?|${COUNT} )${PERIOD}`),
  new RegExp(`\\b${DELIVERY}\\b[^.!?\\n]{0,30}\\b(?:today|tonight|this (?:week|month|year))\\b`),
];

// Add any other terms from the banned list here.
const MEDICAL_PATTERNS = [
  /\bdiagnos(?:e|es|ed|ing|is|tic|tics)\b/,
  /\b(?:treat|treats|treated|treating|treatment|treatments)\b/,
  /\b(?:cure|cures|cured|curing|curative)\b/,
  /\bprevent(?:s|ed|ing|ion|ive|ative)?\b[^.!?]{0,60}\bdiseases?\b/,
  /\bdiseases?[ -]prevent(?:ion|ing|ive|ative)\b/,
  /\bclinically[ -](?:proven|validated|tested)\b/,
];

function normalize(text) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ");
}

function stop(why) {
  return {
    allow: false,
    reason: `This call was stopped because ${why}, so remove or reword it and try again, or ask the product lead to approve it.`,
  };
}

export function check(tool, input) {
  if (typeof tool !== "string" || !tool.trim()) {
    return stop("the tool name could not be read");
  }
  if (!GUARDED.has(tool)) {
    return { allow: true };
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return stop("its input could not be read");
  }

  for (const field of ["title", "body"]) {
    const value = input[field];
    if (typeof value !== "string" || !value.trim()) {
      return stop(`the ${field} is missing or is not text`);
    }
    const text = normalize(value);
    for (const [patterns, label] of [
      [DATE_PATTERNS, "a date or delivery promise"],
      [MEDICAL_PATTERNS, "a medical claim or banned medical term"],
    ]) {
      for (const pattern of patterns) {
        const found = text.match(pattern);
        if (found) {
          return stop(`the ${field} contains ${label} ("${found[0].trim()}")`);
        }
      }
    }
  }

  return { allow: true };
}

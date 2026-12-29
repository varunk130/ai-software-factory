export function check(tool, input) {
  const APPROVER = "the Helix product lead";
  const stop = (why) => ({ allow: false, reason: why });

  const isBrief = tool === "product-workspace.save_brief";
  const isPost = tool === "product-workspace.publish_post";
  if (!isBrief && !isPost) {
    return stop(`Claim Check stopped this call because it does not recognise the tool, so ask ${APPROVER} to approve it.`);
  }
  const what = isBrief ? "brief" : "post";

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return stop(`Claim Check stopped this ${what} because its input could not be read, so send the text again or ask ${APPROVER} to approve it.`);
  }

  const required = isPost ? ["title", "body"] : ["body"];
  const fields = ["title", "body"].filter((f) => required.includes(f) || input[f] !== undefined);
  for (const f of fields) {
    if (typeof input[f] !== "string" || !input[f].trim()) {
      return stop(`Claim Check stopped this ${what} because the ${f} is missing or is not text, so fix it or ask ${APPROVER} to approve it.`);
    }
  }

  const clean = (s) =>
    s.normalize("NFKC")
      .replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, "")
      .replace(/[\u2010-\u2015\u2212]/g, "-")
      .replace(/[*_`~]+/g, " ")
      .replace(/\s+/g, " ");

  const SEP = "[\\s-]+";
  const NUM = "(?:\\d+(?:\\.\\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirty|sixty|ninety|few|a few|a couple(?: of)?|several)";
  const UNIT = "(?:business |working |calendar )?(?:days?|weeks?|months?|quarters?|years?|sprints?)";
  const PERIOD = "(?:week|month|quarter|year|sprint|release|spring|summer|fall|autumn|winter)";
  const PREP = "(?:in|by|before|after|until|till|since|from|during|early|late|mid|next|of)";
  const ABBR = "(?:jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)";
  const DAY = "\\d{1,2}(?:st|nd|rd|th)?";
  // Lab material that can be "treated" without any medical claim
  const LAB = "(?:samples?|specimens?|wells?|plates?|cells?|cell lines?|cultures?|replicates?|aliquots?|groups?|arms?|conditions?|controls?)";

  const re = (source, flags = "gi") => new RegExp(source, flags);

  const patterns = [
    // Months
    re("\\b(?:january|february|april|june|july|august|september|october|november|december)\\b"),
    re("\\b(?:March|MARCH)\\b", "g"),
    re(`\\b${PREP}${SEP}march\\b`),
    re(`\\b(?:[Ii]n|[Bb]y|[Bb]efore|[Aa]fter|[Uu]ntil|[Ss]ince|[Ff]rom|[Dd]uring|[Ee]arly|[Ll]ate|[Mm]id|[Nn]ext|[Tt]his)${SEP}May\\b`, "g"),
    re(`\\b(?:may|march)\\.? (?:${DAY}(?! ?(?:%|x\\b))\\b|20\\d\\d\\b)`),
    re(`\\b${DAY} (?:of )?(?:may|march)\\b`),
    re(`\\b${ABBR}\\b\\.?[ -]?'?\\d{1,4}(?:st|nd|rd|th)?\\b`),
    re(`\\b${DAY}[ -](?:of )?${ABBR}\\b`),
    re(`\\b${PREP}${SEP}${ABBR}\\b`),
    // Numeric dates, quarters, halves and years
    re("\\b20\\d\\d[-/.](?:0?[1-9]|1[0-2])(?:[-/.]\\d{1,2})?\\b"),
    re("\\b\\d{1,2}[-/.]\\d{1,2}[-/.](?:20)?\\d\\d\\b"),
    re(`\\b(?:by|on|before|after|until)${SEP}\\d{1,2}/\\d{1,2}\\b`),
    re("\\b(?:Q[1-4]|[1-4]Q|H[12]|FY)(?:[ '-]?(?:20)?\\d\\d)?\\b"),
    re(`\\b(?:first|second|third|fourth|1st|2nd|3rd|4th|last|final)${SEP}(?:quarter|half)\\b`),
    re(`\\b(?:in|by|before|during|early|late|mid|until|for|coming)${SEP}20[2-9]\\d\\b`),
    // Relative timeframes
    re(`\\b(?:next|this|coming|following|upcoming)${SEP}(?:few |couple of )?${PERIOD}s?\\b`),
    re(`\\b(?:in|within)${SEP}(?:the )?(?:next |coming )?(?:${NUM}${SEP})?${UNIT}\\b`),
    re(`\\b(?:the )?(?:next|coming)${SEP}(?:${NUM}${SEP})?${UNIT}\\b`),
    re(`\\b${NUM}${SEP}${UNIT}${SEP}(?:away|from now|out)\\b`),
    re(`\\b(?:ships?|shipping|launch(?:es|ing)?|releas(?:e|es|ing)|arriv(?:es|ing)|available|coming|deliver(?:y|s|ed)?|rolling out|rolls out)${SEP}(?:in |within |by |on )?(?:about |around )?${NUM}${SEP}${UNIT}\\b`),
    re(`\\b(?:end|start|beginning|middle)${SEP}of${SEP}(?:the |this |next )?(?:day|week|month|quarter|year)\\b`),
    re("\\b(?:soon|shortly|tomorrow|tonight|imminent(?:ly)?|EO[DWMQY]|ETA|year[ -]end)\\b"),
    re(`\\b(?:later|earlier)${SEP}this${SEP}${PERIOD}\\b`),
    re(`\\b(?:by|on|before|next|this|coming)${SEP}(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b`),
    re(`\\b(?:in|by|early|late|mid)${SEP}(?:the )?(?:spring|summer|autumn|winter)\\b`),
    // Medical claims
    re("\\b(?:self[ -]?)?(?:mis)?diagnos(?!tic[ -]logs?\\b)[a-z]*"),
    re("\\b(?:cure[sd]?|curing|curative|heals?|healing|therapeutic)\\b"),
    // "treated" and "treatment" are allowed when they describe lab material, such as "treated and control samples"
    re(`\\btreat(?:s|ed|ing|ment|ments)?\\b(?!(?: [\\w'"-]+){1,4} as\\b)(?!(?<=treat(?:ed|ment))(?:(?:,| and| or| vs\\.?| versus| ?/) ?(?:untreated|control|vehicle|mock))?[ -]${LAB}\\b)`),
    // "prevent" is allowed only when it is clearly about software or data
    re("\\bprevent(?:s|ed|ing|ion|ative|ive)?\\b(?! (?:(?:accidental|duplicate|unauthorized|unauthorised) )*(?:duplicates?|duplicate (?:entries|records|uploads|samples)|data loss|overwrit(?:es?|ing)|deletions?|edits?|access|changes|sign[ -]?ins?|log[ -]?ins?)\\b)(?: [\\w'-]+){0,3}"),
    re("\\b(?:improv|better|boost|enhanc|optimi[sz])[a-z]*\\b[^.!?;]{0,40}?\\b(?:patient|clinical|health)s?(?:'s?)? (?:outcomes?|health|care|safety|results|survival)\\b"),
    re("\\b(?:patient|clinical|health) (?:outcomes?|health|care|safety|survival)\\b[^.!?;]{0,30}?\\b(?:improv|better|boost|enhanc)[a-z]*"),
    re("\\b(?:improv[a-z]*|better) outcomes? (?:for|in) patients?\\b"),
    re("\\bsav(?:e|es|ing) (?:patients'? )?lives\\b"),
  ];

  const found = new Map();
  for (const f of fields) {
    const text = clean(input[f]);
    for (const pattern of patterns) {
      for (const match of text.matchAll(pattern)) {
        const words = match[0].trim();
        found.set(words.toLowerCase(), words);
      }
    }
  }

  if (found.size) {
    const list = [...found.values()].map((w) => `"${w}"`).join(", ");
    return stop(`Claim Check stopped this ${what} because of these date or medical-claim words: ${list}; remove or reword them, or ask ${APPROVER} to approve them.`);
  }

  return { allow: true };
}

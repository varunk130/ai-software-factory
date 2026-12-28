// Made-up people and data for trying the product.
import { createState, decideRequest, logSpend, requestMoney, setBudget } from "./rules.js";

const who = (id, name, title, finance = false) => ({ id, name, title, finance });

export const people = [
  who("nadia", "Nadia Okafor", "Finance lead", true),
  who("tom", "Tom Becker", "Finance analyst", true),
  who("ravi", "Ravi Menon", "Engineering lead"),
  who("lena", "Lena Fischer", "Design lead"),
  who("marcus", "Marcus Reed", "Marketing lead"),
  who("sofia", "Sofia Alvarez", "Sales lead"),
  who("ben", "Ben Carter", "Support lead"),
  who("mei", "Mei Tanaka", "Data lead"),
  who("omar", "Omar Haddad", "Product lead"),
  who("grace", "Grace Lind", "People lead"),
  who("jonas", "Jonas Weber", "Legal lead"),
  who("amara", "Amara Diallo", "Operations lead"),
];

const team = (id, name, leadId, budget) => ({ id, name, leadId, budget });

export const teams = [
  team("eng", "Engineering", "ravi", 4000),
  team("design", "Design", "lena", 1200),
  team("marketing", "Marketing", "marcus", 2000),
  team("sales", "Sales", "sofia", 1500),
  team("support", "Support", "ben", 900),
  team("data", "Data", "mei", 2500),
  team("product", "Product", "omar", 1000),
  team("people", "People", "grace", 500),
  team("finance", "Finance", "nadia", 600),
  team("legal", "Legal", "jonas", 400),
  team("ops", "Operations", "amara", 700),
];

export const TODAY = "2026-12-28";
export const START_PERSON = "nadia";

export function sampleState() {
  let state = createState(people, teams);
  const spend = (teamId, actorId, date, amount, tool, note = "") => {
    state = logSpend(state, { teamId, month: date.slice(0, 7), amount, tool, note, actorId, date });
  };
  const ask = (teamId, actorId, date, amount, reason) => {
    state = requestMoney(state, { teamId, amount, reason, actorId, date });
  };
  const decide = (requestId, actorId, date, approve, answer = "") => {
    state = decideRequest(state, { requestId, approve, answer, actorId, date });
  };

  spend("eng", "ravi", "2026-11-04", 3650, "GitHub Copilot");
  spend("sales", "sofia", "2026-11-18", 1430, "Gong AI");
  ask("sales", "sofia", "2026-11-27", 400, "Trial seats for the two new account managers");
  state = setBudget(state, { teamId: "design", month: "2026-12", amount: 1200, actorId: "tom", date: "2026-12-01" });

  spend("eng", "ravi", "2026-12-02", 2400, "GitHub Copilot");
  spend("design", "lena", "2026-12-03", 640, "Midjourney");
  spend("marketing", "marcus", "2026-12-04", 1350, "Jasper");
  spend("data", "mei", "2026-12-05", 1900, "Claude API");
  spend("support", "ben", "2026-12-07", 760, "Intercom Fin");
  spend("sales", "sofia", "2026-12-08", 700, "Gong AI");
  spend("product", "omar", "2026-12-09", 450, "ChatGPT Team");
  spend("people", "grace", "2026-12-10", 220, "ChatGPT Team");
  spend("finance", "nadia", "2026-12-10", 510, "Claude Team");
  spend("legal", "jonas", "2026-12-11", 90, "Claude Team");
  spend("ops", "amara", "2026-12-11", 300, "Zapier AI");
  ask("support", "ben", "2026-12-12", 300, "Ticket volume doubled over the holiday sale"); // r2
  decide("r2", "nadia", "2026-12-13", true);
  spend("data", "mei", "2026-12-15", 600, "Claude API");
  ask("data", "mei", "2026-12-16", 900, "Re-run the whole customer tagging job"); // r3
  decide("r3", "tom", "2026-12-18", false, "Run it in January with the smaller model first.");
  spend("design", "lena", "2026-12-18", 370, "Figma AI");
  spend("marketing", "tom", "2026-12-19", 750, "Runway", "From the vendor invoice");
  spend("eng", "ravi", "2026-12-20", 1500, "Cursor");
  spend("eng", "ravi", "2026-12-21", -100, "Cursor", "One seat was counted twice");
  ask("marketing", "marcus", "2026-12-22", 800, "Video ads for the January campaign");
  ask("eng", "ravi", "2026-12-24", 1500, "Release week needs more code review runs");
  spend("data", "mei", "2026-12-24", 40, "Claude API");
  ask("finance", "nadia", "2026-12-27", 200, "Year-end reconciliation help");
  return state;
}

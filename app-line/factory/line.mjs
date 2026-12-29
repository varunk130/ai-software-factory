// The order of work, enforced in code. An agent can't skip a station, and an approval
// counts only for the exact thing the person saw.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { filesIn } from "./scan.mjs";

export const STATIONS = [
  { id: "choose", name: "Choose", owner: "product" },
  { id: "specify", name: "Specify", owner: "product" },
  { id: "lock", name: "Lock the checks", owner: null },
  { id: "build", name: "Build", owner: null },
  { id: "check", name: "Check", owner: null },
  { id: "approve", name: "Approve", owner: "engineering" },
  { id: "release", name: "Release", owner: "engineering" },
  { id: "tell", name: "Tell the customer", owner: "gtm" },
];

export class LineStopped extends Error {
  constructor(rule, message) {
    super(message);
    this.name = "LineStopped";
    this.rule = rule;
  }
}

export const fingerprint = (value) => createHash("sha256").update(typeof value === "string" ? value : JSON.stringify(value)).digest("hex").slice(0, 16);
export const folderFingerprint = (dir) => fingerprint(filesIn(dir).map((f) => f + "\n" + readFileSync(join(dir, f), "utf8")).join("\n"));

const need = (ok, rule, message) => {
  if (!ok) throw new LineStopped(rule, message);
};

/** Holds what has been approved and locked so far. Every method checks before it records. */
export function createLine({ maxAttempts = 3, maxSpend = 6 } = {}) {
  const line = { accepted: false, specApproval: null, checks: null, attempts: 0, checked: null, approval: null, released: null, aside: [], spent: 0 };
  return {
    get state() {
      return { ...line };
    },
    maxAttempts,
    maxSpend,
    spend(usd) {
      line.spent += usd;
      need(line.spent <= maxSpend, "spending", `The limit of $${maxSpend} for one request was reached`);
    },
    accept(verdict, choice) {
      need(verdict !== "refuse" || choice !== "specify", "refused", "A refused request can't go on unless a person picks the safer option");
      line.accepted = true;
    },
    approveSpec(spec) {
      need(line.accepted, "order", "Nobody has accepted this request");
      line.specApproval = fingerprint(spec);
      line.checks = null; // checks written for older rules no longer count
    },
    lockChecks(spec, checks) {
      need(line.specApproval === fingerprint(spec), "stale approval", "The specification changed after it was approved");
      line.checks = fingerprint(checks);
    },
    startAttempt(spec) {
      need(line.checks, "order", "The checks have to be locked before anything is built");
      need(line.specApproval === fingerprint(spec), "stale approval", "The specification changed after it was approved");
      need(line.attempts < maxAttempts, "attempts", `The builder has used all ${maxAttempts} attempts`);
      line.attempts++;
      line.checked = null;
      line.approval = null;
      return line.attempts;
    },
    get left() {
      return Math.max(0, maxSpend - line.spent);
    },
    /** Only a person can set a hidden check aside, and it stays on the record. */
    setAside(names, by) {
      need(line.checks, "order", "There are no locked checks");
      need(by === "person", "set aside", "The referee blames a check. Only a person can set a check aside, and nobody was there to decide");
      line.aside = [...line.aside, ...names];
    },
    /** `checks` are the ones that ran on this build, which must be the ones locked now. */
    recordChecks(checks, build, openProblems) {
      need(line.checks === fingerprint(checks), "checks changed", "This build was not tested with the checks that are locked now");
      line.checked = { build, openProblems };
    },
    approveRelease(build, { acceptOpenProblems = false } = {}) {
      need(line.checked, "order", "This build has not been checked");
      need(line.checked.build === build, "stale approval", "The build changed after it was checked");
      need(!line.checked.openProblems || acceptOpenProblems, "open problems", `${line.checked.openProblems} problems are open. A person has to accept them by name`);
      line.approval = build;
    },
    release(build) {
      need(line.approval && line.approval === build, "stale approval", "The files are not the ones that were approved, so nothing was released");
      line.released = build;
    },
    tell() {
      need(line.released, "order", "Nothing has been released");
    },
  };
}

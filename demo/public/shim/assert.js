// A small browser version of node:assert/strict.
export class AssertionError extends Error {
  constructor(message) {
    super(message);
    this.name = "AssertionError";
  }
}
const show = (v) => {
  try {
    return typeof v === "string" ? `"${v}"` : (JSON.stringify(v) ?? String(v));
  } catch {
    return String(v);
  }
};
const fail = (message, fallback) => {
  if (message instanceof Error) throw message;
  throw new AssertionError(message ?? fallback);
};

export function same(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (a instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof Map) return a.size === b.size && [...a].every(([k, v]) => b.has(k) && same(v, b.get(k)));
  if (a instanceof Set) return a.size === b.size && [...a].every((v) => b.has(v) || [...b].some((w) => same(v, w)));
  if (Array.isArray(a) && a.length !== b.length) return false;
  const [x, y] = [Object.keys(a), Object.keys(b)];
  return x.length === y.length && x.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}
function matches(error, expected, message) {
  if (!expected || typeof expected === "string") return;
  if (expected instanceof RegExp) return expected.test(String(error)) || fail(message, `${error} does not match ${expected}`);
  if (typeof expected === "function") {
    if (expected.prototype !== undefined && error instanceof expected) return;
    if (Error.isPrototypeOf?.(expected) || expected === Error) throw error;
    return expected.call({}, error) === true || fail(message, "The error was not the expected one");
  }
  for (const k of Object.keys(expected)) {
    const ok = expected[k] instanceof RegExp && typeof error[k] === "string" ? expected[k].test(error[k]) : same(error[k], expected[k]);
    if (!ok) fail(message, `Expected ${k} to be ${show(expected[k])} but it was ${show(error[k])}`);
  }
}

export const ok = (v, m) => void (v || fail(m, `${show(v)} is not true`));
export const equal = (a, b, m) => void (Object.is(a, b) || fail(m, `${show(a)} is not ${show(b)}`));
export const notEqual = (a, b, m) => void (!Object.is(a, b) || fail(m, `Both are ${show(a)}`));
export const deepEqual = (a, b, m) => void (same(a, b) || fail(m, `${show(a)} is not ${show(b)}`));
export const notDeepEqual = (a, b, m) => void (!same(a, b) || fail(m, `Both are ${show(a)}`));
export const match = (s, r, m) => void (r.test(s) || fail(m, `${show(s)} does not match ${r}`));
export const doesNotMatch = (s, r, m) => void (!r.test(s) || fail(m, `${show(s)} matches ${r}`));
export function throws(fn, expected, message) {
  let error;
  try {
    fn();
  } catch (e) {
    error = { e };
  }
  if (!error) fail(typeof expected === "string" ? expected : message, "Nothing was refused");
  matches(error.e, expected, message);
}
export function doesNotThrow(fn, _, message) {
  try {
    fn();
  } catch (e) {
    fail(message, `It was refused: ${e.message}`);
  }
}
export async function rejects(p, expected, message) {
  let error;
  try {
    await (typeof p === "function" ? p() : p);
  } catch (e) {
    error = { e };
  }
  if (!error) fail(message, "Nothing was refused");
  matches(error.e, expected, message);
}
const assert = Object.assign((v, m) => ok(v, m), {
  AssertionError, ok, equal, notEqual, deepEqual, notDeepEqual, match, doesNotMatch, throws, doesNotThrow, rejects,
  strictEqual: equal, notStrictEqual: notEqual, deepStrictEqual: deepEqual, notDeepStrictEqual: notDeepEqual,
  fail: (m) => fail(m, "Failed"),
});
assert.strict = assert;
export const strictEqual = equal, notStrictEqual = notEqual, deepStrictEqual = deepEqual, strict = assert;
export default assert;

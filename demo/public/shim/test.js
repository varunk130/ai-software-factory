// A small browser version of node:test, enough to run the factory's checks on this page.
const tests = [];
const group = [];
export function test(name, options, fn) {
  if (typeof options === "function") fn = options;
  tests.push({ name: [...group, name].join(" > "), fn });
}
export const it = test;
export function describe(name, fn) {
  group.push(name);
  fn();
  group.pop();
}
export const suite = describe;
export async function runAll() {
  const results = [];
  for (const { name, fn } of tests.splice(0)) {
    try {
      await fn?.({ test: async (_, f) => f() });
      results.push({ name, ok: true });
    } catch (e) {
      results.push({ name, ok: false, error: { name: e?.name, code: e?.code, message: String(e?.message ?? e).slice(0, 400) } });
    }
  }
  return results;
}
export default test;

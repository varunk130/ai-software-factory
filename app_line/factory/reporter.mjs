// Prints one line of JSON for each test. Every line starts with a key that only this run knows,
// so a line printed by the product is never taken for a result.
import { key } from "./guard.mjs";

const { stringify } = JSON;
const text = String;

export default async function* reporter(source) {
  for await (const { type, data } of source) {
    if (type !== "test:pass" && type !== "test:fail") continue;
    const cause = data.details?.error?.cause;
    const message = text(cause?.message ?? data.details?.error?.message ?? "");
    yield key + stringify({
      name: data.name,
      ok: type === "test:pass",
      error: type === "test:fail" ? { name: cause?.name ?? "Error", code: cause?.code, message: message.slice(0, 400) } : undefined,
    }) + "\n";
  }
  yield key + "end\n";
}

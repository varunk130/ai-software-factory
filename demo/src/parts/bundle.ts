/**
 * Packs a built product into one document. The frame that shows it then needs no network,
 * so its content policy can refuse requests. The page around it also stops the frame from moving to another address.
 */
const IMPORT = /(\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.{1,2}\/[^"']+)\2/g;
const POLICY = "default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src data:; form-action 'none'; base-uri 'none'";
// The content policy doesn't cover direct browser-to-browser connections, so they are taken away.
const QUIET = "<script>for (const n of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'WebTransport']) Object.defineProperty(window, n, { value: undefined })</script>";
const RUNNER = `
const send = (m) => parent.postMessage({ from: "check-runner", ...m }, "*");
const { runAll } = await import("SHIM");
for (const [file, name] of FILES) {
  try { await import(name); send({ file, tests: await runAll() }); }
  catch (e) { send({ file, tests: [{ name: "The file can be loaded", ok: false, error: { message: String(e) } }] }); }
}
send({ done: true });`;

export type Read = (url: string) => Promise<string>;
export const readUrl: Read = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} could not be loaded`);
  return r.text();
};

/** Collects a module and everything it imports, renamed so an import map can find each one. */
export async function collect(entries: string[], read: Read) {
  const found = new Map<string, string>();
  const visit = async (url: string): Promise<void> => {
    if (found.has(url)) return;
    found.set(url, "");
    const source = await read(url);
    const next: string[] = [];
    found.set(url, source.replace(IMPORT, (_, before: string, quote: string, path: string) => {
      const target = new URL(path, url).href;
      next.push(target);
      return before + quote + "m:" + target + quote;
    }));
    await Promise.all(next.map(visit));
  };
  await Promise.all(entries.map(visit));
  return found;
}

const page = (modules: Map<string, string>, head: string, body: string, script: string) => {
  const imports = Object.fromEntries([...modules].map(([url, source]) => ["m:" + url, "data:text/javascript;charset=utf-8," + encodeURIComponent(source)]));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta name="viewport" content="width=device-width, initial-scale=1">${QUIET}${head}<script type="importmap">${JSON.stringify({ imports })}</script></head><body>${body}<script type="module">${script}</script></body></html>`;
};

export async function bundleProduct(folder: string, read = readUrl) {
  const base = new URL(folder.replace(/\/?$/, "/"), location.href).href;
  const [css, modules] = await Promise.all([read(base + "styles.css"), collect([base + "src/main.js"], read)]);
  return page(modules, `<link rel="stylesheet" href="data:text/css;charset=utf-8,${encodeURIComponent(css)}">`, `<div id="app"></div>`, `import ${JSON.stringify("m:" + base + "src/main.js")};`);
}

export async function bundleChecks(folder: string, read = readUrl) {
  const base = new URL(folder.replace(/\/?$/, "/"), location.href).href;
  const files = JSON.parse(await read(base + "checks/index.json")) as string[];
  const shim = new URL("../../../../shim/test.js", base + "checks/").href;
  const modules = await collect([shim, ...files.map((f) => base + "checks/" + f)], read);
  return page(modules, "", "", RUNNER.replace('"SHIM"', JSON.stringify("m:" + shim)).replace("FILES", JSON.stringify(files.map((f) => [f, "m:" + base + "checks/" + f]))));
}

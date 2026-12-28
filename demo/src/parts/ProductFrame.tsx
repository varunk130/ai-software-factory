import { useEffect, useRef, useState } from "react";
import type { TestResult } from "../data";
import { bundleChecks, bundleProduct } from "./bundle";

/** The product the factory built, running for real. The frame can run scripts but can't read this page, and its requests are refused. */
export function ProductFrame({ folder, title }: { folder: string; title: string }) {
  const [page, set] = useState<{ folder: string; html?: string; problem?: string }>({ folder });
  useEffect(() => {
    let on = true;
    bundleProduct(folder).then((html) => on && set({ folder, html }), () => on && set({ folder, problem: "The app couldn't be loaded. Reload the page and try again." }));
    return () => { on = false; };
  }, [folder]);
  if (page.problem) return <p role="alert" className="problem-text">{page.problem}</p>;
  return <iframe className="product" srcDoc={page.folder === folder ? page.html : undefined} title={title} sandbox="allow-scripts allow-forms" />;
}

const GROUP: [RegExp, string][] = [[/^rules/, "Rule tests"], [/^customer/, "Customer scenarios"], [/^house/, "House checks"], [/^existing/, "Existing tests"], [/^review/, "Earlier review problems"]];

/** Runs the real test files against the real build, in this browser. */
export function RunChecks({ folder }: { folder: string }) {
  const [state, set] = useState<"idle" | "running" | "done">("idle");
  const [files, setFiles] = useState<{ file: string; tests: TestResult[] }[]>([]);
  const frame = useRef<HTMLIFrameElement>(null);
  const [turn, setTurn] = useState(0);
  const [page, setPage] = useState<string>();
  useEffect(() => {
    if (state !== "running") return;
    const hear = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.data?.from !== "check-runner") return;
      if (e.data.done) set("done");
      else setFiles((f) => [...f, { file: String(e.data.file), tests: e.data.tests }]);
    };
    addEventListener("message", hear);
    return () => removeEventListener("message", hear);
  }, [state, turn]);
  const start = () => {
    setFiles([]);
    setTurn(turn + 1);
    set("running");
    bundleChecks(folder).then(setPage, () => set("done"));
  };
  const groups = GROUP.map(([p, name]) => ({ name, tests: files.filter((f) => p.test(f.file)).flatMap((f) => f.tests) })).filter((g) => g.tests.length);
  const all = groups.flatMap((g) => g.tests), failed = all.filter((t) => !t.ok);
  return (
    <div className="rerun">
      <button onClick={start} disabled={state === "running"}>{state === "idle" ? "Run these tests in your browser" : state === "running" ? "Running" : "Run them again"}</button>
      <p role="status">
        {state === "running" && "Usually takes a few seconds."}
        {state === "idle" && "The same test files, run against the same code, on your computer."}
        {state === "done" && (all.length ? <><b>{all.length - failed.length} of {all.length} passed just now.</b> {groups.map((g) => `${g.name} ${g.tests.filter((t) => t.ok).length}/${g.tests.length}`).join(", ")}</> : "The tests couldn't be loaded. Reload the page and try again.")}
      </p>
      {state !== "idle" && page && <iframe key={turn} ref={frame} hidden title="Test runner" sandbox="allow-scripts" srcDoc={page} />}
    </div>
  );
}

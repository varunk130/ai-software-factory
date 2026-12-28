import { useEffect, useState } from "react";
import { load } from "../data";
import { Markdown } from "../parts/Markdown";
import { Code } from "../parts/ui";

interface Skill { id: string; description: string; body: string }
const NAMES: Record<string, [string, string, string]> = {
  "request-check": ["Request check", "Choose", "Claude Sonnet"],
  "spec-writer": ["Specification writer", "Specify", "Claude Sonnet"],
  "rule-tester": ["Rule tester", "Lock the checks", "Claude Sonnet"],
  "customer-tester": ["Customer tester", "Lock the checks", "Claude Sonnet"],
  builder: ["Builder", "Build", "Claude Sonnet"],
  referee: ["Referee", "Check", "Claude Opus"],
  reviewer: ["Independent reviewer", "Check", "Claude Opus"],
  "launch-writer": ["Launch writer", "Tell the customer", "Claude Sonnet"],
};

export function Agents() {
  const [skills, set] = useState<Skill[]>([]);
  const [on, pick] = useState("customer-tester");
  useEffect(() => { load<Skill[]>("runs/skills.json").then(set, () => {}); }, []);
  const skill = skills.find((s) => s.id === on);
  return (
    <>
      <header className="page-head"><h1>Eight agents, eight skills</h1><p>Each agent has one job, one page of instructions and only the information that job needs. The skills also install as a Claude Code plugin.</p></header>
      <div className="library">
        <ul>{Object.entries(NAMES).map(([id, [name, station, model]]) => <li key={id}><button aria-pressed={on === id} onClick={() => pick(id)}><b>{name}</b><small>{station}, {model}</small></button></li>)}</ul>
        <section className="panel">{skill && <><p className="lead">{skill.description}</p><Markdown text={skill.body} /></>}</section>
      </div>
    </>
  );
}

const LOCKS: [string, string, string][] = [
  ["Order of work", "Nothing is built before a person approves the rules and the checks are locked.", "factory/line.mjs"],
  ["Approvals", "An approval counts for one exact version. The files are read again at approval and at release, and any change stops it.", "factory/line.mjs"],
  ["Hidden tests", "The builder's file tools can't leave its own folder. It hears what went wrong, never how it was tested.", "factory/claude.mjs"],
  ["Built code", "macOS stops it from writing files, reading outside its folder, using the network, starting programs or signalling other ones. It gets no keys.", "factory/sandbox.mjs"],
  ["Files", "A scan sends back builds that change existing tests, add packages or edit files they weren't given. It catches mistakes, not disguises, which is why the row above exists.", "factory/scan.mjs"],
  ["Limits", "Three build attempts, then a person decides. A job stops once its model use passes $6, and each call is capped at what is left.", "factory/line.mjs"],
  ["Customer text", "Treated as evidence, never as instructions. The refused job shows this working. This one is an instruction to the agents, so it is weaker than the rest.", "factory/stations.mjs"],
  ["Review", "Uses a different model from the builder. A reported problem holds up the release only if it comes with a test that fails.", "factory/run.mjs"],
];

export function Locks() {
  return (
    <>
      <header className="page-head"><h1>Locks and limits</h1><p>Code enforces all of these except the one about customer text. The order, approvals, limits and sandbox have their own tests.</p></header>
      <section className="panel"><table className="given wide"><thead><tr><th>What</th><th>How it holds</th><th>Where</th></tr></thead><tbody>{LOCKS.map(([a, b, c]) => <tr key={a}><th>{a}</th><td>{b}</td><td><code>{c}</code></td></tr>)}</tbody></table></section>
      <section className="panel"><h2>What this doesn't protect against</h2><ul className="plain">
        <li>The builder and both testers use the same model, so they can share a blind spot. The reviewer and the referee use a different one, though it comes from the same company.</li>
        <li>A product and its tests share one process. Built code can't import tools, print a fake result or change how tests compare, but a very determined program might still find a way to mislead a test.</li>
        <li>New code runs only on a Mac, because that is the one system I have locked down and tested.</li>
        <li>The checks cover rules and screens. A person still has to look at the product and decide whether it is pleasant to use.</li>
      </ul></section>
    </>
  );
}

export function RunIt() {
  return (
    <>
      <header className="page-head"><h1>Run it yourself</h1><p>On your own computer the factory builds live, and these same screens show it happening.</p></header>
      <div className="two">
        <section className="panel"><h2>Build from the browser</h2><p>You need a Mac, Node 24.2 or newer, and Claude Code signed in.</p><Code label="Commands to start the factory" text={"git clone https://github.com/varunk130/ai-software-factory\ncd ai-software-factory\nnpm install\nnpm start"} /><p>Open the address it prints, choose "Watch it work", and type an idea.</p></section>
        <section className="panel"><h2>Build from the terminal</h2><Code label="Commands to build from the terminal" text={'npm run factory -- helix-ai-spend\nnpm run factory -- --idea "An app that..."'} /><h2>Check the recordings</h2><p>This reruns every recorded test against every recorded build. It needs no AI model.</p><Code label="Command to verify" text="npm run verify" /></section>
      </div>
      <section className="panel"><h2>What it uses</h2><p>The two recorded builds made 7 and 9 calls to Claude. A job that needs every attempt makes more. The results page shows what they cost at list price. A job stops once it passes $6.</p></section>
    </>
  );
}

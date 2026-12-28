// House checks. These run on every product the factory builds or changes, and no agent can edit them.
import test from "node:test";
import assert from "node:assert/strict";
import * as screen from "../src/screen.js";
import { people, sampleState, START_PERSON, TODAY } from "../src/sample.js";

const open = (personId = START_PERSON, state = sampleState()) => screen.openScreen(state, { personId, date: TODAY });
const tabs = (state) => people.flatMap((p) => screen.TABS.map((t) => screen.act(open(p.id, state), "tab", { id: t.id })));

const pressable = (view) => [...screen.render(view).matchAll(/<button([^>]*)>/g)].map((m) => dataOf(m[1])).filter((d) => d.action);

/** Every tab for every person, and whatever each button there opens. */
function everyScreen(state) {
  const seen = new Map();
  for (const view of tabs(state)) {
    seen.set(screen.render(view), view);
    for (const data of pressable(view)) {
      const next = screen.act(view, data.action, data);
      const html = screen.render(next);
      if (!seen.has(html)) seen.set(html, next);
    }
  }
  return [...seen.values()];
}

const unescape = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const dataOf = (attributes) =>
  Object.fromEntries([...attributes.matchAll(/data-([a-z-]+)="([^"]*)"/g)].map((m) => [m[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase()), unescape(m[2])]));

function forms(html) {
  return [...html.matchAll(/<form([^>]*)>([\s\S]*?)<\/form>/g)].map(([, attributes, inside]) => {
    const fields = [...inside.matchAll(/<(input|textarea|select)([^>]*)>([\s\S]*?)(?=<(?:input|textarea|select|button)|$)/g)].map(([, tag, a, rest]) => ({
      name: a.match(/name="([^"]*)"/)?.[1],
      type: tag === "input" ? (a.match(/type="([^"]*)"/)?.[1] ?? "text") : tag,
      value: a.match(/value="([^"]*)"/)?.[1],
      options: [...rest.matchAll(/<option[^>]*value="([^"]*)"/g)].map((m) => unescape(m[1])),
    }));
    return { data: dataOf(attributes), fields: fields.filter((f) => f.name) };
  });
}

test("every tab opens for every person", () => {
  for (const view of tabs()) assert.ok(screen.render(view).includes("<main"), `${view.tab} for ${view.personId}`);
});

test("every button can be pressed, two presses deep", () => {
  let pressed = 0;
  for (const view of everyScreen())
    for (const data of pressable(view)) {
      pressed++;
      assert.ok(screen.render(screen.act(view, data.action, data)).includes("<main"), data.action);
    }
  assert.ok(pressed > 0);
});

test("text typed by a person never becomes HTML", () => {
  const attack = '"><img src=x onerror=alert(1)>';
  let filled = 0;
  for (const view of everyScreen())
    for (const form of forms(screen.render(view))) {
      const data = { ...form.data };
      for (const f of form.fields)
        data[f.name] = f.type === "number" ? "100" : f.type === "date" ? TODAY : f.type === "select" ? (f.options.find(Boolean) ?? "") : f.type === "hidden" ? (f.value ?? "") : attack;
      filled++;
      const after = screen.act(view, form.data.action, data);
      for (const t of screen.TABS) assert.doesNotMatch(screen.render(screen.act(after, "tab", { id: t.id })), /<img/);
    }
  assert.ok(filled > 0, "the product has at least one form");
});

test("a mistake shows a message and changes nothing", () => {
  for (const view of everyScreen())
    for (const form of forms(screen.render(view))) {
      const after = screen.act(view, form.data.action, { ...form.data });
      if (after.message?.kind === "problem") assert.equal(after.state, view.state, form.data.action);
    }
});

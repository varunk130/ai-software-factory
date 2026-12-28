import type { ReactNode } from "react";

const inline = (s: string): ReactNode[] => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p, i) => p.startsWith("**") ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith("`") ? <code key={i}>{p.slice(1, -1)}</code> : p);

/** The small part of Markdown that the skills use: one title, lists, nested lists and paragraphs. */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: { text: string; sub: string[] }[] } | null = null;
  const flush = () => {
    if (!list) return;
    const items = list.items.map((it, i) => <li key={i}>{inline(it.text)}{it.sub.length > 0 && <ul>{it.sub.map((x, k) => <li key={k}>{inline(x)}</li>)}</ul>}</li>);
    blocks.push(list.ordered ? <ol key={blocks.length}>{items}</ol> : <ul key={blocks.length}>{items}</ul>);
    list = null;
  };
  for (const line of text.split("\n")) {
    const m = line.match(/^(\s*)(?:(\d+)\.|-)\s+(.*)$/);
    if (m && m[1] && list) list.items.at(-1)!.sub.push(m[3]);
    else if (m) {
      if (list && list.ordered !== !!m[2]) flush();
      list ??= { ordered: !!m[2], items: [] };
      list.items.push({ text: m[3], sub: [] });
    } else if (line.startsWith("#")) { flush(); blocks.push(<h2 key={blocks.length}>{line.replace(/^#+\s*/, "")}</h2>); }
    else if (line.trim()) { flush(); blocks.push(<p key={blocks.length}>{inline(line)}</p>); }
  }
  flush();
  return <div className="markdown">{blocks}</div>;
}

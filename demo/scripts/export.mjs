// Turns one system folder into a record, its runs, its app and a plugin to download.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { crc32 } from "node:zlib";

export function exportSystem(from, outDir, id) {
  const to = join(outDir, id);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  const record = JSON.parse(readFileSync(join(from, "record.json"), "utf8"));
  writeFileSync(join(to, "record.json"), JSON.stringify(record));
  if (existsSync(join(from, "runs"))) cpSync(join(from, "runs"), join(to, "runs"), { recursive: true });
  const plugin = join(from, "plugin");
  if (!existsSync(plugin)) return;
  const files = Object.fromEntries(list(plugin).map((f) => [relative(plugin, f), readFileSync(f, "utf8")]));
  writeFileSync(join(to, "files.json"), JSON.stringify(files));
  writeFileSync(join(to, `${id}.zip`), zip(Object.entries(files).map(([name, text]) => [`${id}/${name}`, Buffer.from(text)])));
}

const list = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? list(join(dir, e.name)) : [join(dir, e.name)])).sort();

/** A plain zip without compression, so no extra package is needed. */
export function zip(files) {
  const bodies = [], index = [];
  let at = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), head = Buffer.alloc(30), entry = Buffer.alloc(46), sum = crc32(data);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(0x5c21, 12);
    head.writeUInt32LE(sum, 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(data.length, 22); head.writeUInt16LE(n.length, 26);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(0x0800, 8); entry.writeUInt16LE(0x5c21, 14);
    entry.writeUInt32LE(sum, 16); entry.writeUInt32LE(data.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(n.length, 28); entry.writeUInt32LE(at, 42);
    bodies.push(head, n, data); index.push(entry, n);
    at += 30 + n.length + data.length;
  }
  const dir = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...bodies, dir, end]);
}

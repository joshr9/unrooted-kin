#!/usr/bin/env node
// Splits the original campaign notes into episodes WITHOUT rewriting them.
// Output: src/data/seed/episodes.generated.json (full original text + line ranges).
//
// Episodes are numbered 1–N in the order their headings appear in the source files
// (part 1, then part 2) — the party confirmed the notes are in episode order (2026-12-04).
// The heading as written ("EPISODE 27", the second "Episode 36") is kept as `label`.
// IDs come from the original headings so they stay stable for links and player notes;
// repeated headings get a/b suffixes in their IDs.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const SOURCES = [
  {
    file: "content/source/campaign-notes-part1.txt",
    key: "part1",
    heading: /^\s*episode\s+(\d+)\s*$/i,
  },
  {
    file: "content/source/campaign-notes-part2.md",
    key: "part2",
    heading: /^\s*\*\*\s*episode\s+(\d+)\s*\*\*\s*$/i,
  },
];

const episodes = [];
for (const src of SOURCES) {
  const lines = readFileSync(join(root, src.file), "utf8").split("\n");
  let current = null;
  lines.forEach((line, i) => {
    const m = line.match(src.heading);
    if (m) {
      if (current) episodes.push(current);
      current = {
        label: line.replace(/\*/g, "").trim(),
        number: Number(m[1]),
        sourceFile: src.file,
        sourceKey: src.key,
        headingLine: i + 1,
        lineStart: i + 2,
        lineEnd: i + 1,
        body: [],
      };
      return;
    }
    if (current) {
      current.body.push(line);
      current.lineEnd = i + 1;
    }
  });
  if (current) episodes.push(current);
}

// Trim trailing blank lines from each body but keep line numbers truthful.
for (const ep of episodes) {
  while (ep.body.length && ep.body[ep.body.length - 1].trim() === "") {
    ep.body.pop();
    ep.lineEnd -= 1;
  }
}

const counts = new Map();
for (const ep of episodes) counts.set(ep.number, (counts.get(ep.number) ?? 0) + 1);
const seen = new Map();
const out = episodes.map((ep, index) => {
  const occurrence = (seen.get(ep.number) ?? 0) + 1;
  seen.set(ep.number, occurrence);
  const repeated = (counts.get(ep.number) ?? 0) > 1;
  const pad = String(ep.number).padStart(2, "0");
  const id = repeated ? `ep-${pad}-${String.fromCharCode(96 + occurrence)}` : `ep-${pad}`;
  return {
    id,
    order: index + 1,
    label: ep.label,
    number: index + 1,
    flags: [],
    sourceFile: ep.sourceFile,
    headingLine: ep.headingLine,
    lineStart: ep.lineStart,
    lineEnd: ep.lineEnd,
    text: ep.body.join("\n").trim(),
  };
});

const target = join(root, "src/data/seed/episodes.generated.json");
writeFileSync(target, JSON.stringify(out, null, 2) + "\n");
console.log(`Wrote ${out.length} episodes to ${target}`);
for (const ep of out) if (!new RegExp(`\\b${ep.number}$`).test(ep.label)) console.log(`  Episode ${ep.number} ← heading "${ep.label}"`);

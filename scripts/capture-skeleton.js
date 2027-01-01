#!/usr/bin/env node
// Print the periodic-message skeleton of a capture, per source address: PGN,
// priority, median period and transport. No payloads, names or identity values,
// so it is safe to use while writing a public simulation profile.

import { pathToFileURL } from "node:url";
import { readFrames } from "./analyze-capture.js";

// Fast-packet PGNs in the global ranges; 126720 and 130816–131071 are always fast.
const FAST = new Set([
  126208, 126464, 126996, 126998, 127233, 127237, 127489, 127496, 127497, 127498, 127503, 127504, 127506,
  127507, 127509, 127510, 127513, 128275, 128520, 129029, 129038, 129039, 129040, 129041, 129044, 129045,
  129284, 129285, 129301, 129302, 129540, 129541, 129542, 129545, 129547, 129549, 129551, 129793, 129794,
  129795, 129796, 129797, 129798, 129801, 129802, 129809, 129810, 130060, 130061, 130064, 130065, 130066,
  130067, 130068, 130069, 130070, 130071, 130072, 130073, 130074, 130567, 130577, 130578,
]);
// Commands, requests, acknowledgements and transport framing never replay on a timer.
const NEVER = new Set([59392, 59904, 60160, 60416, 60928, 65280, 65281, 126208, 126720, 126996, 126998,
  127502, 130846, 130850, 130851]);

const isFast = pgn => FAST.has(pgn) || pgn === 126720 || pgn >= 130816;

function header(id) {
  const format = (id >>> 16) & 0xff;
  const specific = (id >>> 8) & 0xff;
  const page = (id >>> 24) & 0x1;
  return {
    priority: (id >>> 26) & 0x7,
    source: id & 0xff,
    destination: format < 240 ? specific : 255,
    pgn: (page << 16) | (format << 8) | (format < 240 ? 0 : specific),
  };
}

export function skeleton(frames) {
  const seen = new Map();
  const add = (source, pgn, priority, time, transport) => {
    const key = `${source}:${pgn}`;
    if (!seen.has(key)) seen.set(key, { source, pgn, priority, transport, times: [] });
    seen.get(key).times.push(time);
  };
  for (const { id, data, time } of frames) {
    const { source, destination, pgn, priority } = header(id);
    if (pgn === 60416 && data[0] === 32) add(source, data[5] | data[6] << 8 | data[7] << 16, priority, time, "bam");
    else if (destination === 255 && (!isFast(pgn) || (data[0] & 0x1f) === 0)) {
      add(source, pgn, priority, time, isFast(pgn) ? "fast" : "single");
    }
  }
  return [...seen.values()]
    .filter(({ pgn }) => !NEVER.has(pgn))
    .sort((a, b) => a.source - b.source || a.pgn - b.pgn)
    .map(({ times, ...message }) => {
      const gaps = times.slice(1).map((time, i) => time - times[i]).sort((a, b) => a - b);
      return { ...message, count: times.length, medianMs: gaps.length ? gaps[gaps.length >> 1] : null };
    });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const path = process.argv[2];
  if (!path) {
    console.error("usage: node scripts/capture-skeleton.js <capture.bin|capture.ydraw>");
    process.exit(1);
  }
  let source;
  for (const message of skeleton(readFrames(path))) {
    if (message.source !== source) console.log(`\nsource ${source = message.source}`);
    console.log(`  ${message.pgn}  priority ${message.priority}  median ${message.medianMs ?? "NA"} ms  ` +
      `${message.transport}  count ${message.count}`);
  }
  console.log("\nMedians mix a PGN's variants. Split variants and drop event bursts before writing messages.");
}

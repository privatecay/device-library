#!/usr/bin/env node
// Keep raw captures and decode them later. Everything stays on this machine.
//
//   node scripts/trace.js import <file or folder>... [--environment boat|bench|home] [--note "..."]
//   node scripts/trace.js list
//   node scripts/trace.js devices <trace>
//   node scripts/trace.js replay <trace>... | all
//
// The store is the gitignored captures/ folder, or --root DIR or TRACE_ROOT.

import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseArgs } from "node:util";
import { parseKeys } from "../protocols/victron-instant-readout/decoder.js";
import { bluetoothDevices } from "./traces/connections.js";
import { decodeDevice, ownedDevices, replayTrace } from "./traces/replay.js";
import { detectSource } from "./traces/sources/index.js";
import { importFiles, listIds, loadTrace, repository, traceRoot, verifiedOriginal } from "./traces/store.js";

const USAGE = `usage: node scripts/trace.js <command> [--root DIR]
  import <file|folder>...  [--environment boat|bench|home] [--date YYYY-MM-DD]
                           [--firmware VERSION] [--note TEXT]
  list
  devices <trace>          [--keys FILE]
  replay <trace>...|all    [--keys FILE]`;

const { values: options, positionals: [command, ...args] } = parseArgs({
  allowPositionals: true,
  options: Object.fromEntries(["root", "environment", "date", "firmware", "note", "keys"]
    .map(name => [name, { type: "string" }])),
});

function loadKeys() {
  const file = options.keys ?? join(repository, "victron-keys.local.json");
  if (!options.keys && !existsSync(file)) return undefined;
  return parseKeys(readFileSync(file, "utf8"));
}

const describe = (decoders, indent = "    ") => Object.entries(decoders)
  .map(([id, { verdict, counts, notes, matchedOn }]) =>
    `${indent}${id}: ${verdict.toUpperCase()} (${counts.matched} plausible, ${counts.checkPassed} passed the check, ` +
    `of ${counts.frames} frames)${matchedOn ? ` on ${matchedOn.join(", ")}` : ""}` +
    notes.map(note => `\n${indent}  ${note}`).join("")).join("\n")
  || `${indent}no decoder recognized anything`;

function reportCapture(capture) {
  console.log(`  raw capture of ${capture.device}, ended by ${capture.stopped}: ${capture.notifications} notifications ` +
    `in the file, ${capture.missing} missing, ${capture.cut} cut; ${capture.reads} values read, ` +
    `${capture.readsCut} cut, ${capture.readsRefused} refused`);
  const other = [["incomplete records", capture.incomplete], ["subscriptions refused", capture.subscriptionsRefused],
    ["firmware update ranges left alone", capture.leftAlone]].filter(([, count]) => count);
  if (other.length) console.log(`    ${other.map(([label, count]) => `${count} ${label}`).join(", ")}`);
  for (const error of capture.errors) console.log(`    gateway error: ${error}`);
  for (const { characteristic, handle, notifications, bytes, reads } of capture.characteristics) {
    console.log(`    ${characteristic} (handle ${handle}): ${notifications} notifications, ${bytes} bytes, ${reads} reads`);
  }
  console.log(describe(capture.decoders));
}

function report({ result, directory }, root) {
  const evidence = result.deviceEvidence ? "" : "  — NOT DEVICE EVIDENCE";
  console.log(`\n${result.trace}  ${result.environment}  ${result.input}${evidence}`);
  const words = name => name.replace(/[A-Z]/g, letter => ` ${letter.toLowerCase()}`);
  console.log(`  ${Object.entries(result.counts).map(([name, count]) => `${count} ${words(name)}`).join(", ")}`);
  for (const problem of result.problems) console.log(`  problem: ${problem}`);
  for (const { kind, records } of result.unknownRecords) console.log(`  unknown ${kind}: ${records} records (kept in the original)`);
  if (result.input === "can") {
    console.log(`  nmea2000: ${result.verdict.toUpperCase()}`);
    for (const device of result.devices) {
      const match = device.match ? `${device.match.manufacturer} ${device.match.model}` : "not in the catalog";
      console.log(`    ${device.manufacturer} ${device.modelId} (addresses ${device.sources.join(", ")}): ${match}`);
    }
  } else {
    for (const capture of result.rawCaptures ?? []) reportCapture(capture);
    for (const device of result.devices) {
      console.log(`  ${device.id}: ${device.heard ? `${device.adverts} adverts, ${device.connectionEvents} connection events` : "not heard"}`);
      if (device.heard) console.log(describe(device.decoders));
    }
    const decoded = Object.entries(result.others.decoders)
      .map(([id, counts]) => `${id} ${Object.entries(counts).map(([verdict, n]) => `${verdict} on ${n}`).join(", ")}`);
    console.log(`  other addresses: ${result.others.addresses}${decoded.length ? ` (${decoded.join("; ")})` : ""}`);
  }
  console.log(`  saved: ${relative(root, directory)}`);
}

function run() {
  const root = traceRoot(options.root);
  if (command === "import" && args.length) {
    const { traces, skipped } = importFiles(args, root, {
      environment: options.environment, captured: options.date, firmware: options.firmware, note: options.note,
    });
    for (const { id, name, added, environment, notStored } of traces) {
      console.log(`${added ? `imported (${environment})` : "already stored"}  ${id}  ${name}` +
        (notStored?.length ? `  — not added to the stored trace: ${notStored.join(", ")}` : ""));
    }
    if (skipped.length) console.log(`skipped, no source reads them: ${skipped.join(", ")}`);
  } else if (command === "list") {
    for (const id of listIds(root)) {
      const { manifest } = loadTrace(root, id);
      console.log(`${id}  ${manifest.captured}  ${manifest.environment.padEnd(7)}  ${manifest.source.format}  ` +
        manifest.files.map(file => file.path.slice("original/".length)).join(", "));
    }
  } else if (command === "devices" && args.length === 1) {
    const trace = loadTrace(root, args[0]);
    const buffer = readFileSync(verifiedOriginal(trace));
    const { source, input } = detectSource(buffer);
    if (input !== "bluetooth") throw new Error("devices lists Bluetooth traces; use replay for NMEA 2000");
    const owned = new Map(ownedDevices(root).map(device => [device.address, device.id]));
    const keys = loadKeys();
    for (const device of bluetoothDevices(source.readBluetooth(buffer))) {
      const decoded = Object.entries(decodeDevice(device, { keys })).map(([id, result]) => `${id} ${result.verdict}`);
      console.log(`${device.address}  ${String(device.adverts.length).padStart(5)} adverts  ` +
        `${String(device.events.length).padStart(3)} events  ${(owned.get(device.address) ?? "").padEnd(24)}` +
        [...(device.captures.length ? ["raw capture"] : []), ...decoded].join(", "));
    }
  } else if (command === "replay" && args.length) {
    const ids = args.length === 1 && args[0] === "all" ? listIds(root) : args;
    const keys = loadKeys();
    for (const id of ids) report(replayTrace(root, id, { keys }), root);
  } else {
    console.error(USAGE);
    process.exitCode = 1;
  }
}

try {
  run();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

#!/usr/bin/env node
// Record what a listen-only capture proves: every PGN each matched catalog device
// transmitted, with its firmware, in specifications.nmea2000.verified. Nothing else
// is copied from the capture: no serials, identity numbers, names or payloads.

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { analyzeCapture } from "./analyze-capture.js";
import { formatJson } from "./format-json.js";

const union = (...lists) => [...new Set(lists.flat())];
const numbers = (...lists) => union(...lists).sort((a, b) => a - b);

/** Combine one capture's observation of a device with what earlier captures proved. */
export function mergeVerified(existing, device) {
  const previous = existing ?? { firmware: [], nodes: [], transmitPgns: [] };
  const nodes = new Map(previous.nodes.map(node => [node.modelId, node]));
  for (const { modelId, deviceClass, deviceFunction, transmitPgns } of device.roles) {
    nodes.set(modelId, {
      modelId, deviceClass, deviceFunction,
      transmitPgns: numbers(nodes.get(modelId)?.transmitPgns ?? [], transmitPgns),
    });
  }
  const modelVersion = device.modelVersion && device.modelVersion !== "NA" ? device.modelVersion : previous.modelVersion;
  return {
    firmware: union(previous.firmware, device.roles.map(role => role.firmware).filter(Boolean)),
    manufacturerCode: device.manufacturerCode,
    productCode: device.productCode,
    modelId: device.modelId,
    ...(modelVersion && { modelVersion }),
    transmitPgns: numbers(previous.transmitPgns, device.transmitPgns),
    nodes: [...nodes.values()],
  };
}

export function writeVerified(capturePath, root = new URL("../manufacturers/", import.meta.url)) {
  const folders = new Map(readdirSync(root, { recursive: true })
    .map(path => path.replaceAll("\\", "/"))
    .filter(path => path.endsWith("/device.json"))
    .map(path => [JSON.parse(readFileSync(new URL(path, root), "utf8")).profile,
      new URL(path.replace("device.json", "specifications.json"), root)]));
  const written = [];
  for (const device of analyzeCapture(capturePath).devices) {
    // Without product information a match is only a guess, so nothing is marked.
    if (!device.match || device.productCode == null) continue;
    const file = folders.get(device.match.profile);
    const record = JSON.parse(readFileSync(file, "utf8"));
    const nmea = record.specifications.nmea2000 ??= {};
    nmea.verified = mergeVerified(nmea.verified, device);
    writeFileSync(file, `${formatJson(record)}\n`);
    written.push(`${device.match.manufacturer} ${device.match.model}: ${nmea.verified.transmitPgns.join(", ")}`);
  }
  return written;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const path = process.argv[2];
  if (!path) {
    console.error("usage: node scripts/write-verified.js <capture.bin|capture.ydraw>");
    process.exit(1);
  }
  console.log(writeVerified(path).join("\n") || "No capture device matched a catalog record.");
}

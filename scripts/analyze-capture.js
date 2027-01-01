#!/usr/bin/env node
// Analyze a CONNCAP1 .bin or YDWG RAW .ydraw capture by manufacturer, model and
// firmware. Groups logical nodes of the same model and matches catalog records
// on manufacturer + model. Output omits serial numbers, unique identity numbers,
// boat names, capture filenames, and network addresses.

import { readFileSync } from "node:fs";
import { catalog } from "../index.js";
import { catalogIdentities, findEquipment } from "../identity.js";

const HEADER_SIZE = 16;
const RECORD_SIZE = 20;
const ID_DAMAGED = 0x7fffffff;

const BRAND_ALIASES = [
  ["navico", "simrad"],
  ["bep marine", "bep marine new zealand", "bep", "czone"],
  ["fusion electronics", "fusion", "fusion (garmin)", "garmin"],
];

// Identities the owner confirmed for his own units: reported brand and Model ID,
// then the catalog manufacturer and model they are.
const OWNER_CONFIRMED = [
  ["Airmar", "DST XXX", "Airmar", "DST810"],
  ["CZone", "C1 (80-911-0120-00)", "CZone", "COI"],
];

const LOGICAL_SUFFIXES = [
  /_autopilot$/i,
  /_rudder feedback$/i,
  /_virtual rudder feedbac[k]?$/i,
  /\s+echo ch1$/i,
  /\s+igps$/i,
  /\s+navigator$/i,
  /\s+mfd$/i,
];

function normalize(value) {
  return String(value ?? "")
    .replace(/[™®]/gu, "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+]+/gu, " ")
    .trim();
}

function compact(value) {
  return normalize(value).replace(/\s+/g, "");
}

function aliasGroup(name) {
  const key = normalize(name);
  return BRAND_ALIASES.find(group => group.some(alias => key === alias || key.startsWith(`${alias} `))) ?? [key];
}

function brandsMatch(observed, catalogMake, identity = {}) {
  const observedGroup = new Set(aliasGroup(observed).map(compact));
  const catalogNames = [catalogMake, identity.brand, identity.manufacturer].filter(Boolean);
  return catalogNames.some(name => {
    const group = aliasGroup(name).map(compact);
    return group.some(alias => observedGroup.has(alias) || compact(name) === compact(observed));
  });
}

export function stripLogicalSuffix(modelId) {
  let model = String(modelId ?? "").replace(/\0/g, "").trim();
  for (const suffix of LOGICAL_SUFFIXES) model = model.replace(suffix, "").trim();
  return model;
}

function pgnFromCanId(id) {
  const pf = (id >> 16) & 0xff;
  const ps = (id >> 8) & 0xff;
  const dp = (id >> 24) & 0x1;
  const src = id & 0xff;
  const pgn = pf < 240 ? ((dp << 16) | (pf << 8)) : ((dp << 16) | (pf << 8) | ps);
  return { src, pgn };
}

function asciiField(buffer, start, length) {
  return Buffer.from(buffer.subarray(start, start + length))
    .toString("latin1")
    .replace(/\0/g, "")
    .replace(/\xff+$/g, "")
    .trim();
}

export function decodeAddressClaim(payload) {
  if (payload.length < 8) return null;
  const value = payload.readBigUInt64LE(0);
  return {
    manufacturerCode: Number((value >> 21n) & 0x7ffn),
    deviceFunction: Number((value >> 40n) & 0xffn),
    deviceClass: Number((value >> 49n) & 0x7fn),
  };
}

export function decodeProductInfo(payload) {
  if (payload.length < 132) return null;
  return {
    nmeaVersion: payload.readUInt16LE(0),
    productCode: payload.readUInt16LE(2),
    modelId: asciiField(payload, 4, 32),
    firmware: asciiField(payload, 36, 32),
    modelVersion: asciiField(payload, 68, 32),
    certificationLevel: payload[132] ?? null,
    loadEquivalency: payload.length > 133 ? payload[133] : null,
  };
}

function parseConncap(buffer) {
  if (buffer.length < HEADER_SIZE) throw new Error("file is shorter than a CONNCAP1 header");
  const magic = buffer.subarray(0, 8).toString("ascii");
  const version = buffer.readUInt16LE(8);
  const recordSize = buffer.readUInt16LE(10);
  const count = buffer.readUInt32LE(12);
  if (magic !== "CONNCAP1" || version !== 1 || recordSize !== RECORD_SIZE) {
    throw new Error("not a conn-gateway CONNCAP1 capture");
  }
  if (buffer.length < HEADER_SIZE + count * RECORD_SIZE) {
    throw new Error("file is shorter than its header says");
  }
  const frames = [];
  for (let i = 0; i < count; i++) {
    const offset = HEADER_SIZE + i * RECORD_SIZE;
    const idFlags = buffer.readUInt32LE(offset + 4);
    if (idFlags === ID_DAMAGED) continue;
    const dlc = buffer[offset + 8];
    const data = buffer.subarray(offset + 12, offset + 12 + Math.min(dlc, 8));
    frames.push({ id: idFlags & 0x1fffffff, data: Buffer.from(data), time: buffer.readUInt32LE(offset) });
  }
  return frames;
}

function parseYdraw(text) {
  const frames = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /(?:^|\s)R\s+([0-9A-Fa-f]{8})\s+((?:[0-9A-Fa-f]{2}\s*)*)$/.exec(line)
      ?? /^([0-9A-Fa-f]{8})\s+((?:[0-9A-Fa-f]{2}\s*)*)$/.exec(line);
    if (!match) continue;
    const data = Buffer.from(match[2].trim() ? match[2].trim().split(/\s+/).map(byte => Number.parseInt(byte, 16)) : []);
    const clock = /^(\d+):(\d+):(\d+(?:\.\d+)?)\s/.exec(line);
    const time = clock ? Math.round((clock[1] * 3600 + clock[2] * 60 + Number(clock[3])) * 1000) : 0;
    frames.push({ id: Number.parseInt(match[1], 16), data, time });
  }
  return frames;
}

export function readFrames(path) {
  const buffer = readFileSync(path);
  if (buffer.subarray(0, 8).toString("ascii") === "CONNCAP1") return parseConncap(buffer);
  return parseYdraw(buffer.toString("utf8"));
}

function reassemble(frames) {
  const messages = [];
  const pending = new Map();
  for (const frame of frames) {
    const { src, pgn } = pgnFromCanId(frame.id);
    const fast = pgn === 126996 || pgn === 126998 || frame.data.length === 8 && (pgn >= 126208);
    // Reassemble known fast-packet identity messages; treat other frames as complete PGNs.
    if (pgn === 126996 || pgn === 126998) {
      const seq = frame.data[0] >> 5;
      const index = frame.data[0] & 0x1f;
      const key = `${src}:${pgn}:${seq}`;
      if (index === 0) {
        pending.set(key, { src, pgn, length: frame.data[1], bytes: [...frame.data.subarray(2)], next: 1 });
      } else {
        const state = pending.get(key);
        if (!state || state.next !== index) continue;
        state.bytes.push(...frame.data.subarray(1));
        state.next += 1;
      }
      const state = pending.get(key);
      if (state && state.bytes.length >= state.length) {
        messages.push({ src, pgn, payload: Buffer.from(state.bytes.slice(0, state.length)) });
        pending.delete(key);
      }
      continue;
    }
    messages.push({ src, pgn, payload: frame.data });
    void fast;
  }
  return messages;
}

function manufacturerName(code) {
  const names = {
    135: "Airmar",
    275: "Navico",
    295: "BEP Marine",
    419: "Fusion Electronics",
    717: "Yacht Devices",
    1857: "Simrad",
  };
  return names[code] ?? `manufacturerCode ${code}`;
}

function collectDevices(messages) {
  const nodes = new Map();
  function node(src) {
    if (!nodes.has(src)) {
      nodes.set(src, {
        src,
        manufacturerCode: null,
        deviceClass: null,
        deviceFunction: null,
        productCode: null,
        modelId: "",
        firmware: "",
        modelVersion: "",
        transmitPgns: new Set(),
      });
    }
    return nodes.get(src);
  }

  for (const message of messages) {
    const current = node(message.src);
    current.transmitPgns.add(message.pgn);
    // ISO transport announces the PGN it carries, for example 129540.
    if (message.pgn === 60416 && message.payload[0] === 32) {
      current.transmitPgns.add(message.payload.readUIntLE(5, 3));
    }
    if (message.pgn === 60928) {
      const claim = decodeAddressClaim(message.payload);
      if (claim) Object.assign(current, claim);
    }
    if (message.pgn === 126996) {
      const info = decodeProductInfo(message.payload);
      if (info) {
        current.productCode = info.productCode;
        current.modelId = info.modelId;
        current.firmware = info.firmware;
        current.modelVersion = info.modelVersion;
      }
    }
  }
  return [...nodes.values()].sort((a, b) => a.src - b.src);
}

function groupKey(device) {
  const model = stripLogicalSuffix(device.modelId) || `src-${device.src}-no-product-info`;
  return [
    device.manufacturerCode ?? "unknown",
    compact(model),
    device.productCode ?? "na",
  ].join("|");
}

export function groupDevices(devices) {
  const groups = new Map();
  for (const device of devices) {
    const key = groupKey(device);
    if (!groups.has(key)) {
      groups.set(key, {
        manufacturer: manufacturerName(device.manufacturerCode),
        manufacturerCode: device.manufacturerCode,
        modelId: stripLogicalSuffix(device.modelId) || "NA",
        productCode: device.productCode,
        firmware: device.firmware || "NA",
        modelVersion: device.modelVersion || "NA",
        sources: [],
        roles: [],
        transmitPgns: new Set(),
      });
    }
    const group = groups.get(key);
    group.sources.push(device.src);
    group.roles.push({
      src: device.src,
      modelId: device.modelId || "NA",
      firmware: device.firmware || "",
      modelVersion: device.modelVersion || "",
      deviceClass: device.deviceClass,
      deviceFunction: device.deviceFunction,
      transmitPgns: [...device.transmitPgns].sort((a, b) => a - b),
    });
    for (const pgn of device.transmitPgns) group.transmitPgns.add(pgn);
    if (device.firmware) group.firmware = device.firmware;
    if (device.modelVersion) group.modelVersion = device.modelVersion;
    if (device.productCode != null) group.productCode = device.productCode;
  }
  return [...groups.values()].map(group => ({
    ...group,
    sources: group.sources.sort((a, b) => a - b),
    transmitPgns: [...group.transmitPgns].sort((a, b) => a - b),
  }));
}

function catalogEntries() {
  return catalogIdentities(catalog).map(entry => {
    const device = catalog.manufacturers[entry.manufacturer][entry.model];
    return { ...entry, identity: device.identity ?? {}, profile: device.profile };
  });
}

function matchGroup(group, entries) {
  if (!group.modelId || group.modelId === "NA") return [];
  const known = OWNER_CONFIRMED.find(([brand, modelId]) =>
    brandsMatch(group.manufacturer, brand) && compact(modelId) === compact(group.modelId));
  if (known) return entries.filter(entry => entry.manufacturer === known[2] && entry.model === known[3]);
  const queries = [group.modelId];
  const part = group.modelId.match(/80-911-\d{4}-\d{2}/);
  if (part) queries.push(part[0]);
  const hits = [];
  for (const query of queries) {
    for (const entry of findEquipment(entries, query)) {
      if (brandsMatch(group.manufacturer, entry.manufacturer, entry.identity)) hits.push(entry);
    }
    for (const entry of entries) {
      if (!brandsMatch(group.manufacturer, entry.manufacturer, entry.identity)) continue;
      const names = [entry.model, ...(entry.identity.aliases ?? []), entry.identity.productName, entry.identity.partNumber]
        .filter(Boolean)
        .map(compact);
      if (names.includes(compact(query)) || names.includes(compact(group.modelId))) hits.push(entry);
    }
  }
  const unique = [];
  for (const hit of hits) {
    if (!unique.some(item => item.profile === hit.profile)) unique.push(hit);
  }
  return unique;
}

export function analyzeCapture(path) {
  const frames = readFrames(path);
  const devices = collectDevices(reassemble(frames));
  const groups = groupDevices(devices);
  const entries = catalogEntries();
  return {
    frameCount: frames.length,
    devices: groups.map(group => {
      const matches = matchGroup(group, entries);
      return {
        manufacturer: group.manufacturer,
        manufacturerCode: group.manufacturerCode,
        modelId: group.modelId,
        productCode: group.productCode,
        firmware: group.firmware,
        modelVersion: group.modelVersion,
        sources: group.sources,
        roles: group.roles,
        transmitPgns: group.transmitPgns,
        match: matches.length === 1
          ? { manufacturer: matches[0].manufacturer, model: matches[0].model, profile: matches[0].profile }
          : null,
        unmatchedReason: matches.length === 0
          ? "no catalog record for this manufacturer and model"
          : matches.length > 1
            ? "multiple catalog records matched"
            : undefined,
      };
    }),
  };
}

function printReport(report) {
  console.log(`frames: ${report.frameCount}`);
  for (const device of report.devices) {
    const match = device.match
      ? `${device.match.manufacturer} ${device.match.model}`
      : `UNMATCHED (${device.unmatchedReason})`;
    console.log(`\n${device.manufacturer} · ${device.modelId} · firmware ${device.firmware}`);
    console.log(`  productCode ${device.productCode ?? "NA"} manufacturerCode ${device.manufacturerCode ?? "NA"}`);
    console.log(`  sources ${device.sources.join(", ")}`);
    console.log(`  TX ${device.transmitPgns.join(", ")}`);
    console.log(`  match: ${match}`);
    for (const role of device.roles) {
      console.log(`  src ${role.src}: class ${role.deviceClass ?? "NA"} function ${role.deviceFunction ?? "NA"} modelId ${role.modelId}`);
    }
  }
}

const invoked = process.argv[1] && new URL(import.meta.url).pathname === process.argv[1];
if (invoked || process.argv[1]?.endsWith("analyze-capture.js")) {
  const path = process.argv[2];
  if (!path) {
    console.error("usage: node scripts/analyze-capture.js <capture.bin|capture.ydraw>");
    process.exit(1);
  }
  printReport(analyzeCapture(path));
}

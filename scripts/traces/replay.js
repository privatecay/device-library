// Run every decoder against a saved trace and keep what came out, with the decoder
// versions and commit that produced it. Per-device views are written only for the
// owner's own devices (owned-devices.json in the trace root) in traces that are
// evidence. The originals stay whole.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decoders } from "../../protocols/index.js";
import { bluetoothDevices } from "./connections.js";
import { detectSource } from "./sources/index.js";
import { loadTrace, repository, verifiedOriginal } from "./store.js";

export const OWNED_FILE = "owned-devices.json";
const ADDRESS = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/;

/** `{ "devices": [{ "id", "address", "profile" }] }`, kept with the traces. */
export function ownedDevices(root) {
  const file = join(root, OWNED_FILE);
  if (!existsSync(file)) return [];
  const { devices } = JSON.parse(readFileSync(file, "utf8"));
  return devices.map(({ id, address, profile }) => {
    const lower = String(address).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || !ADDRESS.test(lower)) throw new Error(`${OWNED_FILE}: bad id or address for ${id}`);
    return { id, address: lower, profile: profile ?? "NA" };
  });
}

export function softwareState(directory = repository) {
  const git = (...args) => execFileSync("git", args, { cwd: directory, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  try {
    return { commit: git("rev-parse", "HEAD"), dirty: git("status", "--porcelain") !== "" };
  } catch {
    return { commit: "NA", dirty: "NA" };
  }
}

/**
 * "match": a good check and plausible values. "implausible": a good check, but the values
 * cannot be readings. "identified": the protocol is recognized but nothing was read.
 * "bad-check": frames of the right shape that fail their check.
 */
export function verdict(frames) {
  if (frames.some(frame => frame.check === true && frame.plausible)) return "match";
  if (frames.some(frame => frame.check === true && !frame.identified)) return "implausible";
  if (frames.some(frame => frame.identified)) return "identified";
  return "bad-check";
}

export function decodeDevice(device, options) {
  const results = {};
  for (const decoder of decoders.filter(item => item.input === "bluetooth")) {
    const { frames, notes = [] } = decoder.decode(device, options);
    if (!frames.length) continue;
    results[decoder.id] = {
      version: decoder.version,
      verdict: verdict(frames),
      counts: {
        frames: frames.length,
        checkPassed: frames.filter(frame => frame.check === true).length,
        matched: frames.filter(frame => frame.check === true && frame.plausible).length,
      },
      notes,
      frames,
    };
  }
  return results;
}

// For raw captures, also say which characteristics a decoder matched on.
const summary = results => Object.fromEntries(Object.entries(results).map(([id, { frames, ...rest }]) => {
  const matchedOn = [...new Set(frames.filter(frame => frame.check === true && frame.plausible)
    .map(frame => frame.characteristic).filter(Boolean))];
  return [id, { ...rest, ...(matchedOn.length && { matchedOn }) }];
}));

const advertName = payload => {
  let name = "";
  for (let at = 0; at < payload.length;) {
    const size = payload[at];
    if (size === 0 || size > payload.length - at - 1) break;
    const type = payload[at + 1];
    if (type === 0x09 || (type === 0x08 && !name)) name = payload.toString("utf8", at + 2, at + size + 1);
    at += size + 1;
  }
  return name.replace(/\p{C}/gu, "?");
};

function deviceView(device) {
  const signal = device.adverts.map(advert => advert.rssi);
  return {
    names: [...new Set(device.adverts.map(advert => advertName(advert.data)).filter(Boolean))],
    ...(signal.length && { rssi: { min: Math.min(...signal), max: Math.max(...signal) } }),
    // Everything recorded about this device, so that later decoders have it all.
    adverts: device.adverts.map(({ address, data, ...advert }) => ({ ...advert, hex: data.toString("hex") })),
    connection: device.events.map(({ address, data, parsed, ...event }) => ({ ...event, hex: data.toString("hex") })),
    // Raw captures: what each characteristic sent, as the decoders were given it.
    ...(device.captures.length && {
      streams: device.streams.map(({ chunks, ...stream }) =>
        ({ ...stream, chunks: chunks.map(({ timeMs, data }) => ({ timeMs, hex: data.toString("hex") })) })),
    }),
  };
}

function replayBluetooth(source, buffer, owned, evidence, options) {
  const records = source.readBluetooth(buffer);
  const devices = bluetoothDevices(records);
  const results = new Map(devices.map(device => [device.address, decodeDevice(device, options)]));
  const views = [];
  const mine = owned.map(({ id, address, profile }) => {
    const device = devices.find(item => item.address === address);
    if (!device) return { id, profile, heard: false };
    const decoded = results.get(address);
    if (evidence) views.push({ name: id, body: { device: { id, address, profile }, ...deviceView(device), decoders: decoded } });
    return {
      id, profile, heard: true, adverts: device.adverts.length, connectionEvents: device.events.length,
      decoders: summary(decoded),
    };
  });
  // Neighbours' devices are only counted.
  const others = devices.filter(device => !owned.some(item => item.address === device.address));
  const verdicts = {};
  for (const device of others) {
    for (const [id, result] of Object.entries(results.get(device.address))) {
      verdicts[id] ??= {};
      verdicts[id][result.verdict] = (verdicts[id][result.verdict] ?? 0) + 1;
    }
  }
  // Every raw capture, listed or not, so that loss is always reported. No address or value.
  const rawCaptures = devices.flatMap(device => device.captures.map(capture => ({
    device: owned.find(item => item.address === device.address)?.id ?? "not in owned-devices.json",
    ...capture,
    decoders: summary(results.get(device.address)),
  })));
  const problems = [...records.problems,
    ...rawCaptures.filter(capture => capture.format !== "NA" && capture.format !== 1)
      .map(capture => `raw capture format ${capture.format} is newer than this reader`)];
  return {
    views,
    result: {
      counts: { adverts: records.adverts.length, connectionEvents: records.events.length, addresses: devices.length },
      unknownRecords: records.unknown,
      problems,
      ...(rawCaptures.length && { rawCaptures }),
      devices: mine,
      others: { addresses: others.length, decoders: verdicts },
    },
  };
}

function replayCan(path, evidence) {
  const decoder = decoders.find(item => item.input === "can");
  const report = decoder.decodeCapture(path);
  const named = new Set();
  const views = !evidence ? [] : report.devices.map(device => {
    let name = device.match?.profile ?? `nmea2000-address-${device.sources[0]}`;
    if (named.has(name)) name += `-${device.sources[0]}`;
    named.add(name);
    return { name, body: { device, decoder: decoder.id, version: decoder.version } };
  });
  return {
    views,
    result: {
      counts: { frames: report.frameCount, devices: report.devices.length },
      unknownRecords: [],
      problems: [],
      verdict: report.devices.some(device => device.productCode != null) ? "match" : "implausible",
      devices: report.devices.map(({ roles, ...device }) => device),
    },
  };
}

const write = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { flag: "wx" });

export function replayTrace(root, query, { keys, now = new Date(), software = softwareState() } = {}) {
  const trace = loadTrace(root, query);
  const original = verifiedOriginal(trace);
  const { id, environment, deviceEvidence, input, captured } = trace.manifest;
  const buffer = readFileSync(original);
  const detected = detectSource(buffer);
  if (!detected) throw new Error(`${id}: no source reads this trace`);
  const { views, result } = detected.input === "can"
    ? replayCan(original, deviceEvidence)
    : replayBluetooth(detected.source, buffer, ownedDevices(root), deviceEvidence, { keys });

  const stamp = now.toISOString().replace(/[-:.]/g, "");
  const label = `${stamp}-${software.commit.slice(0, 7)}${software.dirty === true ? "-dirty" : ""}`;
  const results = join(trace.directory, "results");
  let run = label;
  for (let n = 2; existsSync(join(results, run)); n++) run = `${label}-${n}`;

  const header = {
    schema: 1, run, trace: id, replayed: now.toISOString(), captured, environment, deviceEvidence, software,
    decoders: decoders.filter(decoder => decoder.input === input)
      .map(({ id, version, sourceSha256 }) => ({ id, version, sourceSha256 })),
  };
  const full = { ...header, input, ...result, views: views.map(view => `devices/${view.name}.json`) };
  const incoming = join(results, `.incoming-${run}-${process.pid}`);
  mkdirSync(join(incoming, "devices"), { recursive: true });
  write(join(incoming, "result.json"), full);
  for (const { name, body } of views) write(join(incoming, "devices", `${name}.json`), { ...header, ...body });
  renameSync(incoming, join(results, run));
  return { result: full, directory: join(results, run) };
}

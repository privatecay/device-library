// Victron Instant Readout advertisements. Record layouts follow Victron's "Extra
// manufacturer data" document and the public-domain victron-ble project (Unlicense),
// which is also the only source for the Orion XS record (0x0F).
//
// The model id and record type are readable by anyone. Readings need the device's own
// key, which comes from a local, gitignored file and is never written to a result.

import { createCipheriv } from "node:crypto";
import { failed, within } from "../frames.js";

const COMPANY = 0x02e1;
const PRODUCT_ADVERTISEMENT = 0x10;
// Only ids that are needed and confirmed against victron-ble's table.
export const MODELS = {
  0xa056: "SmartSolar Charger MPPT 100/30",
  0xa3f0: "Orion XS 12/12-50A DC-DC charger",
};
export const RECORD_TYPES = {
  0x00: "Test record", 0x01: "Solar charger", 0x02: "Battery monitor", 0x03: "Inverter", 0x04: "DC/DC converter",
  0x05: "SmartLithium", 0x06: "Inverter RS", 0x07: "GX device", 0x08: "AC charger", 0x09: "Smart BatteryProtect",
  0x0a: "Lynx Smart BMS", 0x0b: "Multi RS", 0x0c: "VE.Bus", 0x0d: "DC energy meter", 0x0f: "Orion XS",
};

// Fields in order from the lowest bit: [name, bits, signed, scale, "not available" raw value].
const u = (name, bits, scale = 1, na = 2 ** bits - 1) => ({ name, bits, scale, na });
const s = (name, bits, scale = 1) => ({ name, bits, scale, signed: true, na: 2 ** (bits - 1) - 1 });
const LAYOUTS = {
  0x01: [u("deviceState", 8), u("chargerError", 8), s("batteryVoltage", 16, 0.01), s("batteryCurrent", 16, 0.1),
    u("yieldTodayWh", 16, 10), u("solarPowerW", 16), u("loadCurrent", 9, 0.1)],
  0x04: [u("deviceState", 8), u("chargerError", 8), u("inputVoltage", 16, 0.01), s("outputVoltage", 16, 0.01),
    u("offReason", 32, 1, null)],
  0x08: [u("deviceState", 8), u("chargerError", 8), u("outputVoltage1", 13, 0.01), u("outputCurrent1", 11, 0.1),
    u("outputVoltage2", 13, 0.01), u("outputCurrent2", 11, 0.1), u("outputVoltage3", 13, 0.01),
    u("outputCurrent3", 11, 0.1), u("temperatureRaw", 7), u("acCurrent", 9, 0.1)],
  0x0f: [u("deviceState", 8), u("chargerError", 8), u("outputVoltage", 16, 0.01), u("outputCurrent", 16, 0.1),
    u("inputVoltage", 16, 0.01), u("inputCurrent", 16, 0.1), u("offReason", 32, 1, null)],
};

function readRecord(data, layout) {
  const values = {};
  let bit = 0;
  for (const { name, bits, scale, signed, na } of layout) {
    let raw = 0;
    for (let i = 0; i < bits; i++, bit++) raw += ((data[bit >> 3] >> (bit & 7)) & 1) * 2 ** i;
    if (signed && raw >= 2 ** (bits - 1)) raw -= 2 ** bits;
    values[name] = raw === na ? null : Math.round(raw * scale * 100) / 100;
  }
  return values;
}

/** AES-128-CTR with a little-endian counter that starts at the nonce. */
export function crypt(key, nonce, data) {
  const cipher = createCipheriv("aes-128-ecb", key, null).setAutoPadding(false);
  const out = Buffer.from(data);
  for (let at = 0; at < out.length; at += 16) {
    const counter = Buffer.alloc(16);
    counter.writeUInt32LE(nonce + at / 16);
    const stream = cipher.update(counter);
    for (let i = at; i < Math.min(at + 16, out.length); i++) out[i] ^= stream[i - at];
  }
  return out;
}

/** Victron manufacturer data (after the company id) in an advertising payload. */
export function manufacturerData(payload) {
  for (let at = 0; at < payload.length;) {
    const size = payload[at];
    if (size === 0 || size > payload.length - at - 1) break;
    const value = payload.subarray(at + 2, at + size + 1);
    if (payload[at + 1] === 0xff && value.length >= 2 && value.readUInt16LE(0) === COMPANY) return value.subarray(2);
    at += size + 1;
  }
}

const RANGES = [[/voltage/i, 0, 70], [/current/i, -200, 200], [/powerW$/, 0, 10000]];

/**
 * Read one product advertisement. `check` is the key check byte: null without a key,
 * false when the key is for another device or has been changed.
 */
export function parseFrame(data, key) {
  const modelId = data.readUInt16LE(2);
  const recordType = data[4];
  const header = {
    modelId: `0x${modelId.toString(16).toUpperCase().padStart(4, "0")}`,
    model: MODELS[modelId] ?? null,
    recordType: `0x${recordType.toString(16).toUpperCase().padStart(2, "0")}`,
    record: RECORD_TYPES[recordType] ?? null,
  };
  const unread = (check, reason) => ({ check, plausible: false, identified: true, values: header, reasons: [reason] });
  if (!key) return unread(null, "encrypted; no key supplied");
  if (data[7] !== key[0]) return unread(false, "the key does not match this device");
  const plain = crypt(key, data.readUInt16LE(5), data.subarray(8));
  const layout = LAYOUTS[recordType];
  if (!layout) return { ...unread(true, "no reader for this record type"), values: { ...header, decrypted: plain.toString("hex") } };
  const readings = readRecord(plain, layout);
  const checked = Object.entries(readings).flatMap(([name, value]) => {
    const range = RANGES.find(([pattern]) => pattern.test(name));
    return range && value !== null ? [[name, within(value, range[1], range[2])]] : [];
  });
  const reasons = failed(checked.length ? checked : [["at least one reading", false]]);
  return { check: true, plausible: reasons.length === 0, values: { ...header, ...readings }, ...(reasons.length && { reasons }) };
}

/** Keys by lower-case address, from `{ "aa:bb:cc:dd:ee:ff": "32 hex digits" }`. */
export function parseKeys(text) {
  return new Map(Object.entries(JSON.parse(text)).map(([address, key]) => {
    if (!/^[0-9a-f]{32}$/i.test(key)) throw new Error(`The key for ${address} must be 32 hex digits`);
    return [address.toLowerCase(), Buffer.from(key, "hex")];
  }));
}

export function decode(device, { keys } = {}) {
  const key = keys?.get(device.address);
  const frames = new Map();
  const otherTypes = new Set();
  for (const { boot, timeMs, data: payload } of device.adverts) {
    const data = manufacturerData(payload);
    if (!data) continue;
    if (data[0] !== PRODUCT_ADVERTISEMENT || data.length < 9) {
      otherTypes.add(`0x${data[0]?.toString(16).padStart(2, "0")}`);
      continue;
    }
    // Devices repeat an advertisement many times; keep each one once.
    const hex = data.toString("hex");
    const seen = frames.get(hex);
    if (seen) seen.repeats++;
    else frames.set(hex, { boot, timeMs, hex, repeats: 1, ...parseFrame(data, key) });
  }
  const notes = [...new Set([...frames.values()].map(({ values, reasons }) =>
    `Model id ${values.modelId} (${values.model ?? "not in this decoder's table"}), record type ${values.recordType} ` +
    `(${values.record ?? "unknown"})${reasons ? `: ${reasons.join(", ")}` : ""}`))];
  if (otherTypes.size && frames.size) {
    notes.push(`Other Victron advertisement types seen and not decoded: ${[...otherTypes].sort().join(", ")}`);
  }
  return { frames: [...frames.values()], notes };
}

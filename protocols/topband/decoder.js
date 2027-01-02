// Topband BMS status frames over Bluetooth.
//
// Ported from aiobmsble, aiobmsble/bms/topband_bms.py at commit 8508258.
// Copyright (c) 2024-present Patrick Loschmidt. Apache License 2.0, see ../LICENSE-aiobmsble.
// Changes: rewritten in JavaScript; reads saved notification bytes instead of a live
// connection; checks that values are plausible; keeps the fields the plugin skips.

import { failed, joinChunks, within } from "../frames.js";

// A head byte that is not an upper-case hex digit, then 112 hex digits.
const FRAME = /(?<=[^0-9A-F])[0-9A-F]{112}/g;
const MAX_CELLS = 16;
const PROBLEMS = [
  "charge over-temperature", "discharge over-temperature", "charge under-temperature", "discharge under-temperature",
  "discharge over-current", "charge over-current", "pack under-voltage", "pack over-voltage",
];

/** Check and read the 56 bytes of one frame. */
export function parseFrame(data) {
  const sum = data.subarray(0, -2).reduce((total, byte) => total + byte, 0) & 0xffff;
  const check = sum === data.readUInt16BE(data.length - 2);
  const cells = Array.from({ length: MAX_CELLS }, (_, i) => data.readUInt16LE(22 + i * 2))
    .filter(Boolean).map(millivolts => millivolts / 1000);
  const problemCode = data[18];
  const values = {
    voltage: data.readUInt32LE(0) / 1000,
    current: data.readInt32LE(4) / 1000,
    cycles: data.readUInt16LE(12),
    stateOfCharge: data.readUInt16LE(14),
    temperatureC: Math.round((data.readUInt16LE(16) / 10 - 273.15) * 100) / 100,
    problemCode,
    problems: PROBLEMS.filter((_, bit) => problemCode & 1 << bit),
    cells,
    // The plugin skips these bytes. Nothing is known about them for certain.
    unlabelled: {
      field8: { raw: data.readUInt32LE(8), inferred: "possibly full capacity in thousandths of an Ah", proven: false },
      bytes19to21: data.subarray(19, 22).toString("hex"),
    },
  };
  const cellSum = cells.reduce((total, volts) => total + volts, 0);
  const reasons = failed([
    ["voltage", within(values.voltage, 8, 65)],
    ["current", within(values.current, -1000, 1000)],
    ["state of charge", within(values.stateOfCharge, 0, 100)],
    ["temperature", within(values.temperatureC, -40, 90)],
    ["cell voltages", cells.length > 0 && cells.every(volts => within(volts, 1.5, 4.5))],
    ["cell sum matches pack voltage", Math.abs(cellSum - values.voltage) <= Math.max(0.1, values.voltage / 100)],
  ]);
  return { check, plausible: reasons.length === 0, values, ...(reasons.length && { reasons }) };
}

export function decode(device) {
  const frames = [];
  // `from` says where the stream came from: the boot and, for raw captures, the characteristic.
  for (const { chunks, ...from } of device.streams) {
    const { bytes, timeAt } = joinChunks(chunks);
    for (const match of bytes.toString("latin1").matchAll(FRAME)) {
      frames.push({ ...from, timeMs: timeAt(match.index), hex: match[0], ...parseFrame(Buffer.from(match[0], "hex")) });
    }
  }
  return { frames };
}

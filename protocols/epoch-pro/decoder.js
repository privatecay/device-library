// Epoch Pro battery replies over Bluetooth.
//
// Ported from conn-gateway src/battery_protocol.cpp, itself ported from aiobmsble,
// epoch_pro_bms.py at commit 8508258.
// Copyright (c) 2024-present Patrick Loschmidt. Apache License 2.0, see ../LICENSE-aiobmsble.
// Changes: rewritten in JavaScript; reads saved notification bytes; finds a reply that
// starts inside a notification; reads every pack, not only the first. No requests are sent.

import { failed, joinChunks, within } from "../frames.js";

const HEAD = Buffer.from([0xfa, 0xf3, 0x16]);
const SYSTEM_BYTES = 7 + 0x6e;
const PACK_BYTES = 7 + 0xa4;

export function crcModbus(data) {
  let crc = 0xffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
  }
  return crc;
}

function read(frame) {
  const u16 = at => frame.readUInt16BE(at);
  if (frame.length >= SYSTEM_BYTES && frame[3] === 1 && frame[4] === 0x6e) {
    return {
      reply: "system", voltage: u16(19) / 100, stateOfCharge: u16(13), health: u16(15),
      temperatureC: frame.readInt16BE(23) / 10, packs: u16(47), capacityAh: u16(113),
    };
  }
  if (frame.length >= PACK_BYTES && frame[4] === 0xa4) {
    const cells = [];
    for (let i = 0; i < frame[55] && 77 + i * 2 + 2 <= frame.length - 2; i++) {
      const volts = u16(77 + i * 2) / 1000;
      if (volts > 0 && volts <= 5.906) cells.push(volts);
    }
    return {
      reply: "pack", pack: frame[3], voltage: u16(51) / 100, current: frame.readInt16BE(53) / 100,
      stateOfCharge: u16(71) / 10, health: u16(73), cycles: u16(21), cells,
      temperaturesC: Array.from({ length: Math.min(frame[56], 8) }, (_, i) => frame.readInt16BE(109 + i * 2) / 10),
    };
  }
}

/** Check and read one reply. A good checksum on an all-zero reply is not a reading. */
export function parseFrame(frame) {
  const check = frame.length >= 7 && crcModbus(frame.subarray(0, -2)) === frame.readUInt16LE(frame.length - 2);
  const values = read(frame);
  if (!values) return { check, plausible: false, values: {}, reasons: ["unknown reply layout"] };
  const reasons = failed([
    ["voltage", values.voltage > 1 && values.voltage < 100],
    ["state of charge", within(values.stateOfCharge, 0, 100)],
  ]);
  return { check, plausible: reasons.length === 0, values, ...(reasons.length && { reasons }) };
}

export function decode(device) {
  const frames = [];
  // `from` says where the stream came from: the boot and, for raw captures, the characteristic.
  for (const { chunks, ...from } of device.streams) {
    const { bytes, timeAt } = joinChunks(chunks);
    for (let at = bytes.indexOf(HEAD); at >= 0;) {
      const length = bytes.length > at + 4 ? bytes[at + 4] + 7 : Infinity;
      let next = at + 1;
      if (at + length <= bytes.length) {
        const frame = bytes.subarray(at, at + length);
        const parsed = parseFrame(frame);
        frames.push({ ...from, timeMs: timeAt(at), hex: frame.toString("hex"), ...parsed });
        if (parsed.check) next = at + length;
      }
      at = bytes.indexOf(HEAD, next);
    }
  }
  return { frames };
}

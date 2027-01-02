// RoyPow battery replies over Bluetooth.
//
// Ported from conn-gateway src/battery_protocol.cpp, itself ported from aiobmsble,
// roypow_bms.py at commit 8508258.
// Copyright (c) 2024-present Patrick Loschmidt. Apache License 2.0, see ../LICENSE-aiobmsble.
// Changes: rewritten in JavaScript; reads saved notification bytes; refuses a reply
// whose values are all zero or out of range. No requests are sent.

import { failed, joinChunks, within } from "../frames.js";

const HEAD = Buffer.from([0xea, 0xd1, 0x01]);
// The radio module's own chatter, which can be mixed into replies.
const CHATTER = Buffer.from("AT+STAT\r\n");

const clean = data => data.subarray(0, CHATTER.length).equals(CHATTER) ? data.subarray(CHATTER.length) : data;

function cellsAt(frame, start, count) {
  const cells = [];
  for (let i = 0; i < count && start + i * 2 + 2 <= frame.length - 2; i++) {
    const volts = frame.readUInt16BE(start + i * 2) / 1000;
    if (volts > 0 && volts <= 5.906) cells.push(volts);
  }
  return cells;
}

function read(frame) {
  if (frame.length < 14) return;
  if (frame[5] === 0x02) {
    return { reply: "cells", cells: cellsAt(frame, 9, Math.max(0, Math.floor((frame.length - 11) / 2))) };
  }
  if (frame[5] === 0x03) {
    const raw = frame.readUIntBE(6, 3);
    return {
      reply: "current", current: ((raw & 0xffff) / 100) * (raw & 0x10000 ? -1 : 1),
      temperaturesC: [...frame.subarray(14, 14 + frame[13])].filter(Boolean).map(value => value - 40),
    };
  }
  if (frame[5] === 0x04 && frame.length >= 51) {
    return { reply: "status", voltage: frame.readUInt16BE(47) / 100, stateOfCharge: frame[7], cycles: frame.readUInt16BE(9) };
  }
}

const CHECKS = {
  cells: ({ cells }) => [["cell voltages", cells.length > 0 && cells.every(volts => within(volts, 1.5, 4.5))]],
  current: ({ current, temperaturesC }) => [
    ["current", within(current, -600, 600)],
    ["temperature", temperaturesC.length > 0 && temperaturesC.every(value => within(value, -40, 90))],
  ],
  status: ({ voltage, stateOfCharge }) => [
    ["voltage", voltage > 1 && voltage < 100],
    ["state of charge", within(stateOfCharge, 0, 100)],
  ],
};

export function parseFrame(frame) {
  let xor = 0;
  for (const byte of frame.subarray(3, -2)) xor ^= byte;
  const check = frame.length >= 8 && frame.at(-1) === 0xf5 && xor === frame.at(-2);
  const values = read(frame);
  if (!values) return { check, plausible: false, values: {}, reasons: ["unknown reply layout"] };
  const reasons = failed(CHECKS[values.reply](values));
  return { check, plausible: reasons.length === 0, values, ...(reasons.length && { reasons }) };
}

export function decode(device) {
  const frames = [];
  // `from` says where the stream came from: the boot and, for raw captures, the characteristic.
  for (const { chunks, ...from } of device.streams) {
    const { bytes, timeAt } = joinChunks(chunks, clean);
    for (let at = bytes.indexOf(HEAD); at >= 0;) {
      const length = bytes.length > at + 3 ? bytes[at + 3] + 4 : Infinity;
      let next = at + 1;
      if (length >= 8 && at + length <= bytes.length) {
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

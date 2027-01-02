// Synthetic readings in the real frame layout.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decode, parseFrame } from "./decoder.js";

function frame({ voltage = 13.21, cells = [3.301, 3.302, 3.303, 3.304] } = {}) {
  const data = Buffer.alloc(56);
  data.writeUInt32LE(Math.round(voltage * 1000), 0);
  data.writeInt32LE(-1500, 4);
  data.writeUInt32LE(100000, 8);
  data.writeUInt16LE(7, 12);
  data.writeUInt16LE(80, 14);
  data.writeUInt16LE(2981, 16);
  data[18] = 0b100;
  cells.forEach((volts, i) => data.writeUInt16LE(Math.round(volts * 1000), 22 + i * 2));
  data.writeUInt16BE(data.subarray(0, 54).reduce((sum, byte) => sum + byte, 0), 54);
  return data;
}

// As sent: a head byte, the hex text, padding, in notifications of any size.
const text = data => Buffer.concat([Buffer.from([0x7e]), Buffer.from(data.toString("hex").toUpperCase()), Buffer.from("xxxxxxxx")]);
const device = bytes => ({
  streams: [{ boot: 1, chunks: Array.from({ length: Math.ceil(bytes.length / 16) },
    (_, i) => ({ timeMs: 100 + i, data: bytes.subarray(i * 16, i * 16 + 16) })) }],
});

test("reads a frame split over notifications, starting mid-stream", () => {
  const stream = Buffer.concat([Buffer.from("01AFxxxxxxxx"), text(frame()), Buffer.from([0xfa, 0xf3, 0x16, 1, 2])]);
  const { frames } = decode(device(stream));
  assert.equal(frames.length, 1);
  const [{ check, plausible, values, timeMs, boot }] = frames;
  assert.deepEqual([check, plausible, boot, timeMs], [true, true, 1, 100]);
  assert.equal(values.voltage, 13.21);
  assert.equal(values.current, -1.5);
  assert.equal(values.cycles, 7);
  assert.equal(values.stateOfCharge, 80);
  assert.equal(values.temperatureC, 24.95);
  assert.deepEqual(values.problems, ["charge under-temperature"]);
  assert.deepEqual(values.cells, [3.301, 3.302, 3.303, 3.304]);
  assert.equal(values.unlabelled.field8.raw, 100000);
  assert.equal(values.unlabelled.field8.proven, false);
});

test("refuses a wrong checksum, impossible values and short frames", () => {
  const damaged = frame();
  damaged[0] ^= 1;
  assert.equal(parseFrame(damaged).check, false);
  const empty = parseFrame(Buffer.alloc(56));
  assert.deepEqual([empty.check, empty.plausible], [true, false]);
  assert.ok(parseFrame(frame({ voltage: 26.4 })).reasons.includes("cell sum matches pack voltage"));
  assert.deepEqual(decode(device(text(frame()).subarray(0, 100))).frames, []);
});

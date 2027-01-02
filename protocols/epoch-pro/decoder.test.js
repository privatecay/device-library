// Synthetic readings in the real reply layout.
import assert from "node:assert/strict";
import { test } from "node:test";
import { crcModbus, decode, parseFrame } from "./decoder.js";

function reply(pack, bytes, fill = () => {}) {
  const frame = Buffer.alloc(7 + bytes);
  frame.set([0xfa, 0xf3, 0x16, pack, bytes]);
  fill(frame);
  frame.writeUInt16LE(crcModbus(frame.subarray(0, -2)), frame.length - 2);
  return frame;
}
const system = reply(1, 0x6e, frame => {
  for (const [at, value] of [[13, 80], [15, 99], [19, 1321], [23, 250], [47, 1], [113, 100]]) frame.writeUInt16BE(value, at);
});
const pack = reply(1, 0xa4, frame => {
  for (const [at, value] of [[21, 7], [51, 1321], [53, 150], [71, 800], [73, 99], [109, 250]]) frame.writeUInt16BE(value, at);
  frame[55] = 4;
  frame[56] = 1;
  [3301, 3302, 3303, 3304].forEach((value, i) => frame.writeUInt16BE(value, 77 + i * 2));
});
const device = (...parts) => ({ streams: [{ boot: 1, chunks: parts.map((data, timeMs) => ({ timeMs, data })) }] });

test("reads system and pack replies, even one that starts inside a notification", () => {
  const { frames } = decode(device(Buffer.concat([Buffer.from("tail"), system.subarray(0, 30)]), system.subarray(30), pack));
  assert.deepEqual(frames.map(frame => [frame.check, frame.plausible]), [[true, true], [true, true]]);
  assert.deepEqual(frames[0].values, {
    reply: "system", voltage: 13.21, stateOfCharge: 80, health: 99, temperatureC: 25, packs: 1, capacityAh: 100,
  });
  assert.equal(frames[1].values.current, 1.5);
  assert.deepEqual(frames[1].values.cells, [3.301, 3.302, 3.303, 3.304]);
});

test("an all-zero reply with a good checksum is not a reading", () => {
  const parsed = parseFrame(reply(1, 0x6e));
  assert.equal(parsed.check, true);
  assert.equal(parsed.plausible, false);
  const damaged = Buffer.from(system);
  damaged[20] ^= 1;
  assert.equal(parseFrame(damaged).check, false);
});

// Synthetic readings in the real reply layout.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decode, parseFrame } from "./decoder.js";

function reply(command, total, fill = () => {}) {
  const frame = Buffer.alloc(total);
  frame.set([0xea, 0xd1, 0x01, total - 4, 0xff, command]);
  fill(frame);
  frame[total - 2] = frame.subarray(3, total - 2).reduce((xor, byte) => xor ^ byte, 0);
  frame[total - 1] = 0xf5;
  return frame;
}
const status = reply(4, 51, frame => {
  frame[7] = 80;
  frame.writeUInt16BE(7, 9);
  frame.writeUInt16BE(1321, 47);
});
const cells = reply(2, 19, frame => [3301, 3302, 3303, 3304].forEach((value, i) => frame.writeUInt16BE(value, 9 + i * 2)));

test("reads replies and drops the radio module's chatter", () => {
  const device = { streams: [{ boot: 1, chunks: [
    { timeMs: 1, data: Buffer.concat([Buffer.from("AT+STAT\r\n"), status.subarray(0, 20)]) },
    { timeMs: 2, data: status.subarray(20) },
    { timeMs: 3, data: cells },
  ] }] };
  const { frames } = decode(device);
  assert.deepEqual(frames.map(frame => [frame.check, frame.plausible]), [[true, true], [true, true]]);
  assert.deepEqual(frames[0].values, { reply: "status", voltage: 13.21, stateOfCharge: 80, cycles: 7 });
  assert.deepEqual(frames[1].values.cells, [3.301, 3.302, 3.303, 3.304]);
});

test("refuses a bad check and all-zero values", () => {
  assert.equal(parseFrame(reply(4, 51)).plausible, false);
  const damaged = Buffer.from(status);
  damaged[7]++;
  assert.equal(parseFrame(damaged).check, false);
});

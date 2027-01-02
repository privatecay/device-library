// A published vector from victron-ble (Unlicense, tests/test_solar_charger.py at
// f7be68b) and synthetic records. The key below is that project's test key.
import assert from "node:assert/strict";
import { test } from "node:test";
import { crypt, decode, manufacturerData, parseFrame, parseKeys } from "./decoder.js";

const published = Buffer.from("100242a0016207adceb37b605d7e0ee21b24df5c", "hex");
const publishedKey = Buffer.from("adeccb947395801a4dd45a2eaa44bf17", "hex");
const syntheticKey = Buffer.from("00112233445566778899aabbccddeeff", "hex");

// Pack [value, bits] pairs from the lowest bit, then encrypt as a device would.
function advertisement(modelId, recordType, fields, key = syntheticKey, nonce = 7) {
  const plain = Buffer.alloc(16, 0xff);
  let bit = 0;
  for (const [value, bits] of fields) {
    for (let i = 0; i < bits; i++, bit++) {
      const mask = 1 << (bit & 7);
      plain[bit >> 3] = Math.floor(value / 2 ** i) % 2 ? plain[bit >> 3] | mask : plain[bit >> 3] & ~mask;
    }
  }
  const header = Buffer.from([0x10, 0x02, 0, 0, recordType, nonce & 0xff, nonce >> 8, key[0]]);
  header.writeUInt16LE(modelId, 2);
  return Buffer.concat([header, crypt(key, nonce, plain)]);
}
const payload = data => Buffer.concat([Buffer.from([2, 1, 6, data.length + 3, 0xff, 0xe1, 0x02]), data]);

test("decrypts the published solar charger vector", () => {
  const { check, plausible, values } = parseFrame(published, publishedKey);
  assert.deepEqual([check, plausible], [true, true]);
  assert.equal(values.recordType, "0x01");
  assert.equal(values.deviceState, 4);
  assert.equal(values.batteryVoltage, 13.88);
  assert.equal(values.batteryCurrent, 1.4);
  assert.equal(values.yieldTodayWh, 30);
  assert.equal(values.solarPowerW, 19);
  assert.equal(values.loadCurrent, 0);
});

test("reads synthetic Orion XS and AC charger records", () => {
  const orion = parseFrame(advertisement(0xa3f0, 0x0f,
    [[3, 8], [0, 8], [1410, 16], [123, 16], [1280, 16], [140, 16], [0, 32]]), syntheticKey);
  assert.equal(orion.plausible, true);
  assert.deepEqual([orion.values.outputVoltage, orion.values.outputCurrent, orion.values.inputVoltage, orion.values.inputCurrent],
    [14.1, 12.3, 12.8, 14]);
  const charger = parseFrame(advertisement(0xa355, 0x08,
    [[3, 8], [0, 8], [1420, 13], [50, 11], [0x1fff, 13], [0x7ff, 11]]), syntheticKey);
  assert.deepEqual([charger.values.outputVoltage1, charger.values.outputCurrent1, charger.values.outputVoltage2], [14.2, 5, null]);
});

test("without the right key only the header is read", () => {
  const without = parseFrame(published);
  assert.deepEqual([without.check, without.identified, without.values.modelId], [null, true, "0xA042"]);
  const wrong = parseFrame(published, syntheticKey);
  assert.deepEqual([wrong.check, wrong.plausible], [false, false]);
  assert.equal(wrong.values.batteryVoltage, undefined);
});

test("reads adverts for one address, once each, and notes other types", () => {
  const advert = data => ({ boot: 1, timeMs: 5, data: payload(data) });
  assert.deepEqual(manufacturerData(payload(published)), published);
  const device = { address: "02:00:00:00:00:01", adverts: [advert(published), advert(published), advert(Buffer.from([2, 0]))] };
  const keys = parseKeys(JSON.stringify({ "02:00:00:00:00:01": publishedKey.toString("hex") }));
  const { frames, notes } = decode(device, { keys });
  assert.equal(frames.length, 1);
  assert.equal(frames[0].repeats, 2);
  assert.match(notes.join(" "), /0x02/);
  assert.ok(!JSON.stringify({ frames, notes }).includes(publishedKey.toString("hex")));
  assert.throws(() => parseKeys('{"02:00:00:00:00:01":"short"}'));
});

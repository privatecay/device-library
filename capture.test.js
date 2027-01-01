import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { analyzeCapture, decodeAddressClaim, decodeProductInfo, stripLogicalSuffix } from "./scripts/analyze-capture.js";

function conncap(frames) {
  const header = Buffer.alloc(16);
  header.write("CONNCAP1");
  header.writeUInt16LE(1, 8);
  header.writeUInt16LE(20, 10);
  header.writeUInt32LE(frames.length, 12);
  const records = frames.map(({ id, data }, index) => {
    const record = Buffer.alloc(20);
    record.writeUInt32LE(index * 10, 0);
    record.writeUInt32LE(id, 4);
    record[8] = data.length;
    record.writeUInt16LE(1, 10);
    Buffer.from(data).copy(record, 12);
    return record;
  });
  return Buffer.concat([header, ...records]);
}

function claimFrame(src, manufacturerCode, deviceClass, deviceFunction) {
  let value = 0n;
  value |= BigInt(manufacturerCode) << 21n;
  value |= BigInt(deviceFunction) << 40n;
  value |= BigInt(deviceClass) << 49n;
  value |= 1n << 63n;
  const data = Buffer.alloc(8);
  data.writeBigUInt64LE(value);
  const id = (6 << 26) | (238 << 16) | (255 << 8) | src; // PGN 60928
  return { id, data: [...data] };
}

function productFrames(src, { productCode, modelId, firmware, modelVersion }) {
  const payload = Buffer.alloc(134, 0);
  payload.writeUInt16LE(2100, 0);
  payload.writeUInt16LE(productCode, 2);
  payload.write(modelId.padEnd(32, "\0"), 4, 32, "latin1");
  payload.write(firmware.padEnd(32, "\0"), 36, 32, "latin1");
  payload.write(modelVersion.padEnd(32, "\0"), 68, 32, "latin1");
  payload.write("SERIAL-SHOULD-NOT-APPEAR".padEnd(32, "\0"), 100, 32, "latin1");
  const frames = [];
  const first = Buffer.alloc(8);
  first[0] = 0;
  first[1] = payload.length;
  payload.copy(first, 2, 0, 6);
  frames.push({ id: (6 << 26) | (0x1f014 << 8) | src, data: [...first] });
  let offset = 6;
  let index = 1;
  while (offset < payload.length) {
    const next = Buffer.alloc(8, 0xff);
    next[0] = index;
    payload.copy(next, 1, offset, Math.min(offset + 7, payload.length));
    frames.push({ id: (6 << 26) | (0x1f014 << 8) | src, data: [...next] });
    offset += 7;
    index += 1;
  }
  return frames;
}

test("logical NAC-2 and NSX suffixes are stripped before matching", () => {
  assert.equal(stripLogicalSuffix("NAC-2_Autopilot"), "NAC-2");
  assert.equal(stripLogicalSuffix("NAC-2_Rudder feedback"), "NAC-2");
  assert.equal(stripLogicalSuffix("NAC-2_Virtual rudder feedbac"), "NAC-2");
  assert.equal(stripLogicalSuffix("NSX-12UW Echo CH1"), "NSX-12UW");
  assert.equal(stripLogicalSuffix("NSX-12UW iGPS"), "NSX-12UW");
});

test("address claim and product info omit unique identity and serial fields", () => {
  const claim = Buffer.alloc(8);
  claim.writeBigUInt64LE((1n << 63n) | (50n << 49n) | (160n << 40n) | (717n << 21n) | 12345n);
  assert.deepEqual(decodeAddressClaim(claim), {
    manufacturerCode: 717, deviceFunction: 160, deviceClass: 50,
  });
  const payload = Buffer.alloc(134, 0);
  payload.writeUInt16LE(11162, 2);
  payload.write("YDEG-04", 4);
  payload.write("1.51 10/12/2025", 36);
  payload.write("Engine Gateway / YACHTD.COM", 68);
  payload.write("SECRET-SERIAL", 100);
  const info = decodeProductInfo(payload);
  assert.equal(info.productCode, 11162);
  assert.equal(info.modelId, "YDEG-04");
  assert.equal(info.firmware, "1.51 10/12/2025");
  assert.equal(JSON.stringify(info).includes("SECRET-SERIAL"), false);
});

test("analyzer matches Yacht Devices YDEG-04 and never prints serials", () => {
  const dir = mkdtempSync(join(tmpdir(), "library-capture-"));
  try {
    const frames = [
      claimFrame(56, 717, 50, 160),
      ...productFrames(56, {
        productCode: 11162,
        modelId: "YDEG-04",
        firmware: "1.51 10/12/2025",
        modelVersion: "Engine Gateway / YACHTD.COM",
      }),
      { id: (3 << 26) | (0x1f200 << 8) | 56, data: [0, 0, 0, 0, 0, 0, 0, 0] },
    ];
    const file = join(dir, "synthetic.bin");
    writeFileSync(file, conncap(frames));
    const report = analyzeCapture(file);
    const ydeg = report.devices.find(device => device.modelId === "YDEG-04");
    assert.ok(ydeg);
    assert.equal(ydeg.match?.model, "YDEG-04");
    assert.equal(ydeg.productCode, 11162);
    assert.ok(ydeg.transmitPgns.includes(60928));
    assert.ok(ydeg.transmitPgns.includes(126996));
    const raw = JSON.stringify(report);
    assert.equal(raw.includes("SERIAL-SHOULD-NOT-APPEAR"), false);
    assert.equal(raw.includes("SECRET"), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("owner-confirmed identities resolve to the merged records", () => {
  const dir = mkdtempSync(join(tmpdir(), "library-capture-"));
  try {
    const frames = [
      claimFrame(35, 135, 60, 136),
      ...productFrames(35, { productCode: 14367, modelId: "DST XXX", firmware: "3.004,3.050", modelVersion: "" }),
      claimFrame(0, 295, 30, 150),
      ...productFrames(0, { productCode: 21933, modelId: "C1 (80-911-0120-00)", firmware: "6.29.15.0", modelVersion: "3" }),
    ];
    const file = join(dir, "synthetic.bin");
    writeFileSync(file, conncap(frames));
    const matches = Object.fromEntries(analyzeCapture(file).devices.map(device => [device.modelId, device.match?.profile]));
    assert.deepEqual(matches, { "C1 (80-911-0120-00)": "switch", "DST XXX": "multisensor" });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

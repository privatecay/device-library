// The trace store and replay, with synthetic captures and made-up addresses.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { test } from "node:test";
import { bluetoothDevices } from "./scripts/traces/connections.js";
import { replayTrace, verdict } from "./scripts/traces/replay.js";
import { readBluetooth } from "./scripts/traces/sources/conn-gateway.js";
import { importFiles, listIds, loadTrace, repository, traceRoot } from "./scripts/traces/store.js";

const MINE = "02:00:00:00:00:01";
const NEIGHBOUR = "02:00:00:00:00:02";
const software = { commit: "0".repeat(40), dirty: false };

function capture(magic, size, records) {
  const header = Buffer.alloc(16);
  header.write(magic);
  header.writeUInt16LE(1, 8);
  header.writeUInt16LE(size, 10);
  header.writeUInt32LE(records.length, 12);
  return Buffer.concat([header, ...records]);
}

function record(timeMs, address, data, { flags = 1, eventType = 0 } = {}) {
  const out = Buffer.alloc(48);
  out.writeUInt32LE(timeMs, 0);
  out.writeUInt16LE(1, 4);
  Buffer.from(address.replaceAll(":", ""), "hex").copy(out, 6);
  out.writeInt8(-50, 12);
  out[13] = data.length;
  Buffer.from(data).copy(out, 14);
  out[46] = eventType;
  out[47] = flags;
  return out;
}

// A connection event, split into chunks of 29 bytes as the gateway does.
function link(timeMs, address, eventType, body = Buffer.alloc(0)) {
  const chunks = Math.max(1, Math.ceil(body.length / 29));
  return Array.from({ length: chunks }, (_, chunk) => record(timeMs, address,
    Buffer.concat([Buffer.from([chunk, chunks]), body.subarray(chunk * 29, chunk * 29 + 29)]), { flags: 0x81, eventType }));
}

function topbandText() {
  const data = Buffer.alloc(56);
  data.writeUInt32LE(13210, 0);
  data.writeUInt16LE(50, 14);
  data.writeUInt16LE(2981, 16);
  [3301, 3302, 3303, 3304].forEach((value, i) => data.writeUInt16LE(value, 22 + i * 2));
  data.writeUInt16BE(data.subarray(0, 54).reduce((sum, byte) => sum + byte, 0), 54);
  return Buffer.from(`~${data.toString("hex").toUpperCase()}`);
}

const bluetooth = () => capture("CONNBLE1", 48, [
  record(10, MINE, [2, 1, 6]),
  record(11, NEIGHBOUR, [2, 1, 6]),
  ...link(20, MINE, 1),
  ...link(30, MINE, 7, topbandText().subarray(0, 60)),
  ...link(40, MINE, 7, topbandText().subarray(60)),
  ...link(50, MINE, 99, Buffer.from("a kind from later firmware")),
  ...link(60, MINE, 8, Buffer.from([40, 0])),
]);

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), "library-trace-"));
  t.after(() => {
    for (const path of readdirSync(dir, { recursive: true })) chmodSync(join(dir, path), 0o700);
    rmSync(dir, { recursive: true, force: true });
  });
  const root = join(dir, "store");
  const file = (name, data) => {
    writeFileSync(join(dir, name), data);
    return join(dir, name);
  };
  const own = () => writeFileSync(join(root, "owned-devices.json"),
    JSON.stringify({ devices: [{ id: "battery", address: MINE, profile: "battery" }] }));
  return { dir, root, file, own };
}

const json = path => JSON.parse(readFileSync(path, "utf8"));

test("unknown connection event kinds are counted and kept", () => {
  const records = readBluetooth(bluetooth());
  assert.deepEqual(records.unknown, [{ kind: "connection event kind 99", records: 1 }]);
  assert.deepEqual(records.problems, []);
  const mine = bluetoothDevices(records).find(device => device.address === MINE);
  assert.equal(mine.events.find(event => event.kind === "unknown-99").data.toString(), "a kind from later firmware");
  assert.equal(mine.streams.length, 1);
});

test("a lost notification or a truncated file is reported, not stitched over", () => {
  const whole = bluetooth();
  const cut = readBluetooth(whole.subarray(0, whole.length - 10));
  assert.match(cut.problems[0], /truncated/);
  const lost = [...link(30, MINE, 7, topbandText().subarray(0, 60)).slice(0, 2), ...link(40, MINE, 7, topbandText().subarray(60))];
  const records = readBluetooth(capture("CONNBLE1", 48, lost));
  assert.match(records.problems[0], /incomplete/);
  assert.equal(bluetoothDevices(records)[0].streams.length, 1);
});

test("import copies originals once, with relative paths and no evidence unless from the boat", t => {
  const { dir, root, file } = workspace(t);
  const source = file("boat-20270101-x-0001.bin", bluetooth());
  file("boat-20270101-x-0001.ydraw", "converted");
  file("notes.txt", "not a capture");
  const first = importFiles([dir], root, { note: "synthetic" });
  assert.deepEqual(first.skipped, ["notes.txt"]);
  const [{ id, added }] = first.traces;
  assert.ok(added);
  const { directory, manifest } = loadTrace(root, id.slice(0, 12));
  assert.equal(id, `trace-${manifest.files[0].sha256.slice(0, 16)}`);
  assert.deepEqual([manifest.environment, manifest.deviceEvidence, manifest.captured, manifest.source.firmware],
    ["boat", true, "2027-01-01", "NA"]);
  assert.equal(manifest.files.length, 2);
  assert.ok(manifest.files.every(item => !isAbsolute(item.path)));
  assert.ok(!JSON.stringify(manifest).includes(dir));
  assert.deepEqual(readFileSync(join(directory, manifest.files[0].path)), readFileSync(source));
  assert.equal(statSync(join(directory, manifest.files[0].path)).mode & 0o222, 0);
  assert.ok(existsSync(source), "the original stays where it was");

  const written = readFileSync(join(directory, "manifest.json"));
  assert.equal(importFiles([source], root, { note: "different" }).traces[0].added, false);
  assert.deepEqual(readFileSync(join(directory, "manifest.json")), written);

  const bench = file("bench-test-20270101-x-0002.bin", Buffer.concat([bluetooth(), Buffer.alloc(1)]));
  const benchId = importFiles([bench], root).traces[0].id;
  assert.equal(loadTrace(root, benchId).manifest.deviceEvidence, false);
  assert.equal(listIds(root).length, 2);
});

test("replay keeps every result and gives only owned devices a view", t => {
  const { root, file, own } = workspace(t);
  const { id } = importFiles([file("boat-a.bin", bluetooth())], root).traces[0];
  own();
  const now = new Date("2030-01-01T00:00:00Z");
  const first = replayTrace(root, id, { software, now });
  const [battery] = first.result.devices;
  assert.equal(battery.decoders.topband.verdict, "match");
  assert.equal(first.result.others.addresses, 1);
  assert.deepEqual(first.result.software, software);
  const topband = first.result.decoders.find(decoder => decoder.id === "topband");
  assert.equal(topband.version, 1);
  assert.match(topband.sourceSha256, /^[0-9a-f]{64}$/);
  assert.deepEqual(readdirSync(join(first.directory, "devices")), ["battery.json"]);
  const view = json(join(first.directory, "devices", "battery.json"));
  assert.equal(view.decoders.topband.frames[0].values.voltage, 13.21);
  assert.equal(view.connection.length, 5);
  for (const path of ["result.json", "devices/battery.json"]) {
    assert.ok(!readFileSync(join(first.directory, path), "utf8").includes(NEIGHBOUR), path);
  }

  const before = readFileSync(join(first.directory, "result.json"));
  const second = replayTrace(root, id, { software, now });
  assert.notEqual(second.directory, first.directory);
  assert.deepEqual(readFileSync(join(first.directory, "result.json")), before);
});

test("bench traces give no views, and a changed original stops the replay", t => {
  const { root, file, own } = workspace(t);
  const { id } = importFiles([file("bench-a.bin", bluetooth())], root).traces[0];
  own();
  const { result, directory } = replayTrace(root, id, { software });
  assert.equal(result.deviceEvidence, false);
  assert.deepEqual(readdirSync(join(directory, "devices")), []);
  const { directory: trace, manifest } = loadTrace(root, id);
  const original = join(trace, manifest.files[0].path);
  chmodSync(original, 0o600);
  writeFileSync(original, "changed");
  assert.throws(() => replayTrace(root, id, { software }), /not the file that was imported/);
});

test("CAN traces go through the capture analyzer", t => {
  const { root, file } = workspace(t);
  const claim = Buffer.alloc(20);
  claim.writeUInt32LE((6 << 26) | (238 << 16) | (255 << 8) | 9, 4);
  claim[8] = 8;
  const { id } = importFiles([file("boat-can.bin", capture("CONNCAP1", 20, [claim]))], root).traces[0];
  const { result, directory } = replayTrace(root, id, { software });
  assert.deepEqual(result.decoders.map(decoder => decoder.id), ["nmea2000"]);
  assert.equal(result.counts.frames, 1);
  assert.equal(result.verdict, "implausible");
  assert.deepEqual(readdirSync(join(directory, "devices")), ["nmea2000-address-9.json"]);
});

// Raw capture bodies, laid out as the gateway's src/recorder.h describes them.
const le = (...values) => Buffer.from(values.flatMap(value => [value & 0xff, value >> 8]));
const le32 = (...values) => {
  const out = Buffer.alloc(values.length * 4);
  values.forEach((value, i) => out.writeUInt32LE(value, i * 4));
  return out;
};
const notification = (handle, sequence, value, flags = 0) =>
  Buffer.concat([le(handle, sequence), Buffer.from([flags]), le(value.length), value]);
const characteristic = (handle, uuid) => Buffer.concat([le(handle), Buffer.from([0x12]), Buffer.from(uuid, "hex").reverse()]);
const VENDOR = "0000000000000000000000000000c0de";
const SERIAL = "SYNTHETIC-SERIAL-VALUE";

function rawCapture() {
  const frame = topbandText();
  const [head, tail] = [frame.subarray(0, 60), frame.subarray(60)];
  let time = 100;
  const event = (kind, body) => link(time++, MINE, kind, body);
  const data = (handle, sequence, value, flags) => event(13, notification(handle, sequence, value, flags));
  const first = data(22, 0, head);
  return capture("CONNBLE1", 48, [
    ...event(10, Buffer.concat([Buffer.from([1, 0]), le(600)])),
    ...event(1),
    ...event(2, le(255, 400)),
    // A notification before the table is listed, with an advert between its chunks.
    first[0], record(time, NEIGHBOUR, [2, 1, 6]), ...first.slice(1),
    ...event(4, characteristic(22, "ffe4")),
    ...event(4, characteristic(30, VENDOR)),
    ...event(14, le(22, 23, 1, 0)),
    ...event(14, le(30, 0, 1, 0xffff)),
    ...data(30, 1, Buffer.from("other characteristic"), 1),
    ...data(22, 2, tail), // whole: the first frame
    ...data(22, 3, head),
    ...data(22, 5, tail), // number 4 was lost
    ...data(22, 6, head, 2), // cut short
    ...data(22, 7, tail),
    ...data(22, 8, head),
    ...event(8, Buffer.concat([le(5000, 0x208), le32(5000)])),
    ...event(1),
    ...data(22, 9, tail), // the rest arrives on the next connection
    ...data(22, 10, frame),
    ...event(12, Buffer.concat([le(3, 0, SERIAL.length), Buffer.from(SERIAL)])),
    ...event(12, Buffer.concat([le(22, 0, frame.length), frame])),
    ...event(12, Buffer.concat([le(5, 0, 512), Buffer.alloc(40, 1)])),
    ...event(12, le(6, 0x105, 0)),
    ...event(15, Buffer.concat([le(40, 50), Buffer.from([1])])),
    ...event(9, Buffer.from("No reply")),
    ...event(16, Buffer.concat([le32(12, 2, 1, 0), le(2, 1)])),
    ...event(17, Buffer.from([2])),
  ]);
}

test("raw captures give each characteristic its own streams and never bridge a loss", () => {
  const records = readBluetooth(rawCapture());
  assert.deepEqual([records.unknown, records.problems], [[], []]);
  const mine = bluetoothDevices(records).find(device => device.address === MINE);
  const live = mine.streams.filter(stream => stream.via !== "read");
  assert.deepEqual(live.map(stream => [stream.characteristic, stream.connection, stream.chunks.length]), [
    ["ffe4", 1, 3], // joined across the other characteristic, up to the gap
    [VENDOR, 1, 1],
    ["ffe4", 1, 2], // ends with the cut one
    ["ffe4", 1, 2], // ends at the disconnect
    ["ffe4", 2, 2],
  ]);
  assert.equal(live[1].via, "indication");
  assert.deepEqual(mine.streams.filter(stream => stream.via === "read").map(stream => stream.characteristic),
    ["unknown", "ffe4", "unknown"]);
  const [run] = mine.captures;
  assert.deepEqual(
    [run.notifications, run.missing, run.cut, run.reads, run.readsCut, run.readsRefused, run.stopped],
    [10, 2, 1, 3, 1, 1, "time limit"]); // one gap seen, and the counts say 12 arrived
  assert.deepEqual([run.subscriptionsRefused, run.leftAlone, run.limitS, run.errors], [1, 1, 600, ["No reply"]]);
  assert.deepEqual(run.characteristics.map(({ bytes, ...rest }) => rest), [
    { characteristic: "unknown", handle: 3, notifications: 0, reads: 1 },
    { characteristic: "unknown", handle: 5, notifications: 0, reads: 1 },
    { characteristic: "ffe4", handle: 22, notifications: 9, reads: 1 },
    { characteristic: VENDOR, handle: 30, notifications: 1, reads: 0 },
  ]);
});

test("the notification number wraps without looking like a loss", () => {
  const events = [65535, 0].map((sequence, i) => ({
    boot: 1, timeMs: i, address: MINE, kind: "data", complete: true,
    parsed: { handle: 22, sequence, value: Buffer.from("ab") },
  }));
  const [device] = bluetoothDevices({ adverts: [], events });
  assert.equal(device.streams.length, 1);
  assert.equal(device.captures[0].missing, 65535);
});

test("decoders run on every characteristic and read value, and read values stay private", t => {
  const { root, file, own } = workspace(t);
  const { id } = importFiles([file("boat-raw.bin", rawCapture())], root).traces[0];
  const unlisted = replayTrace(root, id, { software });
  assert.equal(unlisted.result.rawCaptures[0].device, "not in owned-devices.json");
  assert.equal(unlisted.result.rawCaptures[0].missing, 2);
  assert.equal(unlisted.result.rawCaptures[0].decoders.topband.verdict, "match");
  assert.deepEqual(readdirSync(join(unlisted.directory, "devices")), []);

  own();
  const { result, directory } = replayTrace(root, id, { software });
  const { topband } = result.devices[0].decoders;
  // The whole frame before any loss, the whole one after reconnecting, and the read value.
  assert.equal(topband.counts.frames, 3);
  assert.deepEqual(topband.matchedOn, ["ffe4"]);
  const view = json(join(directory, "devices", "battery.json"));
  assert.deepEqual(view.decoders.topband.frames.map(frame => [frame.via, frame.connection]),
    [["notification", 1], ["notification", 2], ["read", 2]]);
  assert.ok(view.streams.some(stream => stream.via === "read"));

  const hidden = [SERIAL, Buffer.from(SERIAL).toString("hex")];
  for (const path of [join(unlisted.directory, "result.json"), join(directory, "result.json")]) {
    const text = readFileSync(path, "utf8");
    assert.ok([...hidden, MINE, NEIGHBOUR].every(value => !text.includes(value)), path);
  }
  assert.ok(readFileSync(join(directory, "devices", "battery.json"), "utf8").includes(hidden[1]));
});

test("verdicts need both a good check and plausible values", () => {
  assert.equal(verdict([{ check: true, plausible: true }]), "match");
  assert.equal(verdict([{ check: true, plausible: false }]), "implausible");
  assert.equal(verdict([{ check: null, plausible: false, identified: true }]), "identified");
  assert.equal(verdict([{ check: false, plausible: true }]), "bad-check");
});

test("the store is never a tracked folder", () => {
  assert.throws(() => traceRoot(join(repository, "manufacturers")));
  assert.throws(() => traceRoot(repository));
  assert.equal(traceRoot(join(repository, "captures", "x")), join(repository, "captures", "x"));
  assert.equal(traceRoot(join(tmpdir(), "traces")), join(tmpdir(), "traces"));
});

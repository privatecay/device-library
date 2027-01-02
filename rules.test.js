// The owner's standing rules for ports, tags and verified traffic.
// See .cursor/agents/marine-equipment-library.md, TAGGING.md and EQUIPMENT_SPEC.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { catalog } from "./index.js";
import { mergeVerified } from "./scripts/write-verified.js";
import { deviceMessages } from "./site/pgns.js";
import { capabilities, categories, portProtocols, tags } from "./tags.js";

const devices = Object.entries(catalog.manufacturers)
  .flatMap(([make, models]) => Object.entries(models).map(([model, device]) => [make, model, device]));
// Generic fixtures are synthetic test devices, not equipment with ports or sources.
const real = devices.filter(([make]) => make !== "Generic");

const PORT_KEYS = ["id", "name", "connector", "quantity", "protocols", "carries", "sourceIds", "viaGateway", "basis", "details",
  "messageFormats"];
const text = value => typeof value === "string" && value.trim().length > 0;

test("every real device lists its ports in the one validated structure", () => {
  for (const [make, model, device] of real) {
    const label = `${make} ${model}`;
    const { ports } = device.specifications;
    assert.ok(Array.isArray(ports) && ports.length, `${label}: add specifications.ports`);
    assert.equal(new Set(ports.map(port => port.id)).size, ports.length, `${label}: port ids are unique`);
    for (const port of ports) {
      const where = `${label} port ${port.id}`;
      assert.deepEqual(Object.keys(port).filter(key => !PORT_KEYS.includes(key)), [], where);
      assert.match(port.id, /^[a-z][A-Za-z0-9]*$/, where);
      for (const key of ["name", "connector", "carries"]) assert.ok(text(port[key]), `${where}: ${key}`);
      assert.ok(port.quantity === "NA" || Number.isInteger(port.quantity) && port.quantity > 0, where);
      assert.ok(port.protocols === "NA" || Array.isArray(port.protocols), where);
      for (const protocol of [port.protocols, port.viaGateway ?? []].filter(Array.isArray).flat()) {
        assert.ok(tags.protocols.includes(protocol), `${where}: unknown protocol ${protocol}`);
      }
      assert.ok(Array.isArray(port.sourceIds) && port.sourceIds.every(id => device.sources[id]), where);
      if (port.basis === undefined) assert.ok(port.sourceIds.length, `${where}: cite a source`);
      else {
        assert.equal(port.basis, "capture", where);
        assert.ok(device.specifications.nmea2000?.verified, `${where}: no captured traffic`);
      }
      // Unknown is "NA", never a guess, and always explained.
      for (const key of ["connector", "quantity", "protocols", "carries"]) {
        if (port[key] !== "NA") continue;
        assert.ok(device.gaps.some(gap => gap.field === `specifications.ports.${port.id}.${key}`),
          `${where}: explain NA ${key} in gaps`);
      }
    }
  }
});

test("a message format names a protocol folder and the traces that show it", () => {
  for (const [make, model, device] of real) {
    for (const port of device.specifications.ports) {
      for (const format of port.messageFormats ?? []) {
        const where = `${make} ${model} port ${port.id}: ${format.protocol}`;
        assert.deepEqual(Object.keys(format).sort(), ["basis", "decoderVersion", "name", "protocol", "scope", "traces"], where);
        const protocol = JSON.parse(readFileSync(new URL(`./protocols/${format.protocol}/protocol.json`, import.meta.url), "utf8"));
        assert.equal(format.name, protocol.name, where);
        assert.ok(port.protocols.includes(protocol.transport), where);
        assert.equal(format.basis, "capture", where);
        assert.ok(Number.isInteger(format.decoderVersion) && format.decoderVersion <= protocol.version, where);
        assert.ok(format.traces.length && format.traces.every(id => /^trace-[0-9a-f]{16}$/.test(id)), where);
        assert.ok(text(format.scope), where);
      }
    }
  }
});

test("protocol tags come only from ports", () => {
  for (const [make, model, device] of real) {
    assert.deepEqual(device.protocols, portProtocols(device.specifications.ports), `${make} ${model}`);
  }
});

test("each device has one category and capabilities from the closed vocabulary", () => {
  for (const [make, model, device] of devices) {
    const label = `${make} ${model}`;
    assert.ok(categories.includes(device.category), `${label}: category`);
    assert.ok(device.functions.length, label);
    assert.deepEqual(device.functions, capabilities.filter(name => device.functions.includes(name)),
      `${label}: use vocabulary names once each, in vocabulary order`);
  }
  for (const [make, model, device] of real) {
    assert.deepEqual(Object.keys(device.capabilities), device.functions, `${make} ${model}: source every capability`);
    for (const [name, ids] of Object.entries(device.capabilities)) {
      assert.ok(ids.length && ids.every(id => device.sources[id] ||
        id === "capture" && device.specifications.nmea2000?.verified), `${make} ${model}: ${name}`);
    }
  }
});

test("the vocabulary is documented and has no protocol or simulation tags", () => {
  for (const definition of Object.values({ ...tags.categories, ...tags.capabilities })) assert.ok(text(definition));
  for (const name of [...categories, ...capabilities]) assert.ok(!tags.protocols.includes(name), name);
});

test("captured traffic has one canonical shape and stays separate from documentation", () => {
  const captured = [];
  for (const [make, model, device] of devices) {
    const label = `${make} ${model}`;
    assert.doesNotMatch(JSON.stringify(device.specifications), /"(observed\w*|logicalNodes)":/, `${label}: use nmea2000.verified`);
    const verified = device.specifications?.nmea2000?.verified;
    if (!verified) continue;
    captured.push(label);
    assert.deepEqual(Object.keys(verified).filter(key => !["firmware", "manufacturerCode", "productCode", "modelId",
      "modelVersion", "transmitPgns", "nodes"].includes(key)), [], label);
    assert.ok(verified.firmware.length && verified.firmware.every(text), label);
    const union = [...new Set(verified.nodes.flatMap(node => node.transmitPgns))].sort((a, b) => a - b);
    assert.deepEqual(verified.transmitPgns, union, `${label}: sorted union of what its addresses sent`);
    const messages = deviceMessages(device);
    assert.deepEqual(messages.filter(message => message.verified).map(message => message.number), union, label);
    assert.ok(messages.every(message => !message.verified || message.roles.some(role => role === "tx" || role === "gateway")), label);
  }
  assert.deepEqual(captured.sort(), ["Airmar DST810", "CZone COI", "Fusion (Garmin) MS-RA770", "Simrad NAC-2",
    "Simrad NSX 3012UW", "Simrad Precision-9 Compass", "Yacht Devices YDEG-04"]);
});

test("captures include traffic left out of simulation", () => {
  const sent = (make, model) => catalog.manufacturers[make][model].specifications.nmea2000.verified.transmitPgns;
  const coi = sent("CZone", "COI");
  for (const number of [60928, 65280, 65281, 65302, 126996]) assert.ok(coi.includes(number), `COI ${number}`);
  assert.ok(sent("Simrad", "NAC-2").includes(130847));
  for (const number of [60160, 60416, 65323, 126720, 127502, 129540]) {
    assert.ok(sent("Simrad", "NSX 3012UW").includes(number), `NSX ${number}`);
  }
});

test("a simulation profile never verifies or documents a PGN", () => {
  const record = { specifications: {}, simulatedPGNs: [127508] };
  assert.deepEqual(deviceMessages(record), []);
});

test("a later capture only adds to what was verified", () => {
  const device = firmware => ({
    manufacturerCode: 1, productCode: 2, modelId: "X", modelVersion: "",
    transmitPgns: [firmware === "1" ? 60928 : 127508],
    roles: [{ modelId: "X", deviceClass: 3, deviceFunction: 4, firmware, transmitPgns: [firmware === "1" ? 60928 : 127508] }],
  });
  const merged = mergeVerified(mergeVerified(undefined, device("1")), device("2"));
  assert.deepEqual(merged.firmware, ["1", "2"]);
  assert.deepEqual(merged.transmitPgns, [60928, 127508]);
  assert.deepEqual(merged.nodes, [{ modelId: "X", deviceClass: 3, deviceFunction: 4, transmitPgns: [60928, 127508] }]);
});

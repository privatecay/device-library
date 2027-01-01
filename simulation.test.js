import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { catalog, simulations } from "./index.js";

// Every printable run of three or more characters inside a literal payload, and every
// string inside a field object, must be a reviewed protocol constant. Add one only after
// checking it is not a name, label, title, serial number or other identity.
const DATA_ASCII = new Set([]);
const FIELD_STRINGS = new Set([
  "", "$instance", "$sid", "00:00:00", "00:10:00", "3D", "BEP Marine 2", "BT", "Bluetooth", "Error Active",
  "Fusion", "Fusion Electronics", "GNSS fix", "GPS", "Heading", "Magnetic", "Main Steering", "Marine Industry",
  "Mode", "Mute", "NAC", "No", "No Order", "No integrity checking", "Off", "On", "Operational", "Paddle wheel",
  "Paused", "Power", "Sea Temperature", "Simrad", "Source", "Standby", "Track Album", "Track Artist",
  "Track Info", "Track Title", "True", "Unit Name", "Used", "Volume", "Zone 1", "Zone 2", "Zone 3", "Zone 4",
  "Zone Name", "Autonomous",
]);

// Commands, requests, acknowledgements, transport framing and identity the engine answers.
const EXCLUDED = new Set([59392, 59904, 60160, 60416, 60928, 65280, 65281, 126208, 126720, 126996, 126998,
  127502, 130846, 130847, 130850, 130851]);
const FAST = new Set([127237, 127489, 128275, 129029, 129284, 129285, 129540]);

const replay = Object.entries(simulations).filter(([, simulation]) => simulation.nodes);
const devices = new Map(Object.values(catalog.manufacturers).flatMap(Object.values)
  .map(device => [device.profile, device]));

const onlyKeys = (object, allowed, message) =>
  assert.deepEqual(Object.keys(object).filter(key => !allowed.includes(key)), [], message);
const shortText = value => typeof value === "string" && /^[ -~]{1,32}$/.test(value);

function strings(value) {
  if (typeof value === "string") return [value];
  return value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];
}

test("observed devices have message replay profiles", () => {
  assert.deepEqual(replay.map(([profile]) => profile).sort(), [
    "fusion-ms-ra770", "multisensor", "simrad-nac-2", "simrad-nsx-3012uw", "simrad-precision-9", "switch",
    "yacht-devices-ydeg-04",
  ]);
  assert.equal(simulations.switch.switchBank, true);
  // The captured unit reports channels 13–16 as unavailable.
  assert.deepEqual([13, 14, 15, 16].map(n => simulations.switch.defaults.values[`ch${n}`]), [3, 3, 3, 3]);
});

for (const [profile, simulation] of replay) {
  test(`${profile} follows the replay contract`, () => {
    const { nodes, fields: readings, defaults } = simulation;
    assert.ok(Array.isArray(nodes) && nodes.length);
    assert.equal(simulation.deviceClass, nodes[0].deviceClass);
    assert.equal(simulation.deviceFunction, nodes[0].deviceFunction);
    const bound = new Set();
    const pgns = new Set();
    for (const node of nodes) {
      onlyKeys(node, ["modelId", "deviceClass", "deviceFunction", "softwareVersion", "modelVersion", "messages"]);
      assert.ok(shortText(node.modelId) && shortText(node.softwareVersion));
      assert.ok(node.modelVersion === undefined || shortText(node.modelVersion));
      assert.ok(Number.isInteger(node.deviceClass) && Number.isInteger(node.deviceFunction));
      assert.ok(node.messages.length);
      for (const message of node.messages) {
        const { pgn, periodMs, priority, transport, fields, bind, data } = message;
        const label = `${node.modelId} ${pgn}`;
        onlyKeys(message, ["pgn", "periodMs", "priority", "transport", "fields", "bind", "data"], label);
        assert.ok(Number.isInteger(pgn) && !EXCLUDED.has(pgn), label);
        assert.ok(Number.isInteger(periodMs) && periodMs >= 10 && periodMs <= 60000, label);
        assert.ok(Number.isInteger(priority) && priority >= 0 && priority <= 7, label);
        assert.ok(transport === undefined || transport === "bam", label);
        assert.notEqual(fields === undefined, data === undefined, `${label}: one of fields or data`);
        pgns.add(pgn);
        if (data !== undefined) {
          assert.equal(bind, undefined, label);
          assert.match(data, /^(?:[0-9a-f]{2})+$/, label);
          const bytes = Buffer.from(data, "hex");
          if (transport || FAST.has(pgn) || pgn >= 130816) assert.ok(bytes.length <= (transport ? 1785 : 223), label);
          else assert.equal(bytes.length, 8, label);
          continue;
        }
        assert.ok(fields && typeof fields === "object", label);
        for (const [id, binding] of Object.entries(bind ?? {})) {
          assert.match(id, /^[a-z][A-Za-z0-9]*$/, label);
          assert.ok(Object.hasOwn(fields, id), `${label}: ${id} is bound but has no field`);
          const { value, scale = 1, offset = 0 } = typeof binding === "string" ? { value: binding } : binding;
          assert.ok(Object.hasOwn(readings, value), `${label}: unknown reading ${value}`);
          assert.ok(Number.isFinite(scale) && Number.isFinite(offset), label);
          // The literal field matches the default reading, so both describe one state.
          assert.ok(Math.abs(fields[id] - (defaults.values[value] * scale + offset)) < 0.01, `${label}: ${id}`);
          bound.add(value);
        }
      }
    }
    assert.deepEqual([...bound].sort(), Object.keys(readings).sort(), "every reading is sent");
    assert.deepEqual(devices.get(profile).simulatedPGNs, [...pgns].sort((a, b) => a - b));
  });

  test(`${profile} carries no unreviewed text`, () => {
    for (const { pgn, data, fields } of simulation.nodes.flatMap(node => node.messages)) {
      const runs = Buffer.from(data ?? "", "hex").toString("latin1").match(/[ -~]{3,}/g) ?? [];
      assert.deepEqual(runs.filter(run => !DATA_ASCII.has(run)), [], `${pgn} data`);
      assert.deepEqual(strings(fields).filter(text => !FIELD_STRINGS.has(text)), [], `${pgn} fields`);
    }
  });
}

test("YDEG-04 sends the engine fields the observed gateway sent", () => {
  const { fields } = simulations["yacht-devices-ydeg-04"].nodes[0].messages.find(message => message.pgn === 127489);
  assert.deepEqual(Object.keys(fields).sort(), ["alternatorPotential", "discreteStatus1", "discreteStatus2",
    "engineTorque", "fuelRate", "instance", "reserved", "temperature"]);
});

test("artwork passes the simulator's SVG rules", () => {
  const root = new URL("./", import.meta.url);
  const files = ["instruments.svg", ...globSync("manufacturers/*/*/images/*.svg", { cwd: root })];
  for (const file of files) {
    const svg = readFileSync(new URL(file, root), "utf8").trim();
    assert.ok(/^<svg\s/.test(svg) && svg.endsWith("</svg>"), file);
    assert.doesNotMatch(svg, /<(?:script|foreignObject|iframe|style|\?|!(?!--))|\son\w+\s*=|href\s*=\s*["'](?!#)/i, file);
  }
});

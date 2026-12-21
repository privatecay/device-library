import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { sep } from "node:path";
import { catalog, simulations } from "./index.js";

const sprite = readFileSync(new URL("./instruments.svg", import.meta.url), "utf8");
const seen = new Set();
assert.ok(Object.keys(catalog.manufacturers).length);

test("catalog records always have separate manufacturer and model folders", () => {
  const records = new Set(["device.json", "specifications.json", "simulation.json"]);
  const directory = new URL("./manufacturers/", import.meta.url);
  for (const path of readdirSync(directory, { recursive: true })) {
    const parts = path.split(sep);
    if (!records.has(parts.at(-1))) continue;
    const message = `${path}: expected <manufacturer>/<model>/${parts.at(-1)}`;
    assert.equal(parts.length, 3, message);
    for (const slug of parts.slice(0, 2)) assert.match(slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, message);
  }
});

for (const [make, models] of Object.entries(catalog.manufacturers)) {
  for (const [model, device] of Object.entries(models)) {
    test(`${make} ${model}`, () => {
      for (const label of [make, model, device.description]) {
        assert.ok(typeof label === "string" && label.trim() && label !== "undefined");
      }
      for (const tags of [device.functions, device.protocols]) {
        assert.ok(Array.isArray(tags) && tags.every(tag => typeof tag === "string" && tag.trim()));
      }
      const { profile, simulatedPGNs } = device;
      assert.match(profile, /^[a-z][a-z0-9-]*$/);
      assert.ok(!seen.has(profile), "Duplicate profile");
      seen.add(profile);
      assert.ok(device.specifications === "NA" || (device.specifications && typeof device.specifications === "object"));
      assert.ok(Array.isArray(simulatedPGNs) && simulatedPGNs.every(pgn => Number.isInteger(pgn) && pgn > 0 && pgn <= 262143));
      const sim = simulations[profile];
      if (!sim) return assert.deepEqual(simulatedPGNs, []);
      assert.ok(sprite.includes(`<symbol id="${profile}"`), "Missing simulator illustration");
      assert.ok(simulatedPGNs.length);
      assert.deepEqual(Object.keys(sim.defaults).sort(), ["manufacturerCode", "modelId", "values"]);
      assert.ok(sim.instanceGroup && sim.defaults.modelId);
      for (const code of [sim.defaults.manufacturerCode, sim.deviceClass, sim.deviceFunction, sim.productCode]) {
        assert.ok(Number.isInteger(code) && code >= 0);
      }
      assert.deepEqual(Object.keys(sim.defaults.values).sort(), Object.keys(sim.fields).sort());
      for (const [key, { label, min, max, step }] of Object.entries(sim.fields)) {
        const value = sim.defaults.values[key];
        assert.ok(label && [min, max, step, value].every(Number.isFinite));
        assert.ok(step > 0 && min <= value && value <= max, key);
        const steps = (value - min) / step;
        assert.ok(Math.abs(steps - Math.round(steps)) < 1e-6, key);
      }
    });
  }
}

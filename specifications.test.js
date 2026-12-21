import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { catalog } from "./index.js";

const root = new URL("./manufacturers/", import.meta.url);
const views = ["front", "left", "right", "top", "bottom", "back", "axonometric"];

for (const path of readdirSync(root, { recursive: true })) {
  if (!path.endsWith("specifications.json")) continue;
  test(`Catalog specifications: ${path}`, () => {
    const file = new URL(path, root);
    const record = JSON.parse(readFileSync(file, "utf8"));
    const { identity, sources, specifications, gaps } = record;
    const device = catalog.manufacturers[identity.brand ?? identity.manufacturer][identity.model];
    assert.equal(identity.status, "published");
    assert.deepEqual(device.identity, identity);
    assert.deepEqual(device.sources, sources);
    assert.deepEqual(device.specifications, specifications);
    assert.deepEqual(device.gaps, gaps);
    assert.deepEqual(device.views, record.views);
    for (const [id, source] of Object.entries(sources)) {
      assert.ok(source.title && source.publisher && source.section, id);
      assert.match(source.accessed, /^\d{4}-\d{2}-\d{2}$/, id);
      assert.equal(new URL(source.url).protocol, "https:", id);
    }
    for (const view of views) {
      const entry = record.views[view];
      assert.ok(entry?.asset, view);
      if (entry.asset !== "NA") {
        assert.ok(entry.sourceIds?.length, view);
        assert.ok(existsSync(new URL(entry.asset, file)), entry.asset);
      }
    }
    for (const gap of gaps) {
      assert.ok(gap.field && gap.reason && Array.isArray(gap.sourceIds), gap.field);
      assert.ok(["notPublished", "notApplicable", "unverified"].includes(gap.status), gap.field);
      if (gap.status === "notPublished") assert.equal(gap.value, "NA", gap.field);
      if (gap.status === "notApplicable") assert.equal(gap.value, undefined, gap.field);
    }

    function check(node, location) {
      assert.notEqual(node, null, `${location}: use NA for unavailable data`);
      if (typeof node === "string") {
        assert.ok(node.trim() && node !== "N/A", `${location}: use NA or notApplicable`);
      }
      if (typeof node !== "object") return;
      if (Object.hasOwn(node, "sourceIds")) {
        assert.ok(Array.isArray(node.sourceIds), location);
        for (const id of node.sourceIds) assert.ok(Object.hasOwn(sources, id), `${location}: unknown source ${id}`);
      }
      if (node.unit) {
        for (const key of ["value", "min", "max"]) {
          if (Object.hasOwn(node, key)) assert.ok(Number.isFinite(node[key]), `${location}.${key}`);
        }
        if (node.min != null && node.max != null) assert.ok(node.min <= node.max, location);
      }
      for (const [key, value] of Object.entries(node)) check(value, `${location}.${key}`);
    }
    check(record, identity.model);
  });
}

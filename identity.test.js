import assert from "node:assert/strict";
import { test } from "node:test";
import { catalog } from "./index.js";
import { catalogIdentities, duplicateCandidates, equipmentIdentity, findEquipment } from "./identity.js";

const entries = catalogIdentities(catalog);

test("catalog models have distinct identities, including aliases and part numbers", () => {
  const matches = duplicateCandidates(entries);
  assert.deepEqual(matches, [], `Review before adding a second record:\n${matches.join("\n")}`);
});

test("case, spacing and punctuation do not hide a duplicate", () => {
  const first = equipmentIdentity("Simrad", "Precision-9 Compass", { aliases: ["Precision™ 9", "Precision 9"] });
  const second = equipmentIdentity(" SIMRAD ", "precision–9");
  assert.deepEqual(duplicateCandidates([first]), []);
  assert.equal(duplicateCandidates([first, second]).length, 1);
});

test("matches a manufacturer identifier across brand names and identifier fields", () => {
  const first = equipmentIdentity("CZone", "Control 1", { manufacturer: "BEP Marine", partNumber: "80-911-0122-00" });
  const second = equipmentIdentity("BEP Marine", "Control One", { sku: "80911012200" });
  assert.equal(duplicateCandidates([first, second]).length, 1);
});

test("GTIN matches across makes and zero-padded formats, but NA is never a key", () => {
  const first = equipmentIdentity("Epoch Batteries", "DP12300H", { gtin12: "850042433492" });
  const second = equipmentIdentity("Other", "Battery", { gtin14: "00850042433492" });
  assert.equal(duplicateCandidates([first, second]).length, 1);
  assert.deepEqual(duplicateCandidates([
    equipmentIdentity("A", "Unit", { partNumber: "NA", aliases: "NA" }),
    equipmentIdentity("A", "Unit+", { mpn: "NA", aliases: "NA", packages: "NA" }),
    equipmentIdentity("B", "Unit", { sku: "NA" }),
  ]), []);
});

test("lookup finds package codes and aliases without treating a family as one product", () => {
  assert.equal(findEquipment(entries, "000-16216-001")[0].model, "NSX 3012UW");
  const unit = equipmentIdentity("Example", "Unit", { orderCodes: [{ partNumber: "ALT-123" }] });
  assert.deepEqual(findEquipment([unit], "ALT-123"), [unit]);
  assert.equal(findEquipment(entries, "Simrad Precision 9")[0].model, "Precision-9 Compass");
  assert.equal(findEquipment(entries, "Victron Orion XS")[0].model, "Orion XS 12/12-50A DC-DC battery charger");
  assert.deepEqual(findEquipment(entries, "NA"), []);
  const variants = ["12/30 (3) 230 V", "12/30 (3) 120–240 V"].map(model =>
    equipmentIdentity("Victron Energy", model, { productName: "Smart IP43 Charger" }));
  assert.equal(findEquipment(variants, "Smart IP43").length, 2);
  assert.deepEqual(duplicateCandidates(variants), []);
});

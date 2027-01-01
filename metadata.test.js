import assert from "node:assert/strict";
import { test } from "node:test";
import { catalog } from "./index.js";
import { metadata } from "./site/metadata.js";

const lookup = (make, model) => metadata(make, model, catalog.manufacturers[make][model]);

test("every model is searchable, including summary-only and generic devices", () => {
  for (const [make, models] of Object.entries(catalog.manufacturers)) {
    for (const [model, device] of Object.entries(models)) {
      const { category, kind, keywords, facts, voltages, pgns } = lookup(make, model);
      assert.ok(category && kind, model);
      for (const term of [make, model, category, kind, device.description, ...device.functions,
        ...device.protocols, ...pgns, ...voltages]) {
        assert.ok(keywords.includes(term), `${model}: ${term}`);
      }
      assert.doesNotMatch(keywords, /\[object Object\]|\b(undefined|NA)\b/);
      assert.deepEqual(pgns, [...new Set(pgns)].sort((a, b) => a - b));
      assert.ok(pgns.every(Number.isInteger));
      assert.ok(Object.values(facts).every(v => typeof v === "string" && v && v !== "NA"));
      if (device.specifications === "NA") {
        assert.deepEqual(facts, {});
        assert.deepEqual(voltages, []);
      }
    }
  }
  assert.equal(lookup("Airmar", "220WX").kind, "Weather station");
  assert.equal(lookup("Victron Energy", "SmartShunt 500A").kind, "Battery monitor");
  assert.equal(lookup("Simrad", "NSX 3012UW").kind, "Multifunction display");
  assert.equal(lookup("Generic", "Engine ECU").category, "Propulsion");
});

test("keywords retain spelling, OEM names, aliases and alternate sales codes", () => {
  assert.match(lookup("CZone", "COI").keywords, /BEP Marine New Zealand.*80-911-0120-00/);
  assert.doesNotMatch(lookup("CZone", "COI").keywords, /Control 1|80-911-0122-00/);
  assert.match(lookup("Simrad", "Precision-9 Compass").keywords, /Precision™ 9/);
  assert.match(lookup("Simrad", "NSX 3012UW").keywords, /000-16216-001/);
  const unit = metadata("Example", "Unit", {
    identity: { orderCodes: [{ partNumber: "ALT-123" }, { partNumber: "ALT-456" }] },
  });
  assert.match(unit.keywords, /ALT-123.*ALT-456/);
  const battery = lookup("Epoch Batteries", "DP12300H");
  assert.match(battery.keywords, /850042433492/);
  assert.doesNotMatch(battery.keywords, /12300A-H/);
});

test("PGNs combine published records, field maps, both directions and captured traffic", () => {
  assert.deepEqual(lookup("CZone", "COI").pgns,
    [60928, 65280, 65281, 65284, 65294, 65295, 65301, 65302, 126996, 127501, 127505, 127508, 130312, 130314, 130316, 130822]);
  assert.deepEqual(lookup("Simrad", "Precision-9 Compass").pgns,
    [59904, 60928, 65350, 126993, 126996, 127250, 127251, 127252, 127257]);
  const { pgns } = lookup("Simrad", "NSX 3012UW");
  assert.ok(pgns.includes(59392) && pgns.includes(126993));
});

test("NAC-2 software 1.0 combines the three logical devices without importing NAC-3 data", () => {
  const { messages, pgnScope } = lookup("Simrad", "NAC-2");
  assert.match(pgnScope, /software 1\.0/);
  // 35 published numbers, plus 127501 and 130847, which only the capture shows.
  assert.equal(messages.length, 37);
  for (const number of [127501, 130847]) {
    assert.deepEqual(messages.find(m => m.number === number), { number, roles: ["tx"], notes: [], verified: true });
  }
  assert.equal(messages.filter(m => m.roles.includes("tx")).length, 23);
  assert.equal(messages.filter(m => m.roles.includes("rx")).length, 32);
  const roles = n => messages.find(m => m.number === n)?.roles.toSorted();
  assert.deepEqual(roles(127237), ["rx", "tx"]);
  assert.deepEqual(roles(127245), ["rx", "tx"]);
  assert.deepEqual(roles(127250), ["rx"]);
  assert.deepEqual(roles(65341), ["tx"]);
  assert.deepEqual(roles(65342), ["rx", "tx"]);
  assert.equal(roles(129285), undefined);
});

test("YDEG-04 connector variants share one record with distinct network and translation roles", () => {
  const { category, keywords, messages } = lookup("Yacht Devices", "YDEG-04");
  assert.equal(category, "Gateways");
  for (const code of ["YDEG-04N", "YDEG-04R"]) assert.ok(keywords.includes(code));
  const roles = n => messages.find(m => m.number === n)?.roles.toSorted();
  assert.equal(messages.length, 31);
  assert.deepEqual(roles(126208), ["rx", "tx"]);
  assert.deepEqual(roles(127488), ["gateway"]);
  assert.equal(messages.find(m => m.number === 127488).verified, true);
  assert.deepEqual(roles(127493), ["gateway"]);
  assert.equal(messages.find(m => m.number === 127493).verified, false);
  assert.deepEqual(roles(130316), ["gateway", "rx"]);
  assert.equal(roles(61444), undefined); // Engine-side J1939, not NMEA 2000.
});

test("input voltages stay separate from LED, signal, output and variant ratings", () => {
  assert.deepEqual(lookup("Simrad", "NAC-2").voltages, ["12 V DC", "24 V DC"]);
  assert.deepEqual(lookup("Fusion (Garmin)", "MS-RA770").voltages, ["12 V DC"]);
  const ledOnly = metadata("Example", "Indicator", {
    specifications: { ports: { led: { supplyDc: { value: 12, unit: "V" } } } },
  });
  assert.deepEqual(ledOnly.voltages, []);
  assert.deepEqual(lookup("Glendinning Products, LLC", "EEC-4").voltages, []);
  assert.deepEqual(lookup("Epoch Batteries", "DP12300H").voltages, ["12.8 V DC"]);
  const ac = lookup("Victron Energy", "Smart IP43 Charger 12/30 (3) 120–240 V");
  assert.deepEqual(ac.voltages, ["120–240 V AC"]);
  assert.equal(ac.facts["Battery voltage"], "12 V DC");
  assert.equal(ac.facts["Overall depth"], undefined);
  const solar = lookup("Victron Energy", "SmartSolar MPPT 100/30");
  assert.deepEqual(solar.voltages, []);
  assert.equal(solar.facts["Battery voltage"], "12 V DC / 24 V DC");
});

test("facts keep weight and supply, never product dimensions", () => {
  for (const [make, models] of Object.entries(catalog.manufacturers)) {
    for (const model of Object.keys(models)) {
      assert.deepEqual(Object.keys(lookup(make, model).facts).filter(label => /width|height|depth|diameter/i.test(label)), []);
    }
  }
  assert.equal(lookup("CZone", "COI").facts["Supply voltage"], "9–32 V DC");
  assert.equal(lookup("Simrad", "Precision-9 Compass").facts.Weight, "0.165 kg");
  assert.equal(lookup("Simrad", "NSX 3012UW").facts["IP rating"], "IPX6 / IPX7");
  assert.equal(lookup("Fusion (Garmin)", "MS-RA770").facts["IP rating"], undefined);
});

test("new models need no lookup entry, and ambiguous or unverified values are omitted", () => {
  const record = {
    identity: { category: "Bilge pump" },
    specifications: {
      electrical: { supply: { nominal: 24, unit: "V" } },
      dimensions: { overallWidth: { value: 100, unit: "mm" }, mass: { value: 2, unit: "kg" } },
    },
  };
  const result = metadata("Example", "Pump 24V", record);
  assert.equal(result.category, "Other");
  assert.equal(result.kind, "Bilge pump");
  assert.deepEqual(result.voltages, []);
  assert.deepEqual(result.facts, { Weight: "2 kg" });
  const gaps = [{ field: "specifications.dimensions.mass", status: "unverified" }];
  assert.deepEqual(metadata("Example", "Pump 24V", { ...record, gaps }).facts, {});
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { catalog, simulations } from "./index.js";
import { matches, matchesPgn, selection } from "./site/shared.js";
import { deviceMessages, pgnDirectory, relatedMessages } from "./site/pgns.js";

test("search is insensitive to punctuation and combines facets with keyword and PGN matches", () => {
  const device = {
    keywords: "Fusion Apollo MS-RA770 010-01905-00 NMEA 2000", manufacturer: "Fusion (Garmin)",
    category: "Audio", voltages: ["12 V DC"], protocols: ["NMEA 2000", "Ethernet"],
  };
  assert.ok(matches(device, "ra770 fusion", { category: ["Audio", "Navigation"], protocols: ["Ethernet"] }));
  assert.ok(matches(device, "0100190500", { voltages: ["12 V DC"] }));
  assert.ok(!matches(device, "MS-RA770", { voltages: ["24 V DC"] }));
  assert.ok(!matches(device, "Apollo", { manufacturer: ["Airmar"] }));
  assert.ok(matches({ keywords: "PGN 127508" }, "127508", {}));
});

test("comparison URLs preserve order, discard unknown devices and allow up to four", () => {
  const items = ["a", "b", "c", "d", "e"].map(id => ({ id }));
  assert.deepEqual(selection(["b", "b", "invalid", "c", "a", "e", "d"], items), ["b", "c", "a", "e"]);
});

test("PGN roles are per device, including field-level support and published rates", () => {
  const messages = deviceMessages(catalog.manufacturers.CZone["Control 1"]);
  assert.deepEqual(messages.find(m => m.number === 127508), { number: 127508, roles: ["tx"], notes: ["Battery voltage"] });
  assert.deepEqual(messages.find(m => m.number === 127501).roles, ["sim"]);
  const compass = deviceMessages(catalog.manufacturers.Simrad["Precision-9 Compass"]);
  assert.deepEqual(compass[0], { number: 127250, roles: ["tx"], notes: ["Magnetic vessel heading · 20 Hz"] });
  const display = deviceMessages(catalog.manufacturers.Simrad["NSX 3012UW"]);
  assert.deepEqual(display.filter(m => m.number === 127250).map(m => m.roles.sort()), [["rx", "tx"]]);
  const entry = { keywords: "pgn127508batterystatus", devices: [
    { name: "smartshunt", roles: ["sim"] }, { name: "czone", roles: ["tx"] },
  ] };
  assert.ok(matchesPgn(entry, ["smartshunt", "battery"], "sim"));
  assert.ok(!matchesPgn(entry, ["smartshunt"], "tx"));
  assert.ok(matchesPgn(entry, ["127508"], "linked"));
  assert.ok(!matchesPgn({ ...entry, devices: [] }, [], "linked"));
});

test("gateway PGNs stay distinct from native messages and simulator output", () => {
  const shunt = deviceMessages(catalog.manufacturers["Victron Energy"]["SmartShunt 500A"]);
  assert.deepEqual(shunt.find(m => m.number === 127508).roles, ["gateway", "sim"]);
  assert.deepEqual(shunt.find(m => m.number === 127506).roles, ["gateway"]);
  const solar = deviceMessages(catalog.manufacturers["Victron Energy"]["SmartSolar MPPT 100/30"]);
  const orion = deviceMessages(catalog.manufacturers["Victron Energy"]["Orion XS 12/12-50A DC-DC battery charger"]);
  const ip43 = deviceMessages(catalog.manufacturers["Victron Energy"]["Smart IP43 Charger 12/30 (3) 120–240 V"]);
  for (const messages of [solar, orion, ip43]) {
    assert.deepEqual(messages.find(m => m.number === 127508).roles, ["gateway", "sim"]);
    if (messages !== ip43) assert.deepEqual(messages.find(m => m.number === 127506).roles, ["gateway", "sim"]);
  }
  const proprietary = solar.find(m => m.number === 130900);
  assert.deepEqual(proprietary.roles, ["gateway"]);
  assert.match(proprietary.notes[0], /Digital Yacht/);
  const entry = pgnDirectory([{ messages: solar }]).find(p => p.number === 130900);
  assert.equal(entry.name, "Manufacturer-specific messages");
  const example = deviceMessages({ specifications: { nmea2000: { gatewayPgns: [127508], receivePgns: "NA" } } });
  assert.deepEqual(example, [{ number: 127508, roles: ["gateway"], notes: [] }]);
  assert.deepEqual(deviceMessages({ specifications: { nmea2000: { gatewayPgns: "NA" } } }), []);
});

test("related fields never establish device support or count as gateway output", () => {
  const device = catalog.manufacturers["Epoch Batteries"].DP12300H;
  const messages = deviceMessages(device);
  const related = relatedMessages(device);
  assert.deepEqual(messages, []);
  assert.deepEqual(related.map(m => m.number), [127506, 127508]);
  const battery = pgnDirectory([{ messages, related }]).find(p => p.number === 127508);
  assert.equal(battery.devices.length, 0);
  assert.equal(battery.related.length, 1);
});

test("directory groups actual variants and keeps catalog-only numbers without guessing a definition", () => {
  const messages = deviceMessages({
    specifications: { network: { supportedPgns: [131071, 131071, "NA", -1, 0, 262144], receivePgns: "NA" } },
  });
  assert.deepEqual(messages, [{ number: 131071, roles: ["native"], notes: [] }]);
  const entries = pgnDirectory([{ messages }]);
  const unknown = entries.find(e => e.number === 131071);
  assert.equal(unknown.variants.length, 0);
  assert.equal(unknown.devices.length, 1);
  assert.equal(entries.find(e => e.number === 126208).variants.length, 7);
  assert.equal(entries.find(e => e.number === 59392).variants.length, 1);
  assert.ok(!entries.some(e => e.number === 61440));
});

test("static site builds from the library, resolves under a Pages subpath and excludes private files", t => {
  // Exercise the real build without replacing a developer's running preview.
  const dir = mkdtempSync(join(tmpdir(), "device-site-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ["site", "index.js", "package.json", "instruments.svg", "scripts/build-site.js", "manufacturers"]) {
    cpSync(new URL(name, import.meta.url), join(dir, name), {
      recursive: true, filter: path => !path.endsWith(".local.json"),
    });
  }
  writeFileSync(join(dir, "manufacturers/epoch/dp12300h/quote.local.json"), '{"privatePrice": 123}');
  const revision = "a".repeat(40);
  execFileSync(process.execPath, ["scripts/build-site.js"], { cwd: dir, env: { ...process.env, GITHUB_SHA: revision } });
  const output = join(dir, "dist");
  const files = readdirSync(output, { recursive: true });
  const devices = Object.values(catalog.manufacturers).flatMap(Object.values);
  const raw = readFileSync(join(output, "lab-catalog.json"), "utf8");
  assert.ok(!/privatePrice|referenceUrl|quote\.local/.test(raw));
  const feed = JSON.parse(raw);
  assert.equal(feed.version, 1);
  assert.equal(feed.revision, revision);
  assert.equal(feed.devices.length, devices.length);
  for (const item of feed.devices) {
    assert.ok(!Object.hasOwn(item, "sources"));
    const device = catalog.manufacturers[item.manufacturer][item.model];
    assert.equal(item.profile, device.profile);
    assert.deepEqual(item.specifications, device.specifications);
    assert.deepEqual(item.simulation, simulations[item.profile] ?? null);
    const approved = Object.entries(device.views ?? {}).filter(([, view]) => view.status === "approved");
    assert.deepEqual(Object.keys(item.artwork).sort(), approved.map(([name]) => name).sort());
    for (const [name, view] of approved) {
      const image = item.artwork[name];
      assert.equal(image.format, view.asset.split(".").pop());
      assert.deepEqual(Buffer.from(image.data, "base64"), readFileSync(join(output, "art", item.profile, view.asset.slice(7))));
    }
  }
  const pgns = pgnDirectory(devices.map(device => ({ messages: deviceMessages(device), related: relatedMessages(device) })));
  assert.equal(files.filter(path => path.endsWith(".html")).length, devices.length + pgns.length + 3);
  const directory = readFileSync(join(output, "pgns/index.html"), "utf8");
  assert.match(directory, /END OF TERMS AND CONDITIONS/);
  for (const { number, name, variants } of pgns) {
    assert.ok(directory.includes(`href="${number}/"`));
    const detail = readFileSync(join(output, `pgns/${number}/index.html`), "utf8");
    assert.ok(detail.includes(`<h1>PGN ${number} · ${name.replaceAll("&", "&amp;")}`), number);
    assert.equal(detail.match(/<table>/g)?.length ?? 0, variants.length);
  }
  assert.ok(!files.some(path => path.includes(".local.") || path.endsWith("specifications.json")));
  const home = readFileSync(join(output, "index.html"), "utf8");
  assert.ok(home.includes('href="./pgns/"'));
  const index = JSON.parse(home.match(/<script id="index" type="application\/json">(.+?)<\/script>/)[1]);
  assert.equal(index.length, devices.length);
  assert.equal(index.find(item => item.id === "epoch-dp12300h").simulation, "Not simulated");
  assert.ok(index.some(item => matches(item, "128267", { simulation: ["Supported"] })));
  for (const device of devices) {
    assert.ok(home.includes(`href="devices/${device.profile}/"`));
    const html = readFileSync(join(output, "devices", device.profile, "index.html"), "utf8");
    assert.match(html, /template=correction\.yml&amp;model=/);
    assert.match(html, /id="specifications"/);
    const messages = deviceMessages(device);
    const related = relatedMessages(device);
    const section = html.match(/<section id="pgns"[^>]*>(.*?)<\/section>/s)?.[1];
    assert.ok(section, device.profile);
    assert.equal(section.includes("No verified PGN numbers"), !messages.length);
    assert.equal(section.match(/class="role-related"/g)?.length ?? 0, related.length);
    assert.equal(section.match(/class="pgn-row"/g)?.length ?? 0, messages.length + related.length);
    for (const { number } of [...messages, ...related]) {
      assert.ok(section.includes(`href="../../pgns/${number}/"`), `${device.profile} → ${number}`);
      const detail = readFileSync(join(output, `pgns/${number}/index.html`), "utf8");
      assert.ok(detail.includes(`href="../../devices/${device.profile}/#pgns"`), `${number} → ${device.profile}`);
    }
    if (device.views?.front?.status === "approved") {
      assert.ok(home.includes(`art/${device.profile}/front.svg`));
      assert.ok(html.includes(`art/${device.profile}/front.svg`));
      assert.ok(!existsSync(join(output, `art/${device.profile}.svg`)));
    }
    assert.doesNotMatch(html, /Photo references/);
    for (const view of Object.values(device.views ?? {})) {
      if (typeof view.referenceUrl === "string") {
        assert.ok(!html.includes(view.referenceUrl.replaceAll("&", "&amp;")), `${device.profile} publishes ${view.referenceUrl}`);
      }
    }
  }
  for (const path of files.filter(name => name.endsWith(".html"))) {
    const html = readFileSync(join(output, path), "utf8");
    assert.doesNotMatch(html, /privatePrice|\[object Object\]|<img src="https?:/);
    for (const [, tag] of html.matchAll(/<a\b([^>]*href="https:\/\/[^"]+"[^>]*)>/g)) {
      assert.match(tag, /target="_blank"/, `${path} keeps off-site links in this window`);
      assert.match(tag, /rel="noopener noreferrer"/, path);
    }
    const page = new URL(path, "https://example.org/marine-equipment-library/");
    for (const [, ref] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const url = new URL(ref, page);
      if (url.origin !== page.origin) continue;
      assert.ok(url.pathname.startsWith("/marine-equipment-library/"), ref);
      const local = url.pathname.slice("/marine-equipment-library/".length).replace(/\/$/, "/index.html") || "index.html";
      assert.ok(existsSync(join(output, local)), `${path} links to missing ${ref}`);
    }
  }
});

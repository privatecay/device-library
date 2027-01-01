import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { catalog, simulations } from "./index.js";
import { matches, matchesPgn, selection } from "./site/shared.js";
import { deviceMessages, pgnDirectory, relatedMessages } from "./site/pgns.js";
import { publicSpecifications } from "./site/publish.js";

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
  const messages = deviceMessages(catalog.manufacturers.CZone.COI);
  assert.deepEqual(messages.find(m => m.number === 127508),
    { number: 127508, roles: ["tx"], notes: ["Battery voltage"], verified: true });
  // Documented but not captured: listed without the mark.
  assert.deepEqual(messages.find(m => m.number === 127505),
    { number: 127505, roles: ["tx"], notes: ["Fluid level"], verified: false });
  const compass = deviceMessages(catalog.manufacturers.Simrad["Precision-9 Compass"]);
  assert.deepEqual(compass.find(m => m.number === 127250),
    { number: 127250, roles: ["tx"], notes: ["Magnetic vessel heading · 20 Hz"], verified: true });
  const display = deviceMessages(catalog.manufacturers.Simrad["NSX 3012UW"]);
  assert.deepEqual(display.find(m => m.number === 127250), { number: 127250, roles: ["rx", "tx"], notes: [], verified: false });
  // Seen leaving a device that only documents receiving it: transmit is added, and proven.
  assert.deepEqual(display.find(m => m.number === 59904).roles.toSorted(), ["rx", "tx"]);
  assert.ok(matchesPgn({ keywords: "pgn127508batterystatus" }, ["127508", "battery"]));
  assert.ok(!matchesPgn({ keywords: "pgn127508batterystatus" }, ["smartshunt"]));
});

test("gateway PGNs stay distinct from native messages", () => {
  const shunt = deviceMessages(catalog.manufacturers["Victron Energy"]["SmartShunt 500A"]);
  assert.deepEqual(shunt.find(m => m.number === 127508).roles, ["gateway"]);
  assert.deepEqual(shunt.find(m => m.number === 127506).roles, ["gateway"]);
  const solar = deviceMessages(catalog.manufacturers["Victron Energy"]["SmartSolar MPPT 100/30"]);
  const orion = deviceMessages(catalog.manufacturers["Victron Energy"]["Orion XS 12/12-50A DC-DC battery charger"]);
  const ip43 = deviceMessages(catalog.manufacturers["Victron Energy"]["Smart IP43 Charger 12/30 (3) 120–240 V"]);
  for (const messages of [solar, orion, ip43]) {
    assert.deepEqual(messages.find(m => m.number === 127508).roles, ["gateway"]);
    if (messages !== ip43) assert.deepEqual(messages.find(m => m.number === 127506).roles, ["gateway"]);
  }
  const proprietary = solar.find(m => m.number === 130900);
  assert.deepEqual(proprietary.roles, ["gateway"]);
  assert.match(proprietary.notes[0], /Digital Yacht/);
  const entry = pgnDirectory([{ messages: solar }]).find(p => p.number === 130900);
  assert.deepEqual(Object.keys(entry), ["number", "name", "variants"]);
  assert.equal(entry.name, "Manufacturer-specific messages");
  const example = deviceMessages({ specifications: { nmea2000: { gatewayPgns: [127508], receivePgns: "NA" } } });
  assert.deepEqual(example, [{ number: 127508, roles: ["gateway"], notes: [], verified: false }]);
  assert.deepEqual(deviceMessages({ specifications: { nmea2000: { gatewayPgns: "NA" } } }), []);
});

test("related fields never establish device support or count as gateway output", () => {
  const device = catalog.manufacturers["Epoch Batteries"].DP12300H;
  const messages = deviceMessages(device);
  const related = relatedMessages(device);
  assert.deepEqual(messages, []);
  assert.deepEqual(related.map(m => m.number), [127506, 127508]);
  assert.ok(related.every(message => !message.verified));
});

test("directory keeps catalog-only numbers without guessing a definition or listing gear", () => {
  const messages = deviceMessages({
    specifications: { network: { supportedPgns: [131071, 131071, "NA", -1, 0, 262144], receivePgns: "NA" } },
  });
  assert.deepEqual(messages, [{ number: 131071, roles: ["native"], notes: [], verified: false }]);
  const entries = pgnDirectory([{ messages }]);
  const unknown = entries.find(e => e.number === 131071);
  assert.deepEqual(unknown, { number: 131071, name: "Message definition unavailable", variants: [] });
  assert.equal(entries.find(e => e.number === 126208).variants.length, 7);
  assert.equal(entries.find(e => e.number === 59392).variants.length, 1);
  assert.ok(!entries.some(e => e.number === 61440));
});

test("static site builds from the library, resolves under a Pages subpath and excludes private files", t => {
  // Exercise the real build without replacing a developer's running preview.
  const dir = mkdtempSync(join(tmpdir(), "device-site-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const name of ["site", "index.js", "package.json", "tags.js", "tags.json", "scripts/build-site.js", "manufacturers"]) {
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
    assert.deepEqual(item.specifications, publicSpecifications(device.specifications));
    assert.doesNotMatch(JSON.stringify(item.specifications), /"(dimensions|cutout|mountingHoles|mountCenters)"/);
    assert.deepEqual(item.simulation, simulations[item.profile] ?? null);
    const approved = Object.entries(device.views ?? {}).filter(([, view]) => view.status === "approved");
    assert.deepEqual(Object.keys(item.artwork).sort(), approved.map(([name]) => name).sort());
    for (const [name, view] of approved) {
      const image = item.artwork[name];
      assert.equal(image.format, view.asset.split(".").pop());
      assert.deepEqual(Buffer.from(image.data, "base64"), readFileSync(join(output, "art", item.profile, view.asset.slice(7))));
    }
  }
  // Generic fixtures stay in the data and feed but are not real equipment, so the website hides them.
  const generic = new Set(Object.values(catalog.manufacturers.Generic).map(device => device.profile));
  const shown = devices.filter(device => !generic.has(device.profile));
  assert.ok(feed.devices.some(item => generic.has(item.profile)));
  const pgns = pgnDirectory(shown.map(device => ({ messages: deviceMessages(device), related: relatedMessages(device) })));
  assert.equal(files.filter(path => path.endsWith(".html")).length, shown.length + pgns.length + 3);
  const directory = readFileSync(join(output, "pgns/index.html"), "utf8");
  assert.match(directory, /END OF TERMS AND CONDITIONS/);
  const main = html => html.match(/<main id="main">(.*?)<\/main>/s)[1];
  const gear = /class="make"><\/span>|href="[./]*devices\/|id="coverage"|data-support|class="pgn-count"|id="tray"/;
  assert.doesNotMatch(directory, gear);
  for (const { number, name, variants } of pgns) {
    assert.ok(directory.includes(`href="${number}/"`));
    const detail = readFileSync(join(output, `pgns/${number}/index.html`), "utf8");
    assert.ok(detail.includes(`<h1>PGN ${number} · ${name.replaceAll("&", "&amp;")}`), number);
    assert.equal(detail.match(/<table>/g)?.length ?? 0, variants.length);
    assert.doesNotMatch(detail, gear, number);
    assert.doesNotMatch(main(detail), /Catalog devices|Related data only/, number);
    for (const [make, models] of Object.entries(catalog.manufacturers)) {
      for (const model of Object.keys(models)) assert.ok(!main(detail).includes(`${make} ${model}`), `${number} lists ${model}`);
    }
  }
  assert.ok(!files.some(path => path.includes(".local.") || path.endsWith("specifications.json")));
  const home = readFileSync(join(output, "index.html"), "utf8");
  assert.ok(home.includes('href="./pgns/"'));
  assert.doesNotMatch(main(home), /class="tags"/, "listing cards carry no tag chips");
  assert.deepEqual([...home.matchAll(/<input name="([a-z]+)"|<select name="([a-z]+)"/g)].map(m => m[1] ?? m[2])
    .filter((name, i, all) => all.indexOf(name) === i).sort(), ["category", "functions", "manufacturer"]);
  const index = JSON.parse(home.match(/<script id="index" type="application\/json">(.+?)<\/script>/)[1]);
  assert.equal(index.length, shown.length);
  assert.ok(index.some(item => matches(item, "128267", { category: ["Sensors"] })));
  for (const id of generic) {
    assert.ok(!home.includes(`href="devices/${id}/"`));
    assert.ok(!existsSync(join(output, "devices", id)));
  }
  for (const device of shown) {
    assert.ok(home.includes(`href="devices/${device.profile}/"`));
    const html = readFileSync(join(output, "devices", device.profile, "index.html"), "utf8");
    assert.match(html, /template=correction\.yml&amp;model=/);
    assert.match(html, /id="specifications"/);
    // Ports sit above the PGNs and specifications.
    assert.ok(html.indexOf('id="ports"') > 0 && html.indexOf('id="ports"') < html.indexOf('id="pgns"'), device.profile);
    assert.equal(html.match(/class="port" id=/g).length, device.specifications.ports.length, device.profile);
    const messages = deviceMessages(device);
    const related = relatedMessages(device).filter(entry => !messages.some(m => m.number === entry.number));
    const section = html.match(/<section id="pgns"[^>]*>(.*?)<\/section>/s)?.[1];
    assert.ok(section, device.profile);
    assert.doesNotMatch(section, /<details/, "every PGN is listed without an expander");
    assert.equal(section.includes("No PGN numbers are documented or captured"), !messages.length);
    assert.equal(section.match(/class="role-related"/g)?.length ?? 0, related.length);
    assert.equal(section.match(/class="pgn-row"/g)?.length ?? 0, messages.length + related.length);
    for (const { number } of [...messages, ...related]) {
      assert.ok(section.includes(`href="../../pgns/${number}/"`), `${device.profile} → ${number}`);
    }
    const captured = messages.filter(message => message.verified).length;
    assert.equal(section.match(/class="role-(tx|gateway)">[^<]*<svg class="verified-mark"/g)?.length ?? 0, captured);
    if (!device.specifications.nmea2000?.verified) assert.doesNotMatch(main(html), /verified-mark/, device.profile);
    const card = home.match(new RegExp(`<article data-id="${device.profile}".*?</article>`, "s"))[0];
    assert.equal(card.includes("verified-mark"), captured > 0, device.profile);
    if (device.views?.front?.status === "approved") {
      assert.ok(home.includes(`art/${device.profile}/front.svg`));
      assert.ok(html.includes(`art/${device.profile}/front.svg`));
    }
    assert.doesNotMatch(html, /Photo references/);
    for (const view of Object.values(device.views ?? {})) {
      if (typeof view.referenceUrl === "string") {
        assert.ok(!html.includes(view.referenceUrl.replaceAll("&", "&amp;")), `${device.profile} publishes ${view.referenceUrl}`);
      }
    }
  }
  // Nothing a visitor receives talks about simulation or lists product dimensions.
  for (const path of files.filter(name => /\.(html|css)$|^(app|shared)\.js$/.test(name))) {
    // "Simulate Mode" is the name of an Airmar message in the CANboat reference, not our concept.
    const text = readFileSync(join(output, path), "utf8").replaceAll("Simulate Mode", "");
    assert.doesNotMatch(text, /simulat/i, path);
    assert.doesNotMatch(text, /More PGNs/, path);
    if (path.startsWith("pgns")) continue;
    assert.doesNotMatch(text, /Overall (width|height|depth|diameter)|Case (width|height|depth)|>Dimensions<|>Cutout</i, path);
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

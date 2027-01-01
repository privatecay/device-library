import assert from "node:assert/strict";
import { test } from "node:test";
import { catalog } from "./index.js";
import { isRemotePhoto } from "./site/shared.js";
import { formatUnits, renderNotices, renderSpecs } from "./site/specs.js";

const devices = Object.values(catalog.manufacturers).flatMap(Object.values);

test("all catalog records render readable technical details with reachable citations", () => {
  for (const device of devices) {
    const html = renderSpecs(device);
    assert.match(html, /id="references"/);
    if (device.specifications !== "NA") assert.match(html, /<details open><summary>/);
    assert.doesNotMatch(html, /<img|<h1|undefined|NaN|\[object Object\]|sourceIds|notApplicable|modelConfirmed|simulatedPGNs/);
    assert.doesNotMatch(html, /href="(?!#|https:\/\/|\.\.\/\.\.\/pgns\/\d+\/")/);
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes(`id="${id}"`));
    for (const [, tag] of html.matchAll(/<a\b([^>]*href="https:\/\/[^"]+"[^>]*)>/g)) {
      assert.match(tag, /target="_blank"/);
      assert.match(tag, /rel="noopener noreferrer"/);
    }
    if (device.specifications === "NA") {
      assert.match(html, /Only a catalog summary/);
      assert.doesNotMatch(html, /data-imperial/);
    } else {
      assert.match(html, /Product identity/);
      for (const source of Object.values(device.sources)) {
        const published = source.url.replaceAll("&", "&amp;");
        if (isRemotePhoto(source.url)) assert.ok(!html.includes(`href="${published}"`), device.profile);
        else assert.ok(html.includes(published), device.profile);
        for (const [key, value] of Object.entries(source)) {
          if (key.endsWith("Url") && isRemotePhoto(value)) {
            assert.ok(!html.includes(`href="${value.replaceAll("&", "&amp;")}"`), device.profile);
          }
        }
      }
    }
    if (!device.specifications.serviceAlert) assert.equal(renderNotices(device), "");
  }
});

test("separate service notice preserves scope, action, required part and both authorities", () => {
  const device = {
    sources: {
      alert: { title: "Service bulletin", url: "https://example.org/alert" },
      recall: { title: "Recall", url: "https://example.org/recall" },
    },
    specifications: {
      serviceAlert: {
        sourceIds: ["alert", "recall"], bulletin: "TEST-123",
        applicability: "Affected units only", action: "Stop using an affected unit",
        requiredPartForAffectedUnits: "PART-456",
      },
      electrical: { conditions: "Do not apply as a general recommendation" },
    },
  };
  const html = renderNotices(device);
  assert.match(html, /TEST-123/);
  assert.match(html, /Affected units only/);
  assert.match(html, /Stop using an affected unit/);
  assert.match(html, /PART-456/);
  assert.ok(html.includes(device.sources.alert.url) && html.includes(device.sources.recall.url));
  assert.doesNotMatch(html, /<details/);
  assert.match(renderSpecs(device), /Do not apply as a general recommendation/);
});

test("documented PGNs, missing values and conflicting claims stay distinct, without dimensions", () => {
  const html = renderSpecs(catalog.manufacturers.CZone.COI);
  assert.match(html, /Native transmit PGN fields.*href="\.\.\/\.\.\/pgns\/127505\/".*Fluid level/s);
  assert.doesNotMatch(html, /<summary>Dimensions|<dt>(Overall depth|Depth candidates)</);
  assert.match(html, /pgns\/127505\/[^>]*>127505<\/a><\/dt>/);
  assert.match(html, /pgns\/127508\/[^>]*>127508<\/a><svg class="verified-mark"/);
  assert.doesNotMatch(renderSpecs(catalog.manufacturers.Airmar["220WX"]), /verified-mark/);
  assert.match(renderSpecs(catalog.manufacturers["Epoch Batteries"].DP12300H), /Not applicable/);
  assert.match(html, /Unverified/);
  assert.match(html, /Not published/);
  const nsx = renderSpecs(catalog.manufacturers.Simrad["NSX 3012UW"]);
  assert.match(nsx, /Native receive PGNs.*pgns\/59392\/.*Native transmit PGNs.*pgns\/60160\//s);
  assert.match(nsx, /1920 × 720 px/);
  assert.doesNotMatch(nsx, /<summary>Dimensions|<dt>(Overall width|Cutout|Panel thickness)</);
  assert.match(renderSpecs(catalog.manufacturers["Epoch Batteries"].DP12300H), /Weight/);
});

test("only transmit claims that were captured carry the verified mark", () => {
  const html = renderSpecs(catalog.manufacturers.Simrad["NSX 3012UW"]);
  const [, receive, transmit] = html.match(/Native receive PGNs<\/dt><dd>(.*?)<\/dd>.*?Native transmit PGNs<\/dt><dd>(.*?)<\/dd>/s);
  assert.doesNotMatch(receive, /verified-mark/);
  assert.match(transmit, /pgns\/129025\/[^>]*>129025<\/a><svg class="verified-mark"/);
  assert.match(transmit, /pgns\/130306\/[^>]*>130306<\/a>, /); // Documented, not captured.
  const compass = renderSpecs(catalog.manufacturers.Simrad["Precision-9 Compass"]);
  assert.match(compass, /title="Vessel Heading">127250<\/a><svg class="verified-mark"/);
});

test("convert only whole metric quantities; leave standards and compound units intact", () => {
  assert.equal(formatUnits("300 mm", false), "300 mm");
  assert.equal(formatUnits("300 mm", true), "11.81 in");
  assert.equal(formatUnits("2.45 kg", true), "5.4 lb");
  assert.equal(formatUnits("-10–40 °C", true), "14–104 °F");
  assert.equal(formatUnits("≤25.4 mm", true), "≤1 in");
  for (const text of ["NA", "1/2-14 NPT", "M8 × 1.25 mm", "1 mm pitch", "16 mm²", "20 g", "1 mV/°C"]) {
    assert.equal(formatUnits(text, true), text);
  }
});

test("preserve strict bounds, zeroes, delta temperatures and untrusted text safely", () => {
  const html = renderSpecs({
    specifications: { limits: {
      temperatureDifference: { max: 5, exclusiveMax: true, unit: "°C", conditions: "<script> & \"test\"" },
      delay: { min: 0, max: 1, step: 0.5, default: 0, unit: "s" },
      "<img>": { value: 1, unit: "V", sourceIds: ["bad"] }
    } },
    sources: { bad: { title: '"><img>', url: "javascript:alert(1)", wiringUrl: "http://example.org" } }
  });
  assert.match(html, /&lt;<span data-imperial="9 °F">5 °C<\/span>/);
  assert.match(html, /0–1 s · Step: 0.5 s · Default: 0 s/);
  assert.match(html, /&lt;script&gt; &amp; &quot;test&quot;/);
  assert.doesNotMatch(html, /<script|<img|javascript:|http:/);
});

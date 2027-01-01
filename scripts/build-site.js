import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { catalog, simulations } from "../index.js";
import { metadata } from "../site/metadata.js";
import { catalogPage, comparePage, detailPage, pgnIndexPage, pgnDetailPage } from "../site/pages.js";
import { pgnDirectory } from "../site/pgns.js";
import { formatUnits } from "../site/specs.js";
import { publicSpecifications } from "../site/publish.js";

const root = new URL("../", import.meta.url);
const out = new URL("dist/", root);
function write(path, content) {
  const file = new URL(path, out);
  mkdirSync(new URL(".", file), { recursive: true });
  writeFileSync(file, content);
}

// Publish an allowlist, never the working tree, private quotes, or reference photographs.
function gallery(device, folder) {
  const files = [];
  for (const [view, entry] of Object.entries(device.views ?? {})) {
    const { asset, status, alt, creator, permission, referenceUrl, sourceIds } = entry;
    if (status !== "approved") continue;
    if (![asset, alt, creator, permission, entry.orientation].every(s => typeof s === "string" && s.trim() && s !== "NA") ||
        !URL.canParse(referenceUrl) || new URL(referenceUrl).protocol !== "https:" ||
        !sourceIds?.length || !sourceIds.every(id => device.sources?.[id]?.url)) {
      throw new Error(`${device.profile}/${view}: approved artwork requires photo provenance, attribution and review details`);
    }
    if (!/^images\/[a-z0-9-]+\.(svg|webp|png|jpg)$/.test(asset)) throw new Error(`Invalid asset: ${asset}`);
    const file = `art/${device.profile}/${asset.slice(7)}`;
    write(file, readFileSync(new URL(asset, folder)));
    files.push({ view, file, alt });
  }
  return files.sort((a, b) => Number(b.view === "front") - Number(a.view === "front"));
}

rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const file of ["theme.js", "style.css", "specs.css", "app.js", "shared.js", "brand.svg"]) {
  copyFileSync(new URL(`site/${file}`, root), new URL(file, out));
}

const library = new URL("manufacturers/", root);
const items = [];
const devices = [];
const ids = new Set();
for (const path of readdirSync(library, { recursive: true })) {
  if (!/^[a-z0-9-]+[/\\][a-z0-9-]+[/\\]device\.json$/.test(path)) continue;
  const file = new URL(path, library);
  const { manufacturer, model } = JSON.parse(readFileSync(file, "utf8"));
  const device = catalog.manufacturers[manufacturer][model];
  const id = device.profile;
  if (!/^[a-z][a-z0-9-]*$/.test(id) || ids.has(id)) throw new Error(`Invalid or duplicate profile: ${id}`);
  ids.add(id);
  const data = metadata(manufacturer, model, device);
  const images = gallery(device, new URL(".", file));
  // One atomic download for offline labs. Only include reviewed, published
  // artwork, not source URLs, the working tree or the site's JavaScript.
  const artwork = Object.fromEntries(images.filter(image => device.views?.[image.view]?.status === "approved")
    .map(({ view, file }) => [view, {
      format: file.split(".").pop(), data: readFileSync(new URL(file, out)).toString("base64"),
    }]));
  const { profile, description, functions, protocols, simulatedPGNs } = device;
  devices.push({
    manufacturer, model, profile, description, functions, protocols, simulatedPGNs,
    specifications: publicSpecifications(device.specifications), simulation: simulations[id] ?? null, artwork,
  });
  // Generic fixtures are not real equipment. They stay in the data and feed, not on the website.
  if (manufacturer === "Generic") continue;
  const front = images.find(image => image.view === "front");
  const imperial = Object.fromEntries(Object.entries(data.facts).map(([label, text]) => [label, formatUnits(text, true)]));
  items.push({
    ...data, id, manufacturer, model, imperial, gallery: images, image: front?.file, alt: front?.alt,
    functions: device.functions, protocols: device.protocols,
    alert: Boolean(device.specifications?.serviceAlert && device.specifications.serviceAlert !== "NA"),
  });
}

const feed = JSON.stringify({ version: 1, revision: process.env.GITHUB_SHA || "local", devices });
if (Buffer.byteLength(feed) > 8 * 1024 * 1024) throw new Error("Lab feed exceeds the 8 MiB client limit");
write("lab-catalog.json", feed);

// Start with a spread of illustrated equipment, then group by make and model.
const featured = ["navigation", "battery", "multisensor", "wind", "yacht-devices-ydeg-04", "switch"];
const rank = id => featured.includes(id) ? featured.indexOf(id) : featured.length;
items.sort((a, b) => rank(a.id) - rank(b.id) || a.manufacturer.localeCompare(b.manufacturer, "en") ||
  a.model.localeCompare(b.model, "en", { numeric: true }));
write("index.html", catalogPage(items));
write("compare/index.html", comparePage(items));
for (const item of items) {
  const device = catalog.manufacturers[item.manufacturer][item.model];
  write(`devices/${item.id}/index.html`, detailPage(item, device, items));
}
const entries = pgnDirectory(items);
const license = readFileSync(new URL("site/canboat-license.txt", root), "utf8");
write("pgns/index.html", pgnIndexPage(entries, items, license));
for (const entry of entries) {
  write(`pgns/${entry.number}/index.html`, pgnDetailPage(entry, items));
}
console.log(`Built the catalog, comparison, PGN directory, ${items.length} device pages and ${entries.length} PGN pages in dist/`);

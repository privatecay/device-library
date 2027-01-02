import { isRemotePhoto, offsite, verifiedMark } from "./shared.js";
import { isSizeField, publicSpecifications } from "./publish.js";
import { pgnFields, pgnList, pgnName, validPgn } from "./pgns.js";

const escape = value => String(value).replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[c]);

const units = {
  mm: ["in", 1 / 25.4], cm: ["in", 1 / 2.54], m: ["ft", 1 / 0.3048],
  kg: ["lb", 1 / 0.45359237], "°C": ["°F", 1.8], "N·m": ["lbf·ft", 0.737562149],
  L: ["US gal", 1 / 3.785411784], "L/min": ["US gal/min", 1 / 3.785411784],
  kPa: ["psi", 1 / 6.894757293]
};

// Only convert complete quantities, never numbers embedded in part names or source prose.
export function formatUnits(text, imperial, difference = false) {
  if (!imperial || typeof text !== "string") return text;
  const match = /^([<>≤≥]=?\s*)?([+−-]?\d+(?:\.\d+)?)(?:\s*[–-]\s*([+−-]?\d+(?:\.\d+)?))?\s*(\S+)$/.exec(text);
  if (!match || !Object.hasOwn(units, match[4])) return text;
  const [, prefix = "", from, to, unit] = match;
  const [symbol, scale] = units[unit];
  function convert(number) {
    const n = Number(number.replace("−", "-")) * scale + (unit === "°C" && !difference ? 32 : 0);
    return Number(Math.abs(n) < 1 ? n.toPrecision(3) : n.toFixed(2));
  }
  return `${prefix}${convert(from)}${to ? `–${convert(to)}` : ""} ${symbol}`;
}

const names = {
  sku: "SKU", mpn: "MPN", gtin12: "GTIN-12", veDirect: "VE.Direct", wifi: "Wi-Fi",
  nmea2000: "NMEA 2000", proGrade: "ProGrade", pgn: "PGN", pgns: "Native PGNs",
  transmittedPgnFields: "Native transmit PGN fields", transmit: "Native transmit PGNs",
  receivedPgnFields: "Native receive PGN fields", receive: "Native receive PGNs",
  gatewayPgns: "PGNs via gateway", gatewayPgnFields: "PGN fields via gateway",
  relatedPgnFields: "Related PGN fields (reference only, support unverified)",
  pgnFields: "PGN fields", pgnUpdateRates: "PGN update rates", nativePgns: "Native PGNs",
  supportedPgns: "Native PGNs (direction unspecified)",
  transmitPgns: "Native transmit PGNs", receivePgns: "Native receive PGNs", status: "Catalog status",
  notPublished: "Not published", notApplicable: "Not applicable", modelConfirmed: "Model confirmed"
};

function label(key) {
  if (Object.hasOwn(names, key)) return names[key];
  const words = key.replace(/([a-z])([A-Z0-9])/g, "$1 $2").replace(/(\d)Vac$/, "$1 V AC")
    .split(" ").map(word => /^(ac|dc|pv|rms|led|nmea|pgn|usb|gps|can|bms|dsp|gnd|ssb|soc|ant)$/i.test(word)
      ? word.toUpperCase() : word === "Ids" ? "IDs" : word.length === 1 ? word : word.toLowerCase());
  const title = words.join(" ").replace(/v33$/, "(v3.3)").replace(/60c$/, "60 °C");
  return title.charAt(0).toUpperCase() + title.slice(1);
}

function link(url, title) {
  if (!/^https:\/\//i.test(url) || !URL.canParse(url) || isRemotePhoto(url)) return escape(title);
  return offsite(url, escape(title));
}

function citations(ids, sources) {
  if (!ids?.length) return "";
  const keys = Object.keys(sources);
  return ` <span class="spec-cites">${ids.map(id => {
    const n = keys.indexOf(id) + 1;
    if (!n) return escape(label(id));
    const title = escape(sources[id].title);
    return `<a href="#source-${n}" title="${title}" aria-label="Source ${n}: ${title}">[${n}]</a>`;
  }).join(" ")}</span>`;
}

function scalar(value) {
  if (value === "NA") return '<span class="spec-na">NA</span>';
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (["notApplicable", "notPublished", "modelConfirmed", "unverified", "published"].includes(value)) return label(value);
  return escape(value);
}

function measurement(key, record, sources) {
  const { unit, value, values, min, max, exclusiveMin, exclusiveMax, operator = "",
    nominal, step, default: preset, width, height, conditions, original, sourceIds, ...extra } = record;
  function amount(number) {
    const text = unit === "1" ? String(number) : `${number} ${unit}`;
    const alt = formatUnits(text, !/thread/i.test(key), /difference/i.test(key));
    return alt === text ? escape(text) : `<span data-imperial="${escape(alt)}">${escape(text)}</span>`;
  }
  const parts = [];
  if (value != null) parts.push(escape(operator) + amount(value));
  if (values) parts.push(values.map(amount).join(", "));
  if (width != null && height != null) parts.push(amount(`${width} × ${height}`));
  if (min != null && max != null && !exclusiveMin && !exclusiveMax) {
    parts.push(amount(`${min}–${max}`));
  } else {
    if (min != null) parts.push((exclusiveMin ? "&gt;" : "≥") + amount(min));
    if (max != null) parts.push((exclusiveMax ? "&lt;" : "≤") + amount(max));
  }
  if (nominal != null) parts.push(`Nominal: ${amount(nominal)}`);
  if (step != null) parts.push(`Step: ${amount(step)}`);
  if (preset != null) parts.push(`Default: ${amount(preset)}`);
  return `<strong>${parts.join(" · ")}</strong>${citations(sourceIds, sources)}`
    + (conditions ? `<div>${escape(conditions)}</div>` : "")
    + (original ? `<small>As published: ${escape(original)}</small>` : "")
    + fields(extra, sources);
}

// Numbers this device was captured sending, for the record being rendered.
let captured = new Set();
// Only claims about what a device sends can carry the mark; receive lists never do.
const sends = /^(transmit|transmittedPgnFields|transmitPgns|supportedPgns|gatewayPgns|gatewayPgnFields)$/i;

function pgnLink(number, sent = false) {
  if (!validPgn(number)) return scalar(number);
  const link = `<a href="../../pgns/${number}/" title="${escape(pgnName(number))}">${number}</a>`;
  return sent && captured.has(number) ? `<span class="verified-pgn">${link}${verifiedMark()}</span>` : link;
}

function row(title, content, wide = false, isPgn = false, sent = false) {
  return `<div${wide ? ' class="spec-group"' : ""}><dt>${isPgn ? pgnLink(Number(title), sent) : escape(title)}</dt><dd>${content}</dd></div>`;
}

function fields(record, sources, parent = "", sent = false) {
  const { sourceIds, ...items } = record;
  const rows = Object.entries(items).map(([key, value]) => {
    const item = Array.isArray(value) ? value[0] : value;
    const isPgn = (pgnFields.test(parent) || parent === "relatedPgnFields") && validPgn(Number(key));
    return row(label(key), render(value, sources, key, sent || sends.test(key)),
      typeof item === "object" && !item.unit, isPgn, sent);
  }).join("");
  const refs = citations(sourceIds, sources);
  return (refs ? `<small>Sources:${refs}</small>` : "") + (rows ? `<dl>${rows}</dl>` : "");
}

function render(value, sources, key, sent = false) {
  if (Array.isArray(value)) {
    if (!value.length) return '<span class="spec-empty">None assigned</span>';
    if (pgnList.test(key)) return value.map(n => pgnLink(n, sent)).join(", ");
    const ordered = key === "pins" || key === "outputByPinStartingAtOne";
    if (!ordered && value.every(item => typeof item !== "object")) return value.map(scalar).join(", ");
    const tag = ordered ? "ol" : "ul";
    return `<${tag}>${value.map(item => `<li>${render(item, sources, key, sent)}</li>`).join("")}</${tag}>`;
  }
  if (/^pgn$/i.test(key) && validPgn(value)) return pgnLink(value, sent);
  if (typeof value !== "object") return scalar(value);
  if (value.unit) return measurement(key, value, sources);
  // `transmit` records carry their number in a nested `pgn` key.
  return fields(value, sources, key, sent);
}

function references(sources) {
  const entries = Object.values(sources).map((source, i) => {
    const { url, title, publisher, revision, documentNumber, accessed, host, section, evidence } = source;
    const meta = [publisher, documentNumber, revision, host, accessed && `Accessed ${accessed}`].filter(Boolean);
    const links = Object.entries(source).filter(([key, target]) => key.endsWith("Url") && !isRemotePhoto(target))
      .map(([key, target]) => link(target, label(key.slice(0, -3))));
    return `<li id="source-${i + 1}"><strong>${link(url, title)}</strong>
      <small>${meta.map(escape).join(" · ")}</small>
      ${section ? link(section, section.startsWith("https://") ? "Source section" : section) : ""}
      ${evidence ? `<div>${escape(evidence)}</div>` : ""}${links.length ? `<div>${links.join(" · ")}</div>` : ""}</li>`;
  }).join("");
  return `<section id="references"><h2>Manuals and references</h2>
    ${entries ? `<ol>${entries}</ol>` : "<p>No references recorded.</p>"}</section>`;
}

export function renderNotices({ specifications, sources = {} }) {
  const alert = specifications?.serviceAlert;
  if (!alert || alert === "NA") return "";
  const { sourceIds = [], ...warning } = alert;
  const links = sourceIds.map(id => sources[id]).filter(Boolean).map(s => link(s.url, s.title));
  return `<aside class="spec-notice"><h2>Service alert</h2>${fields(warning, sources)}
    ${links.join(" · ")}</aside>`;
}

const list = values => Array.isArray(values) ? values : [];

export function renderPorts({ specifications, sources = {}, protocols = [] }) {
  const ports = list(specifications?.ports);
  if (!ports.length) return "";
  captured = new Set();
  const items = publicSpecifications({ ports }).ports.map(port => {
    const { name, connector, quantity, protocols: carried, viaGateway = [], carries, sourceIds, basis, details,
      messageFormats = [] } = port;
    const count = quantity === "NA" ? "Quantity NA" : quantity > 1 ? `× ${quantity}` : "";
    const chips = carried === "NA" ? [scalar("NA")] : [
      ...carried.map(protocol => `<span>${escape(protocol)}</span>`),
      ...viaGateway.map(protocol => `<span>${escape(protocol)} via gateway</span>`),
    ];
    return `<div class="port" id="port-${escape(port.id)}">
      <div><h3>${escape(name)}</h3><small>Connector: ${scalar(connector)}</small>${count ? `<small>${count}</small>` : ""}</div>
      <div><p>${scalar(carries)}</p>
        <div class="protocols">${chips.join("") || '<span class="none">No data protocol</span>'}${citations(sourceIds, sources)}</div>
        ${basis === "capture" ? `<p class="capture">${verifiedMark()} Established by a captured log</p>` : ""}
        ${messageFormats.map(format =>
          `<p class="capture">Seen in a captured log: ${escape(format.name)}. ${escape(format.scope)}</p>`).join("")}
        ${details ? `<details><summary>Pinout and limits</summary>${render(details, sources, "details")}</details>` : ""}
      </div></div>`;
  }).join("");
  return `<section id="ports" class="ports"><h2>Ports (${ports.length})</h2>
    ${protocols.length ? `<p class="protocol-line">Protocols: ${protocols.map(escape).join(" · ")}</p>` : ""}
    <div class="port-list">${items}</div></section>`;
}

export function renderSpecs(device) {
  const { specifications = "NA", identity, sources = {}, gaps = [] } = device;
  const summaryOnly = specifications === "NA";
  const { sourceIds, serviceAlert, ports, ...groups } = summaryOnly ? {} : publicSpecifications(specifications);
  // Ports have their own section, and the captured list is shown with the PGNs.
  if (groups.nmea2000) {
    const { verified, ...documented } = groups.nmea2000;
    groups.nmea2000 = documented;
    if (!Object.keys(documented).length) delete groups.nmea2000;
  }
  captured = new Set(specifications?.nmea2000?.verified?.transmitPgns ?? []);
  const sections = Object.entries(groups).map(([key, value], index) =>
    `<details${index === 0 ? " open" : ""}><summary>${escape(label(key))}</summary>${render(value, sources, key)}</details>`
  ).join("");
  const open = gaps.filter(gap => !isSizeField(gap.field));
  const issues = open.map(({ field, status, reason, sourceIds, value }) => {
    const title = field.replace(/^specifications\./, "").split(".").map(label).join(" › ");
    return row(title, `<strong>${escape(label(status))}</strong>${value != null ? ` · ${scalar(value)}` : ""}
      ${citations(sourceIds, sources)}<div>${escape(reason)}</div>`);
  }).join("");
  return `<section class="specs" id="specifications"><h2>Technical specifications</h2>
    ${summaryOnly ? `<p>${scalar("NA")} Only a catalog summary is available. Native PGNs and installation ratings are not established.</p>`
      : `<p>NA means unavailable. Check the exact revision and manufacturer instructions before installation. Converted values are rounded.
          ${issues ? '<a href="#gaps">Review research gaps</a>' : ""}</p>`}
    ${identity?.scope ? `<p>${escape(identity.scope)}</p>` : ""}
    ${identity ? `<details><summary>Product identity</summary>${fields(identity, sources)}</details>` : ""}
    ${sourceIds?.length ? `<p>Specification sources:${citations(sourceIds, sources)}</p>` : ""}${sections}
    ${issues ? `<details id="gaps"><summary>Research gaps and qualifications (${open.length})</summary><dl>${issues}</dl></details>` : ""}
    ${references(sources)}</section>`;
}

import { esc, icon, legend, offsite, verifiedMark } from "./shared.js";
import { pgnName, roles, transports, version } from "./pgns.js";

const hex = number => `0x${number.toString(16).toUpperCase().padStart(5, "0")}`;
// `proven` is the one role a captured log confirms; it carries the verified mark.
const badges = (keys, proven) => `<span class="roles">${keys.map(key =>
  `<span class="role-${key}">${roles[key]}${key === proven ? verifiedMark() : ""}</span>`).join("")}</span>`;
const count = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;

// Plain-language context for common messages whose reference only lists fields.
const summaries = {
  127250: "Reports the direction the bow points. The reference field distinguishes true heading from magnetic heading.",
  127251: "Reports how quickly the vessel’s heading is changing.",
  127252: "Reports vertical vessel motion and the delay associated with the measurement.",
  127257: "Describes vessel orientation using yaw, pitch and roll.",
  127488: "Carries fast-changing readings for one engine, including engine speed, boost pressure and tilt or trim.",
  127489: "Reports operating conditions for one engine, including oil pressure, temperature, fuel rate, hours and status flags.",
  127501: "Reports the states of up to 28 indicators in a switch bank. This is a status message, not a switching command.",
  127505: "Identifies a tank and fluid type, with the measured fill level and tank capacity.",
  127508: "Reports voltage, current and temperature for a battery instance. A device may supply only some of these readings.",
  128259: "Reports vessel speed relative to the water or ground and identifies the water speed measurement type.",
  128267: "Reports depth below the transducer. The offset can relate that reading to the waterline or keel.",
  129026: "Reports course over ground (COG) and speed over ground (SOG). Course describes motion, not where the bow points.",
  129284: "Describes progress toward a waypoint, including distance, bearing, estimated arrival and closing speed.",
  130306: "Reports wind speed and angle. The reference field tells the receiver how to interpret the angle and wind measurement.",
  130312: "Identifies a temperature source and reports its measured temperature and optional setpoint.",
  130314: "Reports a pressure reading along with its source and sensor instance.",
  130316: "Reports a measured temperature and optional setpoint using an extended measurement range.",
};

function messageRow({ number, roles: list, notes, verified }) {
  return `<a class="pgn-row" href="../../pgns/${number}/"><span class="pgn-id">${number}</span>
      <span><strong>${esc(pgnName(number))}</strong>${notes.map(note => `<small>${esc(note)}</small>`).join("")}</span>
      ${badges(list, verified && (list.includes("tx") ? "tx" : "gateway"))}${icon("arrow")}</a>`;
}

export function productPgns({ messages, related, pgnScope, firmware }) {
  const seen = messages.some(message => message.verified);
  const extra = related.filter(entry => !messages.some(message => message.number === entry.number));
  return `<section id="pgns" class="product-pgns">
    <div class="row"><h2>NMEA 2000 PGNs${messages.length ? ` (${messages.length})` : ""}</h2><a class="link" href="../../pgns/">All PGNs ${icon("arrow")}</a></div>
    ${seen ? `${legend()}<p class="note">Captured from firmware ${esc(firmware.join(", "))}. A capture confirms only what this unit sent while it was logged.</p>` : ""}
    ${pgnScope ? `<p class="note">${esc(pgnScope)}</p>` : ""}
    ${messages.length ? `<div class="pgn-list">${messages.map(messageRow).join("")}</div>` :
      '<p class="note">No PGN numbers are documented or captured for this model.</p>'}
    ${extra.length ? `<p class="note">These standard fields describe related data. They do not confirm that the device or a gateway sends or receives these messages.</p>
      <div class="pgn-list">${extra.map(messageRow).join("")}</div>` : ""}
  </section>`;
}

function credit(base) {
  const source = offsite(`https://github.com/canboat/canboat/tree/v${version}`, `CANboat v${version} ${icon("external")}`);
  return `<p class="pgn-credit">Message definitions adapted from ${source} · <a href="${base}#license">Apache 2.0 license</a>.
    This community reference is not the official NMEA standard.</p>`;
}

function directoryRow({ number, name, variants }) {
  const formats = [...new Set(variants.map(v => transports[v.transport]))];
  const keywords = new Set([`PGN ${number}`, hex(number), name, ...formats]);
  for (const v of variants) {
    keywords.add(v.name);
    for (const field of v.fields) keywords.add(field.name);
  }
  const brands = [...new Set(variants.filter(v => v.name.includes(":")).map(v => v.name.split(":")[0]))];
  const variantNames = [count(variants.length, "variant"), ...brands.slice(0, 3)].join(" · ");
  return `<a class="pgn-row" href="${number}/" data-keywords="${esc([...keywords].join(" "))}">
    <span class="pgn-id">${number}</span>
    <span><strong>${esc(name)}</strong>${variants.length > 1 ? `<small>${esc(variantNames)}</small>` : ""}</span>
    <span class="pgn-format">${formats.join(" / ") || "NA"}</span>${icon("arrow")}</a>`;
}

export function directoryContent(entries, license) {
  return `<section class="page-head"><div class="wrap">
    <h1>NMEA 2000 PGNs</h1>
    <p>${entries.length} parameter group numbers</p>
    <label class="search">${icon("search")}
      <input type="search" id="search" aria-label="Search PGNs" placeholder="Search by PGN, message or field…"><kbd>/</kbd>
    </label>
  </div></section>
  <section class="wrap detail directory" aria-labelledby="pgn-count">
    <div class="row toolbar"><h2 id="pgn-count" aria-live="polite">${count(entries.length, "PGN")}</h2></div>
    <div class="pgn-list" id="pgn-list">${entries.map(directoryRow).join("")}</div>
    <div class="empty" id="none" hidden><h2>No matching PGNs</h2>
      <p>Try a different number, name or field.</p><button class="btn" id="clear">Clear search</button></div>
    ${credit("")}
    <details id="license"><summary>CANboat attribution and license</summary><pre>${esc(license)}</pre></details>
  </section>`;
}

function messageLayout(variant) {
  const { description, bytes, minimumBytes, interval, irregular, fields, priority, transport, complete } = variant;
  const size = bytes != null ? `${bytes} bytes` : minimumBytes ? `Variable (min. ${minimumBytes} bytes)` : "Variable";
  const time = interval != null ? `${interval} ms` : irregular ? "Irregular" : "NA";
  return `${description ? `<p>${esc(description)}</p>` : ""}
    <dl class="facts">
      <div><dt>Transport</dt><dd>${esc(transports[transport])}</dd></div>
      <div><dt>Payload</dt><dd>${size}</dd></div>
      <div><dt>Priority</dt><dd>${priority ?? "NA"}</dd></div>
      <div><dt>Reference interval</dt><dd>${time}</dd></div>
    </dl>
    ${complete ? "" : '<p class="note">CANboat marks this definition as incomplete.</p>'}
    <div class="scroll" tabindex="0" role="region" aria-label="${esc(variant.name)} fields">
      <table><thead><tr><th scope="col">Field</th><th scope="col">Type</th><th scope="col">Bits</th>
        <th scope="col">Unit</th><th scope="col">Resolution</th></tr></thead>
      <tbody>${fields.map(field => `<tr><th scope="row">${esc(field.name)}${field.match != null ? ` = ${esc(field.match)}` : ""}</th>
        <td>${esc(field.type.replaceAll("_", " ").toLowerCase())}</td><td>${field.bits ?? "—"}</td>
        <td>${esc(field.unit ?? "—")}</td><td>${field.resolution ?? "—"}</td></tr>`).join("")}</tbody></table>
    </div>`;
}

export function pgnContent({ number, name, variants }) {
  const layoutTitle = variants.length > 1 ? `Message variants (${variants.length})`
    : variants.length && variants[0].name !== name ? `Message fields · ${variants[0].name}` : "Message fields";
  return `<div class="wrap detail pgn-detail">
    <div class="row crumbs"><a id="pgn-return" href="../">${icon("back")}PGN directory</a>
      <button class="link" id="share">${icon("share")} Copy link</button></div>
    <div class="make">NMEA 2000 · ${hex(number)}</div>
    <h1>PGN ${number} · ${esc(name)}</h1>
    ${summaries[number] ? `<p class="note">${esc(summaries[number])}</p>` : ""}
    ${variants.length ? `<section class="layouts"><h2>${esc(layoutTitle)}</h2>
      <p class="note">Field units and intervals are from the reference. Device rates and supported fields can differ.</p>
      ${variants.length === 1 ? messageLayout(variants[0]) :
        variants.map(v => `<details><summary>${esc(v.name)}</summary>${messageLayout(v)}</details>`).join("")}
    </section>` : ""}
    ${variants.length ? credit("../") : '<p class="note">The local CANboat reference has no field definition for this number.</p>'}
  </div>`;
}

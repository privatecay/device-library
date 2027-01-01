import { esc, icon, illustration, legend, offsite, verifiedMark, VERIFIED } from "./shared.js";
import { formatUnits, renderNotices, renderPorts, renderSpecs } from "./specs.js";
import { tags } from "../tags.js";
import { directoryContent, pgnContent, productPgns } from "./pgn-pages.js";

const repo = "https://github.com/privatecay/marine-equipment-library";
const submit = `${repo}/issues/new?template=new-device-request.md`;
const option = text => `<option>${esc(text)}</option>`;
const unique = (items, key) => [...new Set(items.flatMap(item => item[key]))]
  .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

function page(view, title, description, items, content) {
  const base = { catalog: "./", compare: "../", device: "../../", pgns: "../", pgn: "../../" }[view];
  const section = { device: "catalog", pgn: "pgns" }[view] ?? view;
  const index = items.map(item => {
    const { id, manufacturer, model, keywords, category, functions, protocols, kind, alert, image, alt, facts, imperial } = item;
    const baseItem = { id, manufacturer, model };
    if (view === "catalog") return { ...baseItem, keywords, category, functions };
    if (view !== "compare") return baseItem;
    const sent = item.messages.filter(message => message.roles.some(role => role !== "rx"))
      .map(({ number, verified }) => ({ number, verified }));
    return { ...baseItem, category, kind, functions, protocols, ports: item.ports, sent, alert, image, alt, facts, imperial };
  });
  const reference = view === "pgns" || view === "pgn";
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${esc(description)}">
  <meta name="theme-color" content="#f6f6f7">
  <title>${esc(title)} · PrivateCay</title>
  <link rel="icon" href="${base}brand.svg">
  <script src="${base}theme.js"></script>
  <link rel="stylesheet" href="${base}style.css">
  ${view === "device" ? `<link rel="stylesheet" href="${base}specs.css">` : ""}
  <script type="module" src="${base}app.js"></script>
</head>
<body data-page="${view}" data-root="${base}">
  <a class="skip" href="#main">Skip to content</a>
  <div class="shell">
    <aside class="sidebar">
      <a class="brand" href="${base}"><img src="${base}brand.svg" alt="">PrivateCay</a>
      <nav aria-label="Library">
        <a href="${base}" ${section === "catalog" ? 'aria-current="page"' : ""}>${icon("grid")}Marine Equipment Library</a>
        <a href="${base}pgns/" ${section === "pgns" ? 'aria-current="page"' : ""}>${icon("pulse")}PGNs</a>
        <a data-compare href="${base}compare/" ${view === "compare" ? 'aria-current="page"' : ""}>${icon("compare")}Compare <span id="total">0</span></a>
      </nav>
    </aside>
    <div class="workspace">
      <header class="topbar">
        <span class="context">Marine Equipment Library</span>
        <div class="tools">
          <label class="select units"><select aria-label="Units" id="units">${option("Metric")}${option("Imperial")}</select>${icon("down")}</label>
          <div class="theme-picker" role="group" aria-label="Theme">
            <button type="button" data-theme-choice="system" aria-label="System theme" title="System theme">${icon("system")}</button>
            <button type="button" data-theme-choice="light" aria-label="Light theme" title="Light theme">${icon("sun")}</button>
            <button type="button" data-theme-choice="dark" aria-label="Dark theme" title="Dark theme">${icon("moon")}</button>
          </div>
          ${offsite(submit, `${icon("plus")}<span>Submit equipment</span>`, 'class="btn contribute" aria-label="Submit equipment on GitHub"')}
        </div>
      </header>
      <main id="main">${content}</main>
      <footer><div class="wrap"><span>PrivateCay &nbsp; / &nbsp; Marine Equipment Library</span>
        ${offsite(submit, `Submit equipment ${icon("external")}`)}
        ${offsite(repo, `GitHub ${icon("external")}`)}
      </div></footer>
    </div>
  </div>
  ${view === "compare" || reference ? "" : '<aside id="tray" aria-label="Selected for comparison" hidden></aside>'}
  <div id="message" role="status"></div>
  <script id="index" type="application/json">${JSON.stringify(index).replaceAll("<", "\\u003c")}</script>
</body>
</html>`;
}

function check(item) {
  return `<label class="check"><input type="checkbox" data-pick="${item.id}" aria-label="Compare ${esc(item.manufacturer)} ${esc(item.model)}">Compare</label>`;
}

function card(item) {
  const href = `devices/${item.id}/`;
  return `<article data-id="${item.id}" class="card">
    <div class="visual">${illustration(item, "./")}</div>
    <div class="copy">
      <div class="make">${esc(item.manufacturer)}</div>
      <h3><a href="${href}">${esc(item.model)}</a></h3>
      <div class="kind">${esc(item.kind)}</div>
    </div>
    <div class="card-foot">${check(item)}
      ${item.verified ? `<span class="card-verified" title="${VERIFIED}">${verifiedMark()}</span>` : ""}
      ${item.alert ? `<span class="warning">${icon("alert")}Service alert</span>` : ""}
      <span class="go">${icon("arrow")}</span>
    </div>
  </article>`;
}

function filters(items) {
  function group(key, title, options = unique(items, key)) {
    const counts = options.map(value => items.filter(d => [d[key]].flat().includes(value)).length);
    const controls = options.map((text, i) =>
      `<label><input name="${key}" value="${esc(text)}" type="checkbox"><span>${esc(text)}</span><small>${counts[i]}</small></label>`);
    return `<details open><summary>${title}${icon("down")}</summary>
      ${controls.join("")}
    </details>`;
  }
  return `<aside id="filters" aria-label="Filter devices">
    <form id="facets">
      <div class="row filter-title"><h2>${icon("filter")}Filters</h2><button type="reset" class="link">Reset</button>
        <button type="button" data-dismiss aria-label="Close filters">${icon("close")}</button></div>
      ${group("category", "Category")}
      ${group("manufacturer", "Manufacturer")}
      <details open><summary>Capability${icon("down")}</summary>
        <label class="select"><select name="functions" aria-label="Capability"><option value="">All capabilities</option>
          ${unique(items, "functions").map(option).join("")}</select>${icon("down")}</label>
      </details>
      <button class="btn primary" id="apply" data-dismiss type="button">Show results</button>
    </form>
  </aside>`;
}

export function catalogPage(items) {
  const count = items.length;
  const title = "Marine Equipment Library";
  return page("catalog", title, "Find marine equipment ports, protocols, PGNs, specifications and manuals.", items, `
    <section class="page-head"><div class="wrap">
      <h1>${title}</h1>
      <p>${count} devices <i></i> ${unique(items, "manufacturer").length} manufacturers <i></i> ${unique(items, "category").length} categories</p>
      <label class="search">${icon("search")}
        <input id="search" aria-label="Search devices" type="search" placeholder="Search devices, parts or PGNs…" autocomplete="off">
        <kbd>/</kbd>
      </label>
    </div></section>
    <div class="wrap browse">
      ${filters(items)}
      <dialog id="drawer" aria-label="Filter devices"></dialog>
      <section class="results" aria-labelledby="result-title">
        <div class="row toolbar">
          <button class="btn" id="open-filter" aria-label="Filters">${icon("filter")}Filters</button>
          <h2 id="result-title" aria-live="polite">${count} devices</h2>
          <label class="select sort"><span>Sort by:</span><select id="sort" aria-label="Sort by">
            <option value="">Featured</option><option value="model">Model A–Z</option>
            <option value="manufacturer">Manufacturer</option><option value="category">Category</option>
          </select>${icon("down")}</label>
          <div class="toggle" role="group" aria-label="Layout">
            <button data-layout="grid" aria-pressed="true" aria-label="Grid view" title="Grid view">${icon("grid")}</button>
            <button data-layout="list" aria-pressed="false" aria-label="List view" title="List view">${icon("list")}</button>
          </div>
        </div>
        ${legend()}
        <div id="active"></div>
        <div id="results">${items.map(card).join("")}</div>
        <div class="empty" id="none" hidden>${icon("search")}<h2>No matching devices</h2>
          <p>Try another model or part number, or remove a filter.</p><button class="btn" id="clear">Clear search and filters</button></div>
      </section>
    </div>`);
}

function gallery(item, device) {
  const local = !item.image && item.gallery.length
    ? `<div class="thumbs">${item.gallery.map(({ file, view }) =>
      `<a href="../../${file}">${esc(view)}</a>`).join("")}</div>`
    : "";
  const thumbs = item.image && item.gallery.length > 1 ? `<div class="thumbs">${item.gallery.map(({ file, view, alt }, i) =>
    `<button data-view="${esc(view)}" data-alt="${esc(alt)}" aria-pressed="${i === 0}"><img src="../../${file}" alt="">${esc(view)}</button>`).join("")}</div>` : "";
  return `<div class="gallery">
    <div class="visual">${illustration(item, "../../")}</div>
    ${thumbs}${local}
    <small>${item.image ? `${esc(device.views?.front?.caption ?? "Illustration")} · Not to scale` : "Product illustration unavailable"}</small>
  </div>`;
}

export function detailPage(item, device, items) {
  const title = `${item.manufacturer} ${item.model}`;
  const issue = `${repo}/issues/new?template=correction.yml&model=${encodeURIComponent(title)}`;
  const facts = Object.entries(item.facts).slice(0, 6).map(([label, text]) =>
    `<div><dt>${esc(label)}</dt><dd data-imperial="${esc(formatUnits(text, true))}">${esc(text)}</dd></div>`).join("");
  return page("device", title, device.description, items, `
    <div class="wrap detail">
      <div class="row crumbs">
        <a data-return href="../../">${icon("back")}Marine Equipment Library</a>
        <button class="link" id="share">${icon("share")} Copy link</button>
      </div>
      <section class="product">
        ${gallery(item, device)}
        <div class="intro">
          <a class="make" href="../../?manufacturer=${encodeURIComponent(item.manufacturer)}">${esc(item.manufacturer)}</a>
          <h1>${esc(item.model)}</h1>
          <p>${esc(device.description)}</p>
          <div class="tags"><span class="category" title="${esc(tags.categories[item.category] ?? "")}">${esc(item.category)}</span>
            ${item.functions.map(name => `<span title="${esc(tags.capabilities[name] ?? "")}">${esc(name)}</span>`).join("")}</div>
          ${facts ? `<dl class="facts">${facts}</dl>` : ""}
          <div class="row actions">${check(item)}
            ${Object.keys(device.sources ?? {}).length ? '<a href="#references">Manuals &amp; sources</a>' : ""}
            ${offsite(issue, `Suggest a correction ${icon("external")}`)}
          </div>
        </div>
      </section>
      ${renderNotices(device)}
      ${renderPorts(device)}
      ${productPgns(item)}
      ${renderSpecs(device)}
    </div>`);
}

export function pgnIndexPage(entries, items, license) {
  return page("pgns", "NMEA 2000 PGNs", "Find NMEA 2000 messages and fields by parameter group number.",
    items, directoryContent(entries, license));
}

export function pgnDetailPage(entry, items) {
  const title = `PGN ${entry.number} · ${entry.name}`;
  return page("pgn", title, `${title} — NMEA 2000 message fields.`, items, pgnContent(entry));
}

export function comparePage(items) {
  return page("compare", "Compare devices", "Compare up to four marine devices side by side.", items, `
    <div class="wrap comparison">
      <div class="row crumbs"><a data-return href="../">${icon("back")}Marine Equipment Library</a>
        <button class="link" id="share">${icon("share")} Copy link</button></div>
      <div class="row"><h1>Compare devices</h1><a href="../" class="btn" data-return id="add-device">${icon("plus")} Add device</a></div>
      <p class="note">Select two to four devices. NA means unavailable, not zero. Check each model’s sources and qualifications before installation.</p>
      ${legend()}
      <div id="matrix"></div>
    </div>`);
}

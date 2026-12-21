import { esc, icon, illustration, matches, matchesPgn, normalize, selection } from "./shared.js";

const $ = id => document.getElementById(id);
const { page, root } = document.body.dataset;
const items = JSON.parse($("index").textContent);
const parts = new URLSearchParams(location.search);
const storage = (key, value, session = false) => {
  try {
    const store = session ? sessionStorage : localStorage;
    if (value === undefined) return store.getItem(`privatecay.${key}`);
    store.setItem(`privatecay.${key}`, value);
  } catch { /* Keep in-page controls usable without persistent storage. */ }
};

let timer;
function message(text) {
  clearTimeout(timer);
  $("message").textContent = text;
  timer = setTimeout(() => { $("message").textContent = ""; }, 3000);
}

function setTheme() {
  $("theme").setAttribute("aria-pressed", String(document.documentElement.dataset.theme === "dark"));
}
setTheme();
$("theme").onclick = () => {
  const html = document.documentElement;
  html.dataset.theme = html.dataset.theme === "dark" ? "light" : "dark";
  storage("theme", html.dataset.theme);
  setTheme();
};

const units = $("units");
function updateUnits() {
  for (const el of document.querySelectorAll("[data-imperial]")) {
    el.dataset.metric ??= el.textContent;
    el.textContent = units.value === "Imperial" ? el.dataset.imperial : el.dataset.metric;
  }
}
units.value = storage("units") === "Imperial" ? "Imperial" : "Metric";
units.onchange = () => {
  storage("units", units.value);
  updateUnits();
};

function browse() {
  const search = $("search"), form = $("facets"), results = $("results"), sort = $("sort");
  const drawer = $("drawer"), sidebar = $("filters");
  const layoutButtons = document.querySelectorAll("[data-layout]");
  const controls = [...form.querySelectorAll("[name]")];
  const cards = new Map([...results.children].map(card => [card.dataset.id, card]));
  const moreButtons = form.querySelectorAll("[data-more]");
  const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

  search.value = parts.get("q") ?? "";
  if ([...sort.options].some(o => o.value === parts.get("sort"))) sort.value = parts.get("sort");
  for (const control of controls) {
    const values = parts.getAll(control.name);
    if (control.type === "checkbox") control.checked = values.includes(control.value);
    else if ([...control.options].some(o => values.includes(o.value))) control.value = values[0];
  }
  function layout(mode) {
    results.classList.toggle("list", mode === "list");
    for (const el of layoutButtons) el.setAttribute("aria-pressed", String(el.dataset.layout === mode));
  }
  layout(storage("layout") === "list" ? "list" : "grid");
  for (const button of layoutButtons) button.onclick = () => {
    layout(button.dataset.layout);
    storage("layout", button.dataset.layout);
  };
  for (const button of moreButtons) {
    const group = button.previousElementSibling, label = button.textContent;
    function expand(open) {
      group.hidden = !open;
      button.textContent = open ? "Show fewer" : label;
      button.setAttribute("aria-expanded", String(open));
    }
    button.onclick = () => expand(group.hidden);
    if (group.querySelector(":checked")) expand(true);
  }
  $("open-filter").onclick = () => {
    drawer.append(form);
    drawer.showModal();
  };
  drawer.onclose = () => sidebar.append(form);
  drawer.onclick = event => {
    if (event.target === drawer || event.target.closest("[data-dismiss]")) drawer.close();
  };
  matchMedia("(min-width: 851px)").onchange = event => {
    if (event.matches && drawer.open) drawer.close();
  };
  function update() {
    const query = search.value.trim();
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (sort.value) params.set("sort", sort.value);
    const filters = {};
    $("active").replaceChildren();
    for (const control of controls) {
      if (control.type === "checkbox" ? !control.checked : !control.value) continue;
      const { name, value } = control;
      params.append(name, value);
      (filters[name] ??= []).push(value);
      const chip = document.createElement("button");
      chip.setAttribute("aria-label", `Remove ${value} filter`);
      chip.innerHTML = esc(value) + icon("close");
      chip.onclick = () => {
        if (control.type === "checkbox") control.checked = false;
        else control.value = "";
        update();
        search.focus();
      };
      $("active").append(chip);
    }
    const url = params.size ? `?${params}` : "";
    if (location.search !== url) history.replaceState(null, "", location.pathname + url);
    storage("browse", url, true);
    const ordered = items.slice();
    if (sort.value) ordered.sort((a, b) =>
      collator.compare(a[sort.value], b[sort.value]) || collator.compare(a.model, b.model));
    let count = 0;
    for (const item of ordered) {
      const card = cards.get(item.id);
      card.hidden = !matches(item, query, filters);
      if (!card.hidden) count++;
      results.append(card);
    }
    const text = `${count} device${count === 1 ? "" : "s"}`;
    $("result-title").textContent = text;
    $("apply").textContent = `Show ${text}`;
    $("none").hidden = count !== 0;
    form.querySelector('[type="reset"]').disabled = !Object.keys(filters).length;
  }
  form.onchange = sort.onchange = search.oninput = update;
  // The reset event fires before the browser restores native control values.
  form.onreset = () => requestAnimationFrame(update);
  $("clear").onclick = () => {
    search.value = "";
    form.reset();
    search.focus();
  };
  update();
}

function browsePgns() {
  const search = $("search"), coverage = $("coverage"), list = $("pgn-list");
  const names = new Map(items.map(item => [item.id, normalize(`${item.manufacturer} ${item.model}`)]));
  const rows = [...list.children].map(row => ({
    row, keywords: normalize(row.dataset.keywords),
    devices: JSON.parse(row.dataset.support).map(({ id, roles }) => ({ name: names.get(id), roles })),
  }));
  search.value = parts.get("q") ?? "";
  if ([...coverage.options].some(o => o.value === parts.get("support"))) coverage.value = parts.get("support");
  function update() {
    const query = search.value.trim(), filter = coverage.value;
    const terms = query.split(/\s+/).map(normalize);
    let count = 0;
    for (const entry of rows) {
      entry.row.hidden = !matchesPgn(entry, terms, filter);
      if (!entry.row.hidden) count++;
    }
    $("pgn-count").textContent = `${count} PGN${count === 1 ? "" : "s"}`;
    $("none").hidden = count > 0;
    list.hidden = !count;
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (filter) params.set("support", filter);
    const url = params.size ? `?${params}` : "";
    if (location.search !== url) history.replaceState(null, "", location.pathname + url);
    storage("pgns", url, true);
  }
  search.oninput = coverage.onchange = update;
  $("clear").onclick = () => {
    search.value = coverage.value = "";
    update();
    search.focus();
  };
  update();
}

function matrix(selected) {
  $("add-device").hidden = selected.length >= 4;
  $("share").hidden = !selected.length;
  if (!selected.length) {
    $("matrix").innerHTML = `<div class="empty">${icon("compare")}<h2>No devices selected</h2>
      <p>Check Compare on devices in the library to see them here.</p><a class="btn primary" href="../">Browse library</a></div>`;
    return;
  }
  const labels = new Set(selected.flatMap(item => Object.keys(item.facts)));
  const specs = [
    ["Device type", "kind"], ["Functions", "functions"], ["Protocols", "protocols"],
    ["Simulation", "simulation"], ["Simulated PGNs", "simulatedPGNs"],
    ...[...labels].map(label => [label, null]),
  ];
  const columns = selected.map(item => `<th scope="col">
    <button data-remove="${item.id}" aria-label="Remove ${esc(item.model)}">${icon("close")}</button>
    <a href="../devices/${item.id}/"><span class="visual">${illustration(item, "../")}</span>
    <span class="make">${esc(item.manufacturer)}</span>${esc(item.model)}</a>
    ${item.alert ? `<span class="warning">${icon("alert")} Service alert</span>` : ""}</th>`).join("");
  const rows = specs.map(([label, key]) => {
    const cells = selected.map(item => {
      if (key) {
        const value = item[key];
        if (key === "simulatedPGNs" && value.length) {
          return `<td>${value.map(n => `<a class="link" href="../pgns/${esc(n)}/">${esc(n)}</a>`).join(", ")}</td>`;
        }
        const text = Array.isArray(value) ? value.join(", ") : value;
        return `<td>${esc(text || (key === "simulatedPGNs" ? "Not simulated" : "NA"))}</td>`;
      }
      return Object.hasOwn(item.facts, label)
        ? `<td data-imperial="${esc(item.imperial[label])}">${esc(item.facts[label])}</td>` : "<td>NA</td>";
    });
    return `<tr><th scope="row">${esc(label)}</th>${cells.join("")}</tr>`;
  });
  $("matrix").innerHTML = `<div class="scroll" tabindex="0" role="region" aria-label="Device comparison">
    <table><thead><tr><th scope="col">Specification</th>${columns}</tr></thead>
    <tbody>${rows.join("")}</tbody></table></div>`;
  updateUnits();
}

const saved = () => selection((storage("selection", undefined, true) ?? "").split(","), items);
let picked = page === "compare" && parts.has("ids") ? selection(parts.get("ids").split(","), items) : saved();
function sync() {
  const selected = picked.map(id => items.find(item => item.id === id));
  storage("selection", picked.join(","), true);
  $("total").textContent = picked.length;
  const query = picked.length ? `?ids=${picked.join(",")}` : "";
  document.querySelector("[data-compare]").href = `${root}compare/${query}`;
  if (page === "compare") {
    history.replaceState(null, "", location.pathname + query);
    return matrix(selected);
  }
  for (const box of document.querySelectorAll("[data-pick]")) {
    box.checked = picked.includes(box.dataset.pick);
    box.disabled = !box.checked && picked.length === 4;
  }
  const tray = $("tray");
  tray.hidden = !picked.length;
  document.body.classList.toggle("selecting", Boolean(picked.length));
  tray.innerHTML = `<div class="wrap row">
    <strong>${picked.length} of 4 selected</strong>
    <div class="picks">${selected.map(item => `<button data-remove="${item.id}" aria-label="Remove ${esc(item.model)}">
      <span>${esc(item.model)}</span>${icon("close")}</button>`).join("")}</div>
    <button data-remove="all">Clear</button>
    ${picked.length >= 2 ? `<a class="btn primary" href="${root}compare/${query}">Compare ${icon("arrow")}</a>` :
      '<span class="hint">Select one more</span>'}
  </div>`;
}
document.addEventListener("change", event => {
  const id = event.target.dataset.pick;
  if (!id) return;
  picked = selection(event.target.checked ? [...picked, id] : picked.filter(x => x !== id), items);
  sync();
});
document.addEventListener("click", event => {
  const remove = event.target.closest("[data-remove]");
  if (!remove) return;
  picked = remove.dataset.remove === "all" ? [] : picked.filter(id => id !== remove.dataset.remove);
  sync();
});

if (page === "catalog") browse();
if (page === "pgns") browsePgns();
if ($("search")) window.addEventListener("keydown", event => {
  if (event.key === "/" && !event.metaKey && !event.ctrlKey && !$("drawer")?.open &&
      !event.target.matches("input, select, textarea")) {
    event.preventDefault();
    $("search").focus();
  }
});
if ($("pgn-return")) {
  const last = storage("pgns", undefined, true);
  if (last?.startsWith("?")) $("pgn-return").href = "../" + last;
}
for (const link of document.querySelectorAll("[data-return]")) {
  const last = storage("browse", undefined, true);
  if (last?.startsWith("?")) link.href = root + last;
}
if ($("share")) $("share").onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    message("Link copied");
  } catch {
    window.prompt("Copy this link", location.href);
  }
};
for (const thumb of document.querySelectorAll("[data-view]")) {
  thumb.onclick = () => {
    const img = document.querySelector(".gallery .visual img");
    img.src = thumb.querySelector("img").src;
    img.alt = thumb.dataset.alt;
    for (const button of document.querySelectorAll("[data-view]")) button.setAttribute("aria-pressed", String(button === thumb));
  };
}
function openSection() {
  const section = $(location.hash.slice(1));
  if (section?.tagName === "DETAILS") section.open = true;
}
window.addEventListener("hashchange", openSection);
window.addEventListener("pageshow", event => {
  if (!event.persisted) return;
  picked = saved();
  units.value = storage("units") === "Imperial" ? "Imperial" : "Metric";
  document.documentElement.dataset.theme = storage("theme") === "dark" ? "dark" : "light";
  setTheme();
  updateUnits();
  sync();
});
openSection();
sync();
updateUnits();

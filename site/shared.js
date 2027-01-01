// Shared by the static page generator and the small, browser-side comparison view.
export const esc = text => String(text).replace(/[&<>"']/g, ch => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[ch]);

export function isRemotePhoto(url) {
  if (typeof url !== "string" || !/^https:\/\//i.test(url) || !URL.canParse(url)) return false;
  return /\.(?:png|jpe?g|webp|gif|avif|bmp)(?:\/|$)/i.test(new URL(url).pathname);
}

export function offsite(url, content, attrs = "") {
  return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer"${attrs ? ` ${attrs}` : ""}>${content}</a>`;
}

const paths = {
  search: "M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-2 6 6 6",
  plus: "M12 4v16M4 12h16",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  back: "M20 12H4m7 7-7-7 7-7",
  external: "M14 3h7v7m0-7L10 14m0-9H4v15h15v-6",
  filter: "M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm6 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  list: "M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12",
  compare: "M3 7h17m-4-4 4 4-4 4M21 17H4m4 4-4-4 4-4",
  moon: "M20.8 13A9 9 0 1 1 11 3.2a7.4 7.4 0 0 0 9.8 9.8Z",
  system: "M5 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm3 16h8m-4-4v4",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  close: "M5 5l14 14M19 5 5 19",
  down: "m6 9 6 6 6-6",
  checked: "m5 12 4 4 10-10",
  pulse: "M2 12h5l3-8 4 16 3-8h5",
  share: "M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l2-2",
  alert: "m12 3 10 18H2ZM12 10v4m0 3v.3",
  Displays: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Zm-5-5-3 7-7 3 3-7Z",
  Autopilots: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Zm-6 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM12 3v6m0 6v6M3 12h6m6 0h6",
  Gateways: "M3 7h17m-4-4 4 4-4 4M21 17H4m4 4-4-4 4-4",
  Power: "M14 2 4 14h7l-1 8 10-12h-7Z",
  Audio: "M2 10v4m4-8v12m4-15v18m4-14v10m4-12v14m4-10v6",
  Sensors: "M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z",
  Propulsion: "M2 17a10 10 0 1 1 20 0H2Zm10-4 5-6M5 12h1M12 3v2m6 7h1",
  "Digital switching": "M7 6h10a6 6 0 0 1 0 12H7A6 6 0 0 1 7 6Zm13 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  Other: "M3 7l9-5 9 5v10l-9 5-9-5Zm0 0 9 5 9-5m-9 5v10",
};

export function icon(name) {
  return `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[name] ?? paths.Other}"/></svg>`;
}

export function illustration(item, root) {
  if (item.image) return `<img src="${esc(root + item.image)}" alt="${esc(item.alt ?? `${item.model} illustration`)}">`;
  return `<span class="placeholder" role="img" aria-label="${esc(item.category)} category icon; illustration unavailable">${icon(item.category)}</span>`;
}

export const normalize = text => text.toLowerCase().replace(/[™®]/g, "").normalize("NFKC")
  .replace(/[^\p{L}\p{N}]+/gu, "");

export function matches(item, query, filters) {
  const haystack = normalize(item.keywords);
  return query.trim().split(/\s+/).every(word => haystack.includes(normalize(word))) &&
    Object.entries(filters).every(([key, values]) =>
      !values.length || values.some(value => [item[key]].flat().includes(value)));
}

export const matchesPgn = ({ keywords }, terms) => terms.every(term => keywords.includes(term));

/** The one mark for a claim that was seen in a captured log. */
export const VERIFIED = "Verified in a captured log";

export function verifiedMark() {
  return `<svg class="verified-mark" role="img" aria-label="${VERIFIED}" viewBox="0 0 16 16"><title>${VERIFIED}</title>` +
    '<path class="badge" d="M8 .8 14.4 3.3v4.2c0 3.7-2.6 6.5-6.4 7.7-3.8-1.2-6.4-4-6.4-7.7V3.3Z"/>' +
    '<path class="tick" d="m4.8 7.9 2.2 2.2 4.2-4.4"/></svg>';
}

export const legend = () => `<p class="legend">${verifiedMark()}<span>${VERIFIED}</span></p>`;

export function selection(ids, items) {
  return [...new Set(ids)].filter(id => items.some(item => item.id === id)).slice(0, 4);
}

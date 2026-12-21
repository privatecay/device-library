// Comparison keys only. Keep the manufacturer's original spelling in the catalog.
function normalize(value) {
  const key = String(value ?? "").replace(/[™®]/gu, "").normalize("NFKC")
    .toLowerCase().replace(/[^\p{L}\p{N}+]/gu, "");
  return key === "na" || key === "notapplicable" ? "" : key;
}

function keys(values) {
  return [...new Set(values.map(normalize).filter(Boolean))];
}

const list = value => Array.isArray(value) ? value : [];

export function equipmentIdentity(manufacturer, model, identity = {}) {
  const brand = manufacturer.replace(/\s*\([^)]*\)$/, "");
  const makes = keys([manufacturer, brand, identity.brand, identity.manufacturer]);
  const names = keys([model, identity.model, ...list(identity.aliases)]);
  const codes = keys([identity.partNumber, identity.mpn, identity.sku]);
  const gtins = keys([identity.gtin, identity.gtin8, identity.gtin12, identity.gtin13, identity.gtin14])
    .filter(code => /^(?:\d{8}|\d{12,14})$/.test(code)).map(code => code.padStart(14, "0"));

  // Abbreviations, bundles and sales names help locate a record but don't prove identity.
  const searchMakes = keys([...makes, brand.trim().split(/\s+/)[0]]);
  const search = keys([
    ...names, ...codes, ...gtins, identity.productName,
    ...list(identity.packages).map(item => item.sku),
    ...list(identity.orderCodes).map(item => item.partNumber),
  ]);
  return { manufacturer, model, makes, names, codes, gtins, searchMakes, search };
}

export function catalogIdentities(catalog) {
  return Object.entries(catalog.manufacturers).flatMap(([make, models]) =>
    Object.entries(models).map(([model, device]) => equipmentIdentity(make, model, device.identity)));
}

export function findEquipment(entries, query) {
  const key = normalize(query);
  if (!key) return [];
  return entries.filter(({ searchMakes, search }) => {
    if (search.some(term => term.includes(key))) return true;
    return searchMakes.some(make => key.startsWith(make) &&
      search.some(term => term.includes(key.slice(make.length))));
  });
}

export function duplicateCandidates(entries) {
  const seen = new Map();
  const matches = [];
  for (const entry of entries) {
    const identifiers = new Set([...entry.names, ...entry.codes]);
    const fingerprints = new Set(entry.gtins.map(code => `GTIN ${code}`));
    for (const make of entry.makes) {
      for (const identifier of identifiers) fingerprints.add(`${make}:${identifier}`);
    }
    for (const key of fingerprints) {
      const prior = seen.get(key);
      if (prior) matches.push(`${prior.manufacturer} ${prior.model} / ${entry.manufacturer} ${entry.model} (${key})`);
      else seen.set(key, entry);
    }
  }
  return matches;
}

import { deviceMessages, pgnName, relatedMessages } from "./pgns.js";

// The product type shown under a model name. The category comes from the tagging vocabulary.
const types = [
  [/chartplotter|multifunction display/i, "Multifunction display"],
  [/autopilot computer/i, "Autopilot computer"],
  [/compass|magnetic heading/i, "Compass"],
  [/weather station/i, "Weather station"],
  [/multisensor/i, "Multisensor"],
  [/tank|level sender/i, "Tank sender"],
  [/digital switching|switching module/i, "Digital switching module"],
  [/subwoofer/i, "Subwoofer"],
  [/tower speaker/i, "Tower speakers"],
  [/amplifier/i, "Amplifier"],
  [/stereo/i, "Stereo"],
  [/propulsion control|throttle control/i, "Engine controls"],
  [/engine control unit/i, "Engine control unit"],
  [/engine gateway/i, "Engine gateway"],
  [/diesel engine/i, "Diesel engine"],
  [/battery monitor/i, "Battery monitor"],
  [/solar charge/i, "Solar charge controller"],
  [/DC-DC battery charger/i, "DC-DC charger"],
  [/AC battery charger/i, "AC battery charger"],
  [/sensor/i, "Sensor"],
  [/^battery$/i, "Battery"],
];

const positive = n => Number.isFinite(n) && n > 0;

function range(q) {
  if (Number.isFinite(q?.min) && Number.isFinite(q.max) && q.min < q.max &&
      !q.exclusiveMin && !q.exclusiveMax) return `${q.min}–${q.max} ${q.unit}`;
}

function supplyRating(get) {
  // Only primary supplies qualify, never LEDs, sensor inputs, outputs or charge setpoints.
  const supply = get("electrical.supply");
  const inputs = [
    [supply, supply?.currentType ?? supply?.conditions?.match(/^(AC|DC)\b/)?.[1]],
    [get("electrical.supplyDc"), "DC"],
    [get("power.mainDc"), "DC"],
    [get("conversion.inputDc"), "DC"],
    [get("input.nominalAc"), "AC"],
  ].filter(([q]) => q?.unit === "V");
  if (inputs.length !== 1) return [];
  const [[q, type]] = inputs;
  if (!["AC", "DC"].includes(type) || (q.currentType && q.currentType !== type)) return [];
  if (q.conditions && ![type, `${type} over NMEA 2000`].includes(q.conditions)) return [];

  // Index nominal values first. For range-only inputs, use common DC points
  // inside the published range and retain the exact range for comparison.
  const limits = positive(q.min) && range(q);
  const nominal = q.nominal ?? q.value;
  let points = nominal == null ? [] : [nominal].flat();
  if (!points.length && limits && type === "DC") {
    points = [12, 24, 36, 48].filter(v => v >= q.min && v <= q.max);
  }
  if (points.some(v => !positive(v) || (limits && (v < q.min || v > q.max)))) return [];
  const voltages = [...new Set(points.map(v => `${v} V ${type}`))];
  if (limits && !get("electrical.alternateListing")) {
    const label = `${limits} ${type}`;
    return [label, voltages.length ? voltages : [label]];
  }
  return [voltages.join(" / "), voltages];
}

function ratings(specs, gaps) {
  const facts = {};
  // A section-level gap can concern just one claim. Use only canonical fields,
  // never candidate variants, installation drawings or alternative claim tables.
  function get(path) {
    if (gaps.some(g => g.field === `specifications.${path}`)) return;
    const q = path.split(".").reduce((v, key) => v?.[key], specs);
    if (q !== "NA" && !q?.operator && q?.status !== "unverified") return q;
  }
  function measurement(label, unit, ...paths) {
    const values = paths.map(get).filter(Boolean);
    const [q] = values;
    if (values.length !== 1 || q.unit !== unit || q.conditions) return;
    const text = positive(q.value) ? `${q.value} ${unit}` : range(q);
    if (text) facts[label] = text;
  }

  measurement("Weight", "kg", "dimensions.mass", "dimensions.displayMass", "dimensions.moduleMass");
  const port = specs?.ports?.find?.(item => item.details?.load);
  const networkLoad = get("electrical.networkLoad") ?? port?.details.load;
  if (networkLoad?.unit === "LEN" && positive(networkLoad.value)) facts["Network load"] = `${networkLoad.value} LEN`;
  measurement("Nominal capacity", "Ah", "battery.nominalCapacity");
  measurement("Nominal energy", "Wh", "battery.nominalEnergy");
  measurement("Rated charge current", "A", "charging.ratedChargeCurrent");
  measurement("Power handling (RMS per speaker)", "W", "audio.continuousPowerRms", "driver.powerHandlingRms");
  measurement("Frequency response", "Hz", "audio.frequencyResponse", "driver.frequencyResponse");
  measurement("Operating temperature", "°C", "environment.operatingTemperature");
  // Don't turn a face- or installation-specific rating into a whole-device claim.
  for (const [key, label] of [
    ["ingress", "IP rating"], ["electronicsIngress", "Electronics IP rating"],
    ["connectionAreaIngress", "Connection area IP rating"],
  ]) {
    const codes = [get(`environment.${key}`)].flat().map(c =>
      typeof c === "string" && c.match(/^(?:IEC 60529 )?(IP[\dX]\d)(?:$| \(IEC 60529\),)/)?.[1]);
    if (codes.length && codes.every(Boolean)) facts[label] = codes.join(" / ");
  }

  const [supply, voltages = []] = supplyRating(get);
  if (supply) facts["Supply voltage"] = supply;
  // Battery-side compatibility is useful for comparing chargers, not an input facet.
  const cases = get("charging.cases");
  const targets = Array.isArray(cases) ? cases.map(c => c.batteryDc) : [get("outputs.nominalBatteryDc")];
  if (targets.length && targets.every(q => q?.unit === "V" && positive(q.value))) {
    facts["Battery voltage"] = targets.map(q => `${q.value} V DC`).join(" / ");
  }
  const battery = get("battery.nominalVoltage");
  if (battery?.unit === "V" && positive(battery.value) && (battery.currentType ?? battery.conditions) === "DC") {
    facts["Nominal voltage"] = `${battery.value} V DC`;
    if (!supply) voltages.push(facts["Nominal voltage"]);
  }
  return { facts, voltages };
}

export function metadata(manufacturer, model, device) {
  const { identity = {}, specifications, gaps = [], description, functions = [], protocols = [] } = device;
  const productType = identity.category === "NA" ? undefined : identity.category;
  const product = productType ?? description?.split(". ")[0] ?? functions[0] ?? model;
  const [, kind] = types.find(([pattern]) => pattern.test(product)) ?? [null, productType ?? functions[0] ?? "Marine equipment"];
  const category = device.category ?? "Other";
  const messages = deviceMessages(device);
  const pgns = messages.map(message => message.number);
  const pgnScope = specifications?.nmea2000?.scope;
  const firmware = specifications?.nmea2000?.verified?.firmware ?? [];
  const verified = messages.some(message => message.verified);
  const { facts, voltages } = ratings(specifications, gaps);
  // Keep the printed spellings and codes. Exclude research notes (which may
  // mention unrelated products, e.g. an explicitly excluded battery variant).
  const ids = [identity, identity.packages, identity.orderCodes, identity.bundles].flat().filter(Boolean);
  const ports = Array.isArray(specifications?.ports) ? specifications.ports.map(port => port.name) : [];
  const keywords = [
    manufacturer, model, category, kind, description, ...functions, ...protocols, ...ports,
    ...ids.flatMap(id => [
      id.brand, id.manufacturer, id.model, id.productName, id.category, id.series, id.finish,
      id.sku, id.partNumber, id.mpn, id.gtin, id.gtin8, id.gtin12, id.gtin13, id.gtin14,
      id.description, id.aliases, id.functions, id.applications, id.footprint,
    ]),
    ...voltages, ...Object.values(facts), ...pgns.map(n => `PGN ${n} ${pgnName(n)}`),
  ].flat().filter(v => v && v !== "NA" && typeof v !== "object").join(" ");
  return {
    category, kind, voltages, pgns, pgnScope, firmware, verified, ports, messages,
    related: relatedMessages(device), keywords, facts,
  };
}

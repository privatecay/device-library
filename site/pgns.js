import reference from "./canboat.json" with { type: "json" };

export const version = reference.version;
export const transports = { Single: "Single frame", Fast: "Fast packet", ISO: "ISO transport" };
export const roles = { tx: "Transmits", rx: "Receives", native: "Direction unspecified", sim: "Simulated" };
export const pgnList = /^(receive|transmit|supported|simulated)?pgns$/i;
export const pgnFields = /^(received|transmitted)?pgnFields$/i;
export const validPgn = n => Number.isInteger(n) && n > 0 && n <= 0x3ffff;

// One number can describe several commands or manufacturer-specific layouts.
const definitions = Map.groupBy(reference.messages, message => message.number);
const groupNames = {
  60416: "ISO Transport Protocol, Connection Management",
  126208: "NMEA Group Function",
  129808: "DSC Call Information",
};

export function pgnName(number) {
  const variants = definitions.get(number);
  if (!variants) return "Message definition unavailable";
  if (variants.length === 1) return variants[0].name;
  return groupNames[number] ?? "Manufacturer-specific messages";
}

// Only structured PGN fields establish a relationship. Never infer hardware
// capabilities from a profile, a protocol tag, or an incidental number in prose.
export function deviceMessages({ specifications, simulatedPGNs = [] }) {
  const messages = new Map();
  function add(number, role, detail) {
    if (!validPgn(number)) return;
    if (!messages.has(number)) messages.set(number, { number, roles: [], notes: [] });
    const entry = messages.get(number);
    if (!entry.roles.includes(role)) entry.roles.push(role);
    if (detail && detail !== "NA" && !entry.notes.includes(detail)) entry.notes.push(detail);
  }
  function visit(node, direction = "native") {
    if (!node || typeof node !== "object") return;
    for (const [key, value] of Object.entries(node)) {
      const role = /^transmit/i.test(key) ? "tx" : /^receiv/i.test(key) ? "rx" : direction;
      if (/^pgn$/i.test(key)) {
        const { data, rate } = node;
        const frequency = Number.isFinite(rate?.value) && rate.unit ? `${rate.value} ${rate.unit}` : "";
        add(value, role, [typeof data === "string" && data !== "NA" && data, frequency].filter(Boolean).join(" · "));
      } else if (pgnList.test(key) && Array.isArray(value)) {
        for (const n of value) add(n, /^simulated/i.test(key) ? "sim" : role);
      } else if (pgnFields.test(key) && value && typeof value === "object") {
        for (const [n, field] of Object.entries(value)) add(Number(n), role, typeof field === "string" && field);
      } else {
        visit(value, role);
      }
    }
  }
  visit(specifications);
  for (const n of simulatedPGNs) add(n, "sim");
  return [...messages.values()].sort((a, b) => a.number - b.number);
}

export function pgnDirectory(items) {
  const devices = new Map();
  for (const item of items) {
    for (const { number, roles, notes } of item.messages) {
      if (!devices.has(number)) devices.set(number, []);
      devices.get(number).push({ item, roles, notes });
    }
  }
  // Keep newly listed equipment navigable even before a definition is available.
  const numbers = new Set([...definitions.keys(), ...devices.keys()]);
  return [...numbers].sort((a, b) => a - b).map(number => ({
    number, name: pgnName(number), variants: definitions.get(number) ?? [], devices: devices.get(number) ?? [],
  }));
}

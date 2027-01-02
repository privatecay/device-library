// Downloads from the conn-gateway board: CONNBLE1 (Bluetooth) and CONNCAP1 (CAN).
// The formats are documented in that repository's src/recorder.h and src/capture_store.h.

const HEADER_BYTES = 16;
const ADVERT_BYTES = 48;
const ADVERT_HAS_TYPES = 0x01;
const ADVERT_IS_LINK = 0x80;
export const LINK_KINDS = {
  1: "connecting", 2: "connected", 3: "service", 4: "characteristic", 5: "subscribed",
  6: "request", 7: "notification", 8: "disconnected", 9: "error",
  // Raw capture (firmware 0.6.0): everything one chosen device says.
  10: "raw-start", 11: "descriptor", 12: "read", 13: "data", 14: "subscribe", 15: "skipped", 16: "counts", 17: "raw-stop",
};
const STOP_REASONS = {
  1: "Stop", 2: "time limit", 3: "recording ended", 4: "Bluetooth off", 5: "storage full", 6: "Victron",
};

// UUIDs are little-endian, as sent over the air.
const uuid = bytes => [2, 4, 16].includes(bytes.length) ? Buffer.from(bytes).reverse().toString("hex") : undefined;

/** What a complete connection event says, for the kinds replay uses. Values are little-endian. */
export function parseEvent(kind, data) {
  const u16 = at => data.readUInt16LE(at);
  const u32 = at => data.readUInt32LE(at);
  const has = bytes => data.length >= bytes;
  if (kind === "characteristic" && has(5) && uuid(data.subarray(3))) return { handle: u16(0), uuid: uuid(data.subarray(3)) };
  if (kind === "raw-start" && has(4)) return { format: data[0], limitS: u16(2) };
  if (kind === "read" && has(6)) {
    const value = data.subarray(6);
    return { handle: u16(0), status: u16(2), cut: value.length < u16(4), value };
  }
  if (kind === "data" && has(7)) {
    const value = data.subarray(7);
    return {
      handle: u16(0), sequence: u16(2), indication: Boolean(data[4] & 1),
      cut: Boolean(data[4] & 2) || value.length < u16(5), value,
    };
  }
  if (kind === "subscribe" && has(8)) return { handle: u16(0), status: u16(6) };
  if (kind === "counts" && has(20)) {
    return { received: u32(0), lost: u32(4), cut: u32(8), recorderDropped: u32(12), connections: u16(16), disconnects: u16(18) };
  }
  if (kind === "raw-stop" && has(1)) return { reason: STOP_REASONS[data[0]] ?? `reason ${data[0]}` };
  if (kind === "error") return { text: data.toString("utf8").replace(/\p{C}/gu, "?") };
}

export const tool = "conn-gateway";

export function detect(buffer) {
  const magic = buffer.subarray(0, 8).toString("latin1");
  if (magic === "CONNBLE1") return { format: magic, input: "bluetooth" };
  if (magic === "CONNCAP1") return { format: magic, input: "can" };
  return null;
}

/** What a file name the owner chose says about a capture. */
export function hints(name) {
  const environment = /^(boat|bench|home)[-_]/i.exec(name)?.[1].toLowerCase();
  const date = /(?<!\d)(20\d\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])(?!\d)/.exec(name);
  return { environment, captured: date ? date.slice(1).join("-") : undefined };
}

/**
 * Bluetooth records in a form that does not depend on the tool that made them:
 * adverts and connection events. Kinds this reader does not know are counted and kept.
 */
export function readBluetooth(buffer) {
  const problems = [];
  const unknown = new Map();
  const count = (kind, records = 1) => unknown.set(kind, (unknown.get(kind) ?? 0) + records);
  if (buffer.length < HEADER_BYTES) return { adverts: [], events: [], unknown: [], problems: ["no complete header"] };
  const version = buffer.readUInt16LE(8);
  const size = buffer.readUInt16LE(10);
  const declared = buffer.readUInt32LE(12);
  if (version !== 1 || size < ADVERT_BYTES) {
    return { adverts: [], events: [], unknown: [], problems: [`unsupported version ${version}, record size ${size}`] };
  }
  const total = Math.min(declared, Math.floor((buffer.length - HEADER_BYTES) / size));
  if (total < declared) problems.push(`file is truncated: ${total} of ${declared} records`);
  if (size > ADVERT_BYTES) problems.push(`records are ${size} bytes; the bytes after ${ADVERT_BYTES} were not read`);

  const adverts = [];
  const events = [];
  const open = new Map();
  for (let index = 0; index < total; index++) {
    const at = HEADER_BYTES + index * size;
    const timeMs = buffer.readUInt32LE(at);
    const boot = buffer.readUInt16LE(at + 4);
    const address = [...buffer.subarray(at + 6, at + 12)].map(byte => byte.toString(16).padStart(2, "0")).join(":");
    const rssi = buffer.readInt8(at + 12);
    const data = Buffer.from(buffer.subarray(at + 14, at + 14 + Math.min(buffer[at + 13], 31)));
    const addressType = buffer[at + 45];
    const eventType = buffer[at + 46];
    const flags = buffer[at + 47];
    if (flags & ~(ADVERT_HAS_TYPES | ADVERT_IS_LINK)) count(`record flags 0x${flags.toString(16)}`);
    if (!(flags & ADVERT_IS_LINK)) {
      const typed = flags & ADVERT_HAS_TYPES;
      adverts.push({ boot, timeMs, address, rssi, data, ...(typed && { addressType, eventType }) });
      continue;
    }
    // A connection event: its kind is in eventType and long data runs over several records.
    const kind = LINK_KINDS[eventType] ?? `unknown-${eventType}`;
    if (!LINK_KINDS[eventType]) count(`connection event kind ${eventType}`);
    if (data.length < 2) {
      problems.push(`record ${index}: connection event without a chunk number`);
      continue;
    }
    const [chunk, chunks] = data;
    const key = `${boot}:${address}:${eventType}:${timeMs}:${chunks}`;
    let event = open.get(key);
    if (chunk === 0 || !event) {
      event = { boot, timeMs, address, kind, data: Buffer.alloc(0), next: 0, complete: false };
      events.push(event);
      open.set(key, event);
    }
    if (chunk !== event.next) {
      event.next = -1; // a chunk was dropped
      continue;
    }
    event.data = Buffer.concat([event.data, data.subarray(2)]);
    if (++event.next === chunks) {
      event.complete = true;
      open.delete(key);
    }
  }
  const dropped = events.filter(event => !event.complete).length;
  if (dropped) problems.push(`${dropped} connection events are incomplete: records were dropped`);
  return {
    adverts,
    events: events.map(({ next, ...event }) =>
      ({ ...event, parsed: event.complete ? parseEvent(event.kind, event.data) : undefined })),
    unknown: [...unknown].map(([kind, records]) => ({ kind, records })),
    problems,
  };
}

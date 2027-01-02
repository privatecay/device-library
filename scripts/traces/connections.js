// Turn a source's Bluetooth records into what decoders read: per address, the adverts
// and the byte streams. A stream is only ever bytes that are known to be contiguous.
//
// Battery connections (`notification` events) give one stream per connection. Raw
// captures (`data` and `read` events) give one per connection and characteristic, and
// one for each value read. A disconnect, another boot or a lost notification ends a
// stream, as does a notification that was cut short.

function characteristicRun(boot) {
  return {
    boot, format: "NA", limitS: "NA", stopped: "no end recorded", notifications: 0, gaps: 0, next: 0,
    incomplete: 0, cut: 0, reads: 0, readsCut: 0, readsRefused: 0, subscriptionsRefused: 0, leftAlone: 0,
    counts: "NA", errors: [], names: new Map(), characteristics: new Map(), streams: [],
  };
}

function characteristicTotals(run, handle) {
  if (!run.characteristics.has(handle)) run.characteristics.set(handle, { handle, notifications: 0, bytes: 0, reads: 0 });
  return run.characteristics.get(handle);
}

function connectionsOf(events) {
  const streams = [];
  const runs = [];
  const names = new Map(); // boot -> handle -> UUID, should a capture have lost part of its table
  const open = new Map(); // what the next notification may be joined to
  let boot, run, connection = 0, connected = false, ended = true;

  const newConnection = () => {
    connection++;
    connected = ended = false;
    open.clear();
  };
  const startRun = () => {
    run = characteristicRun(boot);
    runs.push(run);
    ended = true; // its first connection is still to come
    open.clear();
  };
  const add = (stream) => {
    streams.push(stream);
    run?.streams.push(stream);
    return stream;
  };

  for (const { kind, boot: eventBoot, timeMs, data, complete, parsed } of events) {
    if (eventBoot !== boot) {
      boot = eventBoot;
      run = undefined;
      ended = true;
      open.clear();
    }
    if (kind === "raw-start") {
      startRun();
      if (parsed) Object.assign(run, parsed);
    } else if (kind === "connecting") {
      newConnection();
    } else if (kind === "disconnected") {
      ended = true;
      open.clear();
    } else if (kind === "connected") {
      // Notifications can arrive before this record, so only a second one starts afresh.
      if (ended || connected) newConnection();
      connected = true;
    } else if (kind === "notification") {
      if (!complete) {
        open.delete("battery");
        continue;
      }
      if (!open.has("battery")) open.set("battery", add({ boot, chunks: [] }));
      open.get("battery").chunks.push({ timeMs, data });
    } else if (kind === "data") {
      if (!run) startRun();
      if (ended) newConnection();
      if (!parsed) {
        run.incomplete++;
        open.clear();
        continue;
      }
      // The number counts every notification of the capture, so a lost one could be anyone's.
      const gap = (parsed.sequence - run.next + 65536) % 65536;
      if (gap) {
        run.gaps += gap;
        open.clear();
      }
      run.next = (parsed.sequence + 1) % 65536;
      run.notifications++;
      const { handle, value, cut } = parsed;
      const totals = characteristicTotals(run, handle);
      totals.notifications++;
      totals.bytes += value.length;
      if (!open.has(handle)) {
        open.set(handle, add({ boot, connection, handle, via: parsed.indication ? "indication" : "notification", chunks: [] }));
      }
      open.get(handle).chunks.push({ timeMs, data: value });
      if (cut) {
        run.cut++;
        open.delete(handle);
      }
    } else if (run && kind === "read") {
      if (!parsed) run.incomplete++;
      else if (parsed.status !== 0) run.readsRefused++;
      else {
        if (ended) newConnection();
        run.reads++;
        if (parsed.cut) run.readsCut++;
        characteristicTotals(run, parsed.handle).reads++;
        add({ boot, connection, handle: parsed.handle, via: "read", chunks: [{ timeMs, data: parsed.value }] });
      }
    } else if (kind === "characteristic" && parsed) {
      if (!names.has(boot)) names.set(boot, new Map());
      names.get(boot).set(parsed.handle, parsed.uuid);
      run?.names.set(parsed.handle, parsed.uuid);
    } else if (run && kind === "subscribe" && parsed?.status) {
      run.subscriptionsRefused++;
    } else if (run && kind === "skipped") {
      run.leftAlone++;
    } else if (run && kind === "counts" && parsed) {
      run.counts = parsed;
    } else if (run && kind === "error" && parsed && !run.errors.includes(parsed.text)) {
      run.errors.push(parsed.text);
    } else if (run && kind === "raw-stop") {
      run.stopped = parsed?.reason ?? "NA";
      run = undefined;
      ended = true;
      open.clear();
    }
  }

  // The table is complete only now: notifications can come before it is listed.
  const captures = runs.map(({ names: table, characteristics, streams: own, gaps, next, ...rest }) => {
    const named = handle => table.get(handle) ?? names.get(rest.boot)?.get(handle) ?? "unknown";
    for (const stream of own) if (stream.handle !== undefined) stream.characteristic = named(stream.handle);
    // The last counts also show what was lost after the last notification in the file.
    const received = rest.counts === "NA" ? 0 : rest.counts.received;
    return {
      ...rest,
      missing: Math.max(gaps, received - rest.notifications),
      characteristics: [...characteristics.values()].sort((a, b) => a.handle - b.handle)
        .map(totals => ({ characteristic: named(totals.handle), ...totals })),
    };
  });
  return { streams, captures };
}

/** Group by address. Streams from raw captures name their characteristic and connection. */
export function bluetoothDevices({ adverts, events }) {
  const devices = new Map();
  const device = address => {
    if (!devices.has(address)) devices.set(address, { address, adverts: [], events: [] });
    return devices.get(address);
  };
  for (const advert of adverts) device(advert.address).adverts.push(advert);
  for (const event of events) device(event.address).events.push(event);
  return [...devices.values()]
    .map(item => ({ ...item, ...connectionsOf(item.events) }))
    .sort((a, b) => a.address.localeCompare(b.address));
}

// The tools a trace can come from. To add one (a phone or computer Bluetooth log, say),
// write a module with `tool`, `detect`, `hints` and, for Bluetooth, `readBluetooth`
// returning the same shape as conn-gateway's, then list it here.

import * as connGateway from "./conn-gateway.js";

export const sources = [connGateway];

export function detectSource(buffer) {
  for (const source of sources) {
    const detected = source.detect(buffer);
    if (detected) return { source, ...detected };
  }
  return null;
}

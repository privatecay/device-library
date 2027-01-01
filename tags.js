import { readFileSync } from "node:fs";

/** The closed vocabulary documented in TAGGING.md. */
export const tags = JSON.parse(readFileSync(new URL("tags.json", import.meta.url), "utf8"));
export const categories = Object.keys(tags.categories);
export const capabilities = Object.keys(tags.capabilities);

/** Protocol tags are never written by hand: they are what the listed ports carry. */
export function portProtocols(ports) {
  const known = ports.flatMap(port => Array.isArray(port.protocols) ? port.protocols : []);
  const gateway = new Set(ports.flatMap(port => port.viaGateway ?? []));
  return tags.protocols.flatMap(protocol => known.includes(protocol) ? [protocol]
    : gateway.has(protocol) ? [`${protocol} via gateway`] : []);
}

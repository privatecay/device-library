// One folder per protocol: protocol.json describes it and decoder.js reads it.
// A new folder is picked up by the replay tool with no other change.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";

const root = new URL("./", import.meta.url);

export const decoders = await Promise.all(readdirSync(root, { withFileTypes: true })
  .filter(item => item.isDirectory() && existsSync(new URL(`${item.name}/decoder.js`, root)))
  .map(item => item.name)
  .sort()
  .map(async id => {
    const file = new URL(`${id}/decoder.js`, root);
    const info = JSON.parse(readFileSync(new URL(`${id}/protocol.json`, root), "utf8"));
    const sourceSha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
    return { ...info, id, sourceSha256, ...await import(file) };
  }));

// The local trace store. Everything under its root can be copied or synced as it is:
//
//   traces/<trace-id>/manifest.json      written once
//   traces/<trace-id>/original/<file>    an unmodified, read-only copy
//   traces/<trace-id>/results/<run>/     one folder per replay, never rewritten
//
// A trace id is "trace-" and the start of the SHA-256 of the first original, so it
// says nothing about where or when the data was recorded.

import { createHash } from "node:crypto";
import {
  chmodSync, constants, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, parse, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { detectSource } from "./sources/index.js";

export const repository = fileURLToPath(new URL("../../", import.meta.url));
export const ENVIRONMENTS = ["boat", "bench", "home", "unknown"];

const inside = (parent, child) => child === parent || child.startsWith(parent.endsWith(sep) ? parent : parent + sep);
export const sha256 = buffer => createHash("sha256").update(buffer).digest("hex");

/** `--root`, then TRACE_ROOT, then the gitignored captures/ folder. */
export function traceRoot(option) {
  const root = resolve(option ?? (process.env.TRACE_ROOT || join(repository, "captures")));
  // Anywhere else in the checkout could be committed to the public repository.
  if (inside(resolve(repository), root) && !inside(resolve(repository, "captures"), root)) {
    throw new Error("Keep traces in captures/ or outside this repository");
  }
  return root;
}

function expand(paths) {
  return paths.flatMap(path => {
    const full = resolve(path);
    if (!statSync(full).isDirectory()) return [full];
    return readdirSync(full, { withFileTypes: true })
      .filter(item => item.isFile() && !item.name.startsWith("."))
      .map(item => join(full, item.name))
      .sort();
  });
}

const stem = path => join(dirname(path), parse(path).name);

/**
 * Copy captures into the store. A file no source recognizes is kept beside the capture
 * with the same name (a converted .ydraw, say) and otherwise skipped. Nothing that is
 * already stored is changed, and the files given are left where they are.
 */
export function importFiles(paths, root, { environment, captured, firmware, note, now = new Date() } = {}) {
  if (environment && !ENVIRONMENTS.includes(environment)) {
    throw new Error(`environment must be one of ${ENVIRONMENTS.join(", ")}`);
  }
  const files = [...new Set(expand(paths))].map(path => ({ path, detected: detectSource(readFileSync(path)) }));
  const captures = files.filter(file => file.detected);
  const skipped = files.filter(file => !file.detected && !captures.some(other => stem(other.path) === stem(file.path)))
    .map(file => basename(file.path));
  const traces = captures.map(({ path, detected }) => {
    const companions = files.filter(file => !file.detected && stem(file.path) === stem(path)).map(file => file.path);
    const originals = [path, ...companions].map(source => {
      const buffer = readFileSync(source);
      return { source, path: `original/${basename(source)}`, sha256: sha256(buffer), bytes: buffer.length };
    });
    const id = `trace-${originals[0].sha256.slice(0, 16)}`;
    const directory = join(root, "traces", id);
    const name = basename(path);
    if (existsSync(directory)) {
      const stored = loadTrace(root, id).manifest.files.map(file => file.sha256);
      const notStored = originals.filter(file => !stored.includes(file.sha256)).map(file => basename(file.source));
      return { id, name, added: false, notStored };
    }
    const hints = detected.source.hints(name);
    const where = environment ?? hints.environment ?? "unknown";
    const manifest = {
      schema: 1,
      id,
      source: { tool: detected.source.tool, format: detected.format, firmware: firmware ?? "NA" },
      input: detected.input,
      captured: captured ?? hints.captured ?? "NA",
      environment: where,
      // Bench, home and unlabelled traces never count as evidence about a device.
      deviceEvidence: where === "boat",
      notes: note ?? "",
      imported: now.toISOString(),
      files: originals.map(({ source, ...file }) => file),
    };
    // Build beside the destination, then rename, so a trace is never half there.
    const incoming = join(root, "traces", `.incoming-${id}-${process.pid}`);
    rmSync(incoming, { recursive: true, force: true });
    mkdirSync(join(incoming, "original"), { recursive: true });
    for (const file of originals) {
      const copy = join(incoming, file.path);
      copyFileSync(file.source, copy, constants.COPYFILE_EXCL);
      if (sha256(readFileSync(copy)) !== file.sha256) throw new Error(`Copy of ${file.path} does not match`);
      chmodSync(copy, 0o444);
    }
    writeFileSync(join(incoming, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, { flag: "wx" });
    renameSync(incoming, directory);
    return { id, name, added: true, environment: where };
  });
  return { traces, skipped };
}

export function listIds(root) {
  const folder = join(root, "traces");
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter(name => /^trace-[0-9a-f]{16}$/.test(name)).sort();
}

/** A trace by its id or any unambiguous start of it, with or without "trace-". */
export function loadTrace(root, query) {
  const wanted = query.startsWith("trace-") ? query : `trace-${query}`;
  const matches = listIds(root).filter(id => id.startsWith(wanted));
  if (matches.length !== 1) throw new Error(`${matches.length ? "More than one trace matches" : "No trace matches"} ${query}`);
  const directory = join(root, "traces", matches[0]);
  const manifest = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8"));
  return { directory, manifest };
}

/** The path of the first original, after checking every original against the manifest. */
export function verifiedOriginal({ directory, manifest }) {
  for (const file of manifest.files) {
    const path = resolve(directory, file.path);
    if (relative(directory, path).startsWith("..") || sha256(readFileSync(path)) !== file.sha256) {
      throw new Error(`${manifest.id}: ${file.path} is not the file that was imported`);
    }
  }
  return resolve(directory, manifest.files[0].path);
}

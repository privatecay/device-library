// Maintenance only. The site builds offline from the checked-in projection.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const version = "10.0.0";
const source = `repos/canboat/canboat/contents/docs/canboat.json?ref=v${version}`;
const db = JSON.parse(execFileSync("gh", ["api", source, "-H", "Accept: application/vnd.github.raw+json"],
  { maxBuffer: 16 * 1024 * 1024 }));
if (db.Version !== version || db.Protocol !== "nmea2000" || db.License !== "Apache License Version 2.0") {
  throw new Error("Check the upstream version, protocol and license before importing");
}
const license = execFileSync("curl", ["-fsSL", "https://www.apache.org/licenses/LICENSE-2.0.txt"], { encoding: "utf8" });
if (!license.includes("END OF TERMS AND CONDITIONS")) throw new Error("Missing Apache license");

// A fallback describes a range of unknown messages, not a definition for its first number.
const messages = db.PGNs.filter(p => !p.Fallback).map(p => ({
  number: p.PGN, name: p.Description, description: p.Explanation, transport: p.Type,
  complete: p.Complete, priority: p.Priority, bytes: p.Length, minimumBytes: p.MinLength,
  interval: p.TransmissionInterval, irregular: p.TransmissionIrregular,
  fields: p.Fields.map(f => ({
    name: f.Name, type: f.FieldType, bits: f.BitLength, unit: f.Unit, match: f.Match,
    resolution: ["NUMBER", "DURATION", "TIME", "DATE"].includes(f.FieldType) ? f.Resolution : undefined,
  })),
}));
const note = "Modified for the Marine Equipment Library: selected message and field metadata, omitted fallback ranges, renamed keys.";
const header = JSON.stringify({ version, copyright: db.Copyright, note }).slice(0, -1);
writeFileSync(new URL("../site/canboat.json", import.meta.url),
  `${header},\n"messages":[\n${messages.map(p => JSON.stringify(p)).join(",\n")}\n]}\n`);
writeFileSync(new URL("../site/canboat-license.txt", import.meta.url), `${db.Copyright}${note}\n\n${license}`);
console.log(`Imported ${messages.length} definitions from CANboat v${version}.`);

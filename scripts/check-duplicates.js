import { catalog } from "../index.js";
import { catalogIdentities, duplicateCandidates, findEquipment } from "../identity.js";

const entries = catalogIdentities(catalog);
const query = process.argv.slice(2).join(" ").trim();
if (query) {
  const matches = findEquipment(entries, query);
  for (const { manufacturer, model } of matches) {
    const { profile } = catalog.manufacturers[manufacturer][model];
    console.log(`${manufacturer} ${model} — profile: ${profile}`);
  }
  console.log(matches.length
    ? "Compare the variant and sources before merging verified changes in place."
    : "No match. Check alternate spellings and part numbers before adding a model.");
} else {
  const matches = duplicateCandidates(entries);
  if (matches.length) {
    console.error("Review possible duplicate equipment:\n" + matches.join("\n"));
    process.exitCode = 1;
  } else {
    console.log(`Checked ${entries.length} catalog entries; no duplicate identity keys found.`);
  }
}

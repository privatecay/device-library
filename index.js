import { existsSync, readFileSync, readdirSync } from "node:fs";

function folders(parent) {
  return readdirSync(parent, { withFileTypes: true })
    .filter(item => item.isDirectory() && !item.name.startsWith("."))
    .map(item => new URL(`${item.name}/`, parent))
    .sort();
}

const read = url => JSON.parse(readFileSync(url, "utf8"));
const manufacturers = Object.create(null);
export const simulations = Object.create(null);

for (const make of folders(new URL("manufacturers/", import.meta.url))) {
  for (const folder of folders(make)) {
    const { manufacturer, model, ...device } = read(new URL("device.json", folder));
    const models = manufacturers[manufacturer] ??= Object.create(null);
    if (models[model]) throw new Error(`Duplicate model: ${manufacturer} ${model}`);
    // A summary is enough for catalog membership. Research and simulation are independent.
    const details = new URL("specifications.json", folder);
    const record = existsSync(details) ? read(details) : { specifications: "NA" };
    models[model] = { ...record, ...device };
    const definition = new URL("simulation.json", folder);
    if (!existsSync(definition)) continue;
    if (!device.profile || simulations[device.profile]) throw new Error(`Missing or duplicate profile: ${folder}`);
    simulations[device.profile] = read(definition);
  }
}

export const catalog = { version: 1, manufacturers };

// What the website and the published feed leave out. The library does not list
// product dimensions; sourced values stay in the JSON records.

// Sections and measurements that only describe physical size or mounting holes.
const SIZE_KEYS = new Set([
  "dimensions", "cutout", "mountingHoles", "mountCenters", "legacyCutoutClaims", "boreDiameter",
  "coredHullInnerHoleDiameter", "horizontalPitch", "verticalPitch", "holeDiameter", "fastenerDiameter",
  "terminalPitch", "baseWidthAcrossFeet", "baseDepth", "panelThickness", "recommendedDiameter",
]);
// Keys that mean physical size only inside these sections.
const SIZE_KEYS_IN = {
  package: new Set(["height", "width", "length"]),
  mounting: new Set(["height", "width", "diameter"]),
  publishedProductRatings: new Set(["width", "comparisonWidth", "gimbalDepth"]),
};

const isSize = (key, parent) => SIZE_KEYS.has(key) || Boolean(SIZE_KEYS_IN[parent]?.has(key));

function prune(value, parent) {
  if (Array.isArray(value)) return value.map(item => prune(item, parent));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !isSize(key, parent))
    .map(([key, item]) => [key, prune(item, key)]));
}

export function publicSpecifications(specifications) {
  if (!specifications || typeof specifications !== "object") return specifications;
  const result = prune(specifications);
  // Weight is not a size. Keep any mass that was filed with the dimensions.
  const { dimensions } = specifications;
  const weight = Object.entries(dimensions ?? {}).filter(([key]) => /mass|weight/i.test(key));
  if (weight.length) result.weight = { sourceIds: dimensions.sourceIds, ...Object.fromEntries(weight) };
  return result;
}

export function isSizeField(field) {
  const parts = field.split(".");
  return parts.some((key, i) => isSize(key, parts[i - 1]) || /dimension|depthCandidates/i.test(key));
}

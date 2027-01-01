// Two-space JSON that keeps short objects and arrays on one line, so catalog
// records stay readable when a script rewrites them.
export function formatJson(value, indent = "", lead = 0) {
  // Normalize first, so undefined values are dropped exactly as JSON.stringify would.
  if (!indent && !lead) value = JSON.parse(JSON.stringify(value));
  const flat = inline(value);
  if (value === null || typeof value !== "object" || indent.length + lead + flat.length <= 110) return flat;
  const inner = `${indent}  `;
  const entries = Array.isArray(value)
    ? value.map(item => inner + formatJson(item, inner))
    : Object.entries(value).map(([key, item]) => {
      const label = `${JSON.stringify(key)}: `;
      return inner + label + formatJson(item, inner, label.length);
    });
  const [open, close] = Array.isArray(value) ? "[]" : "{}";
  return `${open}\n${entries.join(",\n")}\n${indent}${close}`;
}

function inline(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(inline).join(", ")}]`;
  const entries = Object.entries(value).map(([key, item]) => `${JSON.stringify(key)}: ${inline(item)}`);
  return entries.length ? `{${entries.join(", ")}}` : "{}";
}

// Shared helpers for decoders.

/**
 * Join the notifications of one connection into a byte stream, keeping the time of
 * each part. `clean` may remove bytes from a notification before it is joined.
 */
export function joinChunks(chunks, clean = data => data) {
  const parts = [];
  const marks = [];
  let length = 0;
  for (const { timeMs, data } of chunks) {
    const part = clean(data);
    marks.push([length, timeMs]);
    parts.push(part);
    length += part.length;
  }
  const timeAt = at => marks.findLast(([start]) => start <= at)?.[1];
  return { bytes: Buffer.concat(parts), timeAt };
}

export const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;

/** The names of the checks that failed, from [name, passed] pairs. */
export const failed = checks => checks.filter(([, passed]) => !passed).map(([name]) => name);

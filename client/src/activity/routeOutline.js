// A device-only schematic, not a geographic map. Inputs are radians and must
// remain within the worker; outputs contain only quantized relative positions.
const TAU = 2 * Math.PI;
const MAX_SOURCE = 25000;
export const maxOutlinePoints = 256;
const MAX_SEGMENTS = 40;
const inset = 35;
const size = 1000 - 2 * inset;
const wrapped = n => ((n + Math.PI) % TAU + TAU) % TAU - Math.PI;
const validPoint = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lon) &&
  Math.abs(p.lat) <= Math.PI / 2 && Math.abs(p.lon) <= Math.PI;

// A proportional per-segment sampling budget preserves endpoints. Min 2 per
// segment prevents drawing a false connector over pauses/gaps. Extremely
// fragmented or malformed routes omit the schematic, not the activity summary.
function budgets(segments, total) {
  if (total <= maxOutlinePoints) return segments.map(s => s.length);
  const remainder = maxOutlinePoints - 2 * segments.length;
  const extras = total - 2 * segments.length;
  const out = segments.map(s => 2 + Math.floor(remainder * (s.length - 2) / extras));
  let left = maxOutlinePoints - out.reduce((a, b) => a + b, 0);
  for (let i = 0; left > 0 && i < out.length; i++) if (out[i] < segments[i].length) { out[i]++; left--; }
  return out;
}

export function relativeRouteOutline(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_SEGMENTS) return null;
  const segments = [];
  let total = 0;
  for (const segment of raw) {
    if (!Array.isArray(segment) || (total += segment.length) > MAX_SOURCE || !segment.every(validPoint)) return null;
    if (segment.length >= 2) segments.push(segment);
  }
  if (!segments.length) return null;
  total = segments.reduce((n, s) => n + s.length, 0);
  const first = segments[0][0];
  // Use local equirectangular projection and unwrap antimeridian crossings.
  // Bounds use all source points, not only the sampled subset.
  const lonScale = Math.max(1e-6, Math.cos(first.lat));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const projected = segments.map(segment => {
    let last = first.lon, unwrapped = 0;
    return segment.map(point => {
      unwrapped += wrapped(point.lon - last); last = point.lon;
      const x = unwrapped * lonScale;
      const y = first.lat - point.lat;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      return [x, y];
    });
  });
  const w = maxX - minX, h = maxY - minY, extent = Math.max(w, h);
  if (!Number.isFinite(extent) || extent < 1e-9 || extent > Math.PI / 2) return null;
  const scale = size / extent;
  const dx = (1000 - w * scale) / 2, dy = (1000 - h * scale) / 2;
  const quotas = budgets(segments, total);
  const rounded = projected.map((segment, index) => {
    const points = [];
    for (let i = 0; i < quotas[index]; i++) {
      const [x, y] = segment[Math.round(i * (segment.length - 1) / (quotas[index] - 1))];
      const point = [Math.max(0, Math.min(1000, Math.round(dx + (x - minX) * scale))),
        Math.max(0, Math.min(1000, Math.round(dy + (y - minY) * scale)))];
      const prev = points.at(-1);
      if (!prev || prev[0] !== point[0] || prev[1] !== point[1]) points.push(point);
    }
    return points;
  }).filter(segment => segment.length >= 2);
  // Never attach origin, scale, real coordinates, time, bounds, source counts,
  // or distance to the outline. Returned shape alone is still private.
  return rounded.length ? rounded : null;
}

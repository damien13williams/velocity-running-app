import { relativeRouteOutline } from "./routeOutline.js";

// Per-file worker-only accumulator. FIT signed semicircles are converted to
// radians only after both native record coordinate fields have been verified.
// Missing/invalid GPS splits the trace instead of bridging a location gap.
// Device pause timing and route distance are not inferred from this sketch.
export function createFitRouteCollector() {
  let segments = [], current = null, count = 0;
  const semicircle = Math.PI / 2147483648;
  function feed(rawLat, rawLon) {
    if (!segments) return;
    if (!Number.isInteger(rawLat) || !Number.isInteger(rawLon) || rawLat === 2147483647 || rawLon === 2147483647 ||
        Math.abs(rawLat) > 1073741824 || rawLon < -2147483648 || rawLon > 2147483647) {
      current = null;
      return;
    }
    if (++count > 25000) { segments = null; current = null; return; }
    if (!current) {
      if (segments.length >= 40) { segments = null; return; }
      current = [];
      segments.push(current);
    }
    current.push({ lat: rawLat * semicircle, lon: rawLon * semicircle });
  }
  function result() {
    const outline = relativeRouteOutline(segments);
    // Drop raw source geometry as soon as the normalized outline is derived.
    segments = null; current = null;
    return outline;
  }
  return Object.freeze({ feed, result });
}

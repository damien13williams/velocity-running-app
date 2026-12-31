import { fitCrc } from "./fit.js";
// Fictional 5 km run, no GPS, names, device identifiers or real athlete data.
// Byte helpers are intentionally exported for synthetic parser tests only.
export function syntheticFit({ fileType = 4, sport = 1, elapsed = 1500000, timer = 1470000, distance = 500000, hr = 162, maxHr = 177, cadence = 88, ascent = 42, sessions = 1, lapCount = 5, bigEndian = false, headerSize = 14, developer = false, compressed = false, gps = false, duplicateSession = false } = {}) {
  const order = !bigEndian;
  const data = [];
  function number(n, size, little = order) {
    const buffer = new ArrayBuffer(size), view = new DataView(buffer);
    if (size === 1) view.setUint8(0, n);
    if (size === 2) view.setUint16(0, n, little);
    if (size === 4) view.setUint32(0, n, little);
    return Array.from(new Uint8Array(buffer));
  }
  function def(local, global, fields, dev = false) {
    data.push(0x40 | local | (dev ? 0x20 : 0), 0, bigEndian ? 1 : 0, ...number(global, 2), fields.length);
    for (const field of fields) data.push(...field);
    if (dev) data.push(1, 9, 2, 0);
  }
  function mesg(local, values, isCompressed = false, dev = false) {
    data.push(isCompressed ? 0x80 | (local << 5) | 1 : local);
    for (const [n, size] of values) data.push(...number(n, size));
    if (dev) data.push(99, 99);
  }
  def(0, 0, [[0, 1, 0]]); mesg(0, [[fileType, 1]]);
  if (compressed) {
    def(3, 20, [[253, 4, 134], [3, 1, 2]]);
    mesg(3, [[1000000000, 4], [150, 1]]);
    mesg(3, [[151, 1]], true);
  }
  if (gps) {
    // Imaginary geometry near the equator, not an actual route.
    def(5, 20, [[0, 4, 133], [1, 4, 133]]);
    for (const [lat, lon] of [[0, 0], [0, 150000], [100000, 180000], [180000, 70000], [100000, 0]]) mesg(5, [[lat, 4], [lon, 4]]);
  }
  const sessionFields = [[5, 1, 0], [7, 4, 134], [8, 4, 134], [9, 4, 134], [16, 1, 2], [17, 1, 2], [18, 1, 2], [22, 2, 132], [26, 2, 132]];
  def(1, 18, sessionFields, developer);
  const values = [[sport, 1], [elapsed, 4], [timer, 4], [distance, 4], [hr, 1], [maxHr, 1], [cadence, 1], [ascent, 2], [lapCount, 2]];
  mesg(1, values, false, developer);
  if (duplicateSession) mesg(1, values, false, developer);
  def(2, 19, [[7, 4, 134], [8, 4, 134], [9, 4, 134], [15, 1, 2]]);
  for (let i = 0; i < lapCount; i++) mesg(2, [[Math.floor(elapsed / Math.max(1, lapCount)), 4], [Math.floor(timer / Math.max(1, lapCount)), 4], [Math.floor(distance / Math.max(1, lapCount)), 4], [Math.min(254, hr), 1]]);
  def(4, 34, [[1, 2, 132]]); mesg(4, [[sessions, 2]]);
  const header = [headerSize, 0x20, 0, 0, ...number(data.length, 4, true), 46, 70, 73, 84];
  if (headerSize === 14) header.push(...number(fitCrc(header), 2, true));
  const file = [...header, ...data];
  return new Uint8Array([...file, ...number(fitCrc(file), 2, true)]);
}

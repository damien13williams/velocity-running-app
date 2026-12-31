import { maxBytes } from "./limits.js";
import { createFitRouteCollector } from "./fitRouteCollector.js";

// Original, bounded reader of the publicly documented FIT binary format.
// Garmin FIT protocol: https://developer.garmin.com/fit/protocol/
// Activity message structure: https://developer.garmin.com/fit/file-types/activity/
// We decode only a single running session's summary fields. Coordinates,
// device identifiers, timestamps and actual record samples never leave the worker.
function check(ok) { if (!ok) throw new Error("Unsupported FIT activity"); }

export function fitCrc(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xa001 : 0);
  }
  return crc;
}

const messages = { file: 0, session: 18, lap: 19, activity: 34 };
const summaryFields = {
  [messages.file]: { 0: [1, 0] },
  [messages.session]: { 5: [1, 0], 7: [4, 6], 8: [4, 6], 9: [4, 6], 16: [1, 2], 17: [1, 2], 18: [1, 2], 22: [2, 4], 26: [2, 4] },
  [messages.lap]: { 7: [4, 6], 8: [4, 6], 9: [4, 6], 15: [1, 2] },
  [messages.activity]: { 1: [2, 4] },
};

function numeric(view, pos, size, little) {
  if (size === 1) { const n = view.getUint8(pos); return n === 255 ? undefined : n; }
  if (size === 2) { const n = view.getUint16(pos, little); return n === 65535 ? undefined : n; }
  const n = view.getUint32(pos, little); return n === 4294967295 ? undefined : n;
}
const seconds = raw => raw / 1000;
const kilometers = raw => raw / 100000;
function metric(value, min, max) {
  return Number.isFinite(value) && value >= min && value <= max ? value : undefined;
}
function lapSummary(fields) {
  const elapsed = seconds(fields[7]), timer = seconds(fields[8]), km = kilometers(fields[9]);
  if (!(elapsed > 0 && elapsed < 86400 && timer > 0 && timer <= elapsed && km >= 0 && km <= 500)) return null;
  const avgHr = metric(fields[15], 30, 240);
  return { km, elapsed: Math.round(elapsed), timer: Math.round(timer), ...(avgHr === undefined ? {} : { avgHr }) };
}

export function summarizeFit(input, { includeOutline = false } = {}) {
  check(input instanceof ArrayBuffer || ArrayBuffer.isView(input));
  const bytes = input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  check(bytes.length >= 14 && bytes.length <= maxBytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = bytes[0];
  check((headerSize === 12 || headerSize === 14) && (bytes[1] >>> 4) >= 1 && (bytes[1] >>> 4) <= 2);
  check(bytes[8] === 46 && bytes[9] === 70 && bytes[10] === 73 && bytes[11] === 84);
  const end = headerSize + view.getUint32(4, true);
  check(end + 2 === bytes.length && end > headerSize);
  if (headerSize === 14 && view.getUint16(12, true) !== 0) check(fitCrc(bytes.subarray(0, 12)) === view.getUint16(12, true));
  check(fitCrc(bytes.subarray(0, end)) === view.getUint16(end, true));
  let pos = headerSize, count = 0, hasTimestamp = false;
  const defs = new Array(16);
  let fileType, fileCount = 0, session, activityCount = 0, numSessions, lapCount = 0;
  const laps = [];
  const route = includeOutline ? createFitRouteCollector() : null;
  const take = n => { check(Number.isSafeInteger(n) && n >= 0 && pos + n <= end); const start = pos; pos += n; return start; };
  const byte = () => bytes[take(1)];
  while (pos < end) {
    check(++count <= 100000);
    const header = byte(), compressed = (header & 0x80) !== 0;
    const local = compressed ? (header >>> 5) & 3 : header & 15;
    if (!compressed && (header & 0x40)) {
      check((header & 0x10) === 0 && byte() === 0);
      const arch = byte(); check(arch === 0 || arch === 1);
      const little = arch === 0;
      const global = view.getUint16(take(2), little), n = byte();
      check(n > 0);
      const fields = [], seen = new Set();
      for (let i = 0; i < n; i++) {
        const id = byte(), size = byte(), type = byte() & 31;
        check(size > 0 && !seen.has(id)); seen.add(id);
        fields.push({ id, size, type });
      }
      let developerBytes = 0;
      if (header & 0x20) {
        const devCount = byte();
        for (let i = 0; i < devCount; i++) { byte(); const size = byte(); byte(); check(size > 0); developerBytes += size; }
      }
      defs[local] = { little, global, fields, developerBytes };
      continue;
    }
    check(compressed || (header & 0x30) === 0);
    const def = defs[local]; check(def);
    const { little, global, fields, developerBytes } = def;
    const values = Object.create(null);
    if (compressed) check(hasTimestamp && fields[0].id === 253 && fields[0].size === 4 && fields[0].type === 6);
    for (let i = compressed ? 1 : 0; i < fields.length; i++) {
      const { id, size, type } = fields[i], start = take(size);
      // Only establish that the stream has a full timestamp; do not retain it.
      if (id === 253 && size === 4 && type === 6 && view.getUint32(start, little) !== 4294967295) hasTimestamp = true;
      if (route && global === 20 && (id === 0 || id === 1) && size === 4 && type === 5) values[`route${id}`] = view.getInt32(start, little);
      const expected = summaryFields[global]?.[id];
      if (expected) {
        check(expected[0] === size && expected[1] === type);
        values[id] = numeric(view, start, size, little);
      }
    }
    take(developerBytes);
    if (route && global === 20) route.feed(values.route0, values.route1);
    if (global === messages.file) { check(++fileCount === 1); fileType = values[0]; }
    if (global === messages.session) { check(!session); session = values; }
    if (global === messages.activity) { check(++activityCount === 1); numSessions = values[1]; }
    if (global === messages.lap) { check(++lapCount <= 250); laps.push(lapSummary(values)); }
  }
  // FIT file type 4 is a recorded activity, sport 1 is running. Single session only.
  check(pos === end && fileCount === 1 && fileType === 4 && activityCount === 1 && numSessions === 1 && session?.[5] === 1);
  const elapsed = seconds(session[7]), timer = seconds(session[8]), km = kilometers(session[9]);
  check(elapsed >= 1 && elapsed < 86400 && timer >= 1 && timer <= elapsed && km > 0 && km <= 500);
  const avgHr = metric(session[16], 30, 240), maxHr = metric(session[17], 30, 240);
  // The running cadence subfield stores strides/minute (two steps per stride).
  const cadence = metric(session[18], 20, 125);
  const ascent = metric(session[22], 0, 20000);
  const result = { km, elapsed: Math.round(elapsed), timer: Math.round(timer), format: "fit" };
  if (avgHr !== undefined) result.avgHr = avgHr;
  if (maxHr !== undefined && (avgHr === undefined || maxHr >= avgHr)) result.maxHr = maxHr;
  if (cadence !== undefined) result.stepsPerMinute = cadence * 2;
  if (ascent !== undefined) result.ascent = ascent;
  // Optional lap summaries only when all are valid and the session count agrees.
  if (lapCount && (session[26] === undefined || session[26] === lapCount) && laps.every(Boolean)) result.laps = laps;
  const outline = route?.result();
  if (outline) result.outline = outline;
  return result;
}

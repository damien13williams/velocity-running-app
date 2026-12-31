import test from "node:test";
import assert from "node:assert/strict";
import { summarizeFit, fitCrc } from "../src/activity/fit.js";
import { syntheticFit } from "../src/activity/syntheticFit.js";

test("single run summary uses device timer and no identifying or route data", () => {
  const s = summarizeFit(syntheticFit());
  assert.deepEqual(Object.keys(s), ["km", "elapsed", "timer", "format", "avgHr", "maxHr", "stepsPerMinute", "ascent", "laps"]);
  assert.deepEqual({ ...s, laps: undefined }, { km: 5, elapsed: 1500, timer: 1470, format: "fit", avgHr: 162, maxHr: 177, stepsPerMinute: 176, ascent: 42, laps: undefined });
  assert.equal(s.laps.length, 5); assert.deepEqual(s.laps[0], { km: 1, elapsed: 300, timer: 294, avgHr: 162 });
});
test("supports both architectures, legacy headers, skipped developer fields and compressed records", () => {
  for (const options of [{ bigEndian: true }, { headerSize: 12 }, { developer: true }, { compressed: true }, { bigEndian: true, developer: true, compressed: true }]) assert.deepEqual(summarizeFit(syntheticFit(options)), summarizeFit(syntheticFit()));
});
test("missing or unreasonable optional values never become fabricated metrics", () => {
  const s = summarizeFit(syntheticFit({ hr: 255, maxHr: 255, cadence: 255, ascent: 65535, lapCount: 0 }));
  assert.deepEqual(s, { km: 5, elapsed: 1500, timer: 1470, format: "fit" });
  const invalid = summarizeFit(syntheticFit({ hr: 180, maxHr: 140, cadence: 180 }));
  assert.equal(invalid.avgHr, 180); assert.ok(!Object.hasOwn(invalid, "maxHr") && !Object.hasOwn(invalid, "stepsPerMinute"));
});
test("rejects course and workout files, cycling, multisport, invalid totals, duplicate sessions and invalid checksums", () => {
  for (const options of [{ fileType: 6 }, { fileType: 5 }, { sport: 2 }, { sessions: 2 }, { duplicateSession: true }, { distance: 0 }, { elapsed: 86400000 }, { timer: 1600000 }, { distance: 4294967295 }]) assert.throws(() => summarizeFit(syntheticFit(options)));
  const bad = syntheticFit(); bad[20] ^= 1; assert.throws(() => summarizeFit(bad));
  assert.throws(() => summarizeFit(syntheticFit().slice(0, -1)));
  assert.throws(() => summarizeFit(new Uint8Array(4194305)));
});
test("CRC standard check and rejects malformed message definition even with repaired file CRC", () => {
  assert.equal(fitCrc(new TextEncoder().encode("123456789")), 0xbb3d);
  const bad = syntheticFit(); bad[21] = 0; // zero field size in the first definition
  const crc = fitCrc(bad.subarray(0, -2)); new DataView(bad.buffer).setUint16(bad.length - 2, crc, true);
  assert.throws(() => summarizeFit(bad));
});

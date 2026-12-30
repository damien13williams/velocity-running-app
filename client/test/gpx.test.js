import test from "node:test";
import assert from "node:assert/strict";
import { summarize } from "../src/activity/gpx.js";

const point = (lon, time) => `<trkpt lat="0" lon="${lon}"><time>2026-01-01T${time}Z</time></trkpt>`;
const pair = point(0, "00:00:00") + point(0.01, "00:05:00");
const track = points => `<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>${points}</trkseg></trk></gpx>`;
const read = xml => summarize(new TextEncoder().encode(xml));
test("only summary leaves parser, segment gaps affect elapsed but not distance", () => {
  const summary = read(track(pair + "</trkseg><trkseg>" + point(10, "00:10:00") + point(10.01, "00:15:00")));
  assert.deepEqual(Object.keys(summary), ["km", "elapsed"]);
  assert.equal(summary.elapsed, 900);
  assert.ok(Math.abs(summary.km - 2.2239) < 0.001);
});
test("reject unsafe XML, malformed tracks and invalid measurements", () => {
  const xml = track(pair);
  for (const bad of ["<!DOCTYPE gpx>" + xml, xml.slice(0,-1), xml.replace("0.01", "NaN"),
    xml.replace("0.01","181"), xml.replace("00:05","00:00"), xml.replace("01-01","02-31"),
    xml.replace("00:05:00Z","00:05:00"), track(pair + point(2,"00:06:00").replace("01-01","01-02")),
    track("<x>".repeat(17) + "</x>".repeat(17) + pair)]) assert.throws(() => read(bad));
});
test("bounded bytes and sample count", () => {
  assert.throws(() => summarize(new Uint8Array(4194305)));
  const points = Array.from({length:25001}, (_, i) => point(i%2 / 10000, new Date(i*1000).toISOString().slice(11,19)));
  assert.throws(() => read(track(points.join(""))));
});

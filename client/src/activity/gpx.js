import { SaxesParser } from "saxes";

import { maxBytes } from "./limits.js";
import { relativeRouteOutline } from "./routeOutline.js";
function check(ok) {
  if (!ok) throw new Error("Unsupported GPX");
}

function coordinate(value, max) {
  check(typeof value === "string" && /^-?\d{1,3}(?:\.\d{1,15})?$/.test(value) && Math.abs(Number(value)) <= max);
  return Number(value) * Math.PI / 180;
}

function distance(a, b) {
  const h = Math.sin((a.lat - b.lat) / 2) ** 2 +
    Math.cos(a.lat) * Math.cos(b.lat) * Math.sin((a.lon - b.lon) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, h)));
}

// Narrow GPX subset. Only one track, with a UTC timestamp for every point.
export function summarize(bytes, { includeOutline = false } = {}) {
  check(bytes.byteLength > 0 && bytes.byteLength <= maxBytes);
  const xml = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  check(!/<!DOCTYPE|<!ENTITY/i.test(xml));
  const parser = new SaxesParser({ xmlns: true });
  const stack = [];
  let ns, tracks = 0, samples = 0, nodes = 0, segment = 0;
  let point, previous, start, end, km = 0, timestamp = "";
  let trace = includeOutline ? [] : null;
  parser.on("doctype", () => check(false));
  parser.on("processinginstruction", () => check(false));
  parser.on("cdata", () => check(false));
  parser.on("attribute", attr => check(attr.value.length <= 1024));
  parser.on("opentag", tag => {
    check(++nodes <= 200000 && stack.length < 16 && Object.keys(tag.attributes).length <= 32);
    const name = tag.local;
    const parent = stack.at(-1);
    check(parent !== "time");
    if (!parent) {
      ns = tag.uri;
      check(name === "gpx" && /^http:\/\/www\.topografix\.com\/GPX\/1\/[01]$/.test(ns));
    }
    if (["trk", "trkseg", "trkpt", "time"].includes(name)) check(tag.uri === ns);
    if (name === "trk") check(stack.length === 1 && ++tracks === 1);
    if (name === "trkseg") {
      check(parent === "trk");
      previous = null;
      segment = 0;
      if (trace) { if (trace.length === 40) trace = null; else trace.push([]); }
    }
    if (name === "trkpt") {
      check(parent === "trkseg" && ++samples <= 25000);
      segment++;
      point = { lat: coordinate(tag.attributes.lat?.value, 90), lon: coordinate(tag.attributes.lon?.value, 180) };
    }
    if (name === "time" && point) {
      check(parent === "trkpt" && !point.timed);
      timestamp = "";
    }
    check(!["rte", "wpt"].includes(name));
    stack.push(name);
  });
  parser.on("text", text => {
    if (point && stack.at(-1) === "time") {
      timestamp += text;
      check(timestamp.length <= 40);
    }
  });
  parser.on("closetag", () => {
    const name = stack.pop();
    if (name === "time" && point) {
      const iso = timestamp.trim();
      check(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(iso));
      const ms = Date.parse(iso);
      check(Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 19) === iso.slice(0, 19));
      start ??= ms;
      check((end === undefined || ms > end) && ms - start < 86400000);
      end = ms;
      point.timed = true;
    }
    if (name === "trkpt") {
      check(point.timed);
      if (previous) km += distance(previous, point);
      if (trace) trace.at(-1).push({ lat: point.lat, lon: point.lon });
      previous = point;
      point = null;
    }
    if (name === "trkseg") check(segment >= 2);
  });
  parser.write(xml).close();
  check(samples >= 2 && km > 0 && km <= 500 && end - start >= 1000);
  const outline = trace ? relativeRouteOutline(trace) : null;
  return { km, elapsed: Math.round((end - start) / 1000), ...(outline ? { outline } : {}) };
}

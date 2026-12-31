import test from "node:test";
import assert from "node:assert/strict";
import { mappedGpx, totalDistance, totalElapsed, segments, visibleSegments, mileSplits } from "../src/demo/map/syntheticMappedRun.js";
import { summarize } from "../src/activity/gpx.js";
import { readFileSync } from "node:fs";

test("fictional mapped sample uses the actual GPX worker parser and matching GPS distance and time",()=>{
 const result=summarize(new TextEncoder().encode(mappedGpx()),{includeOutline:true});
 assert(Math.abs(result.km*1000-totalDistance)<.0001);
 assert.equal(result.elapsed,totalElapsed);
 assert(result.outline.length===1);
 assert.deepEqual(Object.keys(result).sort(),["elapsed","km","outline"]);
 assert(segments.every(s=>s.pace>300 && s.pace<600));
});
test("fictional mile splits reconcile, endpoint hiding doesn't alter workout summary or invent routes",()=>{
 const splits=mileSplits();assert(Math.abs(splits.reduce((sum,s)=>sum+s.seconds,0)-totalElapsed)<=.5);
 assert(Math.abs(splits.reduce((sum,s)=>sum+s.miles,0)-totalDistance/1609.344)<1e-8);
 const shown=visibleSegments(true),all=visibleSegments(false);
 assert.notDeepEqual(shown[0].start,all[0].start);
 assert.notDeepEqual(shown.at(-1).end,all.at(-1).end);
 assert.equal(visibleSegments(false)[0].start[0],segments[0].start[0]);
 assert.equal(visibleSegments(false).length,segments.length);
});
test("local geographic fixture retains source attribution, license and bounded demo extent",()=>{
 const data=JSON.parse(readFileSync(new URL("../src/demo/map/centralParkBasemap.json",import.meta.url),"utf8"));
 assert.equal(data.license,"ODbL-1.0");assert(data.copyright.includes("OpenStreetMap contributors"));
 assert(data.width>100&&data.height===800);
 for(const [lon,lat] of segments.flatMap(s=>[s.start,s.end]))assert(lon>=data.bounds[0]&&lon<=data.bounds[2]&&lat>=data.bounds[1]&&lat<=data.bounds[3]);
 assert(Object.keys(data.paths).length===5 && data.paths.major.length>1000);
});

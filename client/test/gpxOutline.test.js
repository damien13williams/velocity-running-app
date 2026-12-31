import test from "node:test";
import assert from "node:assert/strict";
import { summarize } from "../src/activity/gpx.js";
const point=(lat,lon,t)=>`<trkpt lat="${lat}" lon="${lon}"><time>2026-12-31T00:${t}:00Z</time></trkpt>`;
const raw=new TextEncoder().encode(`<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>${point(35,-97,"00")}${point(35,-96.99,"05")}</trkseg><trkseg>${point(35.01,-96.99,"08")}${point(35.02,-96.98,"10")}</trkseg></trk></gpx>`);
test("GPX retains the existing private summary by default; outline opt-in contains relative points separately per segment",()=>{
 const normal=summarize(raw);const opted=summarize(raw,{includeOutline:true});
 assert.deepEqual(Object.keys(normal),['km','elapsed']);
 assert.equal(opted.km,normal.km);assert.equal(opted.elapsed,normal.elapsed);assert.equal(opted.outline.length,2);
 assert.deepEqual(Object.keys(opted),['km','elapsed','outline']);
 assert.ok(opted.outline.flat(2).every(n=>Number.isInteger(n)&&n>=0&&n<=1000));
 assert.ok(!JSON.stringify(opted).includes('"lat"')&&!JSON.stringify(opted).includes('"lon"'));
});
test("highly fragmented GPX retains valid metrics but omits unhelpful/potentially expensive trace",()=>{
 let segments='';for(let i=0;i<41;i++){const t=i*2;const fmt=n=>new Date(Date.UTC(2026,11,31,0,0,n)).toISOString();segments+=`<trkseg><trkpt lat="0" lon="0"><time>${fmt(t)}</time></trkpt><trkpt lat="0" lon="0.00001"><time>${fmt(t+1)}</time></trkpt></trkseg>`;}
 const b=new TextEncoder().encode(`<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk>${segments}</trk></gpx>`);
 const s=summarize(b,{includeOutline:true});assert.ok(s.km>0);assert.ok(!Object.hasOwn(s,'outline'));
});

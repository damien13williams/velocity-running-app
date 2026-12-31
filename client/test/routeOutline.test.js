import test from "node:test";
import assert from "node:assert/strict";
import { relativeRouteOutline, maxOutlinePoints } from "../src/activity/routeOutline.js";
const deg = n => n * Math.PI / 180;
const p = (lat, lon) => ({ lat: deg(lat), lon: deg(lon) });

test("only relative quantized pairs remain; longitude translation hides the absolute origin", () => {
  const first = [[p(35, -97), p(35, -96.99), p(35.01,-96.99)]];
  const shifted = [[p(35, 60), p(35, 60.01), p(35.01,60.01)]];
  assert.deepEqual(relativeRouteOutline(first), relativeRouteOutline(shifted));
  for(const seg of relativeRouteOutline(first)) for(const pair of seg) assert.ok(pair.length===2 && pair.every(x=>Number.isInteger(x)&&x>=0&&x<=1000));
});
test("antimeridian crossing stays local and orientations and segment boundaries are preserved", () => {
  const cross=[[p(2,179.99), p(2,-179.99),p(2.01,-179.99)],[p(2.02,-179.98),p(2.03,-179.98)]];
  const normal=[[p(2,0),p(2,.02),p(2.01,.02)],[p(2.02,.03),p(2.03,.03)]];
  assert.deepEqual(relativeRouteOutline(cross),relativeRouteOutline(normal));
  assert.equal(relativeRouteOutline(cross).length,2);
  assert.ok(relativeRouteOutline(cross)[0][2][1] < relativeRouteOutline(cross)[0][1][1]);
});
test("bounded sampling retains both endpoints and gaps, degenerate/invalid routes omit preview",()=>{
  const segments=Array.from({length:5},(_,n)=>Array.from({length:5000},(_,i)=>p(n*.1+i*.000001,i*.000001)));
  const outline=relativeRouteOutline(segments);
  assert.equal(outline.length,5);
  assert.ok(outline.flat().length<=maxOutlinePoints);
  assert.deepEqual(relativeRouteOutline([[p(0,0),p(0,0)]]),null);
  assert.deepEqual(relativeRouteOutline([[p(0,0),p(100,0)]]),null);
  assert.deepEqual(relativeRouteOutline([[p(0,0),{lat:NaN,lon:0}]]),null);
  assert.deepEqual(relativeRouteOutline([Array(25001).fill(p(0,0))]),null);
  assert.deepEqual(relativeRouteOutline(Array(41).fill([p(0,0),p(0,.001)])),null);
});
test("handles polar routes without leaking additional keys",()=>{
  const outline=relativeRouteOutline([[p(89.999,0),p(89.999,.001),p(89.998,.002)]]);
  assert.ok(outline && outline.flat(2).every(Number.isFinite));
  assert.ok(!JSON.stringify(outline).includes('lat')&&!JSON.stringify(outline).includes('lon'));
});

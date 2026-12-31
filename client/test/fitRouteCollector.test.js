import test from "node:test";
import assert from "node:assert/strict";
import { createFitRouteCollector } from "../src/activity/fitRouteCollector.js";
const semicircle = degrees=>Math.round(degrees/180*2147483648);
const add=(c,a,b)=>c.feed(semicircle(a),semicircle(b));
test('valid FIT coordinate pairs produce relative segments with invalid points splitting gaps',()=>{
 const c=createFitRouteCollector();add(c,35,-97);add(c,35,-96.99);c.feed(undefined,undefined);add(c,35.01,-96.99);add(c,35.02,-96.98);
 const r=c.result();assert.equal(r.length,2);assert.ok(r.flat(2).every(n=>Number.isInteger(n)&&n>=0&&n<=1000));assert.equal(c.result(),null);
});
test('invalid signed semicircle sentinel, no GPS, and too many fragmented tracks omit outline',()=>{
 const c=createFitRouteCollector();c.feed(2147483647,100);c.feed(0,2147483647);assert.equal(c.result(),null);
 const fragmented=createFitRouteCollector();for(let i=0;i<41;i++){add(fragmented,0,i*.01);add(fragmented,0,i*.01+.001);fragmented.feed(undefined,undefined);}assert.equal(fragmented.result(),null);
 const polar=createFitRouteCollector();add(polar,89.9,179.99);add(polar,89.9,-179.99);assert.ok(polar.result());
});

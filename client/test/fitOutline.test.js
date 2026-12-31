import test from "node:test";
import assert from "node:assert/strict";
import { summarizeFit } from "../src/activity/fit.js";
import { syntheticFit } from "../src/activity/syntheticFit.js";
test("FIT outline opt-in, raw GPS and identity fields never returned",()=>{
 const base=summarizeFit(syntheticFit({gps:true}));
 assert.ok(!Object.hasOwn(base,"outline"));
 const extra=summarizeFit(syntheticFit({gps:true}),{includeOutline:true});
 assert.deepEqual({...extra,outline:undefined},{...base,outline:undefined});
 assert.ok(extra.outline && extra.outline.flat(2).every(n=>Number.isInteger(n)&&n>=0&&n<=1000));
 assert.ok(!JSON.stringify(extra).includes('"lat"')&&!JSON.stringify(extra).includes('"lon"'));
 assert.ok(!Object.hasOwn(summarizeFit(syntheticFit(),{includeOutline:true}),"outline"));
});

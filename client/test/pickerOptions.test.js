import { test } from "node:test";
import assert from "node:assert/strict";
import { initials, matchOptions } from "../src/components/pickerOptions.js";
const options = [
  { value: "one", label: "Jordan Lee", detail: "North Ridge", badge: "Coach" },
  { value: "two", label: "Jordan Lane", detail: "North Ridge", badge: "Athlete" },
  { value: "three", label: "Blair Miller", detail: "Valley Track", badge: "Assistant" },
];
test("picker search combines names, program and role; preserves scoped when filtering", () => {
  assert.deepEqual(matchOptions(options,"jordan north coach").map(x=>x.value),["one"]);
  assert.deepEqual(matchOptions(options,"NORTH   JORDAN").map(x=>x.value),["one","two"]);
  assert.deepEqual(matchOptions(options,"no match"), []);
  assert.deepEqual(matchOptions(options,"  "), options);
});
test("initial markers handle whitespace, initials and empty names", () => {
  assert.equal(initials(" Jordan   Lee "),"JL");
  assert.equal(initials("Valley"),"V");
  assert.equal(initials("  "),"—");
});

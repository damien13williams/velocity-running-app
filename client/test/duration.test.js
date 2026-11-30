import { test } from "node:test";
import assert from "node:assert/strict";
import { durationParts, durationSeconds, formatElapsedTime } from "../src/training.js";

test("duration fields accept partial entries and distinguish blank from zero", () => {
  assert.equal(durationSeconds(["", "42", "15"]), 2535);
  assert.equal(durationSeconds(["1", "05", "30"]), 3930);
  assert.equal(durationSeconds(["1", "", ""]), 3600);
  assert.equal(durationSeconds(["", "", ""]), null);
  assert.equal(durationSeconds(["", "", "0"]), 0);
});

test("saved durations round-trip and invalid time fields are rejected", () => {
  assert.deepEqual(durationParts(3930), [1, 5, 30]);
  assert.equal(durationSeconds(durationParts(3930)), 3930);
  assert.equal(formatElapsedTime(3930), "1:05:30");
  assert.equal(formatElapsedTime(2535), "42:15");
  assert.throws(() => durationSeconds(["", "60", "2"]), RangeError);
  assert.throws(() => durationSeconds(["", "5", "0.5"]), RangeError);
});

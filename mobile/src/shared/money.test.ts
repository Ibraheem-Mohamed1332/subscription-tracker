import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMoneyMinor, minorUnitDigits, parseMoneyToMinor } from "./money.ts";

test("parses decimal money to integer minor units without float math", () => {
  assert.deepEqual(parseMoneyToMinor("22.99", "USD"), { ok: true, minor: 2299 });
  assert.deepEqual(parseMoneyToMinor("0.1", "USD"), { ok: true, minor: 10 });
  assert.deepEqual(parseMoneyToMinor("0.10", "EGP"), { ok: true, minor: 10 });
  assert.deepEqual(parseMoneyToMinor("10", "USD"), { ok: true, minor: 1000 });
  assert.deepEqual(parseMoneyToMinor("19.99", "JPY"), { ok: false, message: "JPY does not use decimal places." });
  assert.deepEqual(parseMoneyToMinor("1200", "JPY"), { ok: true, minor: 1200 });
  assert.deepEqual(parseMoneyToMinor("1.234", "BHD"), { ok: true, minor: 1234 });
});

test("rejects commas and invalid amounts", () => {
  assert.equal(parseMoneyToMinor("1,5", "USD").ok, false);
  assert.equal(parseMoneyToMinor("", "USD").ok, false);
  assert.equal(parseMoneyToMinor("-2", "USD").ok, false);
  assert.equal(parseMoneyToMinor("2.999", "USD").ok, false);
  assert.equal(parseMoneyToMinor("abc", "USD").ok, false);
});

test("formats minor units without floating point", () => {
  assert.equal(minorUnitDigits("jpy"), 0);
  assert.equal(formatMoneyMinor(2299, "USD"), "USD 22.99");
  assert.equal(formatMoneyMinor(5, "USD"), "USD 0.05");
  assert.equal(formatMoneyMinor(1200, "JPY"), "JPY 1200");
  assert.equal(formatMoneyMinor(1234, "BHD"), "BHD 1.234");
});

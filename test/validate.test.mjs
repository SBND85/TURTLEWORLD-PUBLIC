import assert from "node:assert/strict";
import test from "node:test";
import { formatMoney, isIsoDate, monthBounds, parseAmountToCents } from "../src/validate.mjs";

test("money accepts demo amounts and rejects junk", () => {
  assert.equal(parseAmountToCents("3.25"), 325);
  assert.equal(parseAmountToCents("10"), 1000);
  assert.equal(parseAmountToCents("0"), null);
  assert.equal(parseAmountToCents("12.345"), null);
  assert.equal(parseAmountToCents("$12"), null);
  assert.equal(parseAmountToCents("20000.01"), null);
  assert.equal(formatMoney(6420), "$64.20");
  assert.equal(formatMoney(-450), "-$4.50");
});

test("dates and months stay on the calendar", () => {
  assert.equal(isIsoDate("2026-12-06"), true);
  assert.equal(isIsoDate("2026-02-31"), false);
  assert.deepEqual(monthBounds("2026-12"), { start: "2026-12-01", end: "2027-01-01" });
});

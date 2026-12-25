import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  computePaySlipNetSalary,
  paySlipDaysBetweenInclusive,
  validatePaySlipEditInput,
} from "@/modules/erp/lib/pay-slip-edit-validation";

describe("computePaySlipNetSalary", () => {
  it("sums basic and allowance", () => {
    assert.equal(computePaySlipNetSalary(1000, 250), 1250);
    assert.equal(computePaySlipNetSalary(0, 0), 0);
  });
});

describe("paySlipDaysBetweenInclusive", () => {
  it("counts inclusive calendar days", () => {
    assert.equal(paySlipDaysBetweenInclusive("2026-01-01", "2026-01-31"), 31);
    assert.equal(paySlipDaysBetweenInclusive("2026-02-01", "2026-02-28"), 28);
  });

  it("returns null for invalid ranges", () => {
    assert.equal(paySlipDaysBetweenInclusive("2026-02-01", "2026-01-01"), null);
  });
});

describe("validatePaySlipEditInput", () => {
  it("accepts consistent input", () => {
    assert.equal(
      validatePaySlipEditInput({
        basicSalary: 1000,
        allowance: 100,
        fromDate: "2026-01-01",
        toDate: "2026-01-31",
        daysCount: 31,
      }),
      null,
    );
  });

  it("rejects days mismatch", () => {
    assert.match(
      validatePaySlipEditInput({
        basicSalary: 1000,
        allowance: 0,
        fromDate: "2026-01-01",
        toDate: "2026-01-31",
        daysCount: 30,
      }) ?? "",
      /must match/i,
    );
  });

  it("rejects negative amounts", () => {
    assert.match(
      validatePaySlipEditInput({
        basicSalary: -1,
        allowance: 0,
        fromDate: "2026-01-01",
        toDate: "2026-01-01",
        daysCount: 1,
      }) ?? "",
      /basic salary/i,
    );
  });
});
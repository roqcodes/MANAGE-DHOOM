import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isPaySlipPaidByBalance } from "@/modules/erp/lib/pay-slip-paid-status";

describe("isPaySlipPaidByBalance", () => {
  it("marks paid when balance does not exceed later accruals", () => {
    assert.equal(isPaySlipPaidByBalance(0, 0), true);
    assert.equal(isPaySlipPaidByBalance(500, 3000), true);
  });

  it("marks unpaid when balance exceeds later accruals", () => {
    assert.equal(isPaySlipPaidByBalance(3000, 0), false);
    assert.equal(isPaySlipPaidByBalance(1500, 500), false);
  });
});
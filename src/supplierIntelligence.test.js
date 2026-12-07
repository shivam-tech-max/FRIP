import assert from "node:assert/strict";
import test from "node:test";
import { buildSupplierIntelligence } from "./supplierIntelligence.js";

test("ranks suppliers, share, rising spend, and concentration", () => {
  const result = buildSupplierIntelligence({
    suppliers: [
      { id: "fresh", name: "Fresh Foods" },
      { id: "daily", name: "Daily Distributors" },
    ],
    transactions: [
      { type: "purchase", date: "2026-12-01", supplierId: "fresh", amount: 7000 },
      { type: "purchase", date: "2026-10-15", supplierId: "fresh", amount: 5000 },
      { type: "purchase_return", date: "2026-12-02", supplierId: "fresh", amount: 500 },
      { type: "purchase", date: "2026-12-03", supplierId: "daily", amount: 3000 },
      { type: "purchase", date: "2026-10-20", supplierId: "daily", amount: 1000 },
    ],
  }, "2026-12-06");

  assert.equal(result.topSupplier.name, "Fresh Foods");
  assert.equal(result.suppliers[0].allTime, 11500);
  assert.equal(result.suppliers[0].concentrationPercent > 70, true);
  assert.equal(result.highConcentration.length, 1);
  assert.equal(result.risingSuppliers[0].name, "Daily Distributors");
  assert.equal(result.risingSuppliers[0].changePercent, 200);
});

test("handles unlinked purchases and no supplier history", () => {
  const result = buildSupplierIntelligence({
    suppliers: [],
    transactions: [
      { type: "purchase", date: "2026-12-01", amount: 500 },
    ],
  }, "2026-12-06");

  assert.equal(result.topSupplier.name, "Unlinked supplier");
  assert.equal(result.totalSpend, 500);
  assert.equal(result.highConcentration.length, 1);
  assert.equal(result.risingSuppliers.length, 0);
});

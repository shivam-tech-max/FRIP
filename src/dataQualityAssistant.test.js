import assert from "node:assert/strict";
import test from "node:test";
import { analyzeDataQuality } from "./dataQualityAssistant.js";

test("reports missing costs, balances, incomplete products, duplicates, and stale data", () => {
  const result = analyzeDataQuality({
    openingBalances: null,
    products: [
      { id: "milk", name: "Milk", unitCost: null, unitPrice: 40, stock: 5 },
    ],
    transactions: [
      { id: "a", type: "sale", date: "2026-12-01", productId: "milk", quantity: 2, amount: 80, unitCost: null, description: "Milk sale" },
      { id: "b", type: "sale", date: "2026-12-01", productId: "milk", quantity: 2, amount: 80, unitCost: null, description: "Milk sale" },
    ],
  }, "2026-12-06");

  assert.equal(result.totals.activeTransactions, 2);
  assert.equal(result.totals.missingCosts, 2);
  assert.equal(result.issues.some((issue) => issue.id === "opening-balances"), true);
  assert.equal(result.issues.some((issue) => issue.id === "duplicate-entries"), true);
  assert.equal(result.issues.some((issue) => issue.id === "incomplete-products"), true);
  assert.equal(result.issues.some((issue) => issue.id === "missing-costs"), true);
  assert.equal(result.status, "Critical");
});

test("returns a clean score for complete recent records", () => {
  const result = analyzeDataQuality({
    openingBalances: { cash: 1000, bank: 2000, date: "2026-10-01" },
    products: [
      { id: "rice", name: "Rice", unitCost: 30, unitPrice: 45, stock: 20 },
    ],
    transactions: [
      { id: "sale-1", type: "sale", date: "2026-12-01", productId: "rice", quantity: 2, amount: 90, unitCost: 30, description: "Rice" },
      { id: "expense-1", type: "expense", date: "2026-12-02", amount: 500, description: "Utilities", status: "active" },
    ],
  }, "2026-12-06");

  assert.equal(result.score, 100);
  assert.equal(result.status, "Excellent");
  assert.equal(result.issues.length, 0);
});

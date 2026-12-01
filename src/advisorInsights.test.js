import assert from "node:assert/strict";
import test from "node:test";
import { analyzeBusinessData } from "./advisorInsights.js";

test("prioritizes stock, margin, declining sales, expense, and offer signals with evidence", () => {
  const workspace = {
    products: [
      { id: "milk", name: "Milk", stock: 3, lowStockThreshold: 5, unitCost: 3, expiryDate: "2025-02-20" },
    ],
    transactions: [
      { id: "previous-sale", type: "sale", date: "2025-01-05", productId: "milk", quantity: 20, amount: 2000, unitCost: 95 },
      { id: "current-sale", type: "sale", date: "2025-02-05", productId: "milk", quantity: 10, amount: 1000, unitCost: 95 },
      { id: "previous-expense", type: "expense", date: "2025-01-08", category: "Power", amount: 500 },
      { id: "current-expense", type: "expense", date: "2025-02-06", category: "Power", amount: 1000 },
      { id: "cancelled-sale", type: "sale", date: "2025-02-07", productId: "milk", quantity: 100, amount: 10000, unitCost: 1, status: "cancelled" },
    ],
    events: [{ id: "promo", name: "Weekend offer", startDate: "2025-02-15", endDate: "2025-02-16", discount: 10 }],
  };

  const result = analyzeBusinessData(workspace, "2025-02-10");
  const titles = result.insights.map((item) => item.title);

  assert.equal(result.metrics.sales, 1000);
  assert.equal(result.metrics.expenses, 1000);
  assert.equal(result.metrics.grossProfit, 50);
  assert.equal(result.metrics.salesChange, -50);
  assert.ok(titles.includes("Milk: stock may need replenishing"));
  assert.ok(titles.includes("Milk: expiry approaching"));
  assert.ok(titles.includes("Milk: low recorded gross margin"));
  assert.ok(titles.includes("Milk: sales slowed"));
  assert.ok(titles.includes("Power expenses need a review"));
  assert.ok(titles.includes("Weekend offer: promotion window"));
  assert.equal(result.insights[0].target, "Products & Stock");
  assert.ok(result.insights.every((item) => item.evidence && item.action && item.target));
});

test("does not claim profit or product margin when sale cost is missing", () => {
  const result = analyzeBusinessData({
    products: [{ id: "tea", name: "Tea", stock: 10, lowStockThreshold: 2, unitCost: 2 }],
    transactions: [{ type: "sale", date: "2025-02-05", productId: "tea", quantity: 1, amount: 100 }],
    events: [],
  }, "2025-02-10");

  assert.equal(result.metrics.grossProfit, null);
  assert.equal(result.insights.some((item) => item.category === "profit"), false);
});

test("returns a clear no-history result without inventing actions", () => {
  const result = analyzeBusinessData({ products: [], transactions: [], events: [] }, "2025-02-10");

  assert.equal(result.hasEnoughData, false);
  assert.equal(result.metrics.sales, 0);
  assert.equal(result.metrics.grossProfit, null);
  assert.deepEqual(result.insights, []);
});

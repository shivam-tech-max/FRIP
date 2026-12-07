import assert from "node:assert/strict";
import test from "node:test";
import { buildSalesIntelligence } from "./salesIntelligence.js";

test("ranks top sellers, declining products, slow movers, and categories", () => {
  const result = buildSalesIntelligence({
    products: [
      { id: "milk", name: "Milk", category: "Dairy", stock: 12 },
      { id: "bread", name: "Bread", category: "Bakery", stock: 20 },
      { id: "rice", name: "Rice", category: "Grocery", stock: 30 },
    ],
    transactions: [
      { type: "sale", date: "2026-12-01", productId: "milk", quantity: 10, amount: 300 },
      { type: "sale", date: "2026-12-02", productId: "bread", quantity: 4, amount: 100 },
      { type: "sale", date: "2026-11-01", productId: "milk", quantity: 20, amount: 600 },
      { type: "sale", date: "2026-11-01", productId: "bread", quantity: 10, amount: 250 },
      { type: "sale_return", date: "2026-12-03", productId: "bread", quantity: 1, amount: 25 },
    ],
  }, "2026-12-06");

  assert.equal(result.topProducts[0].name, "Milk");
  assert.equal(result.topProducts[0].currentUnits, 10);
  assert.equal(result.decliningProducts[0].name, "Bread");
  assert.equal(result.decliningProducts[0].changePercent, -70);
  assert.deepEqual(result.slowMovingProducts.map((item) => item.name), ["Rice"]);
  assert.equal(result.categoryPerformance.find((item) => item.name === "Dairy").currentRevenue, 300);
});

test("handles no sales and sale returns safely", () => {
  const result = buildSalesIntelligence({
    products: [{ id: "x", name: "X", category: "Other", stock: 5 }],
    transactions: [
      { type: "sale_return", date: "2026-12-01", productId: "x", quantity: 2, amount: 50 },
    ],
  }, "2026-12-06");

  assert.equal(result.topProducts.length, 0);
  assert.equal(result.slowMovingProducts[0].name, "X");
  assert.equal(result.categoryPerformance[0].currentRevenue, -50);
});

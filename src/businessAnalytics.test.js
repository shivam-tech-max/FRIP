import assert from "node:assert/strict";
import test from "node:test";
import { analyzeProductPerformance, buildFinancialRiskSignals, calculateProfitLoss } from "./businessAnalytics.js";

test("profit and loss nets returns, excludes purchases, and does not invent missing costs", () => {
  const transactions = [
    { type: "sale", date: "2026-11-04", amount: 100, quantity: 2, unitCost: 20 },
    { type: "sale_return", date: "2026-11-05", amount: 10, quantity: 1, unitCost: 20 },
    { type: "expense", date: "2026-11-06", amount: 5, category: "Power" },
    { type: "purchase", date: "2026-11-07", amount: 200, quantity: 10, unitCost: 20 },
    { type: "sale", date: "2026-11-08", amount: 900, quantity: 9, unitCost: 1, status: "cancelled" },
  ];

  const complete = calculateProfitLoss(transactions, "2026-11-01", "2026-11-30");
  assert.equal(complete.netSales, 90);
  assert.equal(complete.costOfGoodsSold, 20);
  assert.equal(complete.grossProfit, 70);
  assert.equal(complete.netProfit, 65);
  assert.equal(complete.purchases, 200);

  const incomplete = calculateProfitLoss([
    { type: "sale", date: "2026-11-04", amount: 100, quantity: 1 },
  ], "2026-11-01", "2026-11-30");
  assert.equal(incomplete.grossProfit, null);
  assert.equal(incomplete.netProfit, null);
  assert.equal(incomplete.missingCostEntries, 1);
});

test("product analysis nets returns, scopes months, and reports missing unit costs", () => {
  const result = analyzeProductPerformance({
    products: [
      { id: "tea", name: "Tea", stock: 5, unitCost: 2 },
      { id: "rice", name: "Rice", stock: 2, unitCost: 3 },
    ],
    transactions: [
      { type: "sale", date: "2026-11-02", productId: "tea", quantity: 3, amount: 30, unitCost: 2 },
      { type: "sale_return", date: "2026-11-03", productId: "tea", quantity: 1, amount: 10, unitCost: 2 },
      { type: "sale", date: "2026-11-04", productId: "rice", quantity: 1, amount: 8 },
      { type: "sale", date: "2026-10-31", productId: "tea", quantity: 50, amount: 500, unitCost: 2 },
    ],
  }, "2026-11");

  assert.equal(result.unitsSold, 3);
  assert.equal(result.netSales, 28);
  assert.equal(result.grossProfit, null);
  assert.equal(result.missingCostEntries, 1);
  assert.equal(result.products.find((product) => product.id === "tea").grossProfit, 16);
  assert.equal(result.products.find((product) => product.id === "rice").margin, null);
});

test("financial risk signals include actionable account, cost, stock, and expiry issues", () => {
  const result = calculateProfitLoss([
    { type: "sale", date: "2026-11-05", amount: 100, quantity: 1 },
  ], "2026-11-01", "2026-11-30");
  const risk = buildFinancialRiskSignals({
    workspace: {
      products: [
        { id: "milk", name: "Milk", stock: 2, lowStockThreshold: 3, unitCost: 10, expiryDate: "2026-11-20" },
        { id: "bread", name: "Bread", stock: 0, lowStockThreshold: 2, unitCost: 4 },
      ],
    },
    result,
    balances: { cash: -1, bank: 100 },
    insights: [{ category: "expenses", title: "Power expenses need a review", reason: "Spending increased." }],
    today: "2026-11-29",
  });

  assert.ok(risk.signals.some((signal) => signal.target === "Accounts" && signal.tone === "red"));
  assert.ok(risk.signals.some((signal) => signal.title === "Profit cannot be fully assessed"));
  assert.ok(risk.signals.some((signal) => signal.target === "Purchases"));
  assert.ok(risk.signals.some((signal) => signal.title === "Milk has recorded expired stock"));
  assert.ok(risk.signals.some((signal) => signal.target === "Profit & Loss" && signal.title.includes("Power")));
  assert.equal(risk.productsNeedingReview, 2);
});

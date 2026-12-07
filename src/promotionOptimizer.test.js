import assert from "node:assert/strict";
import test from "node:test";
import { buildPromotionPlan } from "./promotionOptimizer.js";

test("flags a stock shortfall for an active product offer", () => {
  const plan = buildPromotionPlan({
    products: [
      { id: "milk", name: "Milk", category: "Dairy", stock: 5, unitCost: 20, unitPrice: 40 },
    ],
    transactions: [
      { type: "sale", date: "2026-12-01", productId: "milk", quantity: 30, amount: 1200 },
    ],
    events: [
      { id: "promo", name: "Milk weekend", startDate: "2026-12-06", endDate: "2026-12-12", discount: 10, productId: "milk" },
    ],
  }, "2026-12-06");

  assert.equal(plan[0].status, "Active");
  assert.equal(plan[0].readiness, "Stock risk");
  assert.equal(plan[0].tone, "red");
  assert.equal(plan[0].stockShortfall, 2);
  assert.equal(plan[0].estimatedMarginPerUnit, 16);
});

test("handles whole-store upcoming offers and no sales", () => {
  const plan = buildPromotionPlan({
    products: [
      { id: "rice", name: "Rice", category: "Grocery", stock: 50, unitCost: 30, unitPrice: 45 },
    ],
    transactions: [],
    events: [
      { id: "offer", name: "Holiday sale", startDate: "2026-12-20", endDate: "2026-12-25", discount: 5, productId: null },
    ],
  }, "2026-12-06");

  assert.equal(plan[0].status, "Upcoming");
  assert.equal(plan[0].productName, "Whole store");
  assert.equal(plan[0].readiness, "Demand unknown");
  assert.equal(plan[0].demandUnits, 0);
  assert.equal(plan[0].projectedDemand, 0);
});

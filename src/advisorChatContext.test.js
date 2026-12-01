import assert from "node:assert/strict";
import test from "node:test";
import { buildAdvisorChatSummary } from "./advisorChatContext.js";

test("builds useful bounded store context without exposing transaction details or contact records", () => {
  const workspace = {
    products: [
      { id: "milk", name: "Sensitive product name", category: "Dairy", stock: 10, unitCost: 20, unitPrice: 30, lowStockThreshold: 2, expiryDate: "2026-12-10" },
      { id: "bread", name: "Bread", category: "Bakery", stock: 0, unitCost: 15, unitPrice: 25, lowStockThreshold: 5, expiryDate: "" },
    ],
    transactions: [
      { type: "expense", date: "2026-11-20", category: "Power", amount: 500, description: "Private bill detail" },
      { type: "expense", date: "2026-11-21", category: "Power", amount: 300, description: "Another private detail", status: "cancelled" },
      { type: "sale", date: "2026-11-22", customerName: "Private customer", productId: "milk", quantity: 3, amount: 90, unitCost: 20, paymentMethod: "Cash" },
      { type: "purchase", date: "2026-11-23", supplierId: "supplier-1", productId: "milk", quantity: 20, amount: 400, paymentMethod: "Bank" },
    ],
    suppliers: [{ id: "supplier-1", name: "Private supplier", phone: "private contact" }],
    events: [{ name: "December offer", startDate: "2026-12-01", endDate: "2026-12-10", discount: 10 }],
    openingBalances: { cash: 1000, bank: 2000, date: "2026-10-01" },
  };
  const analysis = {
    metrics: {
      start: "2026-10-31",
      end: "2026-11-29",
      sales: 90,
      previousSales: 0,
      salesChange: null,
      grossProfit: 30,
      expenses: 500,
      inventoryCost: 200,
      salesCount: 1,
      productCount: 2,
    },
    products: [
      { id: "milk", currentUnits: 3, previousUnits: 0, revenue: 90, margin: 33.3 },
      { id: "bread", currentUnits: 0, previousUnits: 0, revenue: 0, margin: null },
    ],
    insights: [{ title: "Milk expiry approaching", reason: "Check recorded expiry.", action: "Review stock." }],
  };

  const summary = buildAdvisorChatSummary(workspace, analysis);
  const serialized = JSON.stringify(summary);

  assert.deepEqual(summary.expenseCategories, [{ name: "Power", amount: 500 }]);
  assert.equal(summary.stockUnits, 10);
  assert.equal(summary.outOfStockCount, 1);
  assert.equal(summary.expiringSoonCount, 1);
  assert.equal(summary.grossProfitEstimate, 30);
  assert.equal(summary.productDetails[0].name, "Bread");
  assert.equal(summary.productDetails.find((product) => product.name === "Sensitive product name").unitsSold30d, 3);
  assert.deepEqual(summary.supplierPurchases, [{
    name: "Private supplier",
    purchases30d: 400,
    purchasesAllTime: 400,
  }]);
  assert.deepEqual(summary.accountPosition, { openingDate: "2026-10-01", cash: 1090, bank: 1600 });
  assert.equal(summary.upcomingOffers[0].name, "December offer");
  assert.equal(summary.monthlyTrend.length, 6);
  assert.equal(serialized.includes("Private bill detail"), false);
  assert.equal(serialized.includes("Private customer"), false);
  assert.equal(serialized.includes("private contact"), false);
  assert.equal(serialized.includes("supplier-1"), false);
  assert.equal(serialized.includes("description"), false);
});

test("bounds product details while reporting how many products were omitted", () => {
  const products = Array.from({ length: 55 }, (_value, index) => ({
    id: `product-${index}`,
    name: `Product ${index}`,
    category: "Grocery",
    stock: 10,
    lowStockThreshold: 2,
    unitCost: 5,
    unitPrice: 8,
  }));
  const summary = buildAdvisorChatSummary({
    products,
    transactions: [],
    suppliers: [],
    events: [],
  }, {
    metrics: {
      start: "2026-11-01",
      end: "2026-11-30",
      sales: 0,
      previousSales: 0,
      salesChange: 0,
      grossProfit: null,
      expenses: 0,
      inventoryCost: 2750,
      salesCount: 0,
      productCount: products.length,
    },
    products: [],
    insights: [],
  });

  assert.equal(summary.productDetails.length, 50);
  assert.equal(summary.omittedProductCount, 5);
});

import assert from "node:assert/strict";
import test from "node:test";
import { answerLocalAdvisor } from "./localAdvisor.js";

const analysis = {
  metrics: {
    start: "2026-11-01",
    end: "2026-11-30",
    sales: 1200,
    salesChange: -10,
    grossProfit: 300,
    expenses: 200,
  },
  insights: [{
    category: "expenses",
    title: "Power expenses need a review",
    evidence: "1200 recorded.",
  }],
};

test("local advisor answers store questions without a configured provider", () => {
  const reply = answerLocalAdvisor("How are sales?", {
    workspace: { products: [], events: [] },
    analysis,
  });
  assert.match(reply, /₹1,200/);
  assert.match(reply, /down 10.0%/);
});

test("local advisor does not use business context when the user turns it off", () => {
  const reply = answerLocalAdvisor("What is my profit?", {
    workspace: { products: [], events: [] },
    analysis,
    includeSummary: false,
  });
  assert.match(reply, /context is turned off/i);
  assert.doesNotMatch(reply, /₹1,200/);
});

test("local advisor clearly reports incomplete costs and limits unsupported questions", () => {
  const incomplete = answerLocalAdvisor("What is my gross profit?", {
    workspace: { products: [], events: [] },
    analysis: { ...analysis, metrics: { ...analysis.metrics, grossProfit: null } },
  });
  const unsupported = answerLocalAdvisor("Write me a poem", {
    workspace: { products: [], events: [] },
    analysis,
  });
  assert.match(incomplete, /missing unit cost/i);
  assert.match(unsupported, /local mode/i);
});

test("local advisor identifies a specific product and the recorded top seller", () => {
  const workspace = {
    products: [{
      id: "milk",
      name: "Amul Gold Milk",
      category: "Dairy",
      stock: 3,
      lowStockThreshold: 5,
      unitCost: 24,
      unitPrice: 32,
      expiryDate: "2026-12-10",
    }],
    transactions: [],
    suppliers: [],
    events: [],
  };
  const productAnalysis = {
    ...analysis,
    products: [{
      id: "milk",
      name: "Amul Gold Milk",
      currentUnits: 12,
      revenue: 384,
      margin: 25,
    }],
  };
  const detail = answerLocalAdvisor("What is the stock and price for Amul Gold Milk?", {
    workspace,
    analysis: productAnalysis,
  });
  const topSeller = answerLocalAdvisor("Which products sell best?", {
    workspace,
    analysis: productAnalysis,
  });
  const restocking = answerLocalAdvisor("Which products need restocking?", {
    workspace,
    analysis: productAnalysis,
  });

  assert.match(detail, /Recorded stock: 3 units/);
  assert.match(detail, /₹32/);
  assert.match(detail, /12 units sold/);
  assert.match(topSeller, /Amul Gold Milk is the top recorded seller/);
  assert.match(restocking, /Amul Gold Milk: 3 units recorded/);
});

test("local advisor summarizes suppliers and account balances without claiming supplier quality", () => {
  const workspace = {
    products: [],
    transactions: [
      { type: "purchase", date: "2026-11-20", amount: 500, supplierId: "s1", paymentMethod: "Bank" },
      { type: "sale", date: "2026-11-21", amount: 700, paymentMethod: "Cash" },
    ],
    suppliers: [{ id: "s1", name: "Fresh Foods" }],
    events: [],
    openingBalances: { cash: 1000, bank: 2000, date: "2026-11-01" },
  };
  const supplierReply = answerLocalAdvisor("Compare my suppliers", { workspace, analysis });
  const accountReply = answerLocalAdvisor("What are my cash and bank balances?", { workspace, analysis });

  assert.match(supplierReply, /Fresh Foods: ₹500/);
  assert.match(supplierReply, /not supplier quality/i);
  assert.match(accountReply, /Cash: ₹1,700/);
  assert.match(accountReply, /Bank\/UPI: ₹1,500/);
});

test("local advisor answers the suggested upcoming-offers question", () => {
  const reply = answerLocalAdvisor("What offers are coming up?", {
    workspace: {
      products: [],
      transactions: [],
      suppliers: [],
      events: [{
        name: "December weekend offer",
        startDate: "2026-12-05",
        endDate: "2026-12-06",
        discount: 10,
      }],
    },
    analysis,
  });

  assert.match(reply, /December weekend offer/);
  assert.match(reply, /10% off/);
});

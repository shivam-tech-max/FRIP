import assert from "node:assert/strict";
import test from "node:test";
import { validateWorkspaceBackup } from "./workspaceBackup.js";

test("accepts a versioned workspace backup and supplies optional collections", () => {
  const restored = validateWorkspaceBackup({
    schemaVersion: 1,
    workspace: {
      shopName: "  Demo Store  ",
      transactions: [{ id: "sale-1", type: "sale", date: "2026-11-01", amount: 100 }],
      products: [{ id: "tea", name: "Tea", stock: 2, unitCost: 3, unitPrice: 5, lowStockThreshold: 1 }],
      openingBalances: null,
    },
  });

  assert.equal(restored.shopName, "Demo Store");
  assert.deepEqual(restored.suppliers, []);
  assert.deepEqual(restored.events, []);
  assert.deepEqual(restored.readInsightIds, []);
});

test("rejects malformed or unsupported backup data with an actionable error", () => {
  assert.throws(() => validateWorkspaceBackup({ schemaVersion: 2, workspace: {} }), /version is not supported/i);
  assert.throws(() => validateWorkspaceBackup({
    shopName: "Store",
    transactions: [{ id: "bad", type: "sale", date: "2026-02-30", amount: 10 }],
    products: [],
  }), /invalid date/i);
  assert.throws(() => validateWorkspaceBackup({
    shopName: "Store",
    transactions: [],
    products: [{ id: "tea", name: "Tea", stock: -1, unitCost: 3, unitPrice: 5, lowStockThreshold: 1 }],
  }), /stock must be a valid number/i);
});

import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeWorkbook,
  classifyHeaders,
  mapHeaders,
  parseImportRows,
} from "./smartExcelImport.js";

const emptyWorkspace = { products: [] };

test("classifies common sales, expense, purchase, and inventory headers", () => {
  assert.equal(classifyHeaders(["Sale Date", "Product Name", "Qty", "Selling Price"]), "sales");
  assert.equal(classifyHeaders(["Date", "Description", "Category", "Amount"]), "expenses");
  assert.equal(classifyHeaders(["Date", "Item", "Quantity Purchased", "Cost per Unit"]), "purchases");
  assert.equal(classifyHeaders(["Item", "Current Stock", "Cost Price", "Selling Price"]), "inventory");
  assert.equal(classifyHeaders(["Product", "Quantity", "Cost Price", "Selling Price"]), "inventory");
  assert.equal(classifyHeaders(["Col A", "Col B"]), null);
});

test("maps stock quantity columns for manually selected opening inventory", () => {
  assert.deepEqual(mapHeaders(["Product", "Quantity", "Cost Price", "Selling Price"], "inventory"), {
    product: "0",
    category: "",
    stock: "1",
    unitCost: "2",
    unitPrice: "3",
    lowStockThreshold: "",
    expiryDate: "",
  });
});

test("rejects payment methods that would not affect FRIP account balances", () => {
  const headers = ["Date", "Description", "Amount", "Payment Method"];
  const rows = parseImportRows({
    headers,
    rows: [["2026-10-12", "Electricity", 100, "Credit Card"]],
    type: "expenses",
    workspace: emptyWorkspace,
    columnMap: mapHeaders(headers, "expenses"),
  });

  assert.match(rows[0].errors.join(" "), /Cash, Bank, or UPI/);
});

test("parses expense rows and reports invalid values without including them", () => {
  const headers = ["Date", "Description", "Category", "Amount"];
  const columnMap = mapHeaders(headers, "expenses");
  const rows = parseImportRows({
    headers,
    rows: [
      ["2026-10-12", "Electricity", "Utilities", "2,450.50"],
      ["2026-02-31", "", "Rent", "0"],
    ],
    type: "expenses",
    workspace: emptyWorkspace,
    columnMap,
  });

  assert.equal(rows[0].errors.length, 0);
  assert.equal(rows[0].record.amount, 2450.5);
  assert.equal(rows[0].record.type, "expense");
  assert.equal(rows[1].errors.length, 3);
});

test("validates sales against stock as rows are processed", () => {
  const product = {
    id: "p1",
    name: "Rice",
    category: "Grains",
    stock: 5,
    unitCost: 30,
    unitPrice: 40,
  };
  const headers = ["Date", "Product", "Quantity", "Selling Price"];
  const rows = parseImportRows({
    headers,
    rows: [
      ["2026-10-12", "Rice", 3, 40],
      ["2026-10-13", "Rice", 3, 40],
    ],
    type: "sales",
    workspace: { products: [product] },
    columnMap: mapHeaders(headers, "sales"),
  });

  assert.equal(rows[0].errors.length, 0);
  assert.equal(rows[0].record.amount, 120);
  assert.equal(rows[0].record.unitCost, 30);
  assert.match(rows[1].errors.join(" "), /Only 2 units/);
});

test("rejects opening inventory that would duplicate existing products", () => {
  const headers = ["Product", "Opening Stock", "Cost Price", "Selling Price"];
  const rows = parseImportRows({
    headers,
    rows: [["Rice", 10, 30, 40]],
    type: "inventory",
    workspace: { products: [{ id: "p1", name: "rice", stock: 5 }] },
    columnMap: mapHeaders(headers, "inventory"),
  });

  assert.match(rows[0].errors.join(" "), /already exists/);
});

test("analyzes a complete demo workbook across inventory and transaction sheets", async () => {
  const XLSX = await import("xlsx");
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["Product", "Category", "Opening Stock", "Cost Price", "Selling Price"],
    ["Rice", "Staples", 10, 30, 40],
  ]), "Inventory");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["Sale Date", "Product", "Quantity", "Selling Price", "Amount", "Payment Method"],
    ["2026-11-29", "Rice", 2, 40, 80, "Cash"],
  ]), "Sales");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["Expense Date", "Description", "Category", "Amount"],
    ["2026-11-29", "Electricity", "Utilities", 100],
  ]), "Expenses");
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ["Opening Date", "Cash", "Bank"],
    ["2026-11-01", 5000, 10000],
  ]), "Balances");

  const plan = analyzeWorkbook(workbook, { products: [] });
  assert.equal(plan.sheets.length, 4);
  assert.equal(plan.validCount, 4);
  assert.deepEqual(plan.openingBalances, { cash: 5000, bank: 10000, date: "2026-11-01" });
});

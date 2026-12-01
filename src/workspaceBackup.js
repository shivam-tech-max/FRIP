const TRANSACTION_TYPES = new Set(["sale", "sale_return", "expense", "purchase", "purchase_return"]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isDateKey(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function requireText(value, label) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${label} is missing.`);
}

function requireFinite(value, label, { minimum = -Infinity } = {}) {
  if (!Number.isFinite(Number(value)) || Number(value) < minimum) {
    throw new Error(`${label} must be a valid number.`);
  }
}

function validateRecordArray(value, label, validateRecord) {
  if (!Array.isArray(value)) throw new Error(`${label} must be a list.`);
  value.forEach((record, index) => {
    if (!isRecord(record)) throw new Error(`${label} row ${index + 1} is invalid.`);
    validateRecord(record, index);
  });
}

export function validateWorkspaceBackup(input) {
  if (!isRecord(input)) throw new Error("The backup file must contain a JSON object.");
  if (input.schemaVersion !== undefined && input.schemaVersion !== 1) {
    throw new Error("This backup version is not supported.");
  }
  const workspace = input.workspace === undefined ? input : input.workspace;
  if (!isRecord(workspace)) throw new Error("The backup does not contain a valid workspace.");
  requireText(workspace.shopName, "Store name");

  validateRecordArray(workspace.transactions, "Transactions", (entry, index) => {
    requireText(entry.id, `Transaction ${index + 1} ID`);
    if (!TRANSACTION_TYPES.has(entry.type)) throw new Error(`Transaction ${index + 1} has an unsupported type.`);
    if (!isDateKey(entry.date)) throw new Error(`Transaction ${index + 1} has an invalid date.`);
    requireFinite(entry.amount, `Transaction ${index + 1} amount`, { minimum: 0 });
    if (entry.quantity !== undefined) requireFinite(entry.quantity, `Transaction ${index + 1} quantity`, { minimum: 0 });
  });
  validateRecordArray(workspace.products, "Products", (product, index) => {
    requireText(product.id, `Product ${index + 1} ID`);
    requireText(product.name, `Product ${index + 1} name`);
    for (const field of ["stock", "unitCost", "unitPrice", "lowStockThreshold"]) {
      requireFinite(product[field], `Product ${index + 1} ${field}`, { minimum: 0 });
    }
    if (product.expiryDate && !isDateKey(product.expiryDate)) {
      throw new Error(`Product ${index + 1} has an invalid expiry date.`);
    }
  });
  for (const [label, rows] of [["Suppliers", workspace.suppliers || []], ["Events", workspace.events || []]]) {
    validateRecordArray(rows, label, (record, index) => {
      requireText(record.id, `${label.slice(0, -1)} ${index + 1} ID`);
      requireText(record.name, `${label.slice(0, -1)} ${index + 1} name`);
      if (label === "Events") {
        if (!isDateKey(record.startDate) || !isDateKey(record.endDate) || record.endDate < record.startDate) {
          throw new Error(`Event ${index + 1} has an invalid date range.`);
        }
        if (record.discount !== null && record.discount !== undefined) {
          requireFinite(record.discount, `Event ${index + 1} discount`, { minimum: 0 });
          if (Number(record.discount) > 100) throw new Error(`Event ${index + 1} discount cannot exceed 100%.`);
        }
      }
    });
  }
  if (workspace.openingBalances !== null && workspace.openingBalances !== undefined) {
    if (!isRecord(workspace.openingBalances)) throw new Error("Opening balances are invalid.");
    requireFinite(workspace.openingBalances.cash, "Opening cash balance");
    requireFinite(workspace.openingBalances.bank, "Opening bank balance");
    if (workspace.openingBalances.date && !isDateKey(workspace.openingBalances.date)) {
      throw new Error("Opening balance date is invalid.");
    }
  }

  const readInsightIds = workspace.readInsightIds === undefined ? [] : workspace.readInsightIds;
  if (!Array.isArray(readInsightIds) || !readInsightIds.every((id) => typeof id === "string")) {
    throw new Error("Read notification IDs are invalid.");
  }
  const importHistory = workspace.importHistory === undefined ? [] : workspace.importHistory;
  if (!Array.isArray(importHistory)) throw new Error("Import history must be a list.");

  return {
    shopName: workspace.shopName.trim(),
    transactions: workspace.transactions,
    products: workspace.products,
    suppliers: workspace.suppliers || [],
    events: workspace.events || [],
    importHistory,
    openingBalances: workspace.openingBalances || null,
    readInsightIds,
  };
}

import * as XLSX from "xlsx";

export const IMPORT_TYPES = ["sales", "expenses", "purchases", "inventory"];
export const WORKBOOK_TYPES = ["inventory", "suppliers", "sales", "purchases", "expenses", "offers", "balances"];

const HEADER_ALIASES = {
  entryType: ["entry type", "type", "transaction type", "record type"],
  month: ["month", "reporting month", "period"],
  date: ["date", "transaction date", "sale date", "expense date", "invoice date", "bill date", "purchase date", "entry date"],
  product: ["product", "product name", "item", "item name", "sku", "stock item"],
  quantity: ["quantity", "qty", "units", "sold qty", "purchase qty", "quantity sold", "quantity purchased"],
  unitPrice: ["unit price", "selling price", "rate", "price", "sale price", "selling rate"],
  unitCost: ["unit cost", "cost price", "purchase price", "cost per unit", "cogs per unit", "buying price"],
  amount: ["amount", "total", "total amount", "revenue", "sales amount", "expense amount", "total price", "sale total", "purchase total"],
  description: ["description", "details", "particulars", "expense", "narration", "remarks"],
  category: ["category", "expense category", "product category"],
  paymentMethod: ["payment method", "payment", "mode", "paid via"],
  supplier: ["supplier", "supplier name", "vendor", "vendor name"],
  stock: ["stock", "current stock", "opening stock", "quantity in stock", "on hand", "stock quantity"],
  lowStockThreshold: ["low stock", "reorder level", "minimum stock", "low stock threshold"],
  expiryDate: ["expiry date", "expiration date", "expires"],
};

export const IMPORT_FIELDS = {
  sales: ["date", "product", "quantity", "unitPrice", "unitCost", "amount", "paymentMethod"],
  expenses: ["date", "description", "category", "amount", "paymentMethod"],
  purchases: ["date", "product", "quantity", "unitCost", "amount", "paymentMethod", "supplier"],
  inventory: ["product", "category", "stock", "unitCost", "unitPrice", "lowStockThreshold", "expiryDate"],
};

export function readWorkbook(data) {
  return XLSX.read(data, { type: "array", cellDates: true });
}

export function readWorksheet(workbook, name) {
  const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[name], {
    header: 1,
    raw: true,
    defval: "",
    blankrows: true,
  });
  const headerIndex = findHeaderRow(matrix);
  return {
    matrix,
    headerIndex,
    headers: (matrix[headerIndex] || []).map((value) => String(value ?? "").trim()),
  };
}

export function normalizeHeader(value) {
  return String(value ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function headerField(value) {
  const normalized = normalizeHeader(value);
  return Object.keys(HEADER_ALIASES).find((field) =>
    HEADER_ALIASES[field].some((alias) => normalizeHeader(alias) === normalized),
  ) || null;
}

export function findHeaderRow(matrix) {
  let bestIndex = -1;
  let bestScore = 0;
  matrix.slice(0, 15).forEach((row, index) => {
    const score = new Set(row.map(headerField).filter(Boolean)).size;
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });
  return bestIndex < 0 ? 0 : bestIndex;
}

export function mapHeaders(headers, type) {
  const fields = IMPORT_FIELDS[type] || [];
  return Object.fromEntries(fields.map((field) => {
    const index = headers.findIndex((header) =>
      headerField(header) === field ||
      (type === "inventory" && field === "stock" && headerField(header) === "quantity"),
    );
    return [field, index < 0 ? "" : String(index)];
  }));
}

export function classifyHeaders(headers) {
  const fields = new Set(headers.map(headerField).filter(Boolean));
  const has = (...names) => names.some((name) => fields.has(name));
  if (has("product") && has("stock")) return "inventory";
  if (has("product") && has("quantity") && has("unitPrice") && has("date")) return "sales";
  if (has("product") && has("quantity") && has("unitCost") && has("date")) return "purchases";
  if (has("product") && has("quantity") && has("unitCost") && has("unitPrice")) return "inventory";
  if (has("amount") && has("description")) return "expenses";
  if (has("amount") && has("category") && !has("product")) return "expenses";
  return null;
}

function cell(row, columnMap, field) {
  const index = columnMap[field];
  return index === "" || index === undefined || index === null ? "" : row[Number(index)] ?? "";
}

function text(value) {
  return String(value ?? "").trim();
}

function numberValue(value) {
  if (typeof value === "number") return value;
  const normalized = String(value ?? "").replace(/[₹,\s]/g, "");
  if (!normalized) return NaN;
  return Number(normalized);
}

function dateKey(year, month, day) {
  const parsed = new Date(0);
  parsed.setUTCHours(0, 0, 0, 0);
  parsed.setUTCFullYear(year, month - 1, day);
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) return "";
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function normalizeDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (parsed) {
      return `${String(parsed.y).padStart(4, "0")}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
  }
  const source = text(value);
  const iso = source.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (iso) return dateKey(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const local = source.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (local) return dateKey(Number(local[3]), Number(local[2]), Number(local[1]));
  return "";
}

function localToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
}

function normalizeName(value) {
  return text(value).toLocaleLowerCase();
}

function rowIsBlank(row) {
  return row.every((value) => text(value) === "");
}

function getPaymentMethod(value, errors) {
  const paymentMethod = text(value) || "Cash";
  const normalized = paymentMethod.toLowerCase();
  const canonical = { cash: "Cash", bank: "Bank", upi: "UPI" }[normalized];
  if (!canonical) {
    errors.push("Payment method must be Cash, Bank, or UPI.");
    return paymentMethod;
  }
  return canonical;
}

export function parseImportRows({ headers, rows, type, workspace, columnMap, firstDataLine = 2 }) {
  const existingProducts = new Map(
    workspace.products.map((product) => [normalizeName(product.name), product]),
  );
  const availableStock = new Map(workspace.products.map((product) => [product.id, Number(product.stock)]));
  const seenInventoryNames = new Set();
  const today = localToday();
  const parsedRows = [];

  rows.forEach((source, index) => {
    if (rowIsBlank(source)) return;
    const errors = [];
    let record = null;
    const date = normalizeDate(cell(source, columnMap, "date"));
    const addDateErrors = () => {
      if (!date) errors.push("Enter a valid date.");
      else if (date > today) errors.push("Future dates are not supported.");
    };

    if (type === "inventory") {
      const name = text(cell(source, columnMap, "product"));
      const category = text(cell(source, columnMap, "category")) || "Other";
      const stock = numberValue(cell(source, columnMap, "stock"));
      const unitCost = numberValue(cell(source, columnMap, "unitCost"));
      const unitPrice = numberValue(cell(source, columnMap, "unitPrice"));
      const lowStockThreshold = cell(source, columnMap, "lowStockThreshold") === ""
        ? 0
        : numberValue(cell(source, columnMap, "lowStockThreshold"));
      const expiryDate = cell(source, columnMap, "expiryDate") === ""
        ? null
        : normalizeDate(cell(source, columnMap, "expiryDate"));
      const key = normalizeName(name);
      if (!name) errors.push("Product name is required.");
      if (key && existingProducts.has(key)) errors.push("This product already exists; inventory import does not overwrite existing stock.");
      if (key && seenInventoryNames.has(key)) errors.push("This product is duplicated in the uploaded sheet.");
      if (!Number.isInteger(stock) || stock < 0 || stock > 10000000) errors.push("Opening stock must be a whole number from 0 to 10,000,000.");
      if (!Number.isFinite(unitCost) || unitCost < 0 || unitCost > 1000000000) errors.push("Enter a valid unit cost.");
      if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > 1000000000) errors.push("Enter a selling price greater than zero.");
      if (!Number.isInteger(lowStockThreshold) || lowStockThreshold < 0 || lowStockThreshold > 10000000) errors.push("Low-stock threshold must be a whole number from 0 to 10,000,000.");
      if (cell(source, columnMap, "expiryDate") !== "" && !expiryDate) errors.push("Enter a valid expiry date.");
      if (key && errors.length === 0) seenInventoryNames.add(key);
      record = {
        name,
        category,
        stock,
        unitCost,
        openingUnitCost: unitCost,
        unitPrice,
        lowStockThreshold,
        expiryDate,
        lastSoldAt: null,
      };
    } else if (type === "expenses") {
      const description = text(cell(source, columnMap, "description"));
      const amount = numberValue(cell(source, columnMap, "amount"));
      const paymentMethod = getPaymentMethod(cell(source, columnMap, "paymentMethod"), errors);
      addDateErrors();
      if (!description) errors.push("Description is required.");
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) errors.push("Enter an amount greater than 0 and no more than ₹1,00,00,00,000.");
      record = {
        type: "expense",
        date,
        description,
        category: text(cell(source, columnMap, "category")) || "Other",
        paymentMethod,
        amount,
      };
    } else {
      const name = text(cell(source, columnMap, "product"));
      const product = existingProducts.get(normalizeName(name));
      const paymentMethod = getPaymentMethod(cell(source, columnMap, "paymentMethod"), errors);
      const quantity = numberValue(cell(source, columnMap, "quantity"));
      const unitField = type === "sales" ? "unitPrice" : "unitCost";
      const enteredUnit = cell(source, columnMap, unitField) === ""
        ? NaN
        : numberValue(cell(source, columnMap, unitField));
      const amount = cell(source, columnMap, "amount") === ""
        ? NaN
        : numberValue(cell(source, columnMap, "amount"));
      const unitAmount = Number.isFinite(enteredUnit)
        ? enteredUnit
        : Number.isFinite(amount) && Number.isInteger(quantity) && quantity > 0
          ? amount / quantity
          : type === "sales" && product
            ? Number(product.unitPrice)
            : type === "purchases" && product
              ? Number(product.unitCost)
              : NaN;
      addDateErrors();
      if (!name) errors.push("Product name is required.");
      else if (!product) errors.push(`Product "${name}" is not in FRIP stock. Import inventory first.`);
      if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 10000000) errors.push("Quantity must be a whole number from 1 to 10,000,000.");
      if (!Number.isFinite(unitAmount) || unitAmount < 0 || (type === "sales" && unitAmount === 0) || unitAmount > 1000000000) {
        errors.push(type === "sales" ? "Enter a valid selling price or total amount." : "Enter a valid purchase cost or total amount.");
      }
      const unitCost = type === "sales"
        ? (cell(source, columnMap, "unitCost") === "" ? Number(product?.unitCost) : numberValue(cell(source, columnMap, "unitCost")))
        : unitAmount;
      if (type === "sales" && (!Number.isFinite(unitCost) || unitCost < 0 || unitCost > 1000000000)) errors.push("A valid cost per unit is required for profit calculations.");
      if (product && type === "sales" && Number.isInteger(quantity)) {
        const remaining = availableStock.get(product.id) ?? Number(product.stock);
        if (quantity > remaining) errors.push(`Only ${remaining} units of this product are available in FRIP stock.`);
      }
      const lineTotal = Number.isFinite(amount) ? amount : quantity * unitAmount;
      if (!Number.isFinite(lineTotal) || lineTotal <= 0 || lineTotal > 1000000000) errors.push("The transaction total is outside the supported range.");

      if (product && errors.length === 0) {
        const change = type === "sales" ? -quantity : quantity;
        availableStock.set(product.id, (availableStock.get(product.id) ?? Number(product.stock)) + change);
      }
      record = {
        type: type === "sales" ? "sale" : "purchase",
        date,
        description: `${type === "sales" ? "Sale" : "Purchase"} · ${name}`,
        productName: name,
        supplierName: type === "purchases" ? text(cell(source, columnMap, "supplier")) : "",
        category: product?.category || "Other",
        paymentMethod,
        amount: lineTotal,
        productId: product?.id,
        quantity,
        unitCost,
        unitPrice: type === "sales" ? unitAmount : null,
      };
    }

    parsedRows.push({
      line: index + firstDataLine,
      record,
      errors,
    });
  });

  return parsedRows;
}

function sheetTypeFromName(name) {
  const normalized = normalizeHeader(name);
  if (/single.?sheet|ledger|monthly ledger|demo ledger|frip ledger/i.test(normalized)) return "ledger";
  if (/inventory|stock|opening/i.test(normalized)) return "inventory";
  if (/supplier|vendor/i.test(normalized)) return "suppliers";
  if (/expense|cost/i.test(normalized)) return "expenses";
  if (/purchase|buy/i.test(normalized)) return "purchases";
  if (/sale|revenue|income/i.test(normalized)) return "sales";
  if (/offer|promotion|event|campaign/i.test(normalized)) return "offers";
  if (/balance|opening/i.test(normalized)) return "balances";
  return null;
}

function parseOpeningBalances(matrix, headerIndex) {
  const headers = (matrix[headerIndex] || []).map(normalizeHeader);
  const dataRows = matrix.slice(headerIndex + 1);
  const firstRow = dataRows.find((row) => row.some((value) => text(value) !== ""));
  if (!firstRow) return null;
  const valueAt = (aliases) => {
    const index = headers.findIndex((header) => aliases.some((alias) => normalizeHeader(alias) === header));
    return index >= 0 ? firstRow[index] : "";
  };
  const cash = numberValue(valueAt(["Cash", "Cash Balance"]));
  const bank = numberValue(valueAt(["Bank", "Bank Balance", "UPI"]));
  const date = normalizeDate(valueAt(["Date", "Opening Date", "As Of"]));
  if (!Number.isFinite(cash) || !Number.isFinite(bank) || !date) return null;
  return { cash, bank, date };
}

function parseNamedRows(matrix, headerIndex, type) {
  const headers = (matrix[headerIndex] || []).map(normalizeHeader);
  return matrix.slice(headerIndex + 1).map((row, index) => {
    if (rowIsBlank(row)) return null;
    const valueAt = (aliases) => {
      const column = headers.findIndex((header) =>
        aliases.some((alias) => normalizeHeader(alias) === header),
      );
      return column >= 0 ? row[column] : "";
    };

    if (type === "suppliers") {
      const name = text(valueAt(["Supplier", "Supplier Name", "Vendor", "Name"]));
      const contact = text(valueAt(["Contact", "Contact Person"]));
      const phone = text(valueAt(["Phone", "Mobile", "Contact Number"]));
      const email = text(valueAt(["Email", "Email Address"]));
      const notes = text(valueAt(["Notes", "Remark", "Remarks"]));
      return {
        line: index + headerIndex + 2,
        record: name ? { name, contact, phone, email, notes } : null,
        errors: name ? [] : ["Supplier name is required."],
      };
    }

    const name = text(valueAt(["Offer", "Offer Name", "Event", "Campaign", "Name"]));
    const startDate = normalizeDate(valueAt(["Start Date", "Offer Start", "From"]));
    const endDate = normalizeDate(valueAt(["End Date", "Offer End", "To"]));
    const discountValue = text(valueAt(["Discount", "Discount %", "Discount Percent"]));
    const discount = discountValue === "" ? null : numberValue(discountValue);
    const appliesTo = text(valueAt(["Applies To", "Product", "Selected Product"]));
    const notes = text(valueAt(["Notes", "Remark", "Remarks", "Description"]));
    const errors = [];
    if (!name) errors.push("Offer name is required.");
    if (!startDate) errors.push("Start date is required.");
    if (!endDate) errors.push("End date is required.");
    if (endDate && startDate && endDate < startDate) errors.push("End date cannot be before start date.");
    if (discount !== null && (!Number.isFinite(discount) || discount <= 0 || discount > 100)) {
      errors.push("Discount must be between 1% and 100%.");
    }
    return {
      line: index + headerIndex + 2,
      record: name
        ? { name, startDate, endDate, discount, productName: appliesTo === "Whole store" ? "" : appliesTo, notes }
        : null,
      errors,
    };
  }).filter(Boolean);
}

function buildSyntheticLedgerSheets(matrix, headerIndex) {
  const headers = (matrix[headerIndex] || []).map((value) => String(value ?? "").trim());
  const columnIndex = (aliases) => {
    for (let index = 0; index < headers.length; index += 1) {
      if (aliases.some((alias) => normalizeHeader(alias) === normalizeHeader(headers[index]))) return index;
    }
    return -1;
  };
  const entryIndex = columnIndex(["Entry Type", "Type", "Transaction Type"]);
  const dateIndex = columnIndex(["Date", "Transaction Date"]);
  const monthIndex = columnIndex(["Month", "Reporting Month"]);
  const productIndex = columnIndex(["Product", "Product Name"]);
  const categoryIndex = columnIndex(["Category", "Product Category"]);
  const quantityIndex = columnIndex(["Quantity", "Qty", "Units"]);
  const unitCostIndex = columnIndex(["Cost Per Unit", "Unit Cost", "Cost Price", "Purchase Price"]);
  const unitPriceIndex = columnIndex(["Selling Price", "Unit Price", "Sale Price"]);
  const amountIndex = columnIndex(["Amount", "Total"]);
  const paymentIndex = columnIndex(["Payment Method", "Payment"]);
  const supplierIndex = columnIndex(["Supplier", "Supplier Name"]);
  const descriptionIndex = columnIndex(["Description", "Details"]);
  const stockIndex = columnIndex(["Opening Stock", "Stock"]);
  const lowStockIndex = columnIndex(["Low Stock", "Low Stock Threshold"]);
  const expiryIndex = columnIndex(["Expiry Date", "Expiration Date"]);
  const cashIndex = columnIndex(["Cash Balance", "Cash"]);
  const bankIndex = columnIndex(["Bank Balance", "Bank"]);

  const inventory = [["Product", "Category", "Opening Stock", "Cost Price", "Selling Price", "Low Stock", "Expiry Date"]];
  const purchases = [["Purchase Date", "Product", "Quantity", "Purchase Price", "Amount", "Payment Method", "Supplier"]];
  const sales = [["Sale Date", "Product", "Quantity", "Selling Price", "Amount", "Cost Per Unit", "Payment Method"]];
  const expenses = [["Expense Date", "Description", "Category", "Amount", "Payment Method"]];
  let openingBalances = null;

  matrix.slice(headerIndex + 1).forEach((row) => {
    if (rowIsBlank(row)) return;
    const entryType = text(entryIndex >= 0 ? row[entryIndex] : "").toLowerCase();
    const date = normalizeDate(dateIndex >= 0 ? row[dateIndex] : "");
    const month = text(monthIndex >= 0 ? row[monthIndex] : "");
    const recordDate = date || (month ? `${month}-01` : "");
    const product = text(productIndex >= 0 ? row[productIndex] : "");
    const category = text(categoryIndex >= 0 ? row[categoryIndex] : "");
    const quantity = quantityIndex >= 0 ? row[quantityIndex] : "";
    const unitCost = unitCostIndex >= 0 ? row[unitCostIndex] : "";
    const unitPrice = unitPriceIndex >= 0 ? row[unitPriceIndex] : "";
    const amount = amountIndex >= 0 ? row[amountIndex] : "";
    const payment = paymentIndex >= 0 ? row[paymentIndex] : "";
    const supplier = supplierIndex >= 0 ? row[supplierIndex] : "";
    const description = descriptionIndex >= 0 ? row[descriptionIndex] : "";
    const stock = stockIndex >= 0 ? row[stockIndex] : "";
    const lowStock = lowStockIndex >= 0 ? row[lowStockIndex] : "";
    const expiry = expiryIndex >= 0 ? row[expiryIndex] : "";

    if (/opening.?inventory|inventory|opening stock/.test(entryType)) {
      inventory.push([product, category, stock, unitCost, unitPrice, lowStock, expiry]);
    } else if (/purchase|buy/.test(entryType)) {
      purchases.push([recordDate, product, quantity, unitCost, amount, payment, supplier]);
    } else if (/sale|revenue|income/.test(entryType)) {
      sales.push([recordDate, product, quantity, unitPrice, amount, unitCost, payment]);
    } else if (/expense|cost|rent|salary|utility|transport/.test(entryType)) {
      expenses.push([recordDate, description, category, amount, payment]);
    } else if (/opening.?balance|balance/.test(entryType)) {
      openingBalances = {
        cash: numberValue(cashIndex >= 0 ? row[cashIndex] : 0),
        bank: numberValue(bankIndex >= 0 ? row[bankIndex] : 0),
        date: recordDate,
      };
    }
  });

  const sheets = [];
  const addSheet = (sheetName, type, matrixRows) => {
    if (matrixRows.length <= 1) return;
    sheets.push({
      sheetName,
      type,
      detected: type,
      headers: matrixRows[0].map(String),
      matrix: matrixRows,
      headerIndex: 0,
      validCount: 0,
      invalidCount: 0,
      rows: [],
    });
  };
  addSheet("Ledger - Opening Inventory", "inventory", inventory);
  addSheet("Ledger - Purchases", "purchases", purchases);
  addSheet("Ledger - Sales", "sales", sales);
  addSheet("Ledger - Expenses", "expenses", expenses);
  return { sheets, openingBalances };
}

export function analyzeWorkbook(workbook, workspace) {
  const sheets = [];
  let openingBalances = null;

  for (const sheetName of workbook.SheetNames) {
    const sheet = readWorksheet(workbook, sheetName);
    if (!sheet.matrix.length) continue;
    const detected = sheetTypeFromName(sheetName) || classifyHeaders(sheet.headers);
    if (!detected) continue;
    if (detected === "ledger") {
      const ledger = buildSyntheticLedgerSheets(sheet.matrix, sheet.headerIndex);
      if (ledger.openingBalances) openingBalances = ledger.openingBalances;
      sheets.push(...ledger.sheets);
      continue;
    }
    if (detected === "balances") {
      openingBalances = parseOpeningBalances(sheet.matrix, sheet.headerIndex);
      sheets.push({
        sheetName,
        type: detected,
        detected,
        headers: sheet.headers,
        matrix: sheet.matrix,
        headerIndex: sheet.headerIndex,
        validCount: openingBalances ? 1 : 0,
        invalidCount: openingBalances ? 0 : 1,
        rows: [],
      });
      continue;
    }
    sheets.push({
      sheetName,
      type: detected,
      detected,
      headers: sheet.headers,
      matrix: sheet.matrix,
      headerIndex: sheet.headerIndex,
      validCount: 0,
      invalidCount: 0,
      rows: [],
    });
  }

  const virtualWorkspace = {
    products: workspace.products.map((product) => ({ ...product })),
  };
  for (const type of ["suppliers", "offers"]) {
    for (const sheet of sheets.filter((item) => item.type === type)) {
      const parsed = parseNamedRows(sheet.matrix, sheet.headerIndex, type);
      sheet.rows = parsed;
      sheet.validCount = parsed.filter((row) => row.errors.length === 0).length;
      sheet.invalidCount = parsed.length - sheet.validCount;
    }
  }
  const order = ["inventory", "purchases", "sales", "expenses"];

  for (const type of order) {
    for (const sheet of sheets.filter((item) => item.type === type)) {
      const columnMap = mapHeaders(sheet.headers, type);
      const parsed = parseImportRows({
        headers: sheet.headers,
        rows: sheet.matrix ? sheet.matrix.slice(sheet.headerIndex + 1) : [],
        type,
        workspace: virtualWorkspace,
        columnMap,
        firstDataLine: sheet.headerIndex + 2,
      });
      sheet.rows = parsed;
      sheet.validCount = parsed.filter((row) => row.errors.length === 0).length;
      sheet.invalidCount = parsed.length - sheet.validCount;

      if (type === "inventory") {
        const inventoryRows = parsed.filter((row) => row.errors.length === 0);
        inventoryRows.forEach((row, index) => {
          virtualWorkspace.products.unshift({
            ...row.record,
            id: `imported-inventory-${sheet.sheetName}-${index}-${row.line}`,
          });
        });
      }
      if (type === "purchases") {
        parsed.filter((row) => row.errors.length === 0).forEach((row) => {
          const product = virtualWorkspace.products.find((item) => item.id === row.record.productId);
          if (product) product.stock = Number(product.stock || 0) + Number(row.record.quantity || 0);
        });
      }
    }
  }

  const validCount = sheets.reduce((sum, sheet) => sum + sheet.validCount, 0);
  const invalidCount = sheets.reduce((sum, sheet) => sum + sheet.invalidCount, 0);
  return { sheets, openingBalances, validCount, invalidCount };
}


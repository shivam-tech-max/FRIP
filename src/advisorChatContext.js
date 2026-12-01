function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Number(number.toFixed(2)) : 0;
}

function dateOffset(dateKey, days) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function monthOffset(dateKey, offset) {
  const [year, month] = dateKey.slice(0, 7).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7);
}

function monthBounds(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  return {
    start: `${month}-01`,
    end: new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10),
  };
}

function isActive(transaction) {
  return transaction.status !== "cancelled";
}

function isInRange(date, start, end) {
  return date >= start && date <= end;
}

function transactionSign(type) {
  if (type === "sale" || type === "purchase_return") return 1;
  if (type === "sale_return" || type === "expense" || type === "purchase") return -1;
  return 0;
}

function accountPosition(workspace) {
  const opening = workspace.openingBalances;
  if (!opening) return null;

  const balances = { cash: Number(opening.cash || 0), bank: Number(opening.bank || 0) };
  const openingDate = opening.date || "0000-01-01";
  for (const transaction of workspace.transactions || []) {
    if (!isActive(transaction) || transaction.date < openingDate) continue;
    const method = transaction.paymentMethod?.toLowerCase();
    const account = method === "cash" ? "cash" : method === "bank" || method === "upi" ? "bank" : null;
    if (account) balances[account] += transactionSign(transaction.type) * Number(transaction.amount || 0);
  }
  return {
    openingDate,
    cash: safeNumber(balances.cash),
    bank: safeNumber(balances.bank),
  };
}

function selectedProducts(workspace, analysis, today) {
  const products = workspace.products || [];
  const performanceById = new Map((analysis.products || []).map((product) => [product.id, product]));
  const expiringThrough = dateOffset(today, 30);
  const rows = products.map((product) => {
    const performance = performanceById.get(product.id);
    const expired = product.stock > 0 && product.expiryDate && product.expiryDate < today;
    const expiring = product.stock > 0 && product.expiryDate
      && product.expiryDate >= today && product.expiryDate <= expiringThrough;
    const lowStock = product.stock <= 0 || product.stock <= Number(product.lowStockThreshold || 0);
    const urgency = product.stock <= 0 ? 0 : expired ? 1 : expiring ? 2 : lowStock ? 3 : performance?.currentUnits > 0 ? 4 : 5;
    return {
      name: String(product.name || "Unnamed product").slice(0, 100),
      category: String(product.category || "Other").slice(0, 60),
      stock: safeNumber(product.stock),
      lowStockThreshold: safeNumber(product.lowStockThreshold),
      unitCost: safeNumber(product.unitCost),
      unitPrice: safeNumber(product.unitPrice),
      expiryDate: typeof product.expiryDate === "string" ? product.expiryDate : null,
      unitsSold30d: safeNumber(performance?.currentUnits),
      sales30d: safeNumber(performance?.revenue),
      grossMarginPercent: performance?.margin === null || performance?.margin === undefined
        ? null
        : safeNumber(performance.margin),
      urgency,
    };
  });

  return rows.sort((a, b) =>
    a.urgency - b.urgency || b.unitsSold30d - a.unitsSold30d || a.name.localeCompare(b.name),
  );
}

function buildMonthlyTrend(workspace, today) {
  const transactions = (workspace.transactions || []).filter(isActive);
  return Array.from({ length: 6 }, (_value, index) => {
    const month = monthOffset(today, index - 5);
    const { start, end } = monthBounds(month);
    const entries = transactions.filter((entry) => isInRange(entry.date, start, end));
    const total = (type) => entries
      .filter((entry) => entry.type === type)
      .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    return {
      month,
      sales: safeNumber(total("sale") - total("sale_return")),
      expenses: safeNumber(total("expense")),
      purchases: safeNumber(total("purchase") - total("purchase_return")),
    };
  });
}

function buildSupplierPurchases(workspace, start, end) {
  const supplierNames = new Map((workspace.suppliers || []).map((supplier) => [supplier.id, supplier.name]));
  const totals = new Map();
  for (const transaction of workspace.transactions || []) {
    if (
      !isActive(transaction) ||
      (transaction.type !== "purchase" && transaction.type !== "purchase_return")
    ) continue;
    const name = String(supplierNames.get(transaction.supplierId) || transaction.supplierName || "Unassigned supplier").slice(0, 100);
    const record = totals.get(name) || { name, purchases30d: 0, purchasesAllTime: 0 };
    const sign = transaction.type === "purchase" ? 1 : -1;
    record.purchasesAllTime += sign * Number(transaction.amount || 0);
    if (isInRange(transaction.date, start, end)) record.purchases30d += sign * Number(transaction.amount || 0);
    totals.set(name, record);
  }
  return [...totals.values()]
    .map((supplier) => ({
      ...supplier,
      purchases30d: safeNumber(supplier.purchases30d),
      purchasesAllTime: safeNumber(supplier.purchasesAllTime),
    }))
    .sort((a, b) => b.purchasesAllTime - a.purchasesAllTime)
    .slice(0, 12);
}

function buildExpenseCategories(workspace, start, end) {
  const totals = new Map();
  for (const transaction of workspace.transactions || []) {
    if (
      !isActive(transaction) ||
      transaction.type !== "expense" ||
      !isInRange(transaction.date, start, end)
    ) continue;
    const category = String(transaction.category || "Other").slice(0, 60);
    totals.set(category, (totals.get(category) || 0) + Number(transaction.amount || 0));
  }
  return [...totals]
    .map(([name, amount]) => ({ name, amount: safeNumber(amount) }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 8);
}

function buildStockCategories(products) {
  const categories = new Map();
  for (const product of products) {
    const name = String(product.category || "Uncategorized").slice(0, 60);
    const category = categories.get(name) || { name, products: 0, units: 0, valueAtCost: 0 };
    category.products += 1;
    category.units += Number(product.stock || 0);
    category.valueAtCost += Number(product.stock || 0) * Number(product.unitCost || 0);
    categories.set(name, category);
  }
  return [...categories.values()]
    .map((category) => ({
      ...category,
      units: safeNumber(category.units),
      valueAtCost: safeNumber(category.valueAtCost),
    }))
    .sort((a, b) => b.valueAtCost - a.valueAtCost)
    .slice(0, 8);
}

function buildUpcomingOffers(workspace, today) {
  const through = dateOffset(today, 90);
  return (workspace.events || [])
    .filter((event) => event.endDate >= today && event.startDate <= through)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 12)
    .map((event) => ({
      name: String(event.name || "Unnamed offer").slice(0, 100),
      startDate: event.startDate,
      endDate: event.endDate,
      discountPercent: event.discount === null || event.discount === undefined
        ? null
        : safeNumber(event.discount),
      productSpecific: Boolean(event.productId),
    }));
}

export function buildAdvisorChatSummary(workspace, analysis) {
  const products = workspace.products || [];
  const metrics = analysis.metrics;
  const productDetails = selectedProducts(workspace, analysis, metrics.end);
  const expensesByCategory = buildExpenseCategories(workspace, metrics.start, metrics.end);
  const activePeriodTransactions = (workspace.transactions || []).filter((transaction) =>
    isActive(transaction) && isInRange(transaction.date, metrics.start, metrics.end),
  );
  const total = (type) => activePeriodTransactions
    .filter((transaction) => transaction.type === type)
    .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);

  return {
    period: `${metrics.start} to ${metrics.end}`,
    sales: safeNumber(metrics.sales),
    previousPeriodSales: safeNumber(metrics.previousSales),
    salesChangePercent: typeof metrics.salesChange === "number" && Number.isFinite(metrics.salesChange)
      ? safeNumber(metrics.salesChange)
      : null,
    grossProfitEstimate: metrics.grossProfit === null ? null : safeNumber(metrics.grossProfit),
    netProfitEstimate: metrics.grossProfit === null
      ? null
      : safeNumber(metrics.grossProfit - metrics.expenses),
    expenses: safeNumber(metrics.expenses),
    salesReturns: safeNumber(total("sale_return")),
    purchases: safeNumber(total("purchase") - total("purchase_return")),
    purchaseReturns: safeNumber(total("purchase_return")),
    expenseEntryCount: activePeriodTransactions.filter((transaction) => transaction.type === "expense").length,
    inventoryCost: safeNumber(metrics.inventoryCost),
    salesCount: metrics.salesCount,
    productCount: metrics.productCount,
    stockUnits: products.reduce((total, product) => total + Number(product.stock || 0), 0),
    lowStockCount: products.filter((product) => product.stock > 0 && product.stock <= product.lowStockThreshold).length,
    outOfStockCount: products.filter((product) => product.stock <= 0).length,
    expiringSoonCount: products.filter((product) =>
      product.stock > 0 &&
      product.expiryDate &&
      product.expiryDate >= metrics.end &&
      product.expiryDate <= dateOffset(metrics.end, 30),
    ).length,
    expenseCategories: expensesByCategory,
    stockCategories: buildStockCategories(products),
    monthlyTrend: buildMonthlyTrend(workspace, metrics.end),
    accountPosition: accountPosition(workspace),
    supplierPurchases: buildSupplierPurchases(workspace, metrics.start, metrics.end),
    upcomingOffers: buildUpcomingOffers(workspace, metrics.end),
    productDetails: productDetails.slice(0, 50).map(({ urgency: _urgency, ...product }) => product),
    omittedProductCount: Math.max(0, products.length - 50),
    recommendations: (analysis.insights || []).slice(0, 8).map((insight) => ({
      title: String(insight.title || "").slice(0, 120),
      reason: String(insight.reason || "").slice(0, 300),
    })),
  };
}

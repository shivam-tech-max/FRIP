function isActive(transaction) {
  return transaction.status !== "cancelled";
}

function sumType(entries, type) {
  return entries
    .filter((entry) => entry.type === type)
    .reduce((total, entry) => total + Number(entry.amount || 0), 0);
}

function hasUnitCost(entry) {
  return entry.unitCost !== null
    && entry.unitCost !== undefined
    && Number.isFinite(Number(entry.unitCost));
}

function monthRange(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(lastDay).padStart(2, "0")}` };
}

export function calculateProfitLoss(transactions, start, end) {
  const entries = transactions.filter((entry) =>
    isActive(entry) && entry.date >= start && entry.date <= end,
  );
  const sales = sumType(entries, "sale");
  const salesReturns = sumType(entries, "sale_return");
  const purchases = sumType(entries, "purchase");
  const purchaseReturns = sumType(entries, "purchase_return");
  const netSales = sales - salesReturns;
  const saleEntries = entries.filter((entry) =>
    entry.type === "sale" || entry.type === "sale_return",
  );
  const missingCostEntries = saleEntries.filter((entry) => !hasUnitCost(entry)).length;
  const costOfGoodsSold = saleEntries
    .filter(hasUnitCost)
    .reduce((total, entry) => {
      const cost = Number(entry.unitCost) * Number(entry.quantity || 0);
      return total + (entry.type === "sale" ? cost : -cost);
    }, 0);
  const cogsComplete = missingCostEntries === 0;
  const grossProfit = cogsComplete ? netSales - costOfGoodsSold : null;
  const expenses = sumType(entries, "expense");
  const expensesByCategory = entries
    .filter((entry) => entry.type === "expense")
    .reduce((groups, entry) => {
      const category = entry.category || "Other";
      groups[category] = (groups[category] || 0) + Number(entry.amount || 0);
      return groups;
    }, {});

  return {
    sales,
    salesReturns,
    netSales,
    costOfGoodsSold,
    cogsComplete,
    missingCostEntries,
    grossProfit,
    expenses,
    netProfit: grossProfit === null ? null : grossProfit - expenses,
    purchases,
    purchaseReturns,
    expensesByCategory,
    entries,
  };
}

export function analyzeProductPerformance(workspace, month) {
  const { start, end } = monthRange(month);
  const productsById = new Map(workspace.products.map((product) => [
    product.id,
    { ...product, units: 0, revenue: 0, cogs: 0, hasSales: false, cogsComplete: true },
  ]));
  let missingCostEntries = 0;
  let netSales = 0;
  let unitsSold = 0;

  for (const entry of workspace.transactions) {
    if (
      !isActive(entry)
      || entry.date < start
      || entry.date > end
      || (entry.type !== "sale" && entry.type !== "sale_return")
    ) continue;

    const product = productsById.get(entry.productId);
    if (!product) continue;

    const sign = entry.type === "sale" ? 1 : -1;
    const quantity = Number(entry.quantity || 0);
    const amount = Number(entry.amount || 0);
    product.hasSales = true;
    product.units += sign * quantity;
    product.revenue += sign * amount;
    netSales += sign * amount;
    unitsSold += sign * quantity;

    if (hasUnitCost(entry)) {
      product.cogs += sign * Number(entry.unitCost) * quantity;
    } else {
      product.cogsComplete = false;
      missingCostEntries += 1;
    }
  }

  const products = [...productsById.values()].map((product) => {
    const grossProfit = product.cogsComplete ? product.revenue - product.cogs : null;
    return {
      ...product,
      grossProfit,
      margin: grossProfit !== null && product.revenue > 0
        ? (grossProfit / product.revenue) * 100
        : null,
    };
  });
  const inventoryValue = products.reduce(
    (total, product) => total + Number(product.stock || 0) * Number(product.unitCost || 0),
    0,
  );
  const grossProfit = missingCostEntries === 0
    ? products.reduce((total, product) => total + (product.grossProfit || 0), 0)
    : null;

  return {
    start,
    end,
    products,
    unitsSold,
    netSales,
    grossProfit,
    missingCostEntries,
    inventoryValue,
  };
}

export function buildFinancialRiskSignals({ workspace, result, balances, insights, today }) {
  const signals = [];
  if (!balances) {
    signals.push({
      title: "Opening balances are not configured",
      detail: "Set cash and bank opening balances to monitor recorded account position.",
      tone: "amber",
      target: "Accounts",
    });
  } else {
    if (balances.cash < 0) {
      signals.push({
        title: "Recorded cash balance is negative",
        detail: `Cash balance: ${balances.cash}. Review opening balance and cash entries.`,
        tone: "red",
        target: "Accounts",
      });
    }
    if (balances.bank < 0) {
      signals.push({
        title: "Recorded bank balance is negative",
        detail: `Bank balance: ${balances.bank}. Review opening balance and bank/UPI entries.`,
        tone: "red",
        target: "Accounts",
      });
    }
  }

  const hasSales = result.sales > 0 || result.salesReturns > 0;
  if (hasSales && !result.cogsComplete) {
    signals.push({
      title: "Profit cannot be fully assessed",
      detail: `${result.missingCostEntries} sale or return entr${result.missingCostEntries === 1 ? "y has" : "ies have"} no recorded unit cost.`,
      tone: "amber",
      target: "Profit & Loss",
    });
  } else if (result.netProfit !== null && result.netProfit < 0) {
    signals.push({
      title: "Net loss recorded for this period",
      detail: `Recorded net loss is ${Math.abs(result.netProfit)}; this excludes unrecorded transactions.`,
      tone: "red",
      target: "Profit & Loss",
    });
  }

  const productsById = new Map();
  for (const product of workspace.products) {
    if (product.stock <= 0) {
      productsById.set(product.id, product);
      signals.push({
        title: `${product.name} is out of stock`,
        detail: "No sellable units are recorded. Review restocking needs.",
        tone: "red",
        target: "Purchases",
      });
    } else if (product.stock <= Number(product.lowStockThreshold || 0)) {
      productsById.set(product.id, product);
      signals.push({
        title: `${product.name} is at its stock alert`,
        detail: `${product.stock} units remain against a ${product.lowStockThreshold}-unit alert.`,
        tone: "amber",
        target: "Purchases",
      });
    }

    if (product.stock > 0 && product.expiryDate && product.expiryDate < today) {
      productsById.set(product.id, product);
      signals.push({
        title: `${product.name} has recorded expired stock`,
        detail: `${product.stock} units remain past the recorded expiry date. Verify the product and follow food-safety procedures.`,
        tone: "red",
        target: "Products & Stock",
      });
    } else if (
      product.stock > 0
      && product.expiryDate
      && product.expiryDate <= new Date(Date.parse(`${today}T00:00:00Z`) + 30 * 86400000).toISOString().slice(0, 10)
    ) {
      productsById.set(product.id, product);
      signals.push({
        title: `${product.name} is nearing expiry`,
        detail: `${product.stock} units are recorded; expiry date ${product.expiryDate}.`,
        tone: "amber",
        target: "Products & Stock",
      });
    }
  }

  for (const insight of insights) {
    if (insight.category === "expenses") {
      signals.push({
        title: insight.title,
        detail: insight.reason,
        tone: "amber",
        target: "Profit & Loss",
      });
    }
  }

  const priority = { red: 0, amber: 1, blue: 2 };
  signals.sort((a, b) => priority[a.tone] - priority[b.tone] || a.title.localeCompare(b.title));
  return {
    signals,
    productsNeedingReview: productsById.size,
    inventoryExposure: [...productsById.values()].reduce(
      (total, product) => total + Math.max(0, Number(product.stock || 0)) * Number(product.unitCost || 0),
      0,
    ),
  };
}

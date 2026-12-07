function dateOffset(dateKey, days) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function isActive(entry) {
  return entry.status !== "cancelled";
}

export function analyzeDataQuality(workspace, today) {
  const transactions = (workspace.transactions || []).filter(isActive);
  const products = workspace.products || [];
  const issues = [];
  const last30Start = dateOffset(today, -29);
  const last30Transactions = transactions.filter((entry) =>
    entry.date >= last30Start && entry.date <= today,
  );

  const missingCosts = last30Transactions.filter((entry) =>
    (entry.type === "sale" || entry.type === "sale_return") &&
    (entry.unitCost === null || entry.unitCost === undefined || !Number.isFinite(Number(entry.unitCost))),
  );
  if (missingCosts.length) {
    issues.push({
      id: "missing-costs",
      severity: "high",
      tone: "red",
      title: "Sale cost data is incomplete",
      detail: `${missingCosts.length} recent sale or return entries do not have a valid unit cost.`,
      target: "Profit & Loss",
    });
  }

  if (!workspace.openingBalances) {
    issues.push({
      id: "opening-balances",
      severity: "high",
      tone: "red",
      title: "Opening balances are missing",
      detail: "Cash and bank projections cannot be calculated reliably.",
      target: "Accounts",
    });
  } else if (!workspace.openingBalances.date) {
    issues.push({
      id: "opening-date",
      severity: "medium",
      tone: "amber",
      title: "Opening balance date is missing",
      detail: "The account calculation start date should be set.",
      target: "Settings",
    });
  }

  const productIds = new Set(products.map((product) => product.id));
  const orphanTransactions = transactions.filter((entry) =>
    entry.productId && !productIds.has(entry.productId),
  );
  if (orphanTransactions.length) {
    issues.push({
      id: "orphan-products",
      severity: "high",
      tone: "red",
      title: "Transactions reference missing products",
      detail: `${orphanTransactions.length} active entries refer to products that are no longer in the workspace.`,
      target: "Transactions",
    });
  }

  const incompleteProducts = products.filter((product) =>
    !Number.isFinite(Number(product.unitCost)) ||
    !Number.isFinite(Number(product.unitPrice)) ||
    product.unitCost === null ||
    product.unitPrice === null,
  );
  if (incompleteProducts.length) {
    issues.push({
      id: "incomplete-products",
      severity: "medium",
      tone: "amber",
      title: "Product cost or price fields are incomplete",
      detail: `${incompleteProducts.length} products may affect margin, inventory, or planning estimates.`,
      target: "Products & Stock",
    });
  }

  const fingerprints = new Map();
  const duplicates = [];
  for (const entry of transactions) {
    const fingerprint = [
      entry.type,
      entry.date,
      entry.productId || "",
      safeNumber(entry.quantity),
      safeNumber(entry.amount),
      String(entry.description || "").trim().toLowerCase(),
    ].join("|");
    if (fingerprints.has(fingerprint)) {
      duplicates.push(entry);
    } else {
      fingerprints.set(fingerprint, entry);
    }
  }
  if (duplicates.length) {
    issues.push({
      id: "duplicate-entries",
      severity: "medium",
      tone: "amber",
      title: "Possible duplicate entries detected",
      detail: `${duplicates.length} entries match another active entry by type, date, product, quantity, amount, and description.`,
      target: "Transactions",
    });
  }

  const expenses = last30Transactions
    .filter((entry) => entry.type === "expense")
    .map((entry) => safeNumber(entry.amount))
    .filter((amount) => amount > 0)
    .sort((a, b) => a - b);
  if (expenses.length >= 3) {
    const middle = Math.floor(expenses.length / 2);
    const median = expenses.length % 2
      ? expenses[middle]
      : (expenses[middle - 1] + expenses[middle]) / 2;
    const abnormalExpenses = last30Transactions.filter((entry) =>
      entry.type === "expense" && safeNumber(entry.amount) > median * 3,
    );
    if (abnormalExpenses.length) {
      issues.push({
        id: "abnormal-expenses",
        severity: "medium",
        tone: "amber",
        title: "Unusually large expenses detected",
        detail: `${abnormalExpenses.length} expense entries are more than 3 times the recent median expense.`,
        target: "Profit & Loss",
      });
    }
  }

  const staleCutoff = dateOffset(today, -90);
  const recentActivity = transactions.some((entry) =>
    entry.date >= staleCutoff && entry.date <= today,
  );
  if (transactions.length && !recentActivity) {
    issues.push({
      id: "stale-data",
      severity: "medium",
      tone: "amber",
      title: "Recorded activity appears stale",
      detail: "No active transaction has been recorded in the latest 90 days.",
      target: "Transactions",
    });
  }

  const penalty = issues.reduce((total, issue) =>
    total + (issue.severity === "high" ? 18 : 10),
  0);
  const score = Math.max(0, 100 - penalty);
  const status = score >= 90
    ? "Excellent"
    : score >= 70
      ? "Good"
      : score >= 50
        ? "Needs review"
        : "Critical";

  return {
    score,
    status,
    issues,
    totals: {
      activeTransactions: transactions.length,
      products: products.length,
      missingCosts: missingCosts.length,
      duplicates: duplicates.length,
    },
  };
}

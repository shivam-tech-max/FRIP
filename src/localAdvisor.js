import { buildAdvisorChatSummary } from "./advisorChatContext.js";

const CURRENCY = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});
const NUMBER = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });

function formatCurrency(value) {
  return CURRENCY.format(Number(value || 0));
}

function dateOffset(dateKey, days) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function activeTransactions(workspace) {
  return (workspace.transactions || []).filter((entry) => entry.status !== "cancelled");
}

function expenseCategories(workspace, start, end) {
  const categories = new Map();
  for (const entry of activeTransactions(workspace)) {
    if (entry.type !== "expense" || entry.date < start || entry.date > end) continue;
    const category = entry.category || "Other";
    categories.set(category, (categories.get(category) || 0) + Number(entry.amount || 0));
  }
  return [...categories].sort((a, b) => b[1] - a[1]);
}

function accountPosition(workspace) {
  const opening = workspace.openingBalances;
  if (!opening) return null;

  const balances = { cash: Number(opening.cash || 0), bank: Number(opening.bank || 0) };
  const openingDate = opening.date || "0000-01-01";
  for (const entry of activeTransactions(workspace)) {
    if (entry.date < openingDate) continue;
    const method = entry.paymentMethod?.toLowerCase();
    const account = method === "cash" ? "cash" : method === "bank" || method === "upi" ? "bank" : null;
    if (!account) continue;
    const sign = entry.type === "sale" || entry.type === "purchase_return"
      ? 1
      : entry.type === "sale_return" || entry.type === "expense" || entry.type === "purchase"
        ? -1
        : 0;
    balances[account] += sign * Number(entry.amount || 0);
  }
  return balances;
}

function productPerformance(analysis, productId) {
  return (analysis.products || []).find((product) => product.id === productId);
}

function answerForProduct(product, performance) {
  const lines = [
    `${product.name} (${product.category || "uncategorized"})`,
    `Recorded stock: ${NUMBER.format(product.stock)} units; low-stock alert: ${NUMBER.format(product.lowStockThreshold || 0)} units.`,
    `Recorded unit cost: ${formatCurrency(product.unitCost)}; selling price: ${formatCurrency(product.unitPrice)}.`,
  ];
  if (performance) {
    lines.push(`Latest 30 days: ${NUMBER.format(performance.currentUnits)} units sold and ${formatCurrency(performance.revenue)} net sales.`);
    if (performance.margin !== null) lines.push(`Recorded gross margin estimate: ${performance.margin.toFixed(1)}%.`);
  }
  if (product.expiryDate) lines.push(`Recorded expiry date: ${product.expiryDate}.`);
  return `${lines.join("\n")}\n\nThese are local records, not a physical stock check.`;
}

export function answerLocalAdvisor(question, { workspace, analysis, includeSummary = true }) {
  const normalized = question.toLowerCase();
  if (!includeSummary) {
    return "Store context is turned off. I can answer general questions when OpenAI is configured; turn on “Include store context” if you want local replies based on your records.";
  }

  const { metrics, insights } = analysis;
  const summary = buildAdvisorChatSummary(workspace, analysis);
  const products = workspace.products || [];
  const transactions = activeTransactions(workspace);

  if (/^(hi|hello|hey|namaste)\b/.test(normalized)) {
    return "Hello! I can check recorded sales, product prices and stock, profit, expenses, account position, suppliers, and offers. Ask a general question too when OpenAI is connected.";
  }

  if (/\b(help|what can you do|how can you help|capabilit(y|ies))\b/.test(normalized)) {
    return "I can review your recorded sales and trends, check product stock/prices/expiry, summarize profit and expenses, review cash/bank balances, compare supplier purchase totals, and list upcoming offers. Local mode uses your browser records; general questions need the configured AI service.";
  }

  const namedProduct = products.find((product) =>
    product.name && normalized.includes(String(product.name).toLowerCase()),
  );
  if (namedProduct) {
    return answerForProduct(namedProduct, productPerformance(analysis, namedProduct.id));
  }

  if (
    /\b(top|best|best-selling|bestselling|popular|fastest)\b/.test(normalized) &&
    /\b(products?|items?|seller|selling|sell)\b/.test(normalized) &&
    !/\b(profit|profitable|margin)\b/.test(normalized)
  ) {
    const best = (analysis.products || [])
      .filter((product) => product.currentUnits > 0)
      .sort((a, b) => b.currentUnits - a.currentUnits)[0];
    return best
      ? `${best.name} is the top recorded seller in the latest 30 days, with ${NUMBER.format(best.currentUnits)} net units and ${formatCurrency(best.revenue)} net sales. This ranking uses recorded transactions and may not reflect unrecorded sales or availability.`
      : `No product sales are recorded from ${metrics.start} to ${metrics.end}, so I can’t identify a top seller yet.`;
  }

  if (/\b(stock|inventory|reorder|restock(?:ing)?|expiry|expire|expired|expiring|waste|low stock)\b/.test(normalized)) {
    const stockItems = products.filter((product) =>
      product.stock <= 0 || product.stock <= Number(product.lowStockThreshold || 0),
    );
    const expiring = products.filter((product) =>
      product.stock > 0 &&
      product.expiryDate &&
      product.expiryDate <= dateOffset(metrics.end, 30),
    );
    if (!stockItems.length && !expiring.length) {
      return `No products are currently at or below their recorded stock threshold, and none are recorded as expired or expiring by ${dateOffset(metrics.end, 30)}. Check physical stock before ordering.`;
    }
    const details = [
      ...stockItems.map((product) => {
        const performance = productPerformance(analysis, product.id);
        const demand = performance?.currentUnits > 0 ? `; ${NUMBER.format(performance.currentUnits)} sold in the last 30 days` : "";
        return `${product.name}: ${NUMBER.format(product.stock)} units recorded (alert at ${NUMBER.format(product.lowStockThreshold || 0)})${demand}`;
      }),
      ...expiring.map((product) => `${product.name}: check recorded expiry ${product.expiryDate}`),
    ];
    return `Stock items to review:\n${details.slice(0, 10).join("\n")}\n\nThese are based on recorded data; verify shelf counts, pack dates, and supplier lead times before ordering.`;
  }

  if (/\b(top|best|highest|most)\b/.test(normalized) && /\b(margin|profitable|profit)\b/.test(normalized)) {
    const best = (analysis.products || [])
      .filter((product) => product.margin !== null && product.revenue > 0)
      .sort((a, b) => b.margin - a.margin)[0];
    return best
      ? `${best.name} has the highest recorded gross margin among products with complete sale-cost data for the latest 30 days: ${best.margin.toFixed(1)}% on ${formatCurrency(best.revenue)} net sales. This excludes operating expenses.`
      : "I can’t rank product margins because there are no recent product sales with complete unit-cost records.";
  }

  if (/\b(profit|margin|cost of goods|cogs|gross|net income|p&l)\b/.test(normalized)) {
    if (metrics.grossProfit === null) {
      return "I can’t estimate gross profit reliably because one or more recent sale or return entries are missing unit cost. Add or correct those costs, then check Product Analysis or Profit & Loss.";
    }
    const netProfit = metrics.grossProfit - metrics.expenses;
    return `For ${metrics.start} to ${metrics.end}, recorded net sales are ${formatCurrency(metrics.sales)}, estimated gross profit is ${formatCurrency(metrics.grossProfit)}, and recorded operating expenses are ${formatCurrency(metrics.expenses)}. Estimated net profit after recorded operating expenses is ${formatCurrency(netProfit)}. Confirm your entries; unrecorded costs are not included.`;
  }

  if (
    /\b(sales|revenue|selling)\b/.test(normalized) ||
    (/\b(trend|trending|compare|comparison)\b/.test(normalized) && /\b(sales|revenue|income)\b/.test(normalized))
  ) {
    const comparison = metrics.salesChange === null
      ? "There is no comparable prior-period sales total."
      : `That is ${metrics.salesChange >= 0 ? "up" : "down"} ${Math.abs(metrics.salesChange).toFixed(1)}% versus the prior 30 days.`;
    const latestMonths = summary.monthlyTrend.slice(-3)
      .map((month) => `${month.month}: ${formatCurrency(month.sales)}`)
      .join("; ");
    return `Recorded net sales for ${metrics.start} to ${metrics.end} are ${formatCurrency(metrics.sales)}. ${comparison}${latestMonths ? `\nRecent calendar-month totals: ${latestMonths}.` : ""} Sales returns are included.`;
  }

  if (/\b(expense|expenses|spending|bills|utilities|rent|wages)\b/.test(normalized)) {
    const categories = expenseCategories(workspace, metrics.start, metrics.end);
    const signals = insights.filter((item) => item.category === "expenses");
    const details = categories.length
      ? categories.slice(0, 5).map(([name, amount]) => `${name}: ${formatCurrency(amount)}`).join("\n")
      : "No expense entries are recorded for this period.";
    const signalText = signals.length
      ? `\nReview signals:\n${signals.slice(0, 3).map((item) => `${item.title}: ${item.evidence}`).join("\n")}`
      : "";
    return `Recorded operating expenses for ${metrics.start} to ${metrics.end} total ${formatCurrency(metrics.expenses)}.\n${details}${signalText}\n\nReview the source entries before treating this as a forecast.`;
  }

  if (/\b(supplier|suppliers|vendor|vendors|purchase|purchases)\b/.test(normalized)) {
    const suppliers = summary.supplierPurchases;
    if (!suppliers.length) return "No supplier-linked purchases are recorded, so I can’t compare suppliers yet.";
    return `Supplier-linked purchase totals (highest first):\n${suppliers.slice(0, 6).map((supplier) =>
      `${supplier.name}: ${formatCurrency(supplier.purchasesAllTime)} all time; ${formatCurrency(supplier.purchases30d)} in the latest 30 days`,
    ).join("\n")}\n\nThis compares recorded purchase value only, not supplier quality, delivery reliability, or outstanding balances.`;
  }

  if (/\b(cash|bank|upi|account|accounts|balance|balances)\b/.test(normalized)) {
    if (!summary.accountPosition) return "Opening cash and bank balances are not configured, so I can’t calculate the recorded account position. Set them in Accounts or Settings first.";
    return `Recorded position since ${summary.accountPosition.openingDate}:\nCash: ${formatCurrency(summary.accountPosition.cash)}\nBank/UPI: ${formatCurrency(summary.accountPosition.bank)}\n\nOnly recorded movements with Cash, Bank, or UPI payment methods are included.`;
  }

  if (/\b(offers?|promotions?|events?|discounts?|campaigns?)\b/.test(normalized)) {
    return summary.upcomingOffers.length
      ? `Current or upcoming offer plans:\n${summary.upcomingOffers.map((event) =>
        `${event.name}: ${event.startDate} to ${event.endDate}${event.discountPercent === null ? "" : ` (${event.discountPercent}% off)`}`,
      ).join("\n")}\n\nCheck stock and confirm each offer is still intended before applying it.`
      : "No current or upcoming offer plans are recorded for the next 90 days. You can create one in Events & Offers.";
  }

  if (/\b(return|refund|returned)\b/.test(normalized)) {
    const returns = transactions.filter((entry) =>
      entry.type === "sale_return" && entry.date >= metrics.start && entry.date <= metrics.end,
    );
    const returnValue = returns.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    return `From ${metrics.start} to ${metrics.end}, ${returns.length} recorded sales return${returns.length === 1 ? "" : "s"} total ${formatCurrency(returnValue)}. Sales totals are net of returns. Check Sales for the source entries.`;
  }

  return "I’m in local mode, so I can only answer from the store records and built-in checks listed in “What can you do?”. For open-ended questions or broader business advice, configure the OpenAI service; I won’t guess when your records don’t support an answer.";
}

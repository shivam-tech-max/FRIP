function dateOffset(dateKey, days) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function isActive(entry) {
  return entry.status !== "cancelled";
}

function inRange(date, start, end) {
  return date >= start && date <= end;
}

function sum(entries, type) {
  return entries
    .filter((entry) => entry.type === type)
    .reduce((total, entry) => total + Number(entry.amount || 0), 0);
}

function unitsFor(entries, productId) {
  return entries
    .filter((entry) => entry.productId === productId && (entry.type === "sale" || entry.type === "sale_return"))
    .reduce((total, entry) => total + (entry.type === "sale" ? 1 : -1) * Number(entry.quantity || 0), 0);
}

export function analyzeBusinessData(workspace, today) {
  const range = {
    start: dateOffset(today, -29),
    end: today,
    previousStart: dateOffset(today, -59),
    previousEnd: dateOffset(today, -30),
  };
  const activeTransactions = workspace.transactions.filter(isActive);
  const current = activeTransactions.filter((entry) => inRange(entry.date, range.start, range.end));
  const previous = activeTransactions.filter((entry) => inRange(entry.date, range.previousStart, range.previousEnd));
  const sales = sum(current, "sale") - sum(current, "sale_return");
  const expenses = sum(current, "expense");
  const saleRecords = current.filter((entry) => entry.type === "sale" || entry.type === "sale_return");
  const costsComplete = saleRecords.length > 0 && saleRecords.every((entry) => entry.unitCost !== null && entry.unitCost !== undefined && Number.isFinite(Number(entry.unitCost)));
  const cogs = saleRecords
    .reduce((total, entry) => total + (entry.type === "sale" ? 1 : -1) * Number(entry.unitCost || 0) * Number(entry.quantity || 0), 0);
  const insights = [];

  const add = (insight) => insights.push({ ...insight, id: `${insight.category}-${insight.key}-${insight.title}` });
  const products = workspace.products.map((product) => {
    const currentUnits = unitsFor(current, product.id);
    const previousUnits = unitsFor(previous, product.id);
    const productSales = current.filter((entry) => entry.productId === product.id && (entry.type === "sale" || entry.type === "sale_return"));
    const revenue = productSales.reduce((total, entry) => total + (entry.type === "sale" ? 1 : -1) * Number(entry.amount || 0), 0);
    const productCogs = productSales.reduce((total, entry) => total + (entry.type === "sale" ? 1 : -1) * Number(entry.unitCost || 0) * Number(entry.quantity || 0), 0);
    const hasCostData = productSales.length > 0 && productSales.every((entry) => entry.unitCost !== null && entry.unitCost !== undefined && Number.isFinite(Number(entry.unitCost)));
    return {
      ...product,
      currentUnits,
      previousUnits,
      revenue,
      margin: revenue > 0 && hasCostData ? ((revenue - productCogs) / revenue) * 100 : null,
    };
  });

  for (const product of products) {
    if (product.expiryDate && product.stock > 0 && product.expiryDate <= dateOffset(today, 30)) {
      const expired = product.expiryDate < today;
      add({
        key: product.id,
        category: "inventory",
        tone: expired ? "red" : "amber",
        priority: expired ? 0 : 1,
        title: expired ? `${product.name}: verify expired stock` : `${product.name}: expiry approaching`,
        evidence: `${Number(product.stock)} units are recorded; expiry date ${product.expiryDate}.`,
        reason: expired
          ? "Stock is recorded beyond its expiry date and may be unsafe to sell."
          : "This product is recorded as expiring within the next 30 days.",
        action: "Check the actual pack dates and follow your food-safety and disposal process.",
        target: "Products & Stock",
      });
    }

    if (product.stock <= 0) {
      add({
        key: product.id,
        category: "inventory",
        tone: "red",
        priority: 1,
        title: `${product.name}: out of stock`,
        evidence: `Current recorded stock: ${Number(product.stock)} units; sold ${product.currentUnits} units in the last 30 days.`,
        reason: "There is no sellable stock recorded. Recent sales are a useful restocking signal, but confirm with shelf stock first.",
        action: product.currentUnits > 0
          ? `Review the shelf, then consider replenishing approximately ${Math.max(1, Math.ceil(product.currentUnits / 30 * 14))} units for a 14-day sales cover.`
          : "Check the shelf and decide whether this item should be reordered.",
        target: "Purchases",
      });
    } else {
      const dailyDemand = Math.max(0, product.currentUnits) / 30;
      const daysOfStock = dailyDemand > 0 ? product.stock / dailyDemand : null;
      if (product.stock <= Number(product.lowStockThreshold || 0) || (daysOfStock !== null && daysOfStock <= 7)) {
        add({
          key: `low-${product.id}`,
          category: "inventory",
          tone: "amber",
          priority: 2,
          title: `${product.name}: stock may need replenishing`,
          evidence: `${Number(product.stock)} units on hand${daysOfStock === null ? `; alert is ${Number(product.lowStockThreshold || 0)} units` : `; about ${daysOfStock.toFixed(1)} days of recent demand`}.`,
          reason: daysOfStock !== null
            ? "At the last-30-day sales rate, current stock may not cover the next week."
            : "Recorded stock is at or below the product's low-stock alert.",
          action: `Check physical stock and supplier lead time; ${Math.ceil(dailyDemand * 14 - product.stock) > 0 ? `recent demand suggests about ${Math.ceil(dailyDemand * 14 - product.stock)} additional units for a 14-day cover.` : "confirm the minimum pack size before ordering."}`,
          target: "Purchases",
        });
      }
    }

    if (product.previousUnits > 0 && product.currentUnits < product.previousUnits) {
      const decline = Math.round(((product.previousUnits - product.currentUnits) / product.previousUnits) * 100);
      add({
        key: product.id,
        category: "sales",
        tone: "blue",
        priority: 3,
        title: `${product.name}: sales slowed`,
        evidence: `${product.previousUnits} units in the prior 30 days vs ${product.currentUnits} in the latest 30 days (${decline}% lower).`,
        reason: "Comparable 30-day periods show fewer units sold.",
        action: "Review shelf visibility and avoid increasing the next order until demand is clearer.",
        target: "Product Analysis",
      });
    }

    if (product.revenue > 0 && product.margin !== null && product.margin < 10) {
      add({
        key: product.id,
        category: "profit",
        tone: "amber",
        priority: 2,
        title: `${product.name}: low recorded gross margin`,
        evidence: `${product.margin.toFixed(1)}% gross margin from ${Math.round(product.revenue)} net sales in the last 30 days.`,
        reason: "The linked unit cost leaves less than 10% gross margin before operating expenses.",
        action: "Verify cost and selling price records before changing shelf prices.",
        target: "Product Analysis",
      });
    }
  }

  const currentExpenses = current.filter((entry) => entry.type === "expense");
  const previousExpenses = previous.filter((entry) => entry.type === "expense");
  const expenseGroups = currentExpenses.reduce((groups, entry) => {
    const category = entry.category || "Other";
    groups[category] = (groups[category] || 0) + Number(entry.amount || 0);
    return groups;
  }, {});
  const previousExpenseGroups = previousExpenses.reduce((groups, entry) => {
    const category = entry.category || "Other";
    groups[category] = (groups[category] || 0) + Number(entry.amount || 0);
    return groups;
  }, {});
  Object.entries(expenseGroups).forEach(([category, amount]) => {
    const priorAmount = previousExpenseGroups[category] || 0;
    if (amount >= 500 && (priorAmount === 0 || amount >= priorAmount * 1.3)) {
      add({
        key: category,
        category: "expenses",
        tone: "amber",
        priority: 3,
        title: `${category} expenses need a review`,
        evidence: `${Math.round(amount)} recorded in the latest 30 days${priorAmount ? ` vs ${Math.round(priorAmount)} in the prior 30 days` : "; no prior-period entry found"}.`,
        reason: priorAmount ? "This category is at least 30% higher than the comparable period." : "A material expense category appears in the latest period but not the previous period.",
        action: "Check the underlying bills and determine whether this is recurring or a one-off.",
        target: "Profit & Loss",
      });
    }
  });

  const events = (workspace.events || [])
    .filter((event) => event.endDate >= today && event.startDate <= dateOffset(today, 30))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
  events.forEach((event) => {
    add({
      key: event.id,
      category: "events",
      tone: "blue",
      priority: 4,
      title: `${event.name}: promotion window`,
      evidence: `${event.startDate} to ${event.endDate}${event.discount ? ` · ${event.discount}% offer` : ""}.`,
      reason: "This store-created event overlaps the coming 30 days.",
      action: "Check stock for the offer period and review sales after the campaign ends.",
      target: "Events & Offers",
    });
  });

  const hasSales = current.some((entry) => entry.type === "sale" || entry.type === "sale_return");
  const previousSales = sum(previous, "sale") - sum(previous, "sale_return");
  const metrics = {
    start: range.start,
    end: range.end,
    sales,
    expenses,
    cogs,
    grossProfit: costsComplete ? sales - cogs : null,
    netProfit: sales - cogs - expenses,
    previousSales,
    salesChange: previousSales !== 0 ? ((sales - previousSales) / Math.abs(previousSales)) * 100 : null,
    productCount: products.length,
    salesCount: current.filter((entry) => entry.type === "sale").length,
    financialEntryCount: current.filter((entry) => entry.type === "sale" || entry.type === "sale_return" || entry.type === "expense").length,
    inventoryCost: products.reduce((total, product) => total + Number(product.stock || 0) * Number(product.unitCost || 0), 0),
    hasSales,
    insightCount: insights.length,
  };

  return {
    metrics,
    products,
    insights: insights.sort((a, b) => a.priority - b.priority || a.title.localeCompare(b.title)),
    hasEnoughData: current.length > 0 || products.length > 0,
  };
}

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

export function buildSalesIntelligence(workspace, today) {
  const currentStart = dateOffset(today, -29);
  const previousStart = dateOffset(today, -59);
  const previousEnd = dateOffset(today, -30);
  const active = (workspace.transactions || []).filter(isActive);
  const current = active.filter((entry) =>
    entry.date >= currentStart && entry.date <= today,
  );
  const previous = active.filter((entry) =>
    entry.date >= previousStart && entry.date <= previousEnd,
  );
  const productMap = new Map((workspace.products || []).map((product) => [product.id, product]));

  const productStats = (workspace.products || []).map((product) => {
    const currentSales = current.filter((entry) =>
      entry.productId === product.id && (entry.type === "sale" || entry.type === "sale_return"),
    );
    const previousSales = previous.filter((entry) =>
      entry.productId === product.id && (entry.type === "sale" || entry.type === "sale_return"),
    );
    const units = (entries) => entries.reduce(
      (total, entry) => total + (entry.type === "sale" ? 1 : -1) * safeNumber(entry.quantity),
      0,
    );
    const revenue = (entries) => entries.reduce(
      (total, entry) => total + (entry.type === "sale" ? 1 : -1) * safeNumber(entry.amount),
      0,
    );
    const currentUnits = units(currentSales);
    const previousUnits = units(previousSales);
    const currentRevenue = revenue(currentSales);
    const previousRevenue = revenue(previousSales);
    const changePercent = previousUnits > 0
      ? ((currentUnits - previousUnits) / previousUnits) * 100
      : null;
    return {
      id: product.id,
      name: String(product.name || "Unnamed product"),
      category: String(product.category || "Other"),
      stock: safeNumber(product.stock),
      currentUnits,
      previousUnits,
      currentRevenue,
      previousRevenue,
      changePercent,
    };
  });

  const categories = new Map();
  for (const entry of [...current, ...previous]) {
    if (entry.type !== "sale" && entry.type !== "sale_return") continue;
    const product = productMap.get(entry.productId);
    const name = String(product?.category || "Other");
    const record = categories.get(name) || { name, currentRevenue: 0, previousRevenue: 0 };
    const signedAmount = (entry.type === "sale" ? 1 : -1) * safeNumber(entry.amount);
    if (entry.date >= currentStart) record.currentRevenue += signedAmount;
    else record.previousRevenue += signedAmount;
    categories.set(name, record);
  }
  const categoryPerformance = [...categories.values()].map((category) => ({
    ...category,
    changePercent: category.previousRevenue > 0
      ? ((category.currentRevenue - category.previousRevenue) / category.previousRevenue) * 100
      : null,
  })).sort((a, b) => b.currentRevenue - a.currentRevenue);

  const topProducts = [...productStats]
    .filter((item) => item.currentUnits > 0)
    .sort((a, b) => b.currentUnits - a.currentUnits)
    .slice(0, 5);
  const decliningProducts = [...productStats]
    .filter((item) => item.previousUnits > 0 && item.currentUnits < item.previousUnits)
    .sort((a, b) => (a.changePercent || 0) - (b.changePercent || 0))
    .slice(0, 5);
  const slowMovingProducts = [...productStats]
    .filter((item) => item.stock > 0 && item.currentUnits <= 0)
    .sort((a, b) => b.stock - a.stock)
    .slice(0, 5);

  return {
    periodStart: currentStart,
    periodEnd: today,
    categoryPerformance,
    topProducts,
    decliningProducts,
    slowMovingProducts,
  };
}

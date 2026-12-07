function dateOffset(dateKey, days) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

export function buildInventoryPlan(workspace, analysis, today) {
  const directPerformance = new Map();
  const currentStart = dateOffset(today, -29);
  const previousStart = dateOffset(today, -59);
  const previousEnd = dateOffset(today, -30);
  for (const entry of workspace.transactions || []) {
    if (entry.status === "cancelled") continue;
    if (entry.type !== "sale" && entry.type !== "sale_return") continue;
    if (!entry.productId) continue;
    const record = directPerformance.get(entry.productId) || { currentUnits: 0, previousUnits: 0 };
    const sign = entry.type === "sale" ? 1 : -1;
    const quantity = safeNumber(entry.quantity);
    if (entry.date >= currentStart && entry.date <= today) record.currentUnits += sign * quantity;
    if (entry.date >= previousStart && entry.date <= previousEnd) record.previousUnits += sign * quantity;
    directPerformance.set(entry.productId, record);
  }
  const performance = new Map(
    (analysis.products || []).map((product) => [product.id, product]),
  );

  return (workspace.products || []).map((product) => {
    const current = directPerformance.get(product.id) || performance.get(product.id);
    const unitsSold30d = safeNumber(current?.currentUnits);
    const unitsSoldPrevious30d = safeNumber(current?.previousUnits);
    const dailyDemand = Math.max(0, unitsSold30d) / 30;
    const stock = safeNumber(product.stock);
    const threshold = safeNumber(product.lowStockThreshold);
    const targetStock = dailyDemand > 0
      ? Math.ceil(dailyDemand * 14)
      : threshold;
    const reorderUnits = Math.max(0, targetStock - stock);
    const stockCoverageDays = dailyDemand > 0 ? stock / dailyDemand : null;
    const expiryDate = typeof product.expiryDate === "string" && product.expiryDate
      ? product.expiryDate
      : null;
    const expired = Boolean(expiryDate && expiryDate < today);
    const expiringSoon = Boolean(expiryDate && !expired && expiryDate <= dateOffset(today, 30));
    const expiryRiskValue = expiringSoon || expired
      ? stock * safeNumber(product.unitCost)
      : 0;

    let status = "Healthy";
    let tone = "blue";
    if (expired) {
      status = "Expired stock";
      tone = "red";
    } else if (stock <= 0) {
      status = "Out of stock";
      tone = "red";
    } else if (expiringSoon) {
      status = "Expiry risk";
      tone = "amber";
    } else if (stock <= threshold || (stockCoverageDays !== null && stockCoverageDays <= 7)) {
      status = "Reorder soon";
      tone = "amber";
    } else if (dailyDemand === 0 && stock > 0) {
      status = "Slow mover";
      tone = "slate";
    }

    const demandDirection = unitsSoldPrevious30d > 0
      ? unitsSold30d >= unitsSoldPrevious30d
        ? "stable or growing"
        : "declining"
      : unitsSold30d > 0
        ? "new sales"
        : "no recorded sales";

    return {
      id: product.id,
      name: String(product.name || "Unnamed product"),
      category: String(product.category || "Other"),
      stock,
      threshold,
      unitCost: safeNumber(product.unitCost),
      unitsSold30d,
      dailyDemand,
      targetStock,
      reorderUnits,
      stockCoverageDays,
      expiryDate,
      expired,
      expiringSoon,
      expiryRiskValue,
      status,
      tone,
      demandDirection,
    };
  }).sort((a, b) => {
    const rank = {
      "Expired stock": 0,
      "Out of stock": 1,
      "Expiry risk": 2,
      "Reorder soon": 3,
      "Slow mover": 4,
      Healthy: 5,
    };
    return rank[a.status] - rank[b.status]
      || b.reorderUnits - a.reorderUnits
      || b.expiryRiskValue - a.expiryRiskValue
      || a.name.localeCompare(b.name);
  });
}

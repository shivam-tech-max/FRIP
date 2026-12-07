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

export function buildSupplierIntelligence(workspace, today) {
  const currentStart = dateOffset(today, -29);
  const previousStart = dateOffset(today, -59);
  const previousEnd = dateOffset(today, -30);
  const transactions = (workspace.transactions || []).filter(isActive);
  const supplierMap = new Map(
    (workspace.suppliers || []).map((supplier) => [supplier.id, supplier.name]),
  );

  const totals = new Map();
  for (const entry of transactions) {
    if (entry.type !== "purchase" && entry.type !== "purchase_return") continue;
    const supplierName = entry.supplierId
      ? supplierMap.get(entry.supplierId) || "Unlinked supplier"
      : "Unlinked supplier";
    const record = totals.get(supplierName) || {
      name: supplierName,
      allTime: 0,
      current: 0,
      previous: 0,
      purchaseEntries: 0,
      returnEntries: 0,
    };
    const amount = safeNumber(entry.amount);
    const sign = entry.type === "purchase" ? 1 : -1;
    record.allTime += sign * amount;
    if (entry.date >= currentStart && entry.date <= today) record.current += sign * amount;
    if (entry.date >= previousStart && entry.date <= previousEnd) record.previous += sign * amount;
    if (entry.type === "purchase") record.purchaseEntries += 1;
    else record.returnEntries += 1;
    totals.set(supplierName, record);
  }

  const suppliers = [...totals.values()]
    .filter((supplier) => supplier.allTime > 0)
    .map((supplier) => {
      const changePercent = supplier.previous > 0
        ? ((supplier.current - supplier.previous) / supplier.previous) * 100
        : null;
      return { ...supplier, changePercent };
    })
    .sort((a, b) => b.allTime - a.allTime);

  const totalSpend = suppliers.reduce((total, supplier) => total + supplier.allTime, 0);
  const ranked = suppliers.map((supplier) => ({
    ...supplier,
    concentrationPercent: totalSpend > 0 ? (supplier.allTime / totalSpend) * 100 : 0,
  }));
  const topSupplier = ranked[0] || null;
  const highConcentration = ranked.filter((supplier) => supplier.concentrationPercent >= 60);
  const risingSuppliers = ranked
    .filter((supplier) => supplier.previous > 0 && supplier.changePercent !== null && supplier.changePercent >= 20)
    .sort((a, b) => b.changePercent - a.changePercent)
    .slice(0, 5);

  return {
    periodStart: currentStart,
    periodEnd: today,
    suppliers: ranked.slice(0, 8),
    topSupplier,
    totalSpend,
    highConcentration,
    risingSuppliers,
  };
}

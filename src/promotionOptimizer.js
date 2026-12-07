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

export function buildPromotionPlan(workspace, today) {
  const currentStart = dateOffset(today, -29);
  const transactions = (workspace.transactions || []).filter(isActive);
  const products = workspace.products || [];

  return (workspace.events || [])
    .filter((event) => event.endDate >= today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((event) => {
      const selectedProducts = event.productId
        ? products.filter((product) => product.id === event.productId)
        : products;
      const status = event.startDate > today
        ? "Upcoming"
        : "Active";
      const discount = safeNumber(event.discount);
      const stock = selectedProducts.reduce((total, product) => total + safeNumber(product.stock), 0);
      const unitCost = selectedProducts.length === 1
        ? safeNumber(selectedProducts[0].unitCost)
        : selectedProducts.reduce((total, product) => total + safeNumber(product.unitCost), 0) / Math.max(1, selectedProducts.length);

      const demandUnits = transactions
        .filter((entry) =>
          entry.date >= currentStart &&
          entry.date <= today &&
          (entry.type === "sale" || entry.type === "sale_return") &&
          (!event.productId || entry.productId === event.productId),
        )
        .reduce((total, entry) =>
          total + (entry.type === "sale" ? 1 : -1) * safeNumber(entry.quantity),
        0);
      const dailyDemand = Math.max(0, demandUnits) / 30;
      const stockCoverageDays = dailyDemand > 0 ? stock / dailyDemand : null;
      const promotionDays = Math.max(1,
        (Date.parse(`${event.endDate}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`) + 86400000) / 86400000,
      );
      const projectedDemand = Math.ceil(dailyDemand * promotionDays);
      const stockShortfall = Math.max(0, projectedDemand - stock);
      const averageUnitPrice = selectedProducts.length === 1
        ? safeNumber(selectedProducts[0].unitPrice)
        : 0;
      const estimatedMarginPerUnit = averageUnitPrice > 0
        ? averageUnitPrice * (1 - discount / 100) - unitCost
        : null;

      let readiness = "Ready";
      let tone = "blue";
      if (stockShortfall > 0) {
        readiness = "Stock risk";
        tone = "red";
      } else if (stockCoverageDays !== null && stockCoverageDays < promotionDays) {
        readiness = "Limited stock";
        tone = "amber";
      } else if (estimatedMarginPerUnit !== null && estimatedMarginPerUnit < 0) {
        readiness = "Margin risk";
        tone = "amber";
      } else if (dailyDemand === 0) {
        readiness = "Demand unknown";
        tone = "slate";
      }

      return {
        id: event.id || `${event.name}-${event.startDate}`,
        name: String(event.name || "Unnamed offer"),
        startDate: event.startDate,
        endDate: event.endDate,
        status,
        discount,
        productName: event.productId
          ? products.find((product) => product.id === event.productId)?.name || "Selected product"
          : "Whole store",
        stock,
        demandUnits,
        dailyDemand,
        stockCoverageDays,
        projectedDemand,
        stockShortfall,
        estimatedMarginPerUnit,
        readiness,
        tone,
      };
    });
}

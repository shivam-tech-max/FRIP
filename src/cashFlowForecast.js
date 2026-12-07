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

function affectsAccount(entry) {
  const method = String(entry.paymentMethod || "").toLowerCase();
  return method === "cash" || method === "bank" || method === "upi";
}

function cashSign(entry) {
  if (entry.type === "sale" || entry.type === "purchase_return") return 1;
  if (entry.type === "sale_return" || entry.type === "expense" || entry.type === "purchase") return -1;
  return 0;
}

export function buildCashFlowForecast(workspace, today) {
  const opening = workspace.openingBalances || null;
  if (!opening) {
    return {
      openingConfigured: false,
      currentBalance: null,
      cashBalance: null,
      bankBalance: null,
      inflow30d: 0,
      outflow30d: 0,
      net30d: 0,
      netDailyAverage: 0,
      projections: [
        { days: 7, amount: null },
        { days: 30, amount: null },
        { days: 90, amount: null },
      ],
      status: "Opening balances needed",
      tone: "amber",
    };
  }

  let cash = safeNumber(opening.cash);
  let bank = safeNumber(opening.bank);
  const openingDate = opening.date || "0000-01-01";
  const activeTransactions = (workspace.transactions || []).filter(isActive);

  for (const entry of activeTransactions) {
    if (!entry.date || entry.date < openingDate || !affectsAccount(entry)) continue;
    const amount = safeNumber(entry.amount) * cashSign(entry);
    const method = String(entry.paymentMethod || "").toLowerCase();
    if (method === "cash") cash += amount;
    else bank += amount;
  }

  const rangeStart = dateOffset(today, -29);
  let inflow30d = 0;
  let outflow30d = 0;
  for (const entry of activeTransactions) {
    if (!entry.date || entry.date < rangeStart || entry.date > today || !affectsAccount(entry)) continue;
    const amount = safeNumber(entry.amount);
    const sign = cashSign(entry);
    if (sign > 0) inflow30d += amount;
    if (sign < 0) outflow30d += amount;
  }

  const net30d = inflow30d - outflow30d;
  const netDailyAverage = net30d / 30;
  const currentBalance = cash + bank;

  return {
    openingConfigured: true,
    currentBalance,
    cashBalance: cash,
    bankBalance: bank,
    inflow30d,
    outflow30d,
    net30d,
    netDailyAverage,
    projections: [7, 30, 90].map((days) => ({
      days,
      amount: currentBalance + netDailyAverage * days,
    })),
    status: currentBalance < 0
      ? "Cash position negative"
      : net30d < 0
        ? "Outflow exceeds inflow"
        : "Cash position stable",
    tone: currentBalance < 0 || net30d < 0 ? "amber" : "blue",
  };
}

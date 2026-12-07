import { useEffect, useMemo, useState } from "react";
import { ExcelImport } from "./ExcelImport.jsx";
import { exportWorkspaceReport, ModuleRouter } from "./BusinessModules.jsx";
import { calculateProfitLoss } from "./businessAnalytics.js";
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Boxes,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  CreditCard,
  Download,
  FileSpreadsheet,
  Filter,
  ArrowUpDown,
  HelpCircle,
  LayoutDashboard,
  Lightbulb,
  Menu,
  MoreHorizontal,
  Package,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";

const STORAGE_KEY = "frip-dashboard-v1";
const TZ = "Asia/Kolkata";
const CURRENCY = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const NUMBER = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

const NAV_GROUPS = [
  { title: "OVERVIEW", items: [{ label: "Dashboard", icon: LayoutDashboard }] },
  {
    title: "FINANCIAL MANAGEMENT",
    items: [
      { label: "Transactions", icon: Activity },
      { label: "Accounts", icon: Wallet },
      { label: "Profit & Loss", icon: BarChart3 },
      { label: "Excel Import", icon: FileSpreadsheet },
    ],
  },
  {
    title: "SHOP MANAGEMENT",
    items: [
      { label: "Products & Stock", icon: Package },
      { label: "Purchases", icon: ShoppingCart },
      { label: "Sales", icon: ShoppingBag },
      { label: "Suppliers", icon: Boxes },
    ],
  },
  {
    title: "AI INTELLIGENCE",
    items: [
      { label: "Product Analysis", icon: Search },
      { label: "Financial Risk", icon: AlertTriangle },
      { label: "AI Business Advisor", icon: Sparkles },
      { label: "Events & Offers", icon: CalendarDays },
    ],
  },
  { title: "REPORTS", items: [{ label: "Reports", icon: BarChart3 }] },
  {
    title: "OTHER",
    items: [
      { label: "Notifications", icon: Bell },
      { label: "Settings", icon: Settings },
    ],
  },
];

const initialState = {
  shopName: "My Supermarket",
  transactions: [],
  products: [],
  suppliers: [],
  events: [],
  importHistory: [],
  openingBalances: null,
  readInsightIds: [],
};

function localDateKey(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type) => parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function parseDate(dateKey) {
  return new Date(`${dateKey}T12:00:00+05:30`);
}

function addDays(dateKey, days) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function dateKeyFromParts(year, month, day) {
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

function formatDate(dateKey, options = { day: "numeric", month: "short" }) {
  if (!dateKey) return "—";
  return new Intl.DateTimeFormat("en-IN", { ...options, timeZone: TZ }).format(parseDate(dateKey));
}

function todayGreeting() {
  const hour = Number(
    new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(
      new Date(),
    ),
  );
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function loadWorkspace() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return { workspace: initialState, error: false };
    const parsed = JSON.parse(saved);
    return {
      workspace: {
        ...initialState,
        ...parsed,
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        products: Array.isArray(parsed.products) ? parsed.products : [],
        suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
        events: Array.isArray(parsed.events) ? parsed.events : [],
        importHistory: Array.isArray(parsed.importHistory) ? parsed.importHistory : [],
        readInsightIds: Array.isArray(parsed.readInsightIds) ? parsed.readInsightIds : [],
      },
      error: false,
    };
  } catch (error) {
    console.error("Could not read the FRIP browser workspace.", error);
    return { workspace: initialState, error: true };
  }
}

function isValidTransaction(transaction) {
  return transaction.status !== "cancelled";
}

function getTransactionSign(type) {
  if (type === "sale" || type === "purchase_return") return 1;
  if (type === "sale_return" || type === "expense" || type === "purchase") return -1;
  return 0;
}

function getStockSign(type) {
  if (type === "sale" || type === "purchase_return") return -1;
  if (type === "sale_return" || type === "purchase") return 1;
  return 0;
}

function returnedQuantity(transaction, transactions) {
  const returnType = transaction.type === "sale" ? "sale_return" : "purchase_return";
  return transactions
    .filter(
      (entry) =>
        isValidTransaction(entry) &&
        entry.type === returnType &&
        entry.originalTransactionId === transaction.id,
    )
    .reduce((sum, entry) => sum + Number(entry.quantity || 0), 0);
}

function remainingReturnQuantity(transaction, transactions) {
  return Math.max(0, Number(transaction.quantity || 0) - returnedQuantity(transaction, transactions));
}

function inRange(date, start, end) {
  return date >= start && date <= end;
}

function getRange(filter, customStart, customEnd) {
  const today = localDateKey();
  if (filter === "today") return { start: today, end: today };
  if (filter === "7days") return { start: addDays(today, -6), end: today };
  if (filter === "month") return { start: `${today.slice(0, 7)}-01`, end: today };
  if (filter === "lastMonth") {
    const [year, month] = today.split("-").map(Number);
    const currentMonthStart = dateKeyFromParts(year, month - 1, 1);
    const previousMonthStart = dateKeyFromParts(year, month - 2, 1);
    const start = previousMonthStart;
    const end = addDays(currentMonthStart, -1);
    return { start, end };
  }
  if (customStart && customEnd && customStart <= customEnd) {
    return { start: customStart, end: customEnd };
  }
  return { start: today, end: today };
}

function previousRange(start, end) {
  const length = Math.max(1, Math.round((parseDate(end) - parseDate(start)) / 86400000) + 1);
  return { start: addDays(start, -length), end: addDays(start, -1) };
}

function getPreviousRange(filter, start, end) {
  const [year, month] = start.split("-").map(Number);
  if (filter === "month") {
    const previousStart = dateKeyFromParts(year, month - 2, 1);
    const previousMonthEnd = dateKeyFromParts(year, month - 1, 0);
    const sameDay = addDays(previousStart, Number(end.slice(-2)) - 1);
    return { start: previousStart, end: sameDay < previousMonthEnd ? sameDay : previousMonthEnd };
  }
  if (filter === "lastMonth") {
    return { start: dateKeyFromParts(year, month - 2, 1), end: addDays(start, -1) };
  }
  return previousRange(start, end);
}

function amountFor(transactions, type) {
  return transactions
    .filter((entry) => isValidTransaction(entry) && entry.type === type)
    .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
}

function getBalances(workspace) {
  if (!workspace.openingBalances) return null;
  const balances = { cash: workspace.openingBalances.cash, bank: workspace.openingBalances.bank };
  const openingDate = workspace.openingBalances.date || "0000-01-01";
  for (const transaction of workspace.transactions.filter((entry) => isValidTransaction(entry) && entry.date >= openingDate)) {
    const method = transaction.paymentMethod?.toLowerCase();
    const account = method === "cash" ? "cash" : method === "bank" || method === "upi" ? "bank" : null;
    if (!account) continue;
    balances[account] += getTransactionSign(transaction.type) * Number(transaction.amount || 0);
  }
  return balances;
}

function comparePercent(current, previous) {
  if (!previous) return current ? null : 0;
  return ((current - previous) / Math.abs(previous)) * 100;
}

function periodLabel(start, end) {
  if (start === end) return formatDate(start, { day: "numeric", month: "long", year: "numeric" });
  return `${formatDate(start)} – ${formatDate(end, { day: "numeric", month: "short", year: "numeric" })}`;
}

function useWorkspace() {
  const [loadedWorkspace] = useState(loadWorkspace);
  const [workspace, setWorkspace] = useState(loadedWorkspace.workspace);
  const [storageError, setStorageError] = useState(loadedWorkspace.error);
  useEffect(() => {
    if (loadedWorkspace.error) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
    } catch (error) {
      console.error("Could not save the FRIP browser workspace.", error);
      setStorageError(true);
    }
  }, [workspace]);
  return [workspace, setWorkspace, storageError];
}

function MetricCard({ title, value, comparison, previousValue, hasPreviousData = true, comparisonLabel, icon: Icon, tone, helper, unknown, unknownLabel = "Set up balance", unknownReason = "Opening balance needed" }) {
  const percent = unknown || comparisonLabel || !hasPreviousData ? null : comparePercent(comparison, previousValue);
  const isPositive = percent !== null && percent >= 0;
  const isExpense = title.toLowerCase().includes("expenses");
  const favorable = isExpense ? !isPositive : isPositive;
  return (
    <article className="metric-card">
      <div className="metric-top">
        <span className="metric-title">{title}</span>
        <span className={`metric-icon ${tone}`}><Icon size={18} strokeWidth={1.8} /></span>
      </div>
      <div className={`metric-value${unknown ? " metric-value-unknown" : ""}`}>
        {unknown ? unknownLabel : CURRENCY.format(value)}
      </div>
      <div className="metric-footer">
        {unknown ? (
          <span className="comparison neutral"><CircleHelp size={13} /> {unknownReason}</span>
        ) : comparisonLabel ? (
          <span className="comparison neutral"><CircleHelp size={13} /> {comparisonLabel}</span>
        ) : percent === null ? (
          <span className="comparison neutral"><CircleHelp size={13} /> No previous-period data</span>
        ) : (
          <span className={`comparison ${favorable ? "positive" : "negative"}`}>
            {isPositive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
            {Math.abs(percent).toFixed(1)}% vs previous
          </span>
        )}
        {helper && <span className="metric-helper">{helper}</span>}
      </div>
    </article>
  );
}

function EmptyChart({ title }) {
  return (
    <div className="empty-chart">
      <span className="empty-chart-icon"><BarChart3 size={21} /></span>
      <strong>No {title.toLowerCase()} to chart yet</strong>
      <span>Record a sale or expense to see your real business trends here.</span>
    </div>
  );
}

function LineChart({ data, hasEntries, title, comparison = true, incomeExpenses = false }) {
  const width = 680;
  const height = 224;
  const pad = { top: 16, right: 12, bottom: 34, left: 57 };
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  if (!hasEntries || data.length === 0) return <EmptyChart title={title} />;
  const keys = incomeExpenses
    ? ["income", "expense", "previousIncome", "previousExpense"]
    : ["value", "previous"];
  const max = Math.max(1, ...data.flatMap((item) => keys.map((key) => item[key] || 0)));
  const point = (index, value) => ({
    x: pad.left + (data.length === 1 ? plotWidth / 2 : (index / (data.length - 1)) * plotWidth),
    y: pad.top + plotHeight - (value / max) * plotHeight,
  });
  const path = (key) =>
    data.map((item, index) => {
      const { x, y } = point(index, item[key]);
      return `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
    }).join(" ");
  const labelIndexes = new Set([0, Math.floor((data.length - 1) / 2), data.length - 1]);
  return (
    <div className="chart-wrap">
      <svg className="line-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title} chart`}>
        {[0, 1, 2, 3].map((line) => {
          const y = pad.top + (plotHeight / 3) * line;
          const value = max * (1 - line / 3);
          return (
            <g key={line}>
              <line x1={pad.left} x2={width - pad.right} y1={y} y2={y} className="chart-grid" />
              <text x={pad.left - 8} y={y + 3} textAnchor="end" className="chart-axis-label">{CURRENCY.format(value)}</text>
            </g>
          );
        })}
        {incomeExpenses ? (
          <>
            <path d={path("previousIncome")} className="chart-line previous" />
            <path d={path("previousExpense")} className="chart-line previous expense-line" />
            <path d={path("income")} className="chart-line current" />
            <path d={path("expense")} className="chart-line current expense-line" />
          </>
        ) : (
          <>
            {comparison && <path d={path("previous")} className="chart-line previous" />}
            <path d={path("value")} className="chart-line current" />
          </>
        )}
        {data.map((item, index) => {
          const value = incomeExpenses ? item.income : item.value;
          const { x, y } = point(index, value);
          return <circle key={`${item.label}-${index}`} cx={x} cy={y} r={3.5} className="chart-dot" />;
        })}
        {data.map((item, index) =>
          labelIndexes.has(index) ? (
            <text key={`label-${index}`} x={point(index, 0).x} y={height - 8} textAnchor="middle" className="chart-label">
              {item.label}
            </text>
          ) : null,
        )}
      </svg>
      <div className="chart-legend">
        {incomeExpenses ? (
          <>
            <span><i className="legend-dot current-dot" /> Sales</span>
            <span><i className="legend-dot expense-dot" /> Expenses</span>
            <span><i className="legend-dot previous-dot" /> Previous period (dashed)</span>
          </>
        ) : (
          <>
            <span><i className="legend-dot current-dot" /> Current period</span>
            {comparison && <span><i className="legend-dot previous-dot" /> Previous period</span>}
          </>
        )}
      </div>
    </div>
  );
}

function buildChartData(transactions, start, end, chartPeriod) {
  const range = chartPeriod === "weekly" ? 7 : chartPeriod === "monthly" ? 30 : chartPeriod === "income-expenses" ? 7 : Math.min(31, Math.max(1, Math.round((parseDate(end) - parseDate(start)) / 86400000) + 1));
  const actualStart = chartPeriod === "monthly" ? addDays(end, -29) : chartPeriod === "weekly" || chartPeriod === "income-expenses" || chartPeriod === "daily" ? addDays(end, -6) : start;
  const slots = [];
  if (chartPeriod === "monthly") {
    const [endYear, endMonth] = end.split("-").map(Number);
    for (let offset = 5; offset >= 0; offset -= 1) {
      const monthDate = new Date(Date.UTC(endYear, endMonth - 1 - offset, 1));
      const monthStart = dateKeyFromParts(monthDate.getUTCFullYear(), monthDate.getUTCMonth(), 1);
      const monthEnd = dateKeyFromParts(monthDate.getUTCFullYear(), monthDate.getUTCMonth() + 1, 0);
      slots.push({
        start: monthStart,
        end: monthEnd > end ? end : monthEnd,
        previousStart: dateKeyFromParts(monthDate.getUTCFullYear(), monthDate.getUTCMonth() - 1, 1),
        previousEnd: dateKeyFromParts(monthDate.getUTCFullYear(), monthDate.getUTCMonth(), 0),
        label: new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: TZ }).format(monthDate),
      });
    }
  } else {
    for (let index = 0; index < range; index += 1) {
      const date = addDays(actualStart, index);
      slots.push({
        start: date,
        end: date,
        previousStart: addDays(date, -range),
        previousEnd: addDays(date, -range),
        label: formatDate(date, { day: "numeric", month: "short" }),
      });
    }
  }
  const activeTransactions = transactions.filter(isValidTransaction);
  const series = slots.map((slot) => {
    const current = activeTransactions.filter((item) => inRange(item.date, slot.start, slot.end));
    const previous = activeTransactions.filter((item) => inRange(item.date, slot.previousStart, slot.previousEnd));
    const netSales = amountFor(current, "sale") - amountFor(current, "sale_return");
    const previousNetSales = amountFor(previous, "sale") - amountFor(previous, "sale_return");
    return {
      label: slot.label,
      value: netSales,
      previous: previousNetSales,
      income: netSales,
      expense: amountFor(current, "expense"),
      previousIncome: previousNetSales,
      previousExpense: amountFor(previous, "expense"),
    };
  });
  return series;
}

function getProductSales(transactions, productId, start, end) {
  return transactions
    .filter(
      (item) =>
        isValidTransaction(item) &&
        item.productId === productId &&
        (item.type === "sale" || item.type === "sale_return") &&
        inRange(item.date, start, end),
    )
    .reduce((sum, item) => sum + (item.type === "sale" ? 1 : -1) * Number(item.quantity || 0), 0);
}

function getInsights(workspace) {
  const insights = [];
  const today = localDateKey();
  const range = { start: addDays(today, -29), end: today };
  const previous = { start: addDays(today, -59), end: addDays(today, -30) };
  const addInsight = (category, key, insight) => {
    insights.push({ id: `${category}-${key}`, category, ...insight });
  };
  for (const product of workspace.products) {
    if (product.stock <= 0) {
      addInsight("inventory", `stock-${product.id}`, {
        tone: "red",
        title: `${product.name} is out of stock`,
        reason: "There is no sellable stock recorded for this product.",
        action: "Record a purchase to bring stock back in.",
        target: "Purchases",
      });
    } else if (product.stock <= product.lowStockThreshold) {
      addInsight("inventory", `stock-${product.id}`, {
        tone: "amber",
        title: `${product.name} is running low`,
        reason: `${NUMBER.format(product.stock)} units remain, at or below your ${NUMBER.format(product.lowStockThreshold)}-unit alert.`,
        action: "Review stock and record a purchase if needed.",
        target: "Purchases",
      });
    }
    if (product.stock > 0 && product.expiryDate && product.expiryDate <= addDays(today, 30)) {
      const expired = product.expiryDate < today;
      addInsight("inventory", `expiry-${product.id}`, {
        tone: expired ? "red" : "amber",
        title: expired ? `${product.name} may be expired` : `${product.name} is nearing expiry`,
        reason: expired
          ? `The expiry date recorded is ${formatDate(product.expiryDate, { day: "numeric", month: "short", year: "numeric" })}.`
          : `The expiry date recorded is ${formatDate(product.expiryDate, { day: "numeric", month: "short", year: "numeric" })}.`,
        action: "Check the pack date and follow your store's food-safety process.",
        target: "Products & Stock",
      });
    }
    const currentSold = getProductSales(workspace.transactions, product.id, range.start, range.end);
    const previousSold = getProductSales(workspace.transactions, product.id, previous.start, previous.end);
    const rangeDays = Math.round((parseDate(range.end) - parseDate(range.start)) / 86400000) + 1;
    if (rangeDays > 1 && previousSold > 0 && currentSold < previousSold) {
      addInsight("sales", `decline-${product.id}`, {
        tone: "blue",
        title: `${product.name} sales are declining`,
        reason: `Recorded units sold changed from ${NUMBER.format(previousSold)} to ${NUMBER.format(currentSold)} across comparable periods.`,
        action: "Review shelf visibility and avoid reordering until demand is clearer.",
        target: "Product Analysis",
      });
    }
    const lastSold = workspace.transactions
      .filter((entry) => isValidTransaction(entry) && entry.type === "sale" && entry.productId === product.id)
      .sort((a, b) => b.date.localeCompare(a.date))[0]?.date;
    if (product.stock > 0 && (!lastSold || lastSold < addDays(today, -30))) {
      addInsight("sales", `slow-${product.id}`, {
        tone: "blue",
        title: `${product.name} may be slow-moving`,
        reason: lastSold
          ? `No recorded sale in the last 30 days; last sold ${formatDate(lastSold)}.`
          : "No sales for this product have been recorded yet.",
        action: "Review the shelf quantity and consider a small, clearly priced promotion.",
        target: "Product Analysis",
      });
    }
  }
  const currentExpenses = amountFor(
    workspace.transactions.filter((entry) => inRange(entry.date, range.start, range.end)),
    "expense",
  );
  const previousExpenses = amountFor(
    workspace.transactions.filter((entry) => inRange(entry.date, previous.start, previous.end)),
    "expense",
  );
  if (previousExpenses > 0 && currentExpenses > previousExpenses * 1.25) {
    addInsight("expenses", "expense-increase", {
      tone: "amber",
      title: "Expenses are higher than the previous period",
      reason: `Recorded expenses are ${Math.round(((currentExpenses - previousExpenses) / previousExpenses) * 100)}% higher.`,
      action: "Review recent expense entries and check for one-off costs.",
      target: "Profit & Loss",
    });
  }
  const priority = { red: 0, amber: 1, blue: 2 };
  return insights.sort((a, b) => priority[a.tone] - priority[b.tone] || a.title.localeCompare(b.title));
}

function App() {
  const [workspace, setWorkspace, storageError] = useWorkspace();
  const [dateFilter, setDateFilter] = useState("today");
  const [customStart, setCustomStart] = useState(addDays(localDateKey(), -6));
  const [customEnd, setCustomEnd] = useState(localDateKey());
  const [chartPeriod, setChartPeriod] = useState("daily");
  const [activePage, setActivePage] = useState("Dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [modal, setModal] = useState(null);
  const [returnSource, setReturnSource] = useState(null);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [search, setSearch] = useState("");
  const [transactionFilter, setTransactionFilter] = useState("all");

  const range = useMemo(() => getRange(dateFilter, customStart, customEnd), [dateFilter, customStart, customEnd]);
  const prior = useMemo(() => getPreviousRange(dateFilter, range.start, range.end), [dateFilter, range]);
  const currentEntries = useMemo(
    () => workspace.transactions.filter((entry) => isValidTransaction(entry) && inRange(entry.date, range.start, range.end)),
    [workspace.transactions, range],
  );
  const previousEntries = useMemo(
    () => workspace.transactions.filter((entry) => isValidTransaction(entry) && inRange(entry.date, prior.start, prior.end)),
    [workspace.transactions, prior],
  );

  const currentProfitAndLoss = calculateProfitLoss(currentEntries, range.start, range.end);
  const previousProfitAndLoss = calculateProfitLoss(previousEntries, prior.start, prior.end);
  const sales = currentProfitAndLoss.netSales;
  const expenses = currentProfitAndLoss.expenses;
  const netProfit = currentProfitAndLoss.netProfit;
  const previousSales = previousProfitAndLoss.netSales;
  const previousExpenses = previousProfitAndLoss.expenses;
  const previousProfit = previousProfitAndLoss.netProfit;
  const balances = getBalances(workspace);
  const insights = useMemo(() => getInsights(workspace), [workspace]);
  const readInsightIds = workspace.readInsightIds || [];
  const readInsightIdSet = new Set(readInsightIds);
  const unreadInsights = insights.filter((insight) => !readInsightIdSet.has(insight.id));
  const chartData = useMemo(
    () => buildChartData(workspace.transactions, range.start, range.end, chartPeriod),
    [workspace.transactions, range, chartPeriod],
  );

  useEffect(() => {
    if (!toast) return undefined;
    const timeout = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  const showToast = (message, tone = "success") => setToast({ message, tone });
  const updateWorkspace = (update) => setWorkspace((previousState) => ({ ...previousState, ...update }));
  const markInsightRead = (id, read = true) => {
    updateWorkspace({
      readInsightIds: read
        ? [...new Set([...readInsightIds, id])]
        : readInsightIds.filter((item) => item !== id),
    });
  };
  const markAllInsightsRead = () => updateWorkspace({
    readInsightIds: [...new Set([...readInsightIds, ...insights.map((insight) => insight.id)])],
  });
  const restoreWorkspace = (restoredWorkspace) => {
    setWorkspace(restoredWorkspace);
    setNotificationOpen(false);
    showToast("Workspace restored from backup.");
  };
  const clearWorkspace = () => {
    if (!window.confirm("Erase all FRIP workspace data from this browser? This clears transactions, products, balances, suppliers, events, notifications, import history, and the store name. This cannot be undone.")) return;
    const clearedWorkspace = {
      ...initialState,
      transactions: [],
      products: [],
      suppliers: [],
      events: [],
      importHistory: [],
      openingBalances: null,
      readInsightIds: [],
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(clearedWorkspace));
    } catch (error) {
      console.error("Could not clear the FRIP browser workspace.", error);
      showToast("Could not clear workspace data because browser storage is unavailable.", "error");
      return;
    }
    setWorkspace(clearedWorkspace);
    setNotificationOpen(false);
    setModal(null);
    setSearch("");
    setTransactionFilter("all");
    showToast("All workspace data has been erased. You can import the workbook again.");
  };
  const renameStore = (name) => {
    updateWorkspace({ shopName: name });
    showToast("Store name updated.");
  };
  const dateOptions = [
    ["today", "Today"],
    ["7days", "Last 7 days"],
    ["month", "This month"],
    ["lastMonth", "Last month"],
    ["custom", "Custom range"],
  ];

  function addTransaction(transaction) {
    setWorkspace((previousState) => {
      const products = [...previousState.products];
      if (transaction.productId && transaction.quantity) {
        const index = products.findIndex((product) => product.id === transaction.productId);
        const product = products[index];
        if (product) {
          const delta = getStockSign(transaction.type) * transaction.quantity;
          products[index] = {
            ...product,
            stock: product.stock + delta,
            unitCost: transaction.type === "purchase" ? transaction.unitCost : product.unitCost,
            lastSoldAt: transaction.type === "sale" ? transaction.date : product.lastSoldAt,
          };
        }
      }
      return {
        ...previousState,
        products,
        transactions: [{ ...transaction, id: makeId(), status: "valid", createdAt: new Date().toISOString() }, ...previousState.transactions],
      };
    });
    setModal(null);
    setReturnSource(null);
    showToast("Entry saved to your local workspace.");
  }

  function openReturn(transaction) {
    setReturnSource(transaction);
    setModal(transaction.type === "sale" ? "sale_return" : "purchase_return");
  }

  function cancelTransaction(transaction) {
    if (
      (transaction.type === "sale" || transaction.type === "purchase") &&
      returnedQuantity(transaction, workspace.transactions) > 0
    ) {
      showToast("Cancel the linked return entry first, then cancel the original transaction.", "error");
      return;
    }
    if (transaction.type === "purchase" || transaction.type === "sale_return") {
      const product = workspace.products.find((item) => item.id === transaction.productId);
      if (product && product.stock < transaction.quantity) {
        showToast("This stock has already been sold or otherwise reduced. Cancelling this entry would create negative stock.", "error");
        return;
      }
    }
    if (!window.confirm("Cancel this transaction? It will stay in your history but be excluded from totals.")) return;
    setWorkspace((previousState) => {
      const products = [...previousState.products];
      if (transaction.productId && transaction.quantity) {
        const index = products.findIndex((product) => product.id === transaction.productId);
        const product = products[index];
        if (product) {
          const latestPurchase = transaction.type === "purchase"
            ? previousState.transactions
                .filter((entry) => entry.id !== transaction.id && entry.status !== "cancelled" && entry.type === "purchase" && entry.productId === transaction.productId)
                .sort((a, b) => String(b.createdAt || b.date || "").localeCompare(String(a.createdAt || a.date || "")))[0]
            : null;
          products[index] = {
            ...product,
            stock: product.stock - getStockSign(transaction.type) * transaction.quantity,
            unitCost: transaction.type === "purchase" ? (latestPurchase?.unitCost ?? product.openingUnitCost ?? product.unitCost) : product.unitCost,
            lastSoldAt:
              transaction.type === "sale"
                ? previousState.transactions.find(
                    (entry) =>
                      entry.id !== transaction.id &&
                      entry.productId === transaction.productId &&
                      entry.type === "sale" &&
                      entry.status !== "cancelled",
                  )?.date ?? null
                : product.lastSoldAt,
          };
        }
      }
      return {
        ...previousState,
        products,
        transactions: previousState.transactions.map((entry) =>
          entry.id === transaction.id ? { ...entry, status: "cancelled" } : entry,
        ),
      };
    });
    showToast("Transaction cancelled. It remains in your history.");
  }

  function addProduct(product) {
    setWorkspace((previousState) => ({ ...previousState, products: [product, ...previousState.products] }));
    setModal(null);
    setReturnSource(null);
    showToast("Product added to stock.");
  }

  function addSupplier(supplier) {
    setWorkspace((previousState) => ({
      ...previousState,
      suppliers: [{ ...supplier, id: makeId(), createdAt: new Date().toISOString() }, ...previousState.suppliers],
    }));
    showToast("Supplier saved to your local workspace.");
  }

  function removeSupplier(supplier) {
    if (workspace.transactions.some((entry) => entry.status !== "cancelled" && entry.supplierId === supplier.id)) {
      showToast("This supplier is linked to a recorded purchase and cannot be removed.", "error");
      return;
    }
    if (!window.confirm(`Remove ${supplier.name} from your supplier directory?`)) return;
    setWorkspace((previousState) => ({
      ...previousState,
      suppliers: previousState.suppliers.filter((item) => item.id !== supplier.id),
    }));
    showToast("Supplier removed.");
  }

  function addEvent(campaign) {
    setWorkspace((previousState) => ({
      ...previousState,
      events: [{ ...campaign, id: makeId(), createdAt: new Date().toISOString() }, ...previousState.events],
    }));
    showToast("Event plan saved.");
  }

  function removeEvent(campaign) {
    if (!window.confirm(`Remove the plan for ${campaign.name}?`)) return;
    setWorkspace((previousState) => ({
      ...previousState,
      events: previousState.events.filter((item) => item.id !== campaign.id),
    }));
    showToast("Event plan removed.");
  }

  function addImportedData({ type, rows = [], batches = [], openingBalances, importFingerprint }) {
    if (type === "workbook") {
      if (importFingerprint && workspace.importHistory?.some((item) => item.fingerprint === importFingerprint)) {
        showToast("This workbook was already imported. Duplicate transactions were blocked.", "error");
        return 0;
      }
      const inventoryBatch = batches.find((batch) => batch.type === "inventory");
      const inventoryNames = new Set((inventoryBatch?.rows || []).map((record) =>
        String(record.name).trim().toLowerCase(),
      ).filter(Boolean));
      const duplicateInventoryCount = workspace.products.filter((product) =>
        inventoryNames.has(String(product.name).trim().toLowerCase()),
      ).length;
      const importedCount =
        batches.reduce((sum, batch) => sum + (batch.rows?.length || 0), 0) -
        duplicateInventoryCount +
        (openingBalances ? 1 : 0);
      setWorkspace((previousState) => {
        const products = [...previousState.products];
        const transactions = [...previousState.transactions];
        const suppliers = [...(previousState.suppliers || [])];
        const events = [...(previousState.events || [])];

        if (inventoryBatch) {
          inventoryBatch.rows.forEach((record) => {
            if (products.some((product) => product.name.toLowerCase() === String(record.name).trim().toLowerCase())) return;
            products.unshift({
              ...record,
              id: makeId(),
              createdAt: new Date().toISOString(),
            });
          });
        }

        if (batches.some((batch) => batch.type === "suppliers")) {
          batches.find((batch) => batch.type === "suppliers").rows.forEach((record) => {
            if (suppliers.some((supplier) => supplier.name.toLowerCase() === record.name.toLowerCase())) return;
            suppliers.unshift({ ...record, id: makeId(), createdAt: new Date().toISOString() });
          });
        }

        const orderedBatches = ["inventory", "purchases", "sales", "expenses"]
          .map((batchType) => batches.find((batch) => batch.type === batchType))
          .filter(Boolean);
        for (const batch of orderedBatches) {
          if (batch.type === "inventory") continue;
          batch.rows.forEach((record) => {
            let product = null;
            if (record.productName) {
              product = products.find((item) => item.name.toLowerCase() === record.productName.toLowerCase());
            }
            if (batch.type === "purchases" && record.supplierName) {
              const supplierName = String(record.supplierName).trim();
              let supplier = suppliers.find((item) => item.name.toLowerCase() === supplierName.toLowerCase());
              if (!supplier) {
                supplier = { id: makeId(), name: supplierName, contact: "", phone: "", email: "", notes: "Imported with purchase data", createdAt: new Date().toISOString() };
                suppliers.unshift(supplier);
              }
              record = { ...record, supplierId: supplier.id, supplierName };
            }
            if (record.type !== "expense" && product && record.quantity) {
              product = { ...product };
              const index = products.findIndex((item) => item.id === product.id);
              products[index] = {
                ...product,
                stock: Math.max(0, Number(product.stock || 0) + getStockSign(record.type) * Number(record.quantity || 0)),
                unitCost: record.type === "purchase" ? Number(record.unitCost || product.unitCost || 0) : product.unitCost,
                lastSoldAt: record.type === "sale" ? record.date : product.lastSoldAt,
              };
              record = { ...record, productId: product.id };
            }
            transactions.unshift({
              ...record,
              id: makeId(),
              status: "valid",
              createdAt: new Date().toISOString(),
            });
          });
        }

        if (batches.some((batch) => batch.type === "offers")) {
          batches.find((batch) => batch.type === "offers").rows.forEach((record) => {
            const product = record.productName
              ? products.find((item) => item.name.toLowerCase() === record.productName.toLowerCase())
              : null;
            events.unshift({
              name: record.name,
              startDate: record.startDate,
              endDate: record.endDate,
              discount: record.discount,
              productId: product?.id || null,
              notes: record.notes || "",
              id: makeId(),
              createdAt: new Date().toISOString(),
            });
          });
        }

        return {
          ...previousState,
          products,
          transactions,
          suppliers,
          events,
          importHistory: importFingerprint
            ? [{ fingerprint: importFingerprint, importedAt: new Date().toISOString(), count: importedCount }, ...(previousState.importHistory || [])].slice(0, 100)
            : previousState.importHistory || [],
          openingBalances: openingBalances || previousState.openingBalances,
        };
      });
      showToast(`${importedCount} valid row${importedCount === 1 ? "" : "s"} imported across the FRIP workspace.`);
      return importedCount;
    }

    setWorkspace((previousState) => {
      if (type === "inventory") {
        return {
          ...previousState,
          products: [
            ...rows.map((product) => ({ ...product, id: makeId() })),
            ...previousState.products,
          ],
        };
      }

      const products = [...previousState.products];
      const transactions = rows.map((row) => {
        const product = products.find((item) => item.id === row.productId);
        if (product && row.quantity) {
          const index = products.indexOf(product);
          products[index] = {
            ...product,
            stock: product.stock + getStockSign(row.type) * row.quantity,
            unitCost: row.type === "purchase" ? row.unitCost : product.unitCost,
            lastSoldAt: row.type === "sale" ? row.date : product.lastSoldAt,
          };
        }
        return {
          ...row,
          id: makeId(),
          status: "valid",
          createdAt: new Date().toISOString(),
        };
      });
      return {
        ...previousState,
        products,
        transactions: [...transactions, ...previousState.transactions],
      };
    });
    showToast(`${rows.length} row${rows.length === 1 ? "" : "s"} imported into your local workspace.`);
    return rows.length;
  }

  function updateOpeningBalances(cash, bank, date) {
    updateWorkspace({ openingBalances: { cash, bank, date } });
    setModal(null);
    showToast("Opening balances saved.");
  }

  function onNavigate(label) {
    setActivePage(label);
    setMobileNavOpen(false);
    setNotificationOpen(false);
  }

  const currentDate = new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: TZ,
  }).format(new Date());

  const allTransactions = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    return workspace.transactions
      .filter((item) => transactionFilter === "all" || item.type === transactionFilter)
      .filter((item) => !normalized || `${item.description} ${item.category} ${item.paymentMethod}`.toLowerCase().includes(normalized))
      .sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  }, [workspace.transactions, search, transactionFilter]);

  const recentTransactions = workspace.transactions
    .filter((item) => inRange(item.date, range.start, range.end))
    .sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
    .slice(0, 6);

  return (
    <div className={`app-shell ${sidebarOpen ? "" : "sidebar-collapsed"} ${mobileNavOpen ? "mobile-nav-open" : ""}`}>
      {mobileNavOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />}
      <aside className="sidebar">
        <div className="brand-row">
          <span className="brand-mark">f</span>
          <span className="brand-name">frip<span>.</span></span>
          <button className="icon-button sidebar-collapse" aria-label="Collapse sidebar" onClick={() => setSidebarOpen(false)}>
            <ChevronLeft size={17} />
          </button>
          <button className="icon-button sidebar-expand" aria-label="Expand sidebar" onClick={() => setSidebarOpen(true)}>
            <ChevronRight size={17} />
          </button>
        </div>
        <div className="workspace-switcher">
          <div className="workspace-avatar">{workspace.shopName.trim().charAt(0).toUpperCase() || "M"}</div>
          <div className="workspace-copy">
            <span className="workspace-label">YOUR STORE</span>
            <strong>{workspace.shopName}</strong>
          </div>
          <ChevronDown size={15} className="workspace-chevron" />
        </div>
        <nav className="side-nav" aria-label="Main navigation">
          {NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.title}>
              <span className="nav-heading">{group.title}</span>
              {group.items.map(({ label, icon: Icon }) => (
                <button
                  type="button"
                  className={`nav-item ${activePage === label ? "active" : ""}`}
                  key={label}
                  onClick={() => onNavigate(label)}
                  title={label}
                >
                  <Icon size={17} strokeWidth={1.8} />
                  <span>{label}</span>
                  {label === "Notifications" && unreadInsights.length > 0 && <span className="nav-count">{unreadInsights.length > 99 ? "99+" : unreadInsights.length}</span>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card">
            <span className="help-icon"><HelpCircle size={17} /></span>
            <strong>Need a hand?</strong>
            <span>Simple tools for a better-run store.</span>
            <button type="button" onClick={() => showToast("Help and support will be available in a future release.", "info")}>
              Visit help centre <ArrowRight size={13} />
            </button>
          </div>
          <button className="profile-button" onClick={() => onNavigate("Settings")}>
            <span className="profile-avatar">O</span>
            <span className="profile-info"><strong>Store owner</strong><small>Owner account</small></span>
            <MoreHorizontal size={19} />
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Menu size={20} /></button>
            <span className="breadcrumb">FRIP <ChevronRight size={14} /> <strong>{activePage}</strong></span>
          </div>
          <div className="topbar-right">
            <span className="top-date"><CalendarDays size={15} /> {currentDate}</span>
            <div className="notification-wrap">
              <button
                className={`icon-button notification-button ${notificationOpen ? "selected" : ""}`}
                aria-label={`Open notifications${unreadInsights.length ? `, ${unreadInsights.length} unread` : ""}`}
                onClick={() => setNotificationOpen((open) => !open)}
              >
                <Bell size={18} />
                {unreadInsights.length > 0 && <i />}
              </button>
              {notificationOpen && (
                <div className="notification-popover">
                  <div className="popover-heading"><strong>Notifications · {unreadInsights.length} unread</strong><button className="text-button" onClick={() => setNotificationOpen(false)}>Close</button></div>
                  {unreadInsights.length === 0 ? (
                    <p className="popover-empty">You’re all caught up. New alerts appear here when the recorded business data changes.</p>
                  ) : unreadInsights.slice(0, 4).map((insight) => (
                    <div className="popover-item" key={insight.title}><span className={`insight-dot ${insight.tone}`} /><span><strong>{insight.title}</strong><small>{insight.reason}</small></span></div>
                  ))}
                  <button className="text-button notification-view-all" onClick={() => onNavigate("Notifications")}>View all alerts <ArrowRight size={12} /></button>
                </div>
              )}
            </div>
            <span className="top-divider" />
            <button className="top-profile" onClick={() => onNavigate("Settings")}><span className="profile-avatar small">O</span><span>Owner</span><ChevronDown size={14} /></button>
          </div>
        </header>

        <div className="page-content">
          {activePage !== "Settings" && <div className="demo-banner"><span className="local-indicator" /><strong>Local demo workspace</strong><span>No cloud database or owner login is connected; entries stay in this browser.</span><button onClick={() => onNavigate("Settings")}>Data details <ArrowRight size={12} /></button></div>}
          {storageError && <div className="storage-warning"><AlertCircle size={16} /> Browser storage is full or unavailable. New changes may not persist after refresh.</div>}
          {activePage === "Dashboard" ? (
            <DashboardPage
              workspace={workspace}
              range={range}
              prior={prior}
              sales={sales}
              expenses={expenses}
              netProfit={netProfit}
              previousSales={previousSales}
              previousExpenses={previousExpenses}
              previousProfit={previousProfit}
              previousEntries={previousEntries}
              balances={balances}
              currentEntries={currentEntries}
              insights={insights}
              chartData={chartData}
              chartPeriod={chartPeriod}
              setChartPeriod={setChartPeriod}
              dateFilter={dateFilter}
              setDateFilter={setDateFilter}
              dateOptions={dateOptions}
              customStart={customStart}
              setCustomStart={setCustomStart}
              customEnd={customEnd}
              setCustomEnd={setCustomEnd}
              recentTransactions={recentTransactions}
              onQuickAction={setModal}
              onCancel={cancelTransaction}
              onReturn={openReturn}
              onNavigate={onNavigate}
              onToast={showToast}
              onRename={renameStore}
              onExport={() => exportWorkspaceReport(workspace)}
            />
          ) : (
            <SecondaryPage
              page={activePage}
              workspace={workspace}
              transactions={allTransactions}
              search={search}
              setSearch={setSearch}
              transactionFilter={transactionFilter}
              setTransactionFilter={setTransactionFilter}
              onBack={() => onNavigate("Dashboard")}
              onAdd={() => setModal(activePage === "Products & Stock" ? "product" : activePage === "Purchases" ? "purchase" : activePage === "Sales" ? "sale" : "expense")}
              onCancel={cancelTransaction}
              onReturn={openReturn}
              onSettings={() => setModal("balances")}
              onRename={renameStore}
              onImport={addImportedData}
              onAddSupplier={addSupplier}
              onRemoveSupplier={removeSupplier}
              onAddEvent={addEvent}
              onRemoveEvent={removeEvent}
              insights={insights}
              readInsightIds={readInsightIds}
              onMarkInsightRead={markInsightRead}
              onMarkAllInsightsRead={markAllInsightsRead}
              onRestore={restoreWorkspace}
              onClearWorkspace={clearWorkspace}
              balances={balances}
              onNavigate={onNavigate}
            />
          )}
        </div>
        <footer className="app-footer"><span>FRIP <span className="footer-dot">·</span> Independent store workspace</span><span>Local browser data <span className="local-indicator" /></span></footer>
      </main>

      {modal && (
        <EntryModal
          key={`${modal}-${returnSource?.id || ""}`}
          type={modal}
          workspace={workspace}
          onClose={() => { setModal(null); setReturnSource(null); }}
          onSaveTransaction={addTransaction}
          onSaveProduct={addProduct}
          onSaveBalances={updateOpeningBalances}
          onStartProduct={() => setModal("product")}
          suppliers={workspace.suppliers}
          sourceTransaction={returnSource}
        />
      )}
      {toast && <div className={`toast ${toast.tone}`} role="status"><span>{toast.tone === "success" ? <Check size={16} /> : <AlertCircle size={16} />}</span>{toast.message}<button aria-label="Dismiss message" onClick={() => setToast(null)}><X size={15} /></button></div>}
    </div>
  );
}

function DashboardPage(props) {
  const {
    workspace,
    range,
    prior,
    sales,
    expenses,
    netProfit,
    previousSales,
    previousExpenses,
    previousProfit,
    previousEntries,
    balances,
    currentEntries,
    insights,
    chartData,
    chartPeriod,
    setChartPeriod,
    dateFilter,
    setDateFilter,
    dateOptions,
    customStart,
    setCustomStart,
    customEnd,
    setCustomEnd,
    recentTransactions,
    onQuickAction,
    onCancel,
    onReturn,
    onNavigate,
    onToast,
    onRename,
    onExport,
  } = props;

  const stockCount = workspace.products.reduce((sum, product) => sum + Number(product.stock || 0), 0);
  const lowStock = workspace.products.filter((product) => product.stock > 0 && product.stock <= product.lowStockThreshold).length;
  const outOfStock = workspace.products.filter((product) => product.stock <= 0).length;
  const expired = workspace.products.filter((product) => product.stock > 0 && product.expiryDate && product.expiryDate < localDateKey()).length;
  const expiring = workspace.products.filter(
    (product) => product.stock > 0 && product.expiryDate && product.expiryDate >= localDateKey() && product.expiryDate <= addDays(localDateKey(), 30),
  ).length;
  const slowMoving = workspace.products.filter((product) => {
    const lastSale = workspace.transactions
      .filter((entry) => entry.type === "sale" && entry.productId === product.id && isValidTransaction(entry))
      .sort((a, b) => b.date.localeCompare(a.date))[0]?.date;
    return product.stock > 0 && (!lastSale || lastSale < addDays(localDateKey(), -30));
  }).length;
  const performance = workspace.products
    .map((product) => ({
      ...product,
      sold: getProductSales(workspace.transactions, product.id, range.start, range.end),
      previousSold: getProductSales(workspace.transactions, product.id, prior.start, prior.end),
    }))
    .filter((product) => product.sold > 0 || product.previousSold > 0);
  const fast = [...performance].sort((a, b) => b.sold - a.sold).slice(0, 5);
  const slow = [...workspace.products]
    .map((product) => ({ ...product, sold: getProductSales(workspace.transactions, product.id, range.start, range.end) }))
    .filter((product) => product.sold === 0 && product.stock > 0)
    .sort((a, b) => b.stock - a.stock)
    .slice(0, 5);
  const latestCategories = currentEntries.reduce((categories, entry) => {
    if (entry.type === "sale" && entry.productId) {
      const category = workspace.products.find((product) => product.id === entry.productId)?.category || "Other";
      categories[category] = (categories[category] || 0) + Number(entry.amount || 0);
    }
    return categories;
  }, {});
  const topCategory = Object.entries(latestCategories).sort((a, b) => b[1] - a[1])[0];
  const declining = performance.filter((product) => product.previousSold > 0 && product.sold < product.previousSold).slice(0, 4);
  const chartTitle =
    chartPeriod === "weekly" ? "Weekly sales comparison" :
      chartPeriod === "monthly" ? "Monthly revenue trend" :
        chartPeriod === "income-expenses" ? "Income vs expenses" : "Daily sales";
  const chartHasEntries = workspace.transactions.some(
    (item) =>
      isValidTransaction(item) &&
      inRange(
        item.date,
        chartPeriod === "monthly"
          ? addDays(range.end, -365)
          : chartPeriod === "weekly" || chartPeriod === "income-expenses" || chartPeriod === "daily"
            ? addDays(range.end, -13)
            : range.start,
        range.end,
      ) &&
      (item.type === "sale" || item.type === "sale_return" || (chartPeriod === "income-expenses" && item.type === "expense")),
  );

  return (
    <>
      <section className="welcome-row">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" /> YOUR BUSINESS AT A GLANCE</div>
          <h1>{todayGreeting()}, Owner <span className="wave">✦</span></h1>
          <div className="welcome-subtitle">
            <span>Here’s how <button className="shop-name-button" onClick={() => {
              const nextName = window.prompt("Enter your supermarket name", workspace.shopName);
              if (nextName?.trim()) onRename(nextName.trim());
            }}>{workspace.shopName}</button> is doing.</span>
            <span className="welcome-date"><CalendarDays size={14} /> {new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: TZ }).format(new Date())}</span>
          </div>
        </div>
        <div className="welcome-actions">
          <button className="button button-outline" onClick={onExport}><Download size={15} /> Export report</button>
          <button className="button button-primary" onClick={() => onQuickAction("sale")}><Plus size={16} /> Record a sale</button>
        </div>
      </section>

      <section className="date-filter-bar" aria-label="Dashboard date range">
        <div className="date-filter-label"><Filter size={15} /><strong>Showing</strong></div>
        <div className="filter-pills">
          {dateOptions.map(([value, label]) => (
            <button
              key={value}
              className={`filter-pill ${dateFilter === value ? "active" : ""}`}
              onClick={() => setDateFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {dateFilter === "custom" && (
          <div className="custom-dates">
            <input aria-label="Start date" type="date" value={customStart} max={customEnd || localDateKey()} onChange={(event) => setCustomStart(event.target.value)} />
            <span>to</span>
            <input aria-label="End date" type="date" value={customEnd} min={customStart} max={localDateKey()} onChange={(event) => setCustomEnd(event.target.value)} />
          </div>
        )}
        <span className="date-range-text">{periodLabel(range.start, range.end)}</span>
      </section>

      <section className="section-block">
        <div className="section-heading">
          <div><h2>Financial overview</h2><p>Clear numbers from your recorded business activity.</p></div>
          <span className="section-context">{periodLabel(range.start, range.end)}</span>
        </div>
        <div className="metric-grid">
          <MetricCard title={dateFilter === "today" ? "Today's sales" : "Sales"} value={sales} comparison={sales} previousValue={previousSales} hasPreviousData={previousEntries.some((entry) => entry.type === "sale" || entry.type === "sale_return")} icon={ArrowDownLeft} tone="green" helper={currentEntries.some((entry) => entry.type === "sale" || entry.type === "sale_return") ? "Net of recorded returns" : "No sales recorded this period"} />
          <MetricCard title={dateFilter === "today" ? "Today's expenses" : "Expenses"} value={expenses} comparison={expenses} previousValue={previousExpenses} hasPreviousData={previousEntries.some((entry) => entry.type === "expense")} icon={CreditCard} tone="amber" helper={currentEntries.some((entry) => entry.type === "expense") ? "Operating expenses only" : "No expenses recorded this period"} />
          <MetricCard title="Net profit" value={netProfit ?? 0} comparison={netProfit ?? 0} previousValue={previousProfit ?? 0} hasPreviousData={previousEntries.some((entry) => entry.type === "sale" || entry.type === "sale_return" || entry.type === "expense")} icon={TrendingUp} tone="blue" unknown={netProfit === null} unknownLabel="Incomplete" unknownReason="Sale unit costs missing" helper={netProfit === null ? "Add missing sale costs to calculate profit" : currentEntries.some((entry) => entry.type === "sale" || entry.type === "sale_return" || entry.type === "expense") ? "Sales − COGS − expenses" : "No sales or expenses recorded"} />
          <MetricCard
            title="Cash & bank balance"
            value={balances ? balances.cash + balances.bank : 0}
            icon={Wallet}
            tone="slate"
            helper={balances ? `Cash ${CURRENCY.format(balances.cash)} · Bank ${CURRENCY.format(balances.bank)}` : "Set opening balances to track"}
            unknown={!balances}
            comparisonLabel="Running balance"
          />
        </div>
        <p className="calculation-note"><CircleHelp size={14} /> Inventory purchases affect cash and stock, not profit until the goods are sold. <button onClick={() => onNavigate("Profit & Loss")}>How profit is calculated <ArrowRight size={13} /></button></p>
      </section>

      <section className="section-block analytics-section">
        <div className="section-heading">
          <div><h2>Sales analytics</h2><p>Compare recorded performance across time periods.</p></div>
          <label className="select-wrap chart-select-label"><span className="sr-only">Chart period</span>
            <select value={chartPeriod} onChange={(event) => setChartPeriod(event.target.value)}>
              <option value="daily">Daily sales</option>
              <option value="weekly">Weekly comparison</option>
              <option value="monthly">Monthly revenue</option>
              <option value="income-expenses">Income vs expenses</option>
            </select><ChevronDown size={14} />
          </label>
        </div>
        <div className="chart-card">
          <div className="chart-header">
            <div><h3>{chartTitle}</h3><span>{chartPeriod === "monthly" ? "Recent 6 months vs previous months" : chartPeriod === "weekly" ? "Last 7 days vs previous week" : chartPeriod === "income-expenses" ? "Sales and expenses, compared with prior period" : `Recent 7 days ending ${formatDate(range.end, { day: "numeric", month: "short", year: "numeric" })}`}</span></div>
            <span className="chart-period-badge"><Activity size={13} /> Local ledger</span>
          </div>
          <LineChart data={chartData} hasEntries={chartHasEntries} title={chartTitle} incomeExpenses={chartPeriod === "income-expenses"} />
        </div>
      </section>

      <section className="section-block stock-section">
        <div className="section-heading">
          <div><h2>Stock overview</h2><p>Know what’s on the shelf and what needs attention.</p></div>
          <button className="text-link" onClick={() => onNavigate("Products & Stock")}>Manage products <ArrowRight size={14} /></button>
        </div>
        <div className="stock-card">
          <div className="stock-primary">
            <div className="stock-main-icon"><Package size={19} /></div>
            <div><span>Total products</span><strong>{NUMBER.format(workspace.products.length)}</strong></div>
            <span className="stock-primary-divider" />
            <div><span>Total stock quantity</span><strong>{NUMBER.format(stockCount)} <small>units</small></strong></div>
          </div>
          <div className="stock-metrics">
            <StockMetric label="Low stock" count={lowStock} tone="amber" icon={AlertTriangle} />
            <StockMetric label="Out of stock" count={outOfStock} tone="red" icon={AlertCircle} />
            <StockMetric label="Expiring soon" count={expiring} tone="blue" icon={Clock3} />
            <StockMetric label="Expired" count={expired} tone="red" icon={AlertCircle} />
            <StockMetric label="Slow-moving" count={slowMoving} tone="slate" icon={TrendingDown} />
          </div>
        </div>
      </section>

      <section className="section-block performance-section">
        <div className="section-heading">
          <div><h2>Product performance</h2><p>What’s moving — and what may need a closer look.</p></div>
          <span className="section-context">{periodLabel(range.start, range.end)}</span>
        </div>
        <div className="performance-grid">
          <ProductList title="Fast-moving products" description="Most sold in this period" products={fast} icon={TrendingUp} empty="No product sales recorded in this period." />
          <ProductList title="Slow-moving products" description="Stock with no sales in this period" products={slow} icon={TrendingDown} empty="No slow-moving stock identified." />
        </div>
        <div className="performance-foot">
          <div className="performance-insight"><span className="small-insight-icon"><ShoppingBag size={15} /></span><span><strong>Top category</strong><small>{topCategory ? `${topCategory[0]} · ${CURRENCY.format(topCategory[1])} in sales` : "Category sales appear after product-linked sales are recorded."}</small></span></div>
          <div className="performance-insight"><span className="small-insight-icon blue"><TrendingDown size={15} /></span><span><strong>Declining sales</strong><small>{declining.length ? declining.map((item) => `${item.name} (${item.previousSold} → ${item.sold})`).join(", ") : "No products with a recorded decline in this comparison."}</small></span></div>
          <div className="performance-insight"><span className="small-insight-icon amber"><Boxes size={15} /></span><span><strong>Non-moving</strong><small>{workspace.products.filter((product) => product.stock > 0 && !workspace.transactions.some((entry) => entry.productId === product.id && entry.type === "sale" && isValidTransaction(entry))).slice(0, 3).map((product) => `${product.name} · ${NUMBER.format(product.stock)} in stock`).join(", ") || "No products without a recorded sale."}</small></span></div>
        </div>
      </section>

      <section className="section-block intelligence-section">
        <div className="section-heading">
          <div className="ai-heading">
            <span className="ai-mark"><Sparkles size={16} /></span><span><h2>Business intelligence</h2><p>Practical prompts from your recorded store data.</p></span>
          </div>
          <span className="derived-badge"><span /> Data-derived recommendations · AI chat optional</span>
        </div>
        <div className="intelligence-card">
          {insights.length === 0 ? (
            <div className="insights-empty">
              <span className="insights-empty-icon"><Lightbulb size={20} /></span>
              <div>              <strong>Not enough store data for recommendations</strong><span>Add products, expiry dates, and sales to surface store-specific recommendations. We won’t invent insights when there isn’t enough data.</span></div>
              <button className="button button-outline" onClick={() => onQuickAction("product")}>Add a product <ArrowRight size={14} /></button>
            </div>
          ) : (
            <div className="insight-list">
              {insights.map((insight) => (
                <article className="insight-row" key={`${insight.title}-${insight.reason}`}>
                  <span className={`insight-symbol ${insight.tone}`}>{insight.tone === "red" ? <AlertCircle size={17} /> : insight.tone === "amber" ? <AlertTriangle size={17} /> : <Lightbulb size={17} />}</span>
                  <div className="insight-copy"><strong>{insight.title}</strong><span><b>Why:</b> {insight.reason}</span><span><b>Try:</b> {insight.action}</span></div>
                  <ChevronRight size={17} className="insight-chevron" />
                </article>
              ))}
            </div>
          )}
          <div className="intelligence-footer"><span><CircleHelp size={13} /> These recommendations are rule-based; AI chat is available in the Business Advisor.</span><button onClick={() => onNavigate("AI Business Advisor")}>Open advisor <ArrowRight size={13} /></button></div>
        </div>
      </section>

      <section className="section-block recent-section">
        <div className="section-heading">
          <div><h2>Recent transactions</h2><p>{periodLabel(range.start, range.end)} · {recentTransactions.length} latest entries</p></div>
          <button className="text-link" onClick={() => onNavigate("Transactions")}>View all transactions <ArrowRight size={14} /></button>
        </div>
        <TransactionTable
          transactions={recentTransactions}
          workspaceTransactions={workspace.transactions}
          onCancel={onCancel}
          onReturn={onReturn}
          emptyTitle="No transactions in this period"
          emptyText="Record your first sale or expense to see your business activity here."
          onAction={() => onQuickAction("sale")}
        />
      </section>

      <section className="quick-actions">
        <div><strong>Ready for the next entry?</strong><span>Keep your dashboard up to date as your shop runs.</span></div>
        <div className="quick-action-buttons">
          <button onClick={() => onQuickAction("sale")}><Plus size={15} /> Add sale</button>
          <button onClick={() => onQuickAction("expense")}><Plus size={15} /> Add expense</button>
          <button onClick={() => onQuickAction("product")}><Plus size={15} /> Add product</button>
          <button onClick={() => onQuickAction("purchase")}><Plus size={15} /> Add purchase</button>
        </div>
      </section>
    </>
  );
}

function StockMetric({ label, count, tone, icon: Icon }) {
  return <div className="stock-metric"><span className={`stock-metric-icon ${tone}`}><Icon size={15} /></span><span className="stock-metric-label">{label}</span><strong>{NUMBER.format(count)}</strong></div>;
}

function ProductList({ title, description, products, icon: Icon, empty }) {
  return (
    <article className="product-list-card">
      <div className="product-list-heading"><span className="product-list-icon"><Icon size={16} /></span><span><strong>{title}</strong><small>{description}</small></span></div>
      {products.length === 0 ? <div className="product-list-empty">{empty}</div> : (
        <div className="product-rows">
          {products.map((product, index) => (
            <div className="product-row" key={product.id}>
              <span className="product-rank">{String(index + 1).padStart(2, "0")}</span>
              <span className="product-name-cell"><strong>{product.name}</strong><small>{product.category || "Uncategorised"}</small></span>
              <span className="product-sold-cell"><strong>{NUMBER.format(Math.max(0, product.sold || 0))}</strong><small>sold</small></span>
              <span className={`stock-quantity ${product.stock <= product.lowStockThreshold ? "warning" : ""}`}><strong>{NUMBER.format(product.stock)}</strong><small>in stock</small></span>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function TransactionTable({ transactions, workspaceTransactions = transactions, onCancel, onReturn, emptyTitle, emptyText, onAction, sortKey, sortDirection, onSort }) {
  if (transactions.length === 0) {
    return (
      <div className="empty-table">
        <span className="empty-table-icon"><Activity size={19} /></span>
        <strong>{emptyTitle}</strong><span>{emptyText}</span>
        <button className="button button-outline" onClick={onAction}><Plus size={14} /> Record an entry</button>
      </div>
    );
  }
  return (
    <div className="table-scroll">
      <table className="transaction-table">
        <thead><tr><th><SortHead label="Date" column="date" sortKey={sortKey} sortDirection={sortDirection} onSort={onSort} /></th><th><SortHead label="Description" column="description" sortKey={sortKey} sortDirection={sortDirection} onSort={onSort} /></th><th>Category</th><th>Payment</th><th>Status</th><th className="align-right"><SortHead label="Amount" column="amount" sortKey={sortKey} sortDirection={sortDirection} onSort={onSort} /></th><th aria-label="Actions" /></tr></thead>
        <tbody>
          {transactions.map((transaction) => {
            const income = transaction.type === "sale" || transaction.type === "purchase_return";
            return (
              <tr key={transaction.id} className={transaction.status === "cancelled" ? "cancelled-row" : ""}>
                <td>{formatDate(transaction.date, { day: "numeric", month: "short", year: "numeric" })}</td>
                <td><span className="transaction-description"><span className={`transaction-type-icon ${income ? "income" : "expense"}`}>{income ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}</span><strong>{transaction.description}</strong></span></td>
                <td><span className="category-chip">{transaction.category}</span></td>
                <td>{transaction.paymentMethod || "—"}</td>
                <td>{transaction.status === "cancelled" ? <span className="status-pill cancelled">Cancelled</span> : <span className="status-pill recorded">Recorded</span>}</td>
                <td className={`align-right amount-cell ${income ? "income-amount" : "expense-amount"}`}>{income ? "+" : "−"}{CURRENCY.format(transaction.amount)}</td>
                <td className="row-action-cell">
                  {transaction.status !== "cancelled" && <div className="row-actions">
                    {(transaction.type === "sale" || transaction.type === "purchase") && onReturn && (
                      <button
                        className="row-return"
                        disabled={remainingReturnQuantity(transaction, workspaceTransactions) === 0}
                        aria-label={`Record return for ${transaction.description}`}
                        title={remainingReturnQuantity(transaction, workspaceTransactions) === 0 ? "Fully returned" : "Record a return"}
                        onClick={() => onReturn(transaction)}
                      >
                        {remainingReturnQuantity(transaction, workspaceTransactions) === 0 ? "Returned" : "Return"}
                      </button>
                    )}
                    <button className="row-action" aria-label={`Cancel ${transaction.description}`} title="Cancel transaction" onClick={() => onCancel(transaction)}><MoreHorizontal size={16} /></button>
                  </div>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function SortHead({ label, column, sortKey, sortDirection, onSort }) {
  if (!onSort) return label;
  return (
    <button className="sortable-head" onClick={() => onSort(column)}>
      {label}<ArrowUpDown size={11} />{sortKey === column && <span>{sortDirection === "asc" ? "↑" : "↓"}</span>}
    </button>
  );
}

function SecondaryPage({
  page,
  workspace,
  transactions,
  search,
  setSearch,
  transactionFilter,
  setTransactionFilter,
  onBack,
  onAdd,
  onCancel,
  onReturn,
  onSettings,
  onRename,
  onImport,
  onAddSupplier,
  onRemoveSupplier,
  onAddEvent,
  onRemoveEvent,
  insights,
  readInsightIds,
  onMarkInsightRead,
  onMarkAllInsightsRead,
  onRestore,
  onClearWorkspace,
  balances,
  onNavigate,
}) {
  const [transactionPage, setTransactionPage] = useState(0);
  const [sortKey, setSortKey] = useState("date");
  const [sortDirection, setSortDirection] = useState("desc");
  const [productSearch, setProductSearch] = useState("");
  const [productSortKey, setProductSortKey] = useState("name");
  const [productSortDirection, setProductSortDirection] = useState("asc");
  const [productPage, setProductPage] = useState(0);
  const [productStockFilter, setProductStockFilter] = useState("all");
  const pageSize = 10;

  if (page === "Excel Import") {
    return <ExcelImport workspace={workspace} onImport={onImport} />;
  }

  if (page === "Transactions" || page === "Sales" || page === "Purchases") {
    const transactionSource = page === "Transactions" ? transactions : workspace.transactions;
    const moduleTransactions = page === "Sales"
      ? transactionSource.filter((entry) => (entry.type === "sale" || entry.type === "sale_return") && `${entry.description} ${entry.category} ${entry.paymentMethod}`.toLowerCase().includes(search.trim().toLowerCase()))
      : page === "Purchases"
        ? transactionSource.filter((entry) => (entry.type === "purchase" || entry.type === "purchase_return") && `${entry.description} ${entry.category} ${entry.paymentMethod}`.toLowerCase().includes(search.trim().toLowerCase()))
        : transactionSource;
    const sortedTransactions = [...moduleTransactions].sort((a, b) => {
      const direction = sortDirection === "asc" ? 1 : -1;
      const aValue = sortKey === "amount" ? Number(a.amount) : a[sortKey] || "";
      const bValue = sortKey === "amount" ? Number(b.amount) : b[sortKey] || "";
      return typeof aValue === "number" ? (aValue - bValue) * direction : String(aValue).localeCompare(String(bValue)) * direction;
    });
    const visible = sortedTransactions.slice(transactionPage * pageSize, (transactionPage + 1) * pageSize);
    const pageCount = Math.max(1, Math.ceil(moduleTransactions.length / pageSize));
    const heading = page === "Transactions" ? "Transactions" : page;
    const description = page === "Sales"
      ? "Review recorded product sales and customer returns."
      : page === "Purchases"
        ? "Review stock purchases and supplier returns."
        : "Your recorded sales, expenses, and stock purchases.";
    const sortTransactions = (column) => {
      if (column === sortKey) setSortDirection((direction) => direction === "asc" ? "desc" : "asc");
      else {
        setSortKey(column);
        setSortDirection(column === "description" ? "asc" : "desc");
      }
      setTransactionPage(0);
    };
    return (
      <section className="secondary-page">
        <div className="page-title-row"><div><div className="eyebrow">{page === "Transactions" ? "FINANCIAL MANAGEMENT" : "SHOP MANAGEMENT"}</div><h1>{heading}</h1><p>{description}</p></div><button className="button button-primary" onClick={onAdd}><Plus size={16} /> {page === "Sales" ? "Record sale" : page === "Purchases" ? "Record purchase" : "Add expense"}</button></div>
        <div className="table-tools"><label className="search-field"><Search size={16} /><input placeholder={`Search ${page.toLowerCase()} or categories`} value={search} onChange={(event) => { setSearch(event.target.value); setTransactionPage(0); }} /></label>{page === "Transactions" && <label className="select-wrap"><select value={transactionFilter} onChange={(event) => { setTransactionFilter(event.target.value); setTransactionPage(0); }}><option value="all">All entries</option><option value="sale">Sales</option><option value="sale_return">Sales returns</option><option value="expense">Expenses</option><option value="purchase">Purchases</option><option value="purchase_return">Purchase returns</option></select><ChevronDown size={14} /></label>}</div>
        <div className="card-surface"><TransactionTable transactions={visible} workspaceTransactions={workspace.transactions} onCancel={onCancel} onReturn={onReturn} emptyTitle={`No ${heading.toLowerCase()} recorded`} emptyText="Entries will appear here after you record them." onAction={onAdd} sortKey={sortKey} sortDirection={sortDirection} onSort={sortTransactions} /></div>
        {moduleTransactions.length > 0 && <div className="pagination"><span>Showing {transactionPage * pageSize + 1}–{Math.min((transactionPage + 1) * pageSize, moduleTransactions.length)} of {moduleTransactions.length}</span><div><button className="button button-outline" disabled={transactionPage === 0} onClick={() => setTransactionPage((value) => value - 1)}><ChevronLeft size={14} /> Previous</button><span>Page {transactionPage + 1} of {pageCount}</span><button className="button button-outline" disabled={transactionPage + 1 >= pageCount} onClick={() => setTransactionPage((value) => value + 1)}>Next <ChevronRight size={14} /></button></div></div>}
      </section>
    );
  }
  if (page === "Products & Stock") {
    const filteredProducts = workspace.products
      .filter((product) => {
        const matchesSearch = `${product.name} ${product.category}`.toLowerCase().includes(productSearch.trim().toLowerCase());
        const matchesStock =
          productStockFilter === "all" ||
          (productStockFilter === "low" && product.stock > 0 && product.stock <= product.lowStockThreshold) ||
          (productStockFilter === "out" && product.stock <= 0);
        return matchesSearch && matchesStock;
      })
      .sort((a, b) => {
        const direction = productSortDirection === "asc" ? 1 : -1;
        const aValue = a[productSortKey];
        const bValue = b[productSortKey];
        return typeof aValue === "number" ? (aValue - bValue) * direction : String(aValue || "").localeCompare(String(bValue || "")) * direction;
      });
    const visibleProducts = filteredProducts.slice(productPage * pageSize, (productPage + 1) * pageSize);
    const productPageCount = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
    const sortProducts = (column) => {
      if (column === productSortKey) setProductSortDirection((direction) => direction === "asc" ? "desc" : "asc");
      else {
        setProductSortKey(column);
        setProductSortDirection(column === "name" || column === "category" ? "asc" : "desc");
      }
      setProductPage(0);
    };
    return (
      <section className="secondary-page">
        <div className="page-title-row"><div><div className="eyebrow">SHOP MANAGEMENT</div><h1>Products & Stock</h1><p>Product quantities and stock alerts are based on your recorded entries.</p></div><button className="button button-primary" onClick={onAdd}><Plus size={16} /> Add product</button></div>
        {workspace.products.length === 0 ? <div className="card-surface empty-table"><span className="empty-table-icon"><Package size={19} /></span><strong>No products yet</strong><span>Add your first product to track quantity, expiry, and sales performance.</span><button className="button button-primary" onClick={onAdd}><Plus size={14} /> Add a product</button></div> : (
          <>
            <div className="table-tools"><label className="search-field"><Search size={16} /><input placeholder="Search products or categories" value={productSearch} onChange={(event) => { setProductSearch(event.target.value); setProductPage(0); }} /></label><label className="select-wrap"><select value={productStockFilter} onChange={(event) => { setProductStockFilter(event.target.value); setProductPage(0); }}><option value="all">All stock</option><option value="low">Low stock</option><option value="out">Out of stock</option></select><ChevronDown size={14} /></label></div>
            <div className="card-surface table-scroll"><table className="transaction-table"><thead><tr><th><SortHead label="Product" column="name" sortKey={productSortKey} sortDirection={productSortDirection} onSort={sortProducts} /></th><th><SortHead label="Category" column="category" sortKey={productSortKey} sortDirection={productSortDirection} onSort={sortProducts} /></th><th><SortHead label="Unit cost" column="unitCost" sortKey={productSortKey} sortDirection={productSortDirection} onSort={sortProducts} /></th><th><SortHead label="Selling price" column="unitPrice" sortKey={productSortKey} sortDirection={productSortDirection} onSort={sortProducts} /></th><th>Expiry date</th><th className="align-right"><SortHead label="Stock" column="stock" sortKey={productSortKey} sortDirection={productSortDirection} onSort={sortProducts} /></th></tr></thead><tbody>{visibleProducts.map((product) => <tr key={product.id}><td><strong>{product.name}</strong></td><td>{product.category}</td><td>{CURRENCY.format(product.unitCost)}</td><td>{CURRENCY.format(product.unitPrice)}</td><td>{product.expiryDate ? formatDate(product.expiryDate, { day: "numeric", month: "short", year: "numeric" }) : "Not recorded"}</td><td className={`align-right ${product.stock <= product.lowStockThreshold ? "low-stock-text" : ""}`}>{NUMBER.format(product.stock)} units</td></tr>)}</tbody></table></div>
            {filteredProducts.length > 0 && <div className="pagination"><span>Showing {productPage * pageSize + 1}–{Math.min((productPage + 1) * pageSize, filteredProducts.length)} of {filteredProducts.length}</span><div><button className="button button-outline" disabled={productPage === 0} onClick={() => setProductPage((value) => value - 1)}><ChevronLeft size={14} /> Previous</button><span>Page {productPage + 1} of {productPageCount}</span><button className="button button-outline" disabled={productPage + 1 >= productPageCount} onClick={() => setProductPage((value) => value + 1)}>Next <ChevronRight size={14} /></button></div></div>}
          </>
        )}
      </section>
    );
  }
  if (["Profit & Loss", "Reports", "Product Analysis", "Financial Risk", "AI Business Advisor", "Notifications", "Suppliers", "Events & Offers", "Accounts", "Settings"].includes(page)) {
    return (
      <ModuleRouter
        page={page}
        workspace={workspace}
        insights={insights}
        readInsightIds={readInsightIds}
        onMarkInsightRead={onMarkInsightRead}
        onMarkAllInsightsRead={onMarkAllInsightsRead}
        balances={balances}
        onNavigate={onNavigate}
        onAddSupplier={onAddSupplier}
        onRemoveSupplier={onRemoveSupplier}
        onAddEvent={onAddEvent}
        onRemoveEvent={onRemoveEvent}
        onSettings={onSettings}
        onRename={onRename}
        onRestore={onRestore}
        onClearWorkspace={onClearWorkspace}
      />
    );
  }
  return (
    <section className="secondary-page">
      <div className="page-title-row"><div><div className="eyebrow">FRIP WORKSPACE</div><h1>{page}</h1><p>This section is unavailable.</p></div></div>
      <div className="card-surface module-placeholder">
        <span className="placeholder-icon"><LayoutDashboard size={20} /></span>
        <h2>Page not found</h2>
        <p>Choose an available section from the navigation.</p>
        <button className="button button-outline" onClick={onBack}><ArrowRight className="rotate-left" size={14} /> Return to dashboard</button>
      </div>
    </section>
  );
}

function StoreNameForm({ workspace, onRename }) {
  const [name, setName] = useState(workspace.shopName);
  return (
    <form className="store-name-form" onSubmit={(event) => {
      event.preventDefault();
      const cleaned = name.trim();
      if (!cleaned) return;
      onRename(cleaned);
    }}>
      <label htmlFor="store-name">Supermarket name</label>
      <div className="store-name-input"><input id="store-name" maxLength={60} value={name} onChange={(event) => setName(event.target.value)} required /><button className="button button-outline" type="submit">Save</button></div>
    </form>
  );
}

function EntryModal({ type, workspace, suppliers = [], onClose, onSaveTransaction, onSaveProduct, onSaveBalances, onStartProduct, sourceTransaction }) {
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    date: localDateKey(),
    category: type === "expense" ? "Utilities" : type === "purchase" ? "Inventory purchase" : "Grocery",
    paymentMethod: sourceTransaction?.paymentMethod || "Cash",
    amount: "",
    description: "",
    productId: sourceTransaction?.productId || workspace.products[0]?.id || "",
    supplierId: sourceTransaction?.supplierId || "",
    quantity: "1",
    unitPrice: sourceTransaction?.unitPrice ?? "",
    unitCost: sourceTransaction?.unitCost ?? "",
    stock: "",
    lowStockThreshold: "5",
    name: "",
    expiryDate: "",
    cash: workspace.openingBalances?.cash ?? "",
    bank: workspace.openingBalances?.bank ?? "",
    openingDate: workspace.openingBalances?.date ?? localDateKey(),
  });
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const selectedProduct = workspace.products.find((product) => product.id === form.productId);
  const quantity = Number(form.quantity);
  const isReturn = type === "sale_return" || type === "purchase_return";
  const isSaleReturn = type === "sale_return";
  const returnQuantityLeft = sourceTransaction
    ? remainingReturnQuantity(sourceTransaction, workspace.transactions)
    : 0;
  const sourceUnitPrice = sourceTransaction
    ? Number(sourceTransaction.unitPrice ?? (sourceTransaction.quantity ? sourceTransaction.amount / sourceTransaction.quantity : 0))
    : 0;
  const unitPrice = isSaleReturn
    ? sourceUnitPrice
    : Number(form.unitPrice || selectedProduct?.unitPrice || 0);
  const activeCampaign = type === "sale" && selectedProduct
    ? (workspace.events || []).find((campaign) =>
        campaign.discount &&
        campaign.startDate <= form.date &&
        campaign.endDate >= form.date &&
        (!campaign.productId || campaign.productId === selectedProduct.id),
      )
    : null;
  const discountedUnitPrice = activeCampaign
    ? Math.max(0, unitPrice * (1 - Number(activeCampaign.discount) / 100))
    : unitPrice;
  const modalTitle = {
    sale: "Record a sale",
    expense: "Add an expense",
    product: "Add a product",
    purchase: "Record a purchase",
    sale_return: "Record a sales return",
    purchase_return: "Record a purchase return",
    balances: "Opening balances",
  }[type] || "Add entry";
  const isTransaction = type === "sale" || type === "expense" || type === "purchase" || isReturn;

  function submit(event) {
    event.preventDefault();
    setError("");
    if (type === "balances") {
      const cash = Number(form.cash);
      const bank = Number(form.bank);
      if (form.cash === "" || form.bank === "" || !Number.isFinite(cash) || !Number.isFinite(bank) || cash < 0 || bank < 0 || cash > 1000000000000 || bank > 1000000000000) {
        setError("Enter opening balances between ₹0 and ₹1,00,00,00,00,000 for both cash and bank.");
        return;
      }
      if (!form.openingDate || form.openingDate > localDateKey()) {
        setError("Choose a valid opening date that is not in the future.");
        return;
      }
      onSaveBalances(cash, bank, form.openingDate);
      return;
    }
    if (type === "product") {
      const stock = Number(form.stock);
      const cost = Number(form.unitCost);
      const price = Number(form.unitPrice);
      const threshold = Number(form.lowStockThreshold);
      if (!form.name.trim() || form.name.trim().length > 100) return setError("Enter a product name (up to 100 characters).");
      if (!form.category.trim()) return setError("Enter a product category.");
      if (!Number.isInteger(stock) || stock < 0 || stock > 10000000) return setError("Stock must be a whole number between 0 and 10,000,000.");
      if (!Number.isFinite(cost) || cost < 0 || cost > 1000000000 || !Number.isFinite(price) || price <= 0 || price > 1000000000) return setError("Enter a valid unit cost and a selling price greater than zero; each must be no more than ₹1,00,00,00,000.");
      if (!Number.isInteger(threshold) || threshold < 0 || threshold > 10000000) return setError("Low-stock alert must be a whole number between 0 and 10,000,000.");
      if (workspace.products.some((product) => product.name.trim().toLowerCase() === form.name.trim().toLowerCase())) return setError("A product with this name already exists.");
      onSaveProduct({
        id: makeId(),
        name: form.name.trim(),
        category: form.category.trim(),
        stock,
        unitCost: cost,
        openingUnitCost: cost,
        unitPrice: price,
        lowStockThreshold: threshold,
        expiryDate: form.expiryDate || null,
        lastSoldAt: null,
      });
      return;
    }
    if (!form.date || form.date > localDateKey()) return setError("Choose a valid date that is not in the future.");
    if (isReturn && sourceTransaction && form.date < sourceTransaction.date) {
      return setError("A return date cannot be earlier than its original transaction.");
    }
    if (!form.description.trim() && type === "expense") return setError("Add a short description for this expense.");
    if (type === "expense") {
      const amount = Number(form.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) return setError("Enter an expense amount greater than ₹0 and no more than ₹1,00,00,00,000.");
      onSaveTransaction({
        type,
        date: form.date,
        description: form.description.trim(),
        category: form.category.trim() || "Other",
        paymentMethod: form.paymentMethod,
        amount,
      });
      return;
    }
    if (!selectedProduct) return setError("Add a product before recording a sale or purchase.");
    if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 10000000) return setError("Quantity must be a whole number greater than zero.");
    if (type === "sale" && quantity > selectedProduct.stock) return setError(`Only ${NUMBER.format(selectedProduct.stock)} units of this product are in stock.`);
    if (isReturn && (!sourceTransaction || quantity > returnQuantityLeft)) {
      return setError(`This transaction has only ${NUMBER.format(returnQuantityLeft)} unit${returnQuantityLeft === 1 ? "" : "s"} available to return.`);
    }
    if (type === "purchase_return" && quantity > selectedProduct.stock) {
      return setError(`Only ${NUMBER.format(selectedProduct.stock)} units of this product are currently in stock.`);
    }
    const enteredUnitCost = form.unitCost === "" ? selectedProduct.unitCost : Number(form.unitCost);
    const currentPrice = type === "sale"
      ? (activeCampaign
          ? Math.max(0, Number(form.unitPrice || selectedProduct.unitPrice) * (1 - Number(activeCampaign.discount) / 100))
          : Number(form.unitPrice || selectedProduct.unitPrice))
      : isSaleReturn
        ? sourceUnitPrice
        : type === "purchase_return"
          ? Number(sourceTransaction?.unitCost ?? selectedProduct.unitCost)
          : enteredUnitCost;
    const allowZero = type === "purchase" || type === "purchase_return";
    if (!Number.isFinite(currentPrice) || currentPrice < 0 || (!allowZero && currentPrice === 0) || currentPrice > 1000000000) {
      return setError(`Enter a valid unit amount ${allowZero ? "(₹0 or more)" : "(greater than ₹0)"} and no more than ₹1,00,00,00,000.`);
    }
    const amount = quantity * currentPrice;
    if (amount > 1000000000) return setError("The total amount is above the supported limit.");
    const saleCost = isSaleReturn
      ? Number(sourceTransaction.unitCost ?? selectedProduct.unitCost)
      : enteredUnitCost;
    if (!Number.isFinite(saleCost) || saleCost < 0 || saleCost > 1000000000) {
      return setError("Enter a valid cost of goods sold per unit between ₹0 and ₹1,00,00,00,000.");
    }
    onSaveTransaction({
      type,
      date: form.date,
      description: isReturn
        ? `${isSaleReturn ? "Sales return" : "Purchase return"} · ${selectedProduct.name}`
        : `${type === "sale" ? "Sale" : "Purchase"} · ${selectedProduct.name}`,
      category: selectedProduct.category,
      paymentMethod: form.paymentMethod,
      amount,
      productId: selectedProduct.id,
      quantity,
      unitCost: type === "sale" || isSaleReturn ? saleCost : currentPrice,
      unitPrice: type === "sale" || isSaleReturn ? currentPrice : null,
      originalTransactionId: isReturn ? sourceTransaction.id : null,
      supplierId: type === "purchase" ? form.supplierId || null : null,
      campaignId: type === "sale" ? activeCampaign?.id || null : null,
      discountPercent: type === "sale" ? activeCampaign ? Number(activeCampaign.discount) : 0 : 0,
    });
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="entry-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className="modal-header"><div><span className="modal-kicker">FRIP QUICK ENTRY</span><h2 id="modal-title">{modalTitle}</h2><p>{type === "balances" ? "Set the real balances you are starting from." : type === "product" ? "Add a product to your stock records." : "This entry updates your local dashboard totals."}</p></div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={19} /></button></div>
        <form className="entry-form" onSubmit={submit}>
          {isTransaction && <div className="form-grid"><FormField label="Date" required><input type="date" value={form.date} max={localDateKey()} onChange={(event) => update("date", event.target.value)} required /></FormField>{type === "expense" && <FormField label="Payment method"><select value={form.paymentMethod} onChange={(event) => update("paymentMethod", event.target.value)}><option>Cash</option><option>Bank</option><option>UPI</option></select></FormField>}</div>}
          {type === "expense" && <><FormField label="Description" required><input maxLength={120} placeholder="e.g. Electricity bill" value={form.description} onChange={(event) => update("description", event.target.value)} required /></FormField><div className="form-grid"><FormField label="Category"><select value={form.category} onChange={(event) => update("category", event.target.value)}>{["Utilities", "Rent", "Transport", "Wages", "Repairs", "Other"].map((item) => <option key={item}>{item}</option>)}</select></FormField><FormField label="Amount (₹)" required><input type="number" min="0.01" max="1000000000" step="0.01" placeholder="0.00" value={form.amount} onChange={(event) => update("amount", event.target.value)} required /></FormField></div></>}
          {(type === "sale" || type === "purchase" || isReturn) && <>
            {isReturn && selectedProduct ? (
              <FormField label="Product" required><input value={`${selectedProduct.name} · ${NUMBER.format(selectedProduct.stock)} in stock`} readOnly /></FormField>
            ) : workspace.products.length ? (
              <FormField label="Product" required>
                <select value={form.productId} onChange={(event) => {
                  const product = workspace.products.find((item) => item.id === event.target.value);
                  update("productId", event.target.value);
                  if (product) setForm((current) => ({ ...current, productId: product.id, unitPrice: String(product.unitPrice), unitCost: String(product.unitCost) }));
                }}>
                  {workspace.products.map((product) => <option key={product.id} value={product.id}>{product.name} · {NUMBER.format(product.stock)} in stock</option>)}
                </select>
              </FormField>
            ) : (
              <div className="form-field"><span>Product <i>*</i></span><div className="inline-empty">No products yet. Add a product first, then record a {type}. <button type="button" className="inline-action" onClick={onStartProduct}>Add a product</button></div></div>
            )}
            {isReturn && sourceTransaction && <div className="form-explainer">Return against {sourceTransaction.description}. {isSaleReturn ? `${NUMBER.format(returnQuantityLeft)} unit${returnQuantityLeft === 1 ? "" : "s"} remain available for refund.` : "Returned stock must be on hand."}</div>}
            <div className="form-grid">
              <FormField label="Quantity" required>
                <input
                  type="number"
                  min="1"
                  max={isSaleReturn ? returnQuantityLeft : type === "sale" || type === "purchase_return" ? selectedProduct?.stock : 10000000}
                  step="1"
                  value={form.quantity}
                  onChange={(event) => update("quantity", event.target.value)}
                  required
                />
              </FormField>
              <FormField label={type === "sale" ? "Selling price per unit (₹)" : isSaleReturn ? "Refund per unit (₹)" : type === "purchase_return" ? "Supplier credit per unit (₹)" : "Cost per unit (₹)"} required>
                <input
                  type="number"
                  min={type === "purchase" || type === "purchase_return" ? "0" : "0.01"}
                  max="1000000000"
                  step="0.01"
                  value={type === "sale" ? (form.unitPrice || selectedProduct?.unitPrice || "") : isSaleReturn ? sourceUnitPrice : (form.unitCost || selectedProduct?.unitCost || "")}
                  onChange={(event) => update(type === "sale" ? "unitPrice" : "unitCost", event.target.value)}
                  readOnly={isReturn}
                  required
                />
              </FormField>
            </div>
            {type === "sale" && (
              <FormField label="Cost of goods sold per unit (₹)" required>
                <input type="number" min="0" max="1000000000" step="0.01" value={form.unitCost || selectedProduct?.unitCost || ""} onChange={(event) => update("unitCost", event.target.value)} required />
              </FormField>
            )}
            {activeCampaign && (
              <div className="form-explainer">
                Active offer: {activeCampaign.name} — {Number(activeCampaign.discount)}% discount. Selling price will be {CURRENCY.format(discountedUnitPrice)} per unit.
              </div>
            )}
            {type === "purchase" && (
              <FormField label="Supplier">
                {suppliers.length
                  ? <select value={form.supplierId} onChange={(event) => update("supplierId", event.target.value)}><option value="">Not specified</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select>
                  : <span className="form-helper">No supplier contacts yet. Add one from the Suppliers section.</span>}
              </FormField>
            )}
            <FormField label="Payment method"><select value={form.paymentMethod} onChange={(event) => update("paymentMethod", event.target.value)}><option>Cash</option><option>Bank</option><option>UPI</option></select></FormField>
            <div className="calculated-amount"><span>{type === "sale" ? "Sale total" : type === "purchase" ? "Purchase total" : isSaleReturn ? "Refund total" : "Supplier credit total"}</span><strong>{CURRENCY.format(quantity * (type === "sale" ? discountedUnitPrice : isSaleReturn ? sourceUnitPrice : Number(form.unitCost || selectedProduct?.unitCost || 0)))}</strong></div>
          </>}
          {type === "product" && <>
            <FormField label="Product name" required><input maxLength={100} placeholder="e.g. Basmati rice 5 kg" value={form.name} onChange={(event) => update("name", event.target.value)} required /></FormField>
            <div className="form-grid"><FormField label="Category" required><input maxLength={60} placeholder="e.g. Grains" value={form.category} onChange={(event) => update("category", event.target.value)} required /></FormField><FormField label="Initial stock (units)" required><input type="number" min="0" max="10000000" step="1" value={form.stock} onChange={(event) => update("stock", event.target.value)} required /></FormField></div>
            <div className="form-grid"><FormField label="Unit cost (₹)" required><input type="number" min="0" max="1000000000" step="0.01" value={form.unitCost} onChange={(event) => update("unitCost", event.target.value)} required /></FormField><FormField label="Selling price (₹)" required><input type="number" min="0.01" max="1000000000" step="0.01" value={form.unitPrice} onChange={(event) => update("unitPrice", event.target.value)} required /></FormField></div>
            <div className="form-grid"><FormField label="Low-stock alert (units)"><input type="number" min="0" max="10000000" step="1" value={form.lowStockThreshold} onChange={(event) => update("lowStockThreshold", event.target.value)} /></FormField><FormField label="Expiry date (optional)"><input type="date" value={form.expiryDate} onChange={(event) => update("expiryDate", event.target.value)} /></FormField></div>
          </>}
          {type === "balances" && <><p className="form-explainer">Enter the actual cash and bank balances you are starting from. Only recorded transactions on or after the opening date affect these balances. Enter ₹0 if an account starts empty.</p><FormField label="Opening date" required><input type="date" value={form.openingDate} max={localDateKey()} onChange={(event) => update("openingDate", event.target.value)} required /></FormField><div className="form-grid"><FormField label="Cash balance (₹)" required><input type="number" min="0" max="1000000000000" step="0.01" value={form.cash} onChange={(event) => update("cash", event.target.value)} required /></FormField><FormField label="Bank balance (₹)" required><input type="number" min="0" max="1000000000000" step="0.01" value={form.bank} onChange={(event) => update("bank", event.target.value)} required /></FormField></div></>}
          {error && <div className="form-error" role="alert"><AlertCircle size={15} />{error}</div>}
          <div className="modal-actions"><span className="local-form-note"><Check size={13} /> Saved on this device</span><div><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary">{type === "product" ? "Add product" : type === "balances" ? "Save balances" : type === "sale" ? "Record sale" : type === "purchase" ? "Record purchase" : type === "sale_return" ? "Record sales return" : type === "purchase_return" ? "Record purchase return" : "Save expense"}</button></div></div>
        </form>
      </section>
    </div>
  );
}

function FormField({ label, required, children }) {
  return <label className="form-field"><span>{label}{required && <i> *</i>}</span>{children}</label>;
}

export default App;

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Bot,
  CalendarDays,
  Copy,
  Download,
  Lightbulb,
  LoaderCircle,
  Package,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  RotateCcw,
  TrendingDown,
  TrendingUp,
  UserRound,
  Wallet,
} from "lucide-react";
import { analyzeBusinessData } from "./advisorInsights";
import { buildAdvisorChatSummary } from "./advisorChatContext";
import { analyzeProductPerformance, buildFinancialRiskSignals, calculateProfitLoss } from "./businessAnalytics";
import { answerLocalAdvisor } from "./localAdvisor";
import { validateWorkspaceBackup } from "./workspaceBackup";
import { buildInventoryPlan } from "./inventoryPlanner";
import { buildCashFlowForecast } from "./cashFlowForecast";
import { buildSalesIntelligence } from "./salesIntelligence";
import { buildPromotionPlan } from "./promotionOptimizer";
import { analyzeDataQuality } from "./dataQualityAssistant";
import { buildSupplierIntelligence } from "./supplierIntelligence";

const CURRENCY = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
const NUMBER = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const TZ = "Asia/Kolkata";

function active(entry) {
  return entry.status !== "cancelled";
}

function localToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

function localMonth() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit" })
    .format(new Date())
    .slice(0, 7);
}

function formatDate(value) {
  if (!value) return "Not set";
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function monthRange(month) {
  const [year, monthNumber] = month.split("-").map(Number);
  const end = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(end).padStart(2, "0")}` };
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.position = "fixed";
  anchor.style.left = "-10000px";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadCsv(filename, rows) {
  const csv = rows.map((row) => row.map((value) => {
    let text = String(value ?? "");
    if (typeof value === "string" && /^[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  }).join(",")).join("\r\n");
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  downloadBlob(filename, blob);
}

function ModuleHeader({ eyebrow, title, description, children }) {
  return (
    <div className="page-title-row">
      <div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>
      {children}
    </div>
  );
}

function Metric({ label, value, note, tone = "green", icon: Icon = BarChart3 }) {
  return (
    <article className="metric-card">
      <div className="metric-top"><span className="metric-title">{label}</span><span className={`metric-icon ${tone}`}><Icon size={18} /></span></div>
      <div className="metric-value">{value}</div>
      <div className="metric-footer"><span className="metric-helper">{note}</span></div>
    </article>
  );
}

function Card({ title, description, children, action }) {
  return (
    <section className="module-card card-surface">
      <div className="module-card-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{action}</div>
      {children}
    </section>
  );
}

function EmptyState({ children }) {
  return <div className="module-empty"><span><Package size={18} /></span>{children}</div>;
}

export function ProfitLossModule({ workspace }) {
  const [month, setMonth] = useState(localMonth());
  const range = monthRange(month);
  const result = calculateProfitLoss(workspace.transactions, range.start, range.end);
  const hasSales = result.sales || result.salesReturns;

  function exportReport() {
    const grossProfit = result.grossProfit === null ? "Insufficient cost data" : result.grossProfit;
    const netProfit = result.netProfit === null ? "Insufficient cost data" : result.netProfit;
    const rows = [
      ["FRIP Profit & Loss", month],
      ["Metric", "Amount (INR)"],
      ["Sales", result.sales],
      ["Sales returns", result.salesReturns],
      ["Net sales", result.netSales],
      ["Cost of goods sold", result.costOfGoodsSold],
      ["Gross profit", grossProfit],
      ["Operating expenses", result.expenses],
      ["Net profit", netProfit],
      ["Sale entries missing unit cost", result.missingCostEntries],
      ["Inventory purchases (not expensed)", result.purchases - result.purchaseReturns],
      [],
      ["Expense category", "Amount (INR)"],
      ...Object.entries(result.expensesByCategory),
    ];
    downloadCsv(`frip-profit-loss-${month}.csv`, rows);
  }

  return (
    <section className="secondary-page">
      <ModuleHeader eyebrow="FINANCIAL MANAGEMENT" title="Profit & Loss" description="Understand sales, cost of goods sold, and operating expenses from recorded transactions.">
        <label className="module-month-picker"><span>Reporting month</span><input type="month" value={month} onChange={(event) => { if (event.target.value) setMonth(event.target.value); }} /></label>
      </ModuleHeader>
      <div className="metric-grid module-metrics">
        <Metric label="Net sales" value={CURRENCY.format(result.netSales)} note={`${CURRENCY.format(result.sales)} gross sales less returns`} icon={TrendingUp} />
        <Metric label="Cost of goods sold" value={CURRENCY.format(result.costOfGoodsSold)} note={result.cogsComplete ? "Based on unit cost recorded with sales" : `${result.missingCostEntries} sale/return entries missing cost`} tone="blue" icon={Package} />
        <Metric label="Operating expenses" value={CURRENCY.format(result.expenses)} note="Recorded operating expense entries" tone="amber" icon={ArrowUpRight} />
        <Metric label="Net profit" value={result.netProfit === null ? "Incomplete" : CURRENCY.format(result.netProfit)} note={result.netProfit === null ? "Add missing sale unit costs to calculate" : "Net sales − COGS − expenses"} tone={result.netProfit === null ? "slate" : result.netProfit < 0 ? "amber" : "green"} icon={BarChart3} />
      </div>
      <div className="module-grid two-column">
        <Card title="Income statement" description={`${formatDate(range.start)} – ${formatDate(range.end)}`} action={<button className="button button-outline" onClick={exportReport}><Download size={14} /> Export CSV</button>}>
          <dl className="financial-list">
            <div><dt>Gross sales</dt><dd>{CURRENCY.format(result.sales)}</dd></div>
            <div><dt>Sales returns</dt><dd>− {CURRENCY.format(result.salesReturns)}</dd></div>
            <div className="financial-subtotal"><dt>Net sales</dt><dd>{CURRENCY.format(result.netSales)}</dd></div>
            <div><dt>Cost of goods sold</dt><dd>− {CURRENCY.format(result.costOfGoodsSold)}</dd></div>
            <div className="financial-subtotal"><dt>Gross profit</dt><dd>{result.grossProfit === null ? "Incomplete cost data" : CURRENCY.format(result.grossProfit)}</dd></div>
            <div><dt>Operating expenses</dt><dd>− {CURRENCY.format(result.expenses)}</dd></div>
            <div className="financial-total"><dt>Net profit</dt><dd>{result.netProfit === null ? "Incomplete cost data" : CURRENCY.format(result.netProfit)}</dd></div>
          </dl>
        </Card>
        <Card title="Operating expenses" description="Expenses grouped by the categories recorded in your ledger.">
          {Object.keys(result.expensesByCategory).length ? (
            <div className="module-data-list">
              {Object.entries(result.expensesByCategory).sort((a, b) => b[1] - a[1]).map(([category, amount]) => (
                <div className="module-data-row" key={category}><span>{category}</span><strong>{CURRENCY.format(amount)}</strong></div>
              ))}
            </div>
          ) : <EmptyState>No operating expenses recorded for this month.</EmptyState>}
        </Card>
      </div>
      <div className="module-notice"><AlertCircle size={15} />Inventory purchases add stock and cash/bank movement; they are not operating expenses. Figures reflect this browser’s recorded entries only.</div>
      {!result.cogsComplete && <div className="module-notice"><AlertCircle size={15} />Gross and net profit are withheld because {result.missingCostEntries} sale or return entr{result.missingCostEntries === 1 ? "y is" : "ies are"} missing a recorded unit cost.</div>}
      {!hasSales && <div className="module-notice subtle"><Lightbulb size={15} />Add sales with unit costs to calculate gross profit for this period.</div>}
    </section>
  );
}

export function ReportsModule({ workspace }) {
  const transactions = workspace.transactions.filter(active).sort((a, b) => a.date.localeCompare(b.date));
  const grossSales = transactions.filter((entry) => entry.type === "sale").reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  const salesReturns = transactions.filter((entry) => entry.type === "sale_return").reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  const totalSales = grossSales - salesReturns;
  const totalExpenses = transactions.filter((entry) => entry.type === "expense").reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  const totalPurchases = transactions
    .filter((entry) => entry.type === "purchase" || entry.type === "purchase_return")
    .reduce((sum, entry) => sum + (entry.type === "purchase" ? 1 : -1) * Number(entry.amount || 0), 0);

  function exportTransactions() {
    downloadCsv("frip-transactions.csv", [
      ["Date", "Type", "Description", "Category", "Payment method", "Quantity", "Amount (INR)", "Status"],
      ...transactions.map((entry) => [
        entry.date,
        entry.type,
        entry.description,
        entry.category,
        entry.paymentMethod,
        entry.quantity ?? "",
        entry.amount,
        entry.status || "valid",
      ]),
    ]);
  }

  function exportInventory() {
    downloadCsv("frip-inventory.csv", [
      ["Product", "Category", "Stock", "Unit cost (INR)", "Selling price (INR)", "Low-stock threshold", "Expiry date"],
      ...workspace.products.map((product) => [
        product.name,
        product.category,
        product.stock,
        product.unitCost,
        product.unitPrice,
        product.lowStockThreshold,
        product.expiryDate || "",
      ]),
    ]);
  }

  return (
    <section className="secondary-page">
      <ModuleHeader eyebrow="REPORTS" title="Reports" description="Review recorded business activity and export reusable CSV reports." />
      <div className="metric-grid module-metrics">
        <Metric label="Net sales" value={CURRENCY.format(totalSales)} note={`${CURRENCY.format(grossSales)} sales less ${CURRENCY.format(salesReturns)} returns`} icon={TrendingUp} />
        <Metric label="Operating expenses" value={CURRENCY.format(totalExpenses)} note="Excludes inventory purchases" tone="amber" icon={ArrowUpRight} />
        <Metric label="Net inventory purchases" value={CURRENCY.format(totalPurchases)} note="Purchases less returns; not an expense" tone="blue" icon={Package} />
        <Metric label="Active products" value={NUMBER.format(workspace.products.length)} note={`${NUMBER.format(workspace.products.reduce((sum, product) => sum + Number(product.stock || 0), 0))} units in recorded stock`} tone="slate" icon={BarChart3} />
      </div>
      <div className="module-grid two-column">
        <Card title="Transaction report" description="All active sales, returns, expenses, and purchases in date order." action={<button className="button button-outline" onClick={exportTransactions}><Download size={14} /> Export</button>}>
          <div className="report-preview-list">
            {transactions.slice(-5).reverse().map((entry) => <div className="module-data-row" key={entry.id}><span>{formatDate(entry.date)} · {entry.description}</span><strong>{CURRENCY.format(entry.amount)}</strong></div>)}
            {!transactions.length && <EmptyState>No transaction records to report yet.</EmptyState>}
          </div>
        </Card>
        <Card title="Inventory report" description="Current product quantities and recorded stock values." action={<button className="button button-outline" onClick={exportInventory}><Download size={14} /> Export</button>}>
          <div className="report-preview-list">
            {workspace.products.slice(0, 5).map((product) => <div className="module-data-row" key={product.id}><span>{product.name} · {NUMBER.format(product.stock)} units</span><strong>{CURRENCY.format(product.stock * product.unitCost)}</strong></div>)}
            {!workspace.products.length && <EmptyState>No product records to report yet.</EmptyState>}
          </div>
        </Card>
      </div>
      <div className="module-notice"><AlertCircle size={15} />Exports contain only data stored in this browser. Downloading a report does not sync or back up your workspace.</div>
    </section>
  );
}

export function exportWorkspaceReport(workspace) {
  const rows = [
    ["Date", "Type", "Description", "Category", "Payment method", "Quantity", "Amount (INR)", "Status"],
    ...workspace.transactions
      .filter(active)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((entry) => [
        entry.date,
        entry.type,
        entry.description,
        entry.category,
        entry.paymentMethod,
        entry.quantity ?? "",
        entry.amount,
        entry.status || "valid",
      ]),
  ];
  downloadCsv("frip-transactions.csv", rows);
}

export function ProductAnalysisModule({ workspace }) {
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState(localMonth());
  const [sortKey, setSortKey] = useState("revenue");
  const [sortDirection, setSortDirection] = useState("desc");
  const result = analyzeProductPerformance(workspace, month);
  const matchingProducts = result.products.filter((product) =>
    `${product.name} ${product.category}`.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const products = [...matchingProducts].sort((a, b) => {
    const direction = sortDirection === "asc" ? 1 : -1;
    const first = a[sortKey];
    const second = b[sortKey];
    if ((first === null || first === undefined) && (second === null || second === undefined)) return 0;
    if (first === null || first === undefined) return 1;
    if (second === null || second === undefined) return -1;
    return typeof first === "number"
      ? (first - second) * direction
      : String(first || "").localeCompare(String(second || "")) * direction;
  });

  function sortProducts(key) {
    if (key === sortKey) setSortDirection((direction) => direction === "asc" ? "desc" : "asc");
    else {
      setSortKey(key);
      setSortDirection(key === "name" || key === "category" ? "asc" : "desc");
    }
  }

  function exportProductAnalysis() {
    downloadCsv(`frip-product-analysis-${month}.csv`, [
      ["Product", "Category", "Units sold", "Net sales (INR)", "COGS (INR)", "Gross profit (INR)", "Gross margin (%)", "Stock", "Inventory at cost (INR)"],
      ...products.map((product) => [
        product.name,
        product.category || "Other",
        product.units,
        product.revenue,
        product.cogsComplete ? product.cogs : "Incomplete",
        product.grossProfit === null ? "Incomplete" : product.grossProfit,
        product.margin === null ? "" : product.margin.toFixed(1),
        product.stock,
        product.stock * product.unitCost,
      ]),
    ]);
  }

  return (
    <section className="secondary-page">
      <ModuleHeader eyebrow="PRODUCT INTELLIGENCE" title="Product Analysis" description="Compare recorded sales, gross profit, margins, and remaining stock by product.">
        <label className="module-month-picker"><span>Reporting month</span><input type="month" value={month} onChange={(event) => { if (event.target.value) setMonth(event.target.value); }} /></label>
      </ModuleHeader>
      <div className="metric-grid module-metrics">
        <Metric label="Units sold this month" value={NUMBER.format(result.unitsSold)} note="Net of recorded sales returns" icon={TrendingUp} />
        <Metric label="Product gross profit" value={result.grossProfit === null ? "Incomplete" : CURRENCY.format(result.grossProfit)} note={result.grossProfit === null ? `${result.missingCostEntries} sale/return entries missing cost` : "Linked sales less recorded unit cost"} tone={result.grossProfit === null ? "slate" : result.grossProfit < 0 ? "amber" : "green"} icon={BarChart3} />
        <Metric label="Inventory at cost" value={CURRENCY.format(result.inventoryValue)} note="Current recorded units × unit cost" tone="blue" icon={Package} />
        <Metric label="Products tracked" value={NUMBER.format(result.products.length)} note="All products in this workspace" tone="slate" icon={Search} />
      </div>
      <Card title="Product performance" description={`Sales for ${formatDate(result.start)} – ${formatDate(result.end)}. No recorded sales is not proof of no customer demand.`} action={<button className="button button-outline" onClick={exportProductAnalysis}><Download size={14} /> Export CSV</button>}>
        <label className="search-field module-search"><Search size={16} /><input placeholder="Search products or categories" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <div className="table-scroll">
          <table className="transaction-table">
            <thead><tr>{[
              ["Product", "name", ""],
              ["Category", "category", ""],
              ["Units sold", "units", "align-right"],
              ["Sales", "revenue", "align-right"],
              ["Gross profit", "grossProfit", "align-right"],
              ["Margin", "margin", "align-right"],
              ["Stock", "stock", "align-right"],
            ].map(([label, key, className]) => (
              <th className={className} key={key}>
                <button type="button" className="sortable-head" onClick={() => sortProducts(key)}>{label}<span>{sortKey === key ? sortDirection === "asc" ? "↑" : "↓" : "↕"}</span></button>
              </th>
            ))}</tr></thead>
            <tbody>{products.map((product) => (
              <tr key={product.id}>
                <td><strong>{product.name}</strong></td><td>{product.category || "Other"}</td>
                <td className="align-right">{NUMBER.format(product.units)}</td><td className="align-right">{CURRENCY.format(product.revenue)}</td>
                <td className="align-right">{product.grossProfit === null ? "Incomplete" : CURRENCY.format(product.grossProfit)}</td>
                <td className="align-right">{product.margin === null ? "—" : `${product.margin.toFixed(1)}%`}</td>
                <td className="align-right">{NUMBER.format(product.stock)}</td>
              </tr>
            ))}</tbody>
          </table>
          {!products.length && <EmptyState>{search ? "No matching products." : "Add products and link sales to see product performance."}</EmptyState>}
        </div>
      </Card>
      {result.missingCostEntries > 0 && <div className="module-notice"><AlertCircle size={15} />Gross profit and margin are withheld for affected products until sale and return entries include unit costs.</div>}
    </section>
  );
}

export function FinancialRiskModule({ workspace, balances, onNavigate }) {
  const [month, setMonth] = useState(localMonth());
  const range = monthRange(month);
  const result = calculateProfitLoss(workspace.transactions, range.start, range.end);
  const hasFinancialData = result.entries.some((entry) => ["sale", "sale_return", "expense"].includes(entry.type));
  const riskInsights = analyzeBusinessData(workspace, localToday()).insights;
  const risk = buildFinancialRiskSignals({ workspace, result, balances, insights: riskInsights, today: localToday() });
  return (
    <section className="secondary-page">
      <ModuleHeader eyebrow="FINANCIAL RISK" title="Risk monitor" description="Actionable warning signals based on recorded account, stock, and ledger data.">
        <label className="module-month-picker"><span>Financial period</span><input type="month" value={month} onChange={(event) => { if (event.target.value) setMonth(event.target.value); }} /></label>
      </ModuleHeader>
      <div className="metric-grid module-metrics">
        <Metric label="Net profit this period" value={!hasFinancialData ? "Not enough data" : result.netProfit === null ? "Incomplete" : CURRENCY.format(result.netProfit)} note={!hasFinancialData ? "Record activity to calculate profit" : result.netProfit === null ? "Sale unit costs are missing" : "Net sales − COGS − operating expenses"} tone={result.netProfit === null ? "slate" : result.netProfit < 0 ? "amber" : "green"} icon={TrendingDown} />
        <Metric label="Cash & bank" value={balances ? CURRENCY.format(balances.cash + balances.bank) : "Not set"} note={balances ? "Based on owner-entered opening balances" : "Set opening balances to monitor cash position"} tone="blue" icon={Wallet} />
        <Metric label="Products needing review" value={NUMBER.format(risk.productsNeedingReview)} note="Distinct low, expired, or out-of-stock products" tone="amber" icon={AlertTriangle} />
        <Metric label="At-risk stock at cost" value={CURRENCY.format(risk.inventoryExposure)} note="Recorded value of products needing review" tone="slate" icon={Package} />
      </div>
      <Card title="Signals to review" description={`${risk.signals.length} signal${risk.signals.length === 1 ? "" : "s"} to review. These are prompts, not a credit rating, forecast, or professional financial advice.`}>
        {risk.signals.length ? (
          <div className="risk-signal-list">{risk.signals.map((signal, index) => (
            <article className={`risk-signal ${signal.tone}`} key={`${signal.title}-${index}`}>
              <span>{signal.tone === "red" ? <ShieldAlert size={17} /> : <AlertTriangle size={17} />}</span>
              <div><strong>{signal.title}</strong><p>{signal.detail}</p></div>
              <button className="text-link" onClick={() => onNavigate(signal.target)}>Review <ArrowRight size={13} /></button>
            </article>
          ))}</div>
        ) : <EmptyState>{hasFinancialData || workspace.products.length ? "No risk signals found in the records reviewed. This does not guarantee the business is risk-free." : "Add sales, expenses, stock, and opening balances to surface relevant warning signals."}</EmptyState>}
      </Card>
      <div className="module-notice"><AlertCircle size={15} />Ledger profit uses the selected month; stock and expiry use current records; expense alerts compare the latest 30 days. Missing records can hide risks.</div>
    </section>
  );
}

export function AdvisorModule({ workspace, onNavigate }) {
  const [filter, setFilter] = useState("all");
  const analysis = analyzeBusinessData(workspace, localToday());
  const { metrics, insights, hasEnoughData } = analysis;
  const filters = [
    { id: "all", label: "All" },
    { id: "inventory", label: "Stock & expiry" },
    { id: "sales", label: "Sales" },
    { id: "profit", label: "Profit" },
    { id: "expenses", label: "Expenses" },
    { id: "events", label: "Offers" },
  ];
  const visibleInsights = filter === "all" ? insights : insights.filter((item) => item.category === filter);
  const inventoryPlan = buildInventoryPlan(workspace, analysis, localToday());
  const priorityStock = inventoryPlan
    .filter((item) => item.status !== "Healthy")
    .slice(0, 6);
  const expiryRiskValue = inventoryPlan.reduce((total, item) => total + item.expiryRiskValue, 0);
  const reorderUnits = priorityStock.reduce((total, item) => total + item.reorderUnits, 0);
  const cashFlow = buildCashFlowForecast(workspace, localToday());
  const lowestProjection = cashFlow.projections.length
    ? cashFlow.projections[cashFlow.projections.length - 1]
    : null;
  const cashStatusTone = cashFlow.openingConfigured && lowestProjection?.amount !== null
    ? lowestProjection.amount < 0
      ? "red"
      : cashFlow.net30d < 0
        ? "amber"
        : "blue"
    : "amber";
  const salesIntelligence = buildSalesIntelligence(workspace, localToday());
  const promotionPlan = buildPromotionPlan(workspace, localToday());
  const dataQuality = analyzeDataQuality(workspace, localToday());
  const supplierIntelligence = buildSupplierIntelligence(workspace, localToday());
  return (
    <section className="secondary-page">
      <ModuleHeader eyebrow="BUSINESS ADVISOR" title="Business Advisor" description="Prioritized actions based on recorded stock, sales, costs, expenses, and upcoming offers." />
      <div className="advisor-disclaimer"><Sparkles size={16} /><span><strong>Explainable, data-derived recommendations</strong><small>These checks are calculated locally. Open-ended AI chat uses Gemini, OpenAI, or local Ollama when configured; bounded store context is sent only while its option is enabled.</small></span></div>
      <div className="advisor-metrics">
        <div className="advisor-metric"><span>Sales · last 30 days</span><strong>{CURRENCY.format(metrics.sales)}</strong><small>{metrics.salesChange === null ? "No comparable prior sales recorded" : `${metrics.salesChange >= 0 ? "+" : ""}${metrics.salesChange.toFixed(1)}% vs previous 30 days`}</small></div>
        <div className="advisor-metric"><span>Gross profit · estimate</span><strong>{metrics.grossProfit === null ? "Insufficient cost data" : CURRENCY.format(metrics.grossProfit)}</strong><small>Net sales less recorded sale cost</small></div>
        <div className="advisor-metric"><span>Expenses · last 30 days</span><strong>{CURRENCY.format(metrics.expenses)}</strong><small>From non-cancelled expense entries</small></div>
        <div className="advisor-metric"><span>Stock at recorded cost</span><strong>{CURRENCY.format(metrics.inventoryCost)}</strong><small>{NUMBER.format(metrics.productCount)} products in workspace</small></div>
      </div>
      <Card title="AI Inventory Planner" description="14-day reorder estimates based on the latest 30-day recorded demand.">
        <div className="inventory-planner-summary">
          <div><span>Suggested reorder units</span><strong>{NUMBER.format(reorderUnits)}</strong><small>Across {priorityStock.length ? priorityStock.length : "0"} priority item{priorityStock.length === 1 ? "" : "s"}</small></div>
          <div><span>Expiry risk at recorded cost</span><strong>{CURRENCY.format(expiryRiskValue)}</strong><small>Expired or expiring within 30 days</small></div>
          <div><span>Planning basis</span><strong>14 days</strong><small>Based on active sales records</small></div>
        </div>
        {priorityStock.length ? (
          <div className="inventory-plan-list">
            {priorityStock.map((item) => (
              <article className="inventory-plan-item" key={item.id}>
                <span className={`insight-dot ${item.tone}`} />
                <div className="inventory-plan-main">
                  <strong>{item.name}</strong>
                  <small>{item.category} · {item.demandDirection}</small>
                  <p>
                    {item.stockCoverageDays === null
                      ? "No 30-day demand is recorded."
                      : `${item.stockCoverageDays.toFixed(1)} days of stock coverage at recent demand.`}
                  </p>
                </div>
                <div className="inventory-plan-values">
                  <span><small>On hand</small><strong>{NUMBER.format(item.stock)}</strong></span>
                  <span><small>Sold/30d</small><strong>{NUMBER.format(item.unitsSold30d)}</strong></span>
                  <span><small>Suggested reorder</small><strong>{NUMBER.format(item.reorderUnits)}</strong></span>
                </div>
                <button type="button" className="text-link" onClick={() => onNavigate("Purchases")}>
                  Review purchase <ArrowRight size={12} />
                </button>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState>No urgent inventory planning signals. Recheck shelf counts and demand regularly.</EmptyState>
        )}
        <p className="inventory-plan-disclaimer">Suggestions are planning estimates, not confirmed purchase orders. Verify physical stock, shelf life, pack sizes, supplier lead times, and demand before buying.</p>
      </Card>
      <Card title="AI Cash-Flow Forecast" description="Projection based on recorded cash/bank/UPI movements over the latest 30 days.">
        <div className="cash-flow-summary">
          <div><span>Current recorded cash position</span><strong>{cashFlow.currentBalance === null ? "Not set" : CURRENCY.format(cashFlow.currentBalance)}</strong><small>{cashFlow.openingConfigured ? `Cash ${CURRENCY.format(cashFlow.cashBalance)} · Bank/UPI ${CURRENCY.format(cashFlow.bankBalance)}` : "Set opening balances in Accounts or Settings."}</small></div>
          <div><span>Latest 30-day net movement</span><strong>{cashFlow.net30d === undefined ? "Not available" : CURRENCY.format(cashFlow.net30d)}</strong><small>Inflow {CURRENCY.format(cashFlow.inflow30d)} · Outflow {CURRENCY.format(cashFlow.outflow30d)}</small></div>
          <div><span>Average net movement/day</span><strong>{cashFlow.openingConfigured ? CURRENCY.format(cashFlow.netDailyAverage) : "Not available"}</strong><small>{cashFlow.status}</small></div>
        </div>
        {cashFlow.openingConfigured ? (
          <>
            <div className="cash-projection-list">
              {cashFlow.projections.map((projection) => (
                <article className={`cash-projection ${projection.amount < 0 ? "risk" : ""}`} key={projection.days}>
                  <span>{projection.days}-day outlook</span>
                  <strong>{CURRENCY.format(projection.amount)}</strong>
                  <small>{projection.amount < 0 ? "Projected negative balance" : "Based on recent average movement"}</small>
                </article>
              ))}
            </div>
            <div className={`cash-flow-status ${cashStatusTone}`}>
              <span className={`insight-dot ${cashStatusTone}`} />
              <div>
                <strong>{lowestProjection.amount < 0 ? "Plan for a cash shortfall" : cashFlow.net30d < 0 ? "Review outgoing cash" : "No immediate cash shortfall detected"}</strong>
                <p>{lowestProjection.amount < 0
                  ? "The 90-day projection falls below zero at the recent net-movement rate."
                  : cashFlow.net30d < 0
                    ? "Recent outflows exceed inflows. Review purchases and expenses before committing to new spending."
                    : "Recent inflows cover recorded outflows, but this is a planning estimate rather than a guaranteed forecast."}</p>
              </div>
              <button type="button" className="text-link" onClick={() => onNavigate("Accounts")}>Review accounts <ArrowRight size={12} /></button>
            </div>
          </>
        ) : (
          <div className="cash-flow-status amber">
            <span className="insight-dot amber" />
            <div><strong>Configure opening balances</strong><p>Cash and bank projections require a starting cash position and opening date.</p></div>
            <button type="button" className="text-link" onClick={() => onNavigate("Settings")}>Open settings <ArrowRight size={12} /></button>
          </div>
        )}
        <p className="inventory-plan-disclaimer">Forecast excludes unpaid invoices, future events not entered as transactions, supplier credit terms, and seasonal changes. Verify recorded balances before decisions.</p>
      </Card>
      <Card title="AI Sales Intelligence" description={`Product and category signals for ${formatDate(salesIntelligence.periodStart)} – ${formatDate(salesIntelligence.periodEnd)}.`}>
        <div className="sales-intelligence-grid">
          <section className="sales-intelligence-column">
            <div className="sales-intelligence-heading"><strong>Top recorded sellers</strong><small>Latest 30 days</small></div>
            {salesIntelligence.topProducts.length ? salesIntelligence.topProducts.map((item) => (
              <div className="sales-intelligence-row" key={item.id}>
                <span><strong>{item.name}</strong><small>{item.category}</small></span>
                <span><strong>{NUMBER.format(item.currentUnits)} units</strong><small>{CURRENCY.format(item.currentRevenue)}</small></span>
              </div>
            )) : <EmptyState>No recent product sales are recorded.</EmptyState>}
          </section>
          <section className="sales-intelligence-column">
            <div className="sales-intelligence-heading"><strong>Declining demand</strong><small>Compared with prior 30 days</small></div>
            {salesIntelligence.decliningProducts.length ? salesIntelligence.decliningProducts.map((item) => (
              <div className="sales-intelligence-row" key={item.id}>
                <span><strong>{item.name}</strong><small>{item.previousUnits} prior units</small></span>
                <span><strong>{item.changePercent?.toFixed(1)}%</strong><small>{item.currentUnits} latest units</small></span>
              </div>
            )) : <EmptyState>No comparable product decline detected.</EmptyState>}
          </section>
          <section className="sales-intelligence-column">
            <div className="sales-intelligence-heading"><strong>Slow movers</strong><small>Stock with no recent sales</small></div>
            {salesIntelligence.slowMovingProducts.length ? salesIntelligence.slowMovingProducts.map((item) => (
              <div className="sales-intelligence-row" key={item.id}>
                <span><strong>{item.name}</strong><small>{item.category}</small></span>
                <span><strong>{NUMBER.format(item.stock)} units</strong><small>No sales/30d</small></span>
              </div>
            )) : <EmptyState>No slow-moving stock detected.</EmptyState>}
          </section>
        </div>
        {salesIntelligence.categoryPerformance.length > 0 && (
          <div className="sales-category-list">
            {salesIntelligence.categoryPerformance.slice(0, 6).map((category) => (
              <div className="sales-category-row" key={category.name}>
                <span><strong>{category.name}</strong><small>{category.changePercent === null ? "No prior-period category sales" : `${category.changePercent >= 0 ? "+" : ""}${category.changePercent.toFixed(1)}% vs prior 30 days`}</small></span>
                <strong>{CURRENCY.format(category.currentRevenue)}</strong>
              </div>
            ))}
          </div>
        )}
        <div className="sales-intelligence-action">
          <p>Use these signals for shelf review and purchase planning, not as a demand guarantee.</p>
          <button type="button" className="text-link" onClick={() => onNavigate("Product Analysis")}>Open product analysis <ArrowRight size={12} /></button>
        </div>
      </Card>
      <Card title="AI Promotion Optimizer" description="Readiness checks for active and upcoming recorded offers.">
        {promotionPlan.length ? (
          <div className="promotion-plan-list">
            {promotionPlan.slice(0, 8).map((item) => (
              <article className="promotion-plan-item" key={item.id}>
                <span className={`insight-dot ${item.tone}`} />
                <div className="promotion-plan-main">
                  <div><strong>{item.name}</strong><span className={`campaign-status ${item.status.toLowerCase()}`}>{item.status}</span></div>
                  <small>{formatDate(item.startDate)} – {formatDate(item.endDate)} · {item.discount ? `${item.discount}% discount` : "No discount"} · {item.productName}</small>
                  <p>{item.stockShortfall > 0
                    ? `Projected demand may exceed stock by ${NUMBER.format(item.stockShortfall)} units.`
                    : item.estimatedMarginPerUnit !== null
                      ? `Estimated discounted margin is ${CURRENCY.format(item.estimatedMarginPerUnit)} per unit.`
                      : "Verify pricing and unit costs before the promotion."}</p>
                </div>
                <div className="promotion-plan-values">
                  <span><small>Stock</small><strong>{NUMBER.format(item.stock)}</strong></span>
                  <span><small>Sold/30d</small><strong>{NUMBER.format(item.demandUnits)}</strong></span>
                  <span><small>Projected demand</small><strong>{NUMBER.format(item.projectedDemand)}</strong></span>
                </div>
                <div className={`promotion-readiness ${item.tone}`}>{item.readiness}</div>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState>No active or upcoming offers are recorded. Add an offer to evaluate promotion readiness.</EmptyState>
        )}
        {promotionPlan.length > 0 && (
          <div className="sales-intelligence-action">
            <p>Promotion estimates depend on recorded stock, sales, price, and cost data.</p>
            <button type="button" className="text-link" onClick={() => onNavigate("Events & Offers")}>Review offers <ArrowRight size={12} /></button>
          </div>
        )}
      </Card>
      <Card title="AI Data Quality Assistant" description="Checks that reduce accounting, inventory, and AI-analysis errors.">
        <div className="data-quality-summary">
          <div className={`data-quality-score ${dataQuality.score >= 90 ? "good" : dataQuality.score >= 70 ? "review" : "critical"}`}>
            <strong>{dataQuality.score}</strong>
            <span>/ 100</span>
          </div>
          <div className="data-quality-summary-main">
            <strong>{dataQuality.status} data readiness</strong>
            <small>{dataQuality.totals.activeTransactions} active transactions · {dataQuality.totals.products} products · {dataQuality.issues.length} issue{dataQuality.issues.length === 1 ? "" : "s"}</small>
          </div>
        </div>
        {dataQuality.issues.length ? (
          <div className="data-quality-list">
            {dataQuality.issues.map((issue) => (
              <article className="data-quality-item" key={issue.id}>
                <span className={`insight-dot ${issue.tone}`} />
                <div><strong>{issue.title}</strong><p>{issue.detail}</p></div>
                <button type="button" className="text-link" onClick={() => onNavigate(issue.target)}>
                  Review <ArrowRight size={12} />
                </button>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState>No major data-quality issues were detected. Keep reviewing source entries regularly.</EmptyState>
        )}
      </Card>
      <Card title="AI Supplier Intelligence" description={`Spend concentration and supplier trends for ${formatDate(supplierIntelligence.periodStart)} – ${formatDate(supplierIntelligence.periodEnd)}.`}>
        {supplierIntelligence.suppliers.length ? (
          <>
            <div className="supplier-intelligence-summary">
              <div><span>Recorded supplier spend</span><strong>{CURRENCY.format(supplierIntelligence.totalSpend)}</strong><small>All-time linked net purchase value</small></div>
              <div><span>Largest supplier</span><strong>{supplierIntelligence.topSupplier?.name || "None"}</strong><small>{supplierIntelligence.topSupplier?.concentrationPercent.toFixed(1)}% of linked supplier spend</small></div>
              <div><span>Spend concentration risk</span><strong>{supplierIntelligence.highConcentration.length ? "Review concentration" : "Balanced"}</strong><small>{supplierIntelligence.highConcentration.length ? "A supplier contributes at least 60% of linked spend." : "No single supplier reaches 60% of linked spend."}</small></div>
            </div>
            <div className="supplier-intelligence-grid">
              <section className="supplier-intelligence-column">
                <div className="supplier-intelligence-heading"><strong>Top suppliers</strong><small>Net purchase value</small></div>
                {supplierIntelligence.suppliers.map((supplier) => (
                  <div className="supplier-intelligence-row" key={supplier.name}>
                    <span><strong>{supplier.name}</strong><small>{supplier.purchaseEntries} purchases · {supplier.returnEntries} returns</small></span>
                    <span><strong>{CURRENCY.format(supplier.allTime)}</strong><small>{supplier.concentrationPercent.toFixed(1)}% share</small></span>
                  </div>
                ))}
              </section>
              <section className="supplier-intelligence-column">
                <div className="supplier-intelligence-heading"><strong>Rising 30-day spend</strong><small>Vs prior 30 days</small></div>
                {supplierIntelligence.risingSuppliers.length ? supplierIntelligence.risingSuppliers.map((supplier) => (
                  <div className="supplier-intelligence-row" key={supplier.name}>
                    <span><strong>{supplier.name}</strong><small>{CURRENCY.format(supplier.previous)} prior period</small></span>
                    <span><strong>+{supplier.changePercent.toFixed(1)}%</strong><small>{CURRENCY.format(supplier.current)} latest</small></span>
                  </div>
                )) : <EmptyState>No supplier spend increased by at least 20%.</EmptyState>}
              </section>
            </div>
          </>
        ) : (
          <EmptyState>Link purchases to suppliers to generate concentration and spend trends.</EmptyState>
        )}
        <div className="sales-intelligence-action">
          <p>Supplier rankings use recorded purchase and return value only, not delivery quality or contract terms.</p>
          <button type="button" className="text-link" onClick={() => onNavigate("Suppliers")}>Review suppliers <ArrowRight size={12} /></button>
        </div>
      </Card>
      <Card title="Recommended actions" description={`${insights.length} data-based item${insights.length === 1 ? "" : "s"} to review · ${metrics.start} to ${metrics.end}`}>
        <div className="advisor-filters" role="group" aria-label="Filter recommendations">
          {filters.map((item) => <button key={item.id} className={`advisor-filter ${filter === item.id ? "active" : ""}`} onClick={() => setFilter(item.id)}>{item.label}{item.id === "all" ? ` (${insights.length})` : ` (${insights.filter((insight) => insight.category === item.id).length})`}</button>)}
        </div>
        {visibleInsights.length ? (
          <div className="advisor-list">{visibleInsights.map((item) => (
            <article className="advisor-item" key={item.id}>
              <span className={`insight-dot ${item.tone}`} />
              <div className="advisor-item-content"><strong>{item.title}</strong><p>{item.reason}</p><small className="advisor-evidence">{item.evidence}</small><small className="advisor-action"><b>Next step:</b> {item.action}</small></div>
              <button className="text-link" onClick={() => onNavigate(item.target)}>Review {item.target} <ArrowRight size={13} /></button>
            </article>
          ))}</div>
        ) : <EmptyState>{filter !== "all"
          ? "No recommendations in this area right now. Review the underlying records regularly."
          : hasEnoughData
            ? "No action thresholds were triggered by the records reviewed. This is not a guarantee of business performance."
            : "Add products and record sales or expenses to get data-based recommendations."}</EmptyState>}
      </Card>
      {!metrics.financialEntryCount && <div className="module-notice"><AlertCircle size={15} />No recent financial entries were found for this 30-day view. Sales and profit metrics may show zero until dated records are added.</div>}
      <AdvisorChat workspace={workspace} analysis={analysis} onNavigate={onNavigate} />
    </section>
  );
}

function AdvisorChat({ workspace, analysis, onNavigate }) {
  const [serviceStatus, setServiceStatus] = useState({ state: "checking", provider: "", model: "" });
  const [providerErrorCode, setProviderErrorCode] = useState("");
  const [includeSummary, setIncludeSummary] = useState(true);
  const [input, setInput] = useState("");
  const welcomeMessage = {
    id: "welcome",
    role: "assistant",
    content: "Hi! Ask me about pricing, stock planning, reducing waste, or running your store. I’ll be clear when your records don’t contain enough information.",
  };
  const [messages, setMessages] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("frip-advisor-chat") || "null");
      return Array.isArray(saved) && saved.length ? saved.slice(-12) : [welcomeMessage];
    } catch {
      return [welcomeMessage];
    }
  });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [failedQuestion, setFailedQuestion] = useState("");
  const [copiedMessageId, setCopiedMessageId] = useState("");
  const [feedback, setFeedback] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("frip-advisor-feedback") || "{}");
    } catch {
      return {};
    }
  });
  const messagesEndRef = useRef(null);
  const requestControllerRef = useRef(null);
  const suggestedQuestions = [
    "Which products need restocking?",
    "How are my sales trending?",
    "Which products sell best?",
    "What offers are coming up?",
  ];

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/ai/status", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("The AI API is unavailable.");
        const status = await response.json();
        setServiceStatus({
          state: status.configured ? "ready" : "not-configured",
          provider: status.provider || "",
          model: status.model || "",
          ollamaRunning: Boolean(status.ollamaRunning),
          modelInstalled: Boolean(status.modelInstalled),
        });
        setProviderErrorCode(status.errorCode || "");
        if (status.configured && ["OpenAI", "Gemini"].includes(status.provider)) setIncludeSummary(false);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setServiceStatus({ state: "offline", provider: "", model: "" });
          setProviderErrorCode("AI_UNAVAILABLE");
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, sending]);

  useEffect(() => {
    try {
      localStorage.setItem("frip-advisor-chat", JSON.stringify(messages.slice(-12)));
    } catch {
      // Chat persistence is optional; the live conversation still works if storage is unavailable.
    }
  }, [messages]);

  useEffect(() => {
    try {
      localStorage.setItem("frip-advisor-feedback", JSON.stringify(feedback));
    } catch {
      // Feedback persistence is optional.
    }
  }, [feedback]);

  function clearChat() {
    setMessages([welcomeMessage]);
    setInput("");
    setError("");
    setFailedQuestion("");
  }

  function exportChat() {
    const text = messages.map((message) =>
      `${message.role === "assistant" ? "FRIP Assistant" : "You"}: ${message.content}`,
    ).join("\n\n");
    const blob = new Blob([`FRIP AI Advisor Conversation\n\n${text}\n`], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `frip-advisor-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function copyMessage(message) {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedMessageId(message.id);
      window.setTimeout(() => setCopiedMessageId(""), 1500);
    } catch {
      setError("Clipboard access is unavailable in this browser.");
    }
  }

  function stopResponse() {
    requestControllerRef.current?.abort();
  }

  async function submitQuestion(question) {
    const content = question.trim();
    if (!content || sending) return;
    if (serviceStatus.state === "checking") {
      setError("The assistant is still checking its service status. Try again in a moment.");
      return;
    }

    const userMessage = { id: `${Date.now()}-user`, role: "user", content, timestamp: new Date().toISOString() };
    const conversation = [...messages, userMessage].slice(-12);
    setMessages(conversation);
    setInput("");
    setError("");
    setFailedQuestion("");

    if (serviceStatus.state !== "ready") {
      const reply = answerLocalAdvisor(content, { workspace, analysis, includeSummary });
      setMessages([...conversation, { id: `${Date.now()}-assistant`, role: "assistant", content: reply, timestamp: new Date().toISOString(), provider: "Local rules" }]);
      return;
    }

    setSending(true);
    const controller = new AbortController();
    requestControllerRef.current = controller;
    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          messages: conversation.map(({ role, content: messageContent }) => ({ role, content: messageContent })),
          businessSummary: includeSummary ? buildAdvisorChatSummary(workspace, analysis) : null,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "The assistant could not answer. Try again.");
      if (typeof result.reply !== "string" || !result.reply.trim()) throw new Error("The assistant returned an empty reply. Try again.");
      setMessages((current) => [...current, {
        id: `${Date.now()}-assistant`,
        role: "assistant",
        content: result.reply,
        timestamp: new Date().toISOString(),
        provider: result.provider || serviceStatus.provider,
      }]);
    } catch (requestError) {
      if (requestError.name === "AbortError") {
        setError("Response stopped.");
      } else {
        const message = requestError.message || "Could not reach the assistant. Check the API server and try again.";
        setError(message);
        setFailedQuestion(content);
        const localReply = answerLocalAdvisor(content, { workspace, analysis, includeSummary });
        setMessages((current) => [
          ...current,
          {
            id: `${Date.now()}-assistant`,
            role: "assistant",
            content: `AI provider unavailable. Local store check:\n\n${localReply}`,
            timestamp: new Date().toISOString(),
            provider: "Local fallback",
          },
        ]);
      }
    } finally {
      setSending(false);
      requestControllerRef.current = null;
    }
  }

  function sendMessage(event) {
    event.preventDefault();
    void submitQuestion(input);
  }

  const statusLabel = serviceStatus.state === "ready"
    ? `Connected · ${serviceStatus.provider} · ${serviceStatus.model}`
    : serviceStatus.state === "checking"
      ? "Checking service…"
      : serviceStatus.state === "not-configured"
        ? serviceStatus.provider === "Ollama"
          ? serviceStatus.ollamaRunning
            ? "Local assistant · Ollama model missing"
            : "Local assistant · Ollama not running"
          : serviceStatus.provider === "Gemini"
            ? "Local assistant · Gemini not configured"
            : "Local assistant · OpenAI not configured"
        : "Local assistant · API unavailable";
  const isLocalMode = serviceStatus.state === "not-configured" || serviceStatus.state === "offline";
  const setupMessage = serviceStatus.state === "offline"
    ? "The FRIP AI API is unavailable. Restart npm run api:dev to use Ollama; local rule-based answers remain available."
    : serviceStatus.provider === "Ollama"
      ? serviceStatus.ollamaRunning
        ? `Ollama is running, but ${serviceStatus.model} is not installed. Run "ollama pull ${serviceStatus.model}" in a terminal; no API key is needed.`
        : `Install and start Ollama, then run "ollama pull ${serviceStatus.model}" in a terminal. No API key is needed.`
      : serviceStatus.provider === "Gemini"
        ? providerErrorCode === "AI_CREDENTIALS_REJECTED"
          ? "Gemini rejected the server credentials. Rotate or replace GEMINI_API_KEY, then restart the API."
          : providerErrorCode === "GEMINI_MODEL_ERROR"
            ? `Gemini model ${serviceStatus.model} is unavailable for this key/account. Set GEMINI_MODEL to an accessible model.`
            : providerErrorCode === "AI_UNAVAILABLE"
              ? "Gemini could not be reached. Check internet access and retry; local rule-based answers remain available."
              : "Configure GEMINI_API_KEY on the server to enable Gemini. The local assistant still answers common store questions."
        : "Configure OPENAI_API_KEY on the server to enable OpenAI. The local assistant still answers common store questions.";
  const contextLabel = !isLocalMode && ["OpenAI", "Gemini"].includes(serviceStatus.provider)
    ? `Share store context with ${serviceStatus.provider}`
    : !isLocalMode && serviceStatus.provider === "Ollama"
      ? "Use store context with local Ollama"
      : "Use local store context";

  return (
    <Card title="Ask FRIP" description="Ask about your store records, operations, and business questions.">
      <div className="advisor-chat">
        <div className="advisor-chat-toolbar">
          <div className={`advisor-chat-status ${isLocalMode ? "local" : serviceStatus.state}`} role="status">
            <span className="advisor-chat-status-dot" />
            <strong>{statusLabel}</strong>
          </div>
          <div className="advisor-chat-tools">
            <button type="button" className="advisor-chat-tool" onClick={exportChat} disabled={messages.length <= 1}>
              <Download size={12} /> Export
            </button>
            <button type="button" className="advisor-chat-tool" onClick={clearChat} disabled={messages.length <= 1 && !input}>
              <Trash2 size={12} /> Clear chat
            </button>
          </div>
        </div>
        {isLocalMode && <p className="advisor-chat-setup">{setupMessage}</p>}
        <div className="advisor-chat-prompts" role="group" aria-label="Suggested questions">
          {suggestedQuestions.map((question) => (
            <button
              type="button"
              key={question}
              onClick={() => void submitQuestion(question)}
              disabled={serviceStatus.state === "checking" || sending}
            >
              {question}
            </button>
          ))}
        </div>
        {analysis.insights.length > 0 && (
          <div className="advisor-chat-actions-list" aria-label="Evidence-backed advisor actions">
            {analysis.insights.slice(0, 3).map((item) => (
              <article className="advisor-chat-action" key={item.id}>
                <div>
                  <strong>{item.title}</strong>
                  <small>{item.evidence}</small>
                </div>
                <button type="button" onClick={() => onNavigate(item.target)}>
                  Review <ArrowRight size={11} />
                </button>
              </article>
            ))}
          </div>
        )}
        <div className="advisor-chat-messages" aria-live="polite" aria-label="Conversation">
          {messages.map((message) => (
            <article className={`advisor-chat-message ${message.role}`} key={message.id}>
              <span className="advisor-chat-avatar">{message.role === "assistant" ? <Bot size={15} /> : <UserRound size={15} />}</span>
              <div>
                <strong>{message.role === "assistant" ? "FRIP Assistant" : "You"}</strong>
                {message.timestamp && (
                  <time>
                    {new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(message.timestamp))}
                  </time>
                )}
                <p>{message.content}</p>
                {message.role === "assistant" && message.id !== "welcome" && (
                  <div className="advisor-chat-message-tools">
                    <button type="button" className="advisor-chat-copy" onClick={() => void copyMessage(message)} title="Copy response">
                      <Copy size={11} /> {copiedMessageId === message.id ? "Copied" : "Copy"}
                    </button>
                    {message.provider && <span className="advisor-chat-provider">{message.provider}</span>}
                    <button type="button" className={feedback[message.id] === "helpful" ? "active" : ""} onClick={() => setFeedback((current) => ({ ...current, [message.id]: "helpful" }))}>Helpful</button>
                    <button type="button" className={feedback[message.id] === "not-helpful" ? "active" : ""} onClick={() => setFeedback((current) => ({ ...current, [message.id]: "not-helpful" }))}>Not helpful</button>
                  </div>
                )}
              </div>
            </article>
          ))}
          {sending && <div className="advisor-chat-loading"><LoaderCircle size={15} className="spin" /> Thinking…</div>}
          <div ref={messagesEndRef} />
        </div>
        <div className="advisor-chat-privacy">
          <label><input type="checkbox" checked={includeSummary} disabled={serviceStatus.state === "checking"} onChange={(event) => setIncludeSummary(event.target.checked)} /> {contextLabel}</label>
          <small>{isLocalMode
            ? includeSummary
              ? "Local replies can use your sales, product details, supplier purchases, offers, and account position; nothing is sent externally."
              : "Store records will not be used in local answers."
            : serviceStatus.provider === "Ollama"
              ? includeSummary
                ? "The conversation and selected store context stay on this device and are sent to your local Ollama model."
                : "Only the conversation is sent to Ollama running on this device; no store context is attached."
              : includeSummary
                ? `Sends 30-day totals/categories, 6-month trends, up to 50 product summaries, supplier names/purchase totals, offers, account balances, and recommendations to ${serviceStatus.provider}. Transaction descriptions, customer data, and supplier contacts are excluded.`
                : `Store sharing is off by default. ${serviceStatus.provider} will answer from your message only; turn this on when you want store-specific replies.`}</small>
        </div>
        <form className="advisor-chat-form" onSubmit={sendMessage}>
          <label className="sr-only" htmlFor="advisor-chat-input">Ask the FRIP assistant</label>
          <textarea
            id="advisor-chat-input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Ask a business question…"
            maxLength={2000}
            rows={2}
            disabled={serviceStatus.state === "checking" || sending}
          />
          <div className="advisor-chat-actions">
            <span>Enter to send · Shift+Enter for a new line</span>
            {sending ? (
              <button type="button" className="button button-secondary" onClick={stopResponse}>
                <Square size={12} fill="currentColor" /> Stop
              </button>
            ) : (
              <button type="submit" className="button button-primary" disabled={serviceStatus.state === "checking" || !input.trim()}>
                <Send size={14} /> Send
              </button>
            )}
          </div>
          {error && (
            <div className="advisor-chat-error" role="alert">
              <span>{error}</span>
              {failedQuestion && (
                <button type="button" onClick={() => void submitQuestion(failedQuestion)}>
                  <RotateCcw size={11} /> Retry
                </button>
              )}
            </div>
          )}
        </form>
        <p className="advisor-chat-disclaimer">{isLocalMode ? "Local replies use simple rules and recorded totals; they are not generated AI advice." : `AI answers can be inaccurate; ${serviceStatus.provider} API usage may incur charges.`} Verify important financial, legal, food-safety, and operational decisions.</p>
      </div>
    </Card>
  );
}

export function NotificationsModule({
  insights,
  readInsightIds = [],
  onMarkInsightRead,
  onMarkAllInsightsRead,
  onNavigate,
}) {
  const [filter, setFilter] = useState("all");
  const readIds = new Set(readInsightIds);
  const unreadCount = insights.filter((item) => !readIds.has(item.id)).length;
  const filters = [
    { id: "all", label: "All" },
    { id: "unread", label: "Unread" },
    { id: "inventory", label: "Stock & expiry" },
    { id: "sales", label: "Sales" },
    { id: "expenses", label: "Expenses" },
  ];
  const visible = insights.filter((item) =>
    (filter === "all" || (filter === "unread" ? !readIds.has(item.id) : item.category === filter)),
  );

  return (
    <section className="secondary-page">
      <ModuleHeader eyebrow="WORKSPACE" title="Notifications" description="Review and track alerts derived from your latest 30 days of records.">
        <button className="button button-outline" onClick={onMarkAllInsightsRead} disabled={!unreadCount}>Mark all as read</button>
      </ModuleHeader>
      <Card title="Business alerts" description={`${unreadCount} unread · ${insights.length} active alert${insights.length === 1 ? "" : "s"}. Alerts refresh when your recorded data changes.`}>
        <div className="advisor-filters" role="group" aria-label="Filter notifications">
          {filters.map((item) => {
            const count = item.id === "all"
              ? insights.length
              : item.id === "unread"
                ? unreadCount
                : insights.filter((insight) => insight.category === item.id).length;
            return <button key={item.id} className={`advisor-filter ${filter === item.id ? "active" : ""}`} onClick={() => setFilter(item.id)}>{item.label} ({count})</button>;
          })}
        </div>
        {visible.length ? (
          <div className="notification-list">{visible.map((item) => {
            const isRead = readIds.has(item.id);
            return (
              <article className={`notification-alert ${isRead ? "read" : "unread"}`} key={item.id}>
                <span className={`insight-dot ${item.tone}`} />
                <div className="notification-alert-copy"><strong>{item.title}</strong><p>{item.reason}</p><small>{item.action}</small></div>
                <div className="notification-alert-actions">
                  <button className="text-link" onClick={() => { onMarkInsightRead(item.id, true); onNavigate(item.target); }}>Open {item.target} <ArrowRight size={13} /></button>
                  <button className="text-button" onClick={() => onMarkInsightRead(item.id, !isRead)}>{isRead ? "Mark unread" : "Mark read"}</button>
                </div>
              </article>
            );
          })}</div>
        ) : <EmptyState><Bell size={16} />{filter === "unread" ? "You’re all caught up." : insights.length ? "No alerts match this filter." : "No current alerts from the records available. Add or update business data to enable alerts."}</EmptyState>}
      </Card>
    </section>
  );
}

export function SuppliersModule({ workspace, onAdd, onRemove }) {
  const [formOpen, setFormOpen] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", contact: "", phone: "", email: "", notes: "" });
  const [search, setSearch] = useState("");
  const suppliers = workspace.suppliers || [];
  const visible = suppliers.filter((supplier) => `${supplier.name} ${supplier.contact} ${supplier.email}`.toLowerCase().includes(search.trim().toLowerCase()));

  function submit(event) {
    event.preventDefault();
    const name = form.name.trim();
    if (!name) return setError("Enter a supplier name.");
    if (suppliers.some((supplier) => supplier.name.toLowerCase() === name.toLowerCase())) return setError("A supplier with this name already exists.");
    onAdd({ ...form, name, contact: form.contact.trim(), phone: form.phone.trim(), email: form.email.trim(), notes: form.notes.trim() });
    setForm({ name: "", contact: "", phone: "", email: "", notes: "" });
    setFormOpen(false);
    setError("");
  }

  return (
    <section className="secondary-page">
      <ModuleHeader eyebrow="SHOP MANAGEMENT" title="Suppliers" description="Keep supplier contact details alongside the purchase activity recorded in FRIP.">
        <button className="button button-primary" onClick={() => setFormOpen((open) => !open)}><Plus size={15} /> Add supplier</button>
      </ModuleHeader>
      <div className="metric-grid module-metrics">
        <Metric label="Suppliers" value={NUMBER.format(suppliers.length)} note="Supplier contacts saved in this browser" icon={Package} />
        <Metric label="Recorded purchases" value={CURRENCY.format(workspace.transactions.filter((entry) => active(entry) && entry.type === "purchase").reduce((sum, entry) => sum + Number(entry.amount || 0), 0))} note="Purchases are linked when a supplier is selected during entry" tone="blue" icon={TrendingUp} />
      </div>
      {formOpen && (
        <form className="card-surface supplier-form" onSubmit={submit}>
          <div className="module-card-heading"><div><h2>New supplier</h2><p>Contact details are optional except for the supplier name.</p></div></div>
          <div className="supplier-form-grid">
            <label className="import-control"><span>Supplier name *</span><input maxLength="100" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
            <label className="import-control"><span>Contact person</span><input maxLength="100" value={form.contact} onChange={(event) => setForm({ ...form, contact: event.target.value })} /></label>
            <label className="import-control"><span>Phone</span><input maxLength="40" type="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
            <label className="import-control"><span>Email</span><input maxLength="254" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
          </div>
          <label className="import-control"><span>Notes</span><textarea maxLength="500" rows="2" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
          {error && <div className="form-error"><AlertCircle size={15} />{error}</div>}
          <div className="module-form-actions"><button type="button" className="button button-outline" onClick={() => { setFormOpen(false); setError(""); }}>Cancel</button><button type="submit" className="button button-primary">Save supplier</button></div>
        </form>
      )}
      <Card title="Supplier directory" description="Suppliers cannot be deleted while active purchase entries reference them.">
        <label className="search-field module-search"><Search size={16} /><input placeholder="Search suppliers" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        {visible.length ? (
          <div className="supplier-list">{visible.map((supplier) => {
            const purchaseTotal = workspace.transactions.filter((entry) => active(entry) && entry.type === "purchase" && entry.supplierId === supplier.id).reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
            return (
              <article className="supplier-row" key={supplier.id}>
                <span className="supplier-avatar">{supplier.name.trim().charAt(0).toUpperCase()}</span>
                <div className="supplier-main"><strong>{supplier.name}</strong><span>{[supplier.contact, supplier.phone, supplier.email].filter(Boolean).join(" · ") || "No contact details added"}</span>{supplier.notes && <small>{supplier.notes}</small>}</div>
                <div className="supplier-total"><small>Linked purchases</small><strong>{CURRENCY.format(purchaseTotal)}</strong></div>
                <button className="icon-button" aria-label={`Remove ${supplier.name}`} title="Remove supplier" onClick={() => onRemove(supplier)}><Trash2 size={15} /></button>
              </article>
            );
          })}</div>
        ) : <EmptyState>{search ? "No matching suppliers." : "Add supplier contacts here, then select them when recording purchases."}</EmptyState>}
      </Card>
    </section>
  );
}

export function EventsOffersModule({ workspace, onAdd, onRemove }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", startDate: localToday(), endDate: "", discount: "", productId: "", notes: "" });
  const campaigns = workspace.events || [];

  function submit(event) {
    event.preventDefault();
    const discount = form.discount === "" ? null : Number(form.discount);
    if (!form.name.trim()) return setError("Enter an event or offer name.");
    if (!form.startDate || !form.endDate || form.endDate < form.startDate) return setError("Choose a valid start and end date.");
    if (discount !== null && (!Number.isFinite(discount) || discount <= 0 || discount > 100)) return setError("Discount must be between 1% and 100%.");
    onAdd({ name: form.name.trim(), startDate: form.startDate, endDate: form.endDate, discount, productId: form.productId || null, notes: form.notes.trim() });
    setForm({ name: "", startDate: localToday(), endDate: "", discount: "", productId: "", notes: "" });
    setOpen(false);
    setError("");
  }

  const sorted = [...campaigns].sort((a, b) => a.startDate.localeCompare(b.startDate));
  return (
    <section className="secondary-page">
      <ModuleHeader eyebrow="SHOP MANAGEMENT" title="Events & Offers" description="Plan seasonal promotions and apply recorded discounts to qualifying sales.">
        <button className="button button-primary" onClick={() => setOpen((value) => !value)}><Plus size={15} /> Plan an offer</button>
      </ModuleHeader>
      <div className="module-notice"><AlertCircle size={15} />Active offers apply the recorded discount in the sale entry for their selected product or for the whole store. Completed offers remain in history.</div>
      {open && (
        <form className="card-surface supplier-form" onSubmit={submit}>
          <div className="module-card-heading"><div><h2>Plan an event or offer</h2><p>Set dates and optional discount details for your own reference.</p></div></div>
          <div className="supplier-form-grid">
            <label className="import-control"><span>Name *</span><input maxLength="120" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required placeholder="e.g. Festival weekend" /></label>
            <label className="import-control"><span>Discount (%)</span><input type="number" min="1" max="100" step="0.5" value={form.discount} onChange={(event) => setForm({ ...form, discount: event.target.value })} placeholder="Optional" /></label>
            <label className="import-control"><span>Applies to</span><select value={form.productId} onChange={(event) => setForm({ ...form, productId: event.target.value })}><option value="">Whole store</option>{workspace.products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
            <label className="import-control"><span>Start date *</span><input type="date" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} required /></label>
            <label className="import-control"><span>End date *</span><input type="date" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} required /></label>
          </div>
          <label className="import-control"><span>Notes</span><textarea rows="2" maxLength="500" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></label>
          {error && <div className="form-error"><AlertCircle size={15} />{error}</div>}
          <div className="module-form-actions"><button type="button" className="button button-outline" onClick={() => { setOpen(false); setError(""); }}>Cancel</button><button type="submit" className="button button-primary">Save plan</button></div>
        </form>
      )}
      <Card title="Promotion calendar" description={`${campaigns.length} planned event${campaigns.length === 1 ? "" : "s"}.`}>
        {sorted.length ? <div className="campaign-list">{sorted.map((campaign) => {
          const today = localToday();
          const status = campaign.endDate < today ? "Completed" : campaign.startDate > today ? "Upcoming" : "Active";
          return (
            <article className="campaign-row" key={campaign.id}>
              <span className="campaign-icon"><CalendarDays size={17} /></span>
              <div className="campaign-main"><div><strong>{campaign.name}</strong><span className={`campaign-status ${status.toLowerCase()}`}>{status}</span></div><p>{formatDate(campaign.startDate)} – {formatDate(campaign.endDate)}{campaign.discount ? ` · ${campaign.discount}% discount` : ""} · {campaign.productId ? workspace.products.find((product) => product.id === campaign.productId)?.name || "Selected product" : "Whole store"}</p>{campaign.notes && <small>{campaign.notes}</small>}</div>
              <button className="icon-button" aria-label={`Remove ${campaign.name}`} onClick={() => onRemove(campaign)}><Trash2 size={15} /></button>
            </article>
          );
        })}</div> : <EmptyState>Plan a seasonal event or offer to keep your store calendar in one place.</EmptyState>}
      </Card>
    </section>
  );
}

export function ModuleRouter({
  page,
  workspace,
  insights,
  readInsightIds,
  onMarkInsightRead,
  onMarkAllInsightsRead,
  balances,
  onNavigate,
  onAddSupplier,
  onRemoveSupplier,
  onAddEvent,
  onRemoveEvent,
  onSettings,
  onRename,
  onRestore,
  onClearWorkspace,
}) {
  if (page === "Profit & Loss") return <ProfitLossModule workspace={workspace} />;
  if (page === "Reports") return <ReportsModule workspace={workspace} />;
  if (page === "Product Analysis") return <ProductAnalysisModule workspace={workspace} />;
  if (page === "Financial Risk") return <FinancialRiskModule workspace={workspace} balances={balances} onNavigate={onNavigate} />;
  if (page === "AI Business Advisor") return <AdvisorModule workspace={workspace} onNavigate={onNavigate} />;
  if (page === "Notifications") return <NotificationsModule insights={insights} readInsightIds={readInsightIds} onMarkInsightRead={onMarkInsightRead} onMarkAllInsightsRead={onMarkAllInsightsRead} onNavigate={onNavigate} />;
  if (page === "Suppliers") return <SuppliersModule workspace={workspace} onAdd={onAddSupplier} onRemove={onRemoveSupplier} />;
  if (page === "Events & Offers") return <EventsOffersModule workspace={workspace} onAdd={onAddEvent} onRemove={onRemoveEvent} />;
  if (page === "Accounts") return <AccountsModule workspace={workspace} balances={balances} onSettings={onSettings} />;
  if (page === "Settings") return <SettingsModule workspace={workspace} onRename={onRename} onRestore={onRestore} onClearWorkspace={onClearWorkspace} />;
  return null;
}

export function AccountsModule({ workspace, balances, onSettings }) {
  const [accountFilter, setAccountFilter] = useState("all");
  const [accountPage, setAccountPage] = useState(0);
  const pageSize = 10;
  const openingDate = workspace.openingBalances?.date || "0000-01-01";
  const activity = workspace.transactions
    .filter((entry) => active(entry) && entry.date >= openingDate)
    .map((entry) => {
      const method = entry.paymentMethod?.toLowerCase();
      const account = method === "cash" ? "Cash" : method === "bank" || method === "upi" ? "Bank" : null;
      return account ? { ...entry, account } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const filteredActivity = activity.filter((entry) => accountFilter === "all" || entry.account === accountFilter);
  const visibleActivity = filteredActivity.slice(accountPage * pageSize, (accountPage + 1) * pageSize);
  const accountPageCount = Math.max(1, Math.ceil(filteredActivity.length / pageSize));
  const flow = (account, incoming) => activity
    .filter((entry) => entry.account === account && ((entry.type === "sale" || entry.type === "purchase_return") === incoming))
    .reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
  const totalCashIn = flow("Cash", true);
  const totalCashOut = flow("Cash", false);
  const totalBankIn = flow("Bank", true);
  const totalBankOut = flow("Bank", false);

  return (
    <section className="secondary-page">
      <ModuleHeader eyebrow="FINANCIAL MANAGEMENT" title="Accounts" description="Review recorded cash and bank movement against your owner-entered opening balances." />
      <div className="account-balance-grid">
        <Card title="Cash account" description="Cash sales and cash expenses/purchases recorded since opening.">
          <div className="account-balance">{balances ? CURRENCY.format(balances.cash) : "Opening balance not set"}</div>
          <div className="module-data-row"><span>Opening cash</span><strong>{workspace.openingBalances ? CURRENCY.format(workspace.openingBalances.cash) : "Not set"}</strong></div>
          <div className="module-data-row"><span>Cash received</span><strong>{CURRENCY.format(totalCashIn)}</strong></div>
          <div className="module-data-row"><span>Cash paid</span><strong>− {CURRENCY.format(totalCashOut)}</strong></div>
        </Card>
        <Card title="Bank account" description="Bank/UPI sales and bank/UPI expenses/purchases recorded since opening.">
          <div className="account-balance">{balances ? CURRENCY.format(balances.bank) : "Opening balance not set"}</div>
          <div className="module-data-row"><span>Opening bank</span><strong>{workspace.openingBalances ? CURRENCY.format(workspace.openingBalances.bank) : "Not set"}</strong></div>
          <div className="module-data-row"><span>Bank received</span><strong>{CURRENCY.format(totalBankIn)}</strong></div>
          <div className="module-data-row"><span>Bank paid</span><strong>− {CURRENCY.format(totalBankOut)}</strong></div>
        </Card>
      </div>
      <div className="account-actions"><span>{workspace.openingBalances ? `Balances started ${formatDate(openingDate)}.` : "Set actual balances and a start date before using the running account figures."}</span><button className="button button-primary" onClick={onSettings}>{workspace.openingBalances ? "Update opening balances" : "Set opening balances"}</button></div>
      <Card title="Account movements" description={`${filteredActivity.length} movement${filteredActivity.length === 1 ? "" : "s"} since the opening date. Cancelled entries are excluded.`} action={<label className="select-wrap"><select aria-label="Filter account movements" value={accountFilter} onChange={(event) => { setAccountFilter(event.target.value); setAccountPage(0); }}><option value="all">All accounts</option><option value="Cash">Cash</option><option value="Bank">Bank / UPI</option></select></label>}>
        {filteredActivity.length ? <div className="table-scroll"><table className="transaction-table"><thead><tr><th>Date</th><th>Entry</th><th>Account</th><th>Type</th><th className="align-right">Amount</th></tr></thead><tbody>{visibleActivity.map((entry) => {
          const incoming = entry.type === "sale" || entry.type === "purchase_return";
          return <tr key={entry.id}><td>{formatDate(entry.date)}</td><td>{entry.description}</td><td>{entry.account}{entry.paymentMethod?.toLowerCase() === "upi" ? " · UPI" : ""}</td><td>{incoming ? "In" : "Out"}</td><td className={`align-right ${incoming ? "income-amount" : "expense-amount"}`}>{incoming ? "+" : "−"}{CURRENCY.format(entry.amount)}</td></tr>;
        })}</tbody></table></div> : <EmptyState>{balances ? "No account movements recorded since the opening date." : "Set opening balances to start tracking account movements."}</EmptyState>}
        {filteredActivity.length > 0 && <div className="pagination"><span>Showing {accountPage * pageSize + 1}–{Math.min((accountPage + 1) * pageSize, filteredActivity.length)} of {filteredActivity.length}</span><div><button className="button button-outline" disabled={accountPage === 0} onClick={() => setAccountPage((value) => value - 1)}>Previous</button><span>Page {accountPage + 1} of {accountPageCount}</span><button className="button button-outline" disabled={accountPage + 1 >= accountPageCount} onClick={() => setAccountPage((value) => value + 1)}>Next</button></div></div>}
      </Card>
      <div className="module-notice"><AlertCircle size={15} />Only Cash, Bank, and UPI payment methods are included. Transfers between accounts are not represented in this ledger.</div>
    </section>
  );
}

function SettingsStoreNameForm({ workspace, onRename }) {
  const [name, setName] = useState(workspace.shopName);
  useEffect(() => setName(workspace.shopName), [workspace.shopName]);
  return (
    <form className="store-name-form" onSubmit={(event) => {
      event.preventDefault();
      const cleaned = name.trim();
      if (cleaned) onRename(cleaned);
    }}>
      <label htmlFor="settings-store-name">Supermarket name</label>
      <div className="store-name-input"><input id="settings-store-name" maxLength={60} value={name} onChange={(event) => setName(event.target.value)} required /><button className="button button-outline" type="submit">Save</button></div>
    </form>
  );
}

export function SettingsModule({ workspace, onRename, onRestore, onClearWorkspace }) {
  const [backupError, setBackupError] = useState("");
  const [pendingRestore, setPendingRestore] = useState(null);

  function downloadBackup() {
    const backup = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      workspace,
    };
    downloadBlob("frip-workspace-backup.json", new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
  }

  async function prepareRestore(event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const restoredWorkspace = validateWorkspaceBackup(parsed);
      setPendingRestore({ workspace: restoredWorkspace, filename: file.name });
      setBackupError("");
    } catch (error) {
      setPendingRestore(null);
      setBackupError(error instanceof SyntaxError ? "This file is not valid JSON." : error.message || "The backup could not be read.");
    }
  }

  const recordCount = workspace.transactions.length + workspace.products.length + (workspace.suppliers || []).length + (workspace.events || []).length;
  return (
    <section className="secondary-page">
      <ModuleHeader eyebrow="WORKSPACE" title="Settings" description="Manage your local store profile and keep a portable copy of your workspace." />
      <div className="settings-grid">
        <div className="card-surface settings-card"><span className="settings-card-icon blue"><Wallet size={19} /></span><div><h3>Store profile</h3><p>Your store name appears in the workspace navigation and dashboard.</p></div><SettingsStoreNameForm workspace={workspace} onRename={onRename} /></div>
        <div className="card-surface settings-card">
          <span className="settings-card-icon"><Download size={19} /></span>
          <div><h3>Workspace backup</h3><p>Export your local records or restore a previously downloaded FRIP backup.</p></div>
          <div className="settings-balance-row"><span>Records included</span><strong>{NUMBER.format(recordCount)}</strong></div>
          <div className="backup-actions">
            <button type="button" className="button button-outline" onClick={downloadBackup}>Download backup</button>
            <label className="button button-outline">Choose backup JSON<input className="sr-only" type="file" accept=".json,application/json" onChange={prepareRestore} /></label>
          </div>
          {backupError && <p className="backup-error" role="alert">{backupError}</p>}
          {pendingRestore && (
            <div className="backup-confirmation" role="status">
              <p><strong>{pendingRestore.filename}</strong> is valid and contains {NUMBER.format(pendingRestore.workspace.transactions.length + pendingRestore.workspace.products.length + pendingRestore.workspace.suppliers.length + pendingRestore.workspace.events.length)} records. Restoring replaces this browser’s current workspace.</p>
              <div className="backup-actions">
                <button type="button" className="button button-outline" onClick={() => setPendingRestore(null)}>Cancel</button>
                <button type="button" className="button button-primary" onClick={() => { onRestore(pendingRestore.workspace); setPendingRestore(null); }}>Replace workspace</button>
              </div>
            </div>
          )}
        </div>
        <div className="card-surface settings-card">
          <span className="settings-card-icon danger"><Trash2 size={19} /></span>
          <div><h3>Clear workspace data</h3><p>Erase data across all modules, including import history, so you can import a workbook again.</p></div>
          <div className="settings-balance-row"><span>Records to erase</span><strong>{NUMBER.format(recordCount)}</strong></div>
          <button type="button" className="button button-danger" onClick={onClearWorkspace}><Trash2 size={14} /> Erase all workspace data</button>
        </div>
      </div>
      <div className="module-notice"><AlertCircle size={15} />This prototype stores data in browser storage on this device. Backups are not encrypted; store them securely. Restoring replaces local records and does not sync to another device.</div>
    </section>
  );
}

import { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  Download,
  FileSpreadsheet,
  Package,
  ReceiptText,
  Sparkles,
  Upload,
  Wallet,
} from "lucide-react";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_ROWS = 5000;
const CURRENCY = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});
const NUMBER = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

const TYPE_LABELS = {
  inventory: "Opening inventory",
  suppliers: "Suppliers",
  sales: "Sales",
  purchases: "Purchases",
  expenses: "Expenses",
  offers: "Offers",
  balances: "Opening balances",
};

function displayRecord(record, type) {
  if (!record) return "—";
  if (type === "inventory") return `${record.name} · ${NUMBER.format(record.stock)} units`;
  if (type === "suppliers") return record.name;
  if (type === "offers") return `${record.name}${record.discount ? ` · ${record.discount}% discount` : ""}`;
  if (type === "expenses") return record.description;
  return record.description;
}

function displayAmount(record, type) {
  if (!record) return "—";
  if (type === "inventory") return CURRENCY.format(record.unitCost * record.stock);
  if (type === "suppliers") return record.phone || record.email || "—";
  if (type === "offers") return `${record.startDate || "—"} to ${record.endDate || "—"}`;
  if (Number.isFinite(record.amount)) return CURRENCY.format(record.amount);
  return "—";
}

export function ExcelImport({ workspace, onImport }) {
  const inputRef = useRef(null);
  const [fileName, setFileName] = useState("");
  const [plan, setPlan] = useState(null);
  const [fileError, setFileError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [resultMessage, setResultMessage] = useState("");
  const [resultTone, setResultTone] = useState("success");
  const [importFingerprint, setImportFingerprint] = useState("");
  const [downloadedDemo, setDownloadedDemo] = useState(false);

  function downloadFixedDemoWorkbook() {
    const link = document.createElement("a");
    link.href = "/FRIP-Single-Sheet-Demo.xlsx";
    link.download = "FRIP-Single-Sheet-Demo.xlsx";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setDownloadedDemo(true);
    setResultTone("success");
    setResultMessage("Fixed one-sheet demo workbook downloaded. Upload this file in Excel Import.");
  }

  async function loadFile(file) {
    setFileError("");
    setResultMessage("");
    setResultTone("success");
    if (!file) return;
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      setFileError("Choose an Excel (.xlsx, .xls) or CSV file.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setFileError("This file is larger than 10 MB. Choose a smaller workbook.");
      return;
    }

    try {
      const tools = await import("./smartExcelImport.js");
      const fileBuffer = await file.arrayBuffer();
      const fingerprintBytes = await crypto.subtle.digest("SHA-256", fileBuffer);
      const fingerprint = Array.from(new Uint8Array(fingerprintBytes))
        .map((value) => value.toString(16).padStart(2, "0"))
        .join("");
      const workbook = tools.readWorkbook(fileBuffer);
      if (!workbook.SheetNames.length) {
        setFileError("No worksheets were found in this file.");
        return;
      }

      const rowCounts = workbook.SheetNames.map((name) =>
        tools.readWorksheet(workbook, name).matrix.length,
      );
      if (rowCounts.some((count) => count > MAX_ROWS)) {
        setFileError(`One worksheet has more than ${MAX_ROWS.toLocaleString("en-IN")} rows. Split it into smaller files.`);
        return;
      }

      const analyzed = tools.analyzeWorkbook(workbook, workspace);
      if (!analyzed.sheets.length) {
        setFileError("FRIP could not recognize any data sheets. Use the supplied sample workbook or name sheets Inventory, Sales, Purchases, Expenses, and Balances.");
        return;
      }
      setFileName(file.name);
      setImportFingerprint(fingerprint);
      setPlan(analyzed);
    } catch (error) {
      console.error("Could not read the selected FRIP workbook.", error);
      setFileError("FRIP could not read this file. Check that it is a valid Excel or CSV workbook.");
    }
  }

  function clearFile() {
    setPlan(null);
    setFileName("");
    setImportFingerprint("");
    setFileError("");
    setResultMessage("");
    setResultTone("success");
  }

  function importAll() {
    if (!plan || plan.validCount === 0) return;
    const batches = plan.sheets
      .filter((sheet) => sheet.type !== "balances")
      .map((sheet) => ({
        type: sheet.type,
        rows: sheet.rows.filter((row) => row.errors.length === 0).map((row) => row.record),
      }))
      .filter((batch) => batch.rows.length > 0);

    const imported = onImport({
      type: "workbook",
      batches,
      openingBalances: plan.openingBalances,
      importFingerprint,
    });

    if (imported === 0) {
      setResultTone("error");
      setResultMessage("No rows were imported. Check the duplicate-workbook notice or validation details.");
      return;
    }
    setResultTone("success");
    setResultMessage(
      `${imported} valid rows sent to all FRIP modules. ` +
      `${plan.invalidCount ? `${plan.invalidCount} invalid rows were skipped.` : "No invalid rows found."}`,
    );
  }

  function handleDrop(event) {
    event.preventDefault();
    setDragging(false);
    loadFile(event.dataTransfer.files[0]);
  }

  return (
    <section className="secondary-page excel-import-page">
      <div className="page-title-row">
        <div>
          <div className="eyebrow">FINANCIAL MANAGEMENT</div>
          <h1>Excel Import</h1>
          <p>Upload one workbook and send inventory, sales, purchases, expenses, and opening balances to the full dashboard.</p>
        </div>
        <button type="button" className="button button-outline" onClick={downloadFixedDemoWorkbook}>
          <Download size={15} /> {downloadedDemo ? "Download demo again" : "Download fixed demo workbook"}
        </button>
      </div>

      <div className="import-steps" aria-label="Import steps">
        <ImportStep number="1" title="Upload workbook" active={!plan} />
        <ArrowRight size={15} />
        <ImportStep number="2" title="Review every sheet" active={Boolean(plan)} />
        <ArrowRight size={15} />
        <ImportStep number="3" title="Import all modules" active={Boolean(plan?.validCount)} />
      </div>

      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        accept=".xlsx,.xls,.csv"
        aria-label="Choose an Excel or CSV workbook"
        onChange={(event) => {
          loadFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />

      {!plan ? (
        <button
          type="button"
          className={`import-dropzone${dragging ? " dragging" : ""}`}
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
        >
          <span className="import-upload-icon"><Upload size={23} /></span>
          <strong>Upload a supermarket workbook</strong>
          <span>or browse a workbook from your device</span>
          <small>Excel .xlsx / .xls or CSV · up to 10 MB</small>
        </button>
      ) : (
        <div className="import-file-card">
          <span className="import-file-icon"><FileSpreadsheet size={19} /></span>
          <span className="import-file-copy">
            <strong>{fileName}</strong>
            <small>{plan.sheets.length} recognized sheet(s) · {plan.validCount} valid rows</small>
          </span>
          <button type="button" className="button button-outline" onClick={clearFile}>Choose another file</button>
        </div>
      )}

      {fileError && <div className="import-message error" role="alert"><AlertCircle size={16} />{fileError}</div>}
      {resultMessage && <div className={`import-message ${resultTone}`} role={resultTone === "error" ? "alert" : "status"}>{resultTone === "success" ? <Check size={16} /> : <AlertCircle size={16} />}{resultMessage}</div>}

      {plan && (
        <>
          <div className="workbook-summary-grid">
            <SummaryCard label="Inventory rows" value={plan.sheets.find((sheet) => sheet.type === "inventory")?.validCount || 0} icon={Package} />
            <SummaryCard label="Sales rows" value={plan.sheets.find((sheet) => sheet.type === "sales")?.validCount || 0} icon={ReceiptText} />
            <SummaryCard label="Expense rows" value={plan.sheets.find((sheet) => sheet.type === "expenses")?.validCount || 0} icon={Wallet} />
            <SummaryCard label="Purchase rows" value={plan.sheets.find((sheet) => sheet.type === "purchases")?.validCount || 0} icon={Package} />
          </div>

          {plan.sheets.map((sheet) => (
            <div className="import-preview-card" key={sheet.sheetName}>
              <div className="import-preview-heading">
                <div className="import-heading-icon">
                  {sheet.type === "balances" ? <Wallet size={17} /> : sheet.type === "inventory" ? <Package size={17} /> : <ReceiptText size={17} />}
                </div>
                <div>
                  <h2>{sheet.sheetName}</h2>
                  <p>{TYPE_LABELS[sheet.type]} · {sheet.validCount} valid · {sheet.invalidCount} invalid</p>
                </div>
              </div>

              {sheet.type === "balances" ? (
                plan.openingBalances ? (
                  <div className="balance-preview">
                    <span>Opening date <strong>{plan.openingBalances.date}</strong></span>
                    <span>Cash <strong>{CURRENCY.format(plan.openingBalances.cash)}</strong></span>
                    <span>Bank <strong>{CURRENCY.format(plan.openingBalances.bank)}</strong></span>
                  </div>
                ) : (
                  <div className="import-empty">Opening balance values could not be read. Expected Cash, Bank, and Date columns.</div>
                )
              ) : sheet.rows.length ? (
                <div className="import-table-scroll">
                  <table className="import-table">
                    <thead><tr><th>Row</th><th>Record</th><th>Amount / value</th><th>Status</th></tr></thead>
                    <tbody>
                      {sheet.rows.slice(0, 20).map(({ line, record, errors }) => (
                        <tr key={`${sheet.sheetName}-${line}`}>
                          <td>{line}</td>
                          <td>{displayRecord(record, sheet.type)}</td>
                          <td>{displayAmount(record, sheet.type)}</td>
                          <td>{errors.length
                            ? <span className="import-row-error" title={errors.join(" ")}><AlertCircle size={14} />{errors[0]}</span>
                            : <span className="import-row-valid"><Check size={14} />Ready</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="import-empty">No data rows found in this sheet.</div>
              )}
            </div>
          ))}

          {plan.invalidCount > 0 && (
            <div className="import-message warning">
              <AlertCircle size={16} />
              Invalid rows are shown above and will not be imported. Products must exist in the Inventory sheet or in FRIP stock before sales and purchases.
            </div>
          )}

          <div className="import-actions import-all-actions">
            <span>
              One click updates Dashboard, Transactions, Profit & Loss, Products & Stock, Sales, Purchases, Reports, Risk, and Advisor modules.
            </span>
            <button type="button" className="button button-primary" disabled={plan.validCount === 0} onClick={importAll}>
              <Sparkles size={15} /> Import all valid data
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function SummaryCard({ label, value, icon: Icon }) {
  return (
    <div className="card-surface workbook-summary-card">
      <span><Icon size={17} /></span>
      <div><strong>{NUMBER.format(value)}</strong><small>{label}</small></div>
    </div>
  );
}

function ImportStep({ number, title, active }) {
  return <div className={`import-step${active ? " active" : ""}`}><span>{number}</span>{title}</div>;
}

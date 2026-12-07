# FRIP dashboard

A dashboard-first FRIP prototype for a single independent supermarket owner.

## Run locally

```sh
npm install
npm run dev
```


Create a production build with `npm run build`.

## Backend foundation (Phase 1)

The backend uses Express and PostgreSQL. Start a local PostgreSQL server, copy
`.env.example` to `.env`, then set `DATABASE_URL` (or the standard `PGHOST`,
`PGPORT`, `PGDATABASE`, `PGUSER`, and `PGPASSWORD` variables) to credentials
for a database you control. Set `PGSSL=true` when the database requires TLS.
Do not commit `.env` or put production credentials in frontend configuration.

Apply the initial schema with `npm run db:migrate`. In a second terminal, start
the API with `npm run api:dev`; the Vite development server proxies `/api`
requests to `http://localhost:3001`. `GET /api/health` reports whether the API
can reach PostgreSQL. Set `API_PORT` to change the local API port (and update
the Vite proxy accordingly), or use `PORT` in a deployment environment.

The initial migration creates workspace-scoped tables for products, customers,
suppliers, business transactions, inventory movements, payments, and import
history. Phase 1 adds the API/database foundation only: the existing React
workspace continues to use its current browser storage, and no existing data
is moved or removed. Import endpoints and module integration are later phases.

## Current scope and data

The Phase 1 API and database foundation is not yet connected to the React workspace, and no authentication or production database deployment is configured. The dashboard remains an explicitly labeled **local demo workspace** and continues to store entries in this browser's `localStorage`; records do not yet sync across devices. No sample transactions or product metrics are preloaded.

The dashboard derives its figures from records entered in the UI:

- Sales less recorded sales returns; the owner records the unit cost used for cost of goods sold with each sale. Returns are entered against the original sale or purchase from transaction history, with remaining return quantities enforced.
- Net profit is net sales less cost of goods sold and recorded operating expenses. Inventory purchases update stock and account movement, not operating expense.
- Cash and bank balances are unavailable until an owner enters opening balances and an opening date. Only recorded movements on or after that date affect the displayed balance; Bank and UPI entries are reflected in the bank balance.
- Cancelling an entry retains it in the history while excluding it from totals and reversing its stock or account movement.
- Product alerts use recorded quantities, low-stock thresholds, expiry dates, and sales history. The advisor recommendations remain rule-based; the optional chat assistant uses an external AI service only when configured.

The dashboard, transactions, accounts, profit and loss, reports, product analysis, financial risk monitor, notifications, settings, suppliers, offers, and local Smart Excel Import are implemented. Reports and analysis can be exported as CSV; Settings supports versioned JSON backup and validated restore. The importer reads Excel and CSV files in the browser, suggests sales, expense, purchase, or opening-inventory classifications from headers, allows column remapping, validates rows, and protects against duplicate imports. Imported data remains in this browser's local workspace and is not sent to an AI service or saved to PostgreSQL. Cloud persistence and authentication are not connected.

## AI Business Advisor chat

The Advisor provides suggested questions and local answers for recorded product stock/prices, sales and trends, gross profit, expenses, account balances, supplier purchase totals, and upcoming offers. Local rule-based answers work without an AI provider but cannot answer arbitrary general-knowledge questions.

For open-ended AI without an API key, install [Ollama](https://ollama.com/download), then pull the default model:

```sh
ollama pull qwen2.5:3b
npm run api:dev
```

Ollama runs locally at `http://127.0.0.1:11434`; configure `OLLAMA_BASE_URL` or `OLLAMA_MODEL` in `.env` to use another local Ollama URL or model. The AI API checks whether the server and model are available and shows setup instructions in the Advisor. Ollama model downloads use disk space and local memory. The API binds to `127.0.0.1` by default; do not expose this unauthenticated demo API publicly.

Gemini and OpenAI are optional cloud alternatives:

```env
AI_PROVIDER=gemini
GEMINI_API_KEY=your-key
GEMINI_MODEL=gemini-2.5-flash
```

or:

```env
AI_PROVIDER=openai
OPENAI_API_KEY=your-key
OPENAI_MODEL=gpt-4.1-mini
```

If `AI_PROVIDER` is empty, Gemini is selected when `GEMINI_API_KEY` is set, then OpenAI is selected when `OPENAI_API_KEY` is set, and Ollama is used as the fallback. Keep every provider key server-side. Cloud API usage may incur charges.

Local Ollama context stays on this device. When Gemini or OpenAI is used, external store-context sharing is **off by default**; enable the chat’s **Share store context** option only when you want store-specific AI answers. That request sends 30-day totals/categories and 6-month trends, up to 50 product summaries (names, stock, price/cost, expiry, recent sales/margin), supplier names and purchase totals, upcoming offers, account balances, and current recommendations. Raw transaction descriptions, customer data, and supplier contact details are excluded. With sharing off, the cloud provider answers from the conversation only.


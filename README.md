# FRIP dashboard

A dashboard-first FRIP prototype for a single independent supermarket owner.

## Run locally

```sh
npm install
npm run dev
```

Create a production build with `npm run build`.

## Current scope and data

This project workspace had no existing application backend, database schema, or authentication configuration. This release is therefore an explicitly labeled **local demo workspace**, not a production-connected financial system. It stores entries in this browser's `localStorage`; records do not sync across devices and are not backed up or protected by owner authentication. No sample transactions or product metrics are preloaded.

The dashboard derives its figures from records entered in the UI:

- Sales less recorded sales returns; the owner records the unit cost used for cost of goods sold with each sale. Returns are entered against the original sale or purchase from transaction history, with remaining return quantities enforced.
- Net profit is net sales less cost of goods sold and recorded operating expenses. Inventory purchases update stock and account movement, not operating expense.
- Cash and bank balances are unavailable until an owner enters opening balances and an opening date. Only recorded movements on or after that date affect the displayed balance; Bank and UPI entries are reflected in the bank balance.
- Cancelling an entry retains it in the history while excluding it from totals and reversing its stock or account movement.
- Product alerts use recorded quantities, low-stock thresholds, expiry dates, and sales history. The advisor panel is rule-based; no AI service is connected.

The dashboard, quick-entry forms, transaction history, product stock list, account setup, date filters, chart periods, and responsive navigation are implemented. Other sidebar destinations are clearly marked as future modules; cloud persistence, authentication, Excel import, reporting, and external AI integration are not implemented.

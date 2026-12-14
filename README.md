# LedgerHome

A local-first personal household finance app covering **Budgeting**, **Income Tax & Super**, **Tax Deductions**, **Balance Sheet & Deposit Protection**, **Portfolio & ETF Projections**, and **Interactive Analytics**.

## Features

- **Start From Scratch**: Create one or more household workspaces with custom members, financial years, categories, and editable tax rules.
- **Full CRUD**: Add, edit, and delete household members, salaries, custom incomes, expenses, tax deduction receipts, assets, liabilities, bank splits, holdings, ETF targets, and tax brackets.
- **Interactive Graphs**: Switch between Bar, Donut, Stacked, Grouped, Ranked, Area, and Line visualizations across yearly, monthly, and fortnightly views.
- **Live Financial Engine**:
  - Progressive income tax brackets, Medicare levy, and Single/Family Medicare Levy Surcharge (MLS) modeling.
  - Concessional superannuation cap calculation and contributions tax arbitrage.
  - Work-related deduction floor plus union fee stacking.
  - Pro-rated savings interest after lump-sum investment deployment.
  - APRA Financial Claims Scheme (FCS) deposit guarantee tracking per bank and account owner.
  - Multi-year ETF compounding projections factoring in management fees, brokerage, and purchase frequency.
- **Private & Portable**: All data stays in browser `localStorage`. Export or import `.json` backups and 7-tab `.xlsx` Excel workbooks locally.

## Running Locally

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start Vite development server
- `npm run build` — Type-check (`tsc -b`) and build production bundle
- `npm test` — Run Vitest calculation and import/export tests

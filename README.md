# LedgerHome

**LedgerHome** is a private, local-first personal finance workbench for individuals and couples who want the transparency and control of a multi-tab household spreadsheet without maintaining fragile formulas or handing financial data to a cloud service.

Start from scratch with one or more household members, edit every number inline or via modals, model tax and superannuation trade-offs, track bank deposit guarantee limits, and visualize cash flow, net worth, and multi-year ETF compounding in real time.

![Financial Summary Overview](docs/screenshots/overview.png)

---

## Why LedgerHome?

- **100% Local & Private** — No accounts, no backend, and no telemetry. Everything stays in your browser's `localStorage` and can be backed up locally anytime.
- **Live Cross-Linked Engine** — Every tab shares a single deterministic calculation engine. Updating a cash balance, lump-sum ETF purchase date, salary, or expense automatically recalculates savings interest, income tax, Medicare levy, superannuation caps, emergency fund targets, and annual surplus.
- **Built to Use from Scratch** — Create as many blank household workspaces or "what-if" scenarios as you like (solo, couple, or multi-earner), customize categories, and edit every statutory tax rate.
- **Portable JSON & Excel Support** — Export or import lossless `.json` backups or 7-tab `.xlsx` spreadsheets directly in the browser.

---

## Modules & Screenshots

### Financial Summary (`Overview`)
Brings your entire plan together in one view: **Net Worth**, **Annual Surplus**, **Annual Income**, **Personal Tax**, a proportional **Cash Flow Allocation** bar, clickable **Cash Flow** & **Position** roll-up tables, and quick-glance charts for spending and ETF growth. Surfaces conditional alerts if you have unallocated tax deductions or cash exceeding deposit guarantee limits.

### Interactive Analytics (`Graphs`)
Switch between **Yearly**, **Monthly**, and **Fortnightly** periods, filter by topic, adjust the investment projection horizon (`5–30 years`), and toggle chart styles across 7 visualizations:
- **Cash Flow** (`Bar` / `Donut`)
- **Spending by Category** (`Donut` / `Horizontal Bars` / `Ranked`)
- **Income, Tax & Super by Member** (`Stacked` / `Grouped`)
- **Progressive Tax Bracket Curve** (marginal + Medicare rate and effective rate with per-member markers)
- **Net Worth & Cash Protection** (`Assets` / `Net Worth` / `Bank FCS Coverage`)
- **Portfolio Allocation** (`Target ETFs` / `Current Holdings`)
- **Multi-Year ETF Projection** (`Paid In vs Growth` / `Stacked by ETF` / `ETF Lines`)

![Interactive Graphs](docs/screenshots/graphs.png)

### Tax & Superannuation Planner (`Tax & Super`)
Configure each household member's salary, savings interest split, extra concessional super strategy (**Auto-fill to concessional cap** or **Custom amount**), non-itemised deductions, and private hospital cover. Automatically computes:
- Progressive resident income tax, marginal vs. effective rates, and Medicare levy.
- **Single vs. Family Medicare Levy Surcharge (MLS)** testing and net hospital-cover savings.
- **Super tax arbitrage** (personal tax saved minus concessional contributions tax) and unused cap carry-forward eligibility.
- Full side-by-side per-person and household take-home pay & surplus table.

![Tax and Super Planner](docs/screenshots/tax.png)

### Balance Sheet & Deposit Protection (`Balance Sheet`)
Manage assets (`Cash`, `Super`, `Investments`, `Property`, `Vehicle`, `Other`) and liabilities (`Credit Card`, `Mortgage`, `Car Loan`, `HECS/HELP`, `Personal Loan`, `Other`) by owner (`Joint` or individual). Includes:
- Savings interest rate & live **after-tax yield** (using your household's actual marginal rate + Medicare levy).
- Configurable **Emergency Fund** target in months of spending.
- **Cash by Bank (APRA FCS)** tracker calculating guaranteed vs. uninsured balances (`$250k` per person / `$500k` joint per bank by default) with multi-account per-bank warnings.

![Balance Sheet and Deposit Protection](docs/screenshots/balance-sheet.png)

### Portfolio & Multi-Year ETF Plan (`Portfolio`)
Track existing holdings (`Crypto`, `AU share`, `US share`, `ETF`, `Fixed Interest`, `Other`) with cost basis and unrealised gain/loss, build a target ETF portfolio with one-click weight normalization (`100%`), and project compounding growth over 1–40 years factoring in lump sums, periodic purchases, brokerage, and management fees (MER).

![Portfolio and 10-Year ETF Projection](docs/screenshots/portfolio.png)

### Additional Modules
- **Budget** — Inline monthly/yearly salary editing, pro-rated savings interest, custom income streams, searchable/filterable expense ledger with custom categories, fortnightly/weekly spend roll-ups, and one-click tracking of deductible expenses.
- **Tax Deductions** — Receipt and estimate ledger filtered by financial year and household member, live `Amount × Deductible %` claimable calculation, work-related standard deduction floor + union fee stacking, and an unallocated deductions check.
- **Rates & Setup** — Add/rename/recolor household members, switch or duplicate workspaces, export/import `.xlsx` or `.json`, and customize every tax bracket, Medicare levy, super guarantee rate, concessional cap, MLS tier, and deposit guarantee limit (pre-loaded with Australian FY 2026–27 defaults, editable for any year or jurisdiction).

---

## How the Calculations Connect

1. **Cash + Lump Sum → Savings Interest**: Total `Cash` assets × savings rate, optionally subtracting pro-rated interest foregone on your ETF lump sum between the first purchase date and financial year end.
2. **Budget + Deductions → Tax & Super**: Salaries, savings interest split, and itemised deductions (applying the configurable work-related deduction floor plus union fees) feed straight into each member's taxable income, progressive tax, Medicare levy, MLS test, and take-home pay.
3. **Spending → Emergency Fund & Surplus**: Monthly spending sets both your household cash surplus (`Take-home − Spending`) and your emergency fund target (`Monthly Spending × Months`), which in turn shows how much cash remains above your safety buffer for investing.

---

## Data Privacy & Import / Export

- **Local Storage Only**: Workspaces and light/dark theme preferences are saved locally in your browser (`localStorage`). No data is transmitted over the network.
- **JSON Backups**: Export and re-import complete household snapshots via **Rates & Setup → Export JSON / Import .xlsx / .json**.
- **7-Tab Excel Workbooks (`.xlsx`)**: Export or import structured workbooks containing `Summary`, `Budget`, `Tax`, `Tax Deductions`, `Balance Sheet`, `Portfolio`, and `Rates` tabs.
- **Safe Imports**: Files over 20 MB are refused, and workbooks are read as values only, so formulas, HTML and macros are never evaluated. SheetJS is installed from the SheetJS CDN (`0.20.3`), because the npm `xlsx` package stopped at `0.18.5`, which has known prototype-pollution and ReDoS vulnerabilities.
- **Keeping Backups Private**: If you export personal `.json` or `.xlsx` files, store them outside this repository so they are never accidentally committed.

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) `20+` and `npm`

### Run Locally

```bash
git clone https://github.com/<your-username>/my-personal-accountant.git
cd my-personal-accountant
npm install
npm run dev
```

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/) in your browser, then choose **Start from Scratch** or **Import File**.

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check (`tsc -b`) and build the production bundle into `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run Vitest unit tests for the financial engine and import/export utilities |
| `npm run test:watch` | Run Vitest in watch mode |

---

## Tech Stack & Structure

**Stack**: React 19 · TypeScript · Vite · Tailwind CSS v4 · Recharts · SheetJS (`xlsx`) · Lucide Icons · Vitest

```text
src/
├── components/
│   ├── ui/               # Reusable cards, modals, buttons, segmented controls
│   ├── views/            # Overview, Graphs, Budget, Tax, Deductions, Balance Sheet, Portfolio, Rates
│   └── OnboardingView.tsx
├── data/                 # Default tax/super rates & blank household factory
├── engine/               # Pure financial calculation engine + Vitest suite
├── storage/              # localStorage workspace & theme persistence
├── types/                # TypeScript domain models
└── utils/                # Formatting + JSON / 7-tab .xlsx import & export
```

---

## Disclaimer

LedgerHome is a personal planning and estimation tool. Tax brackets, thresholds, and superannuation rules change over time and vary by individual circumstances — always verify official figures against your local tax authority or a registered tax advisor.

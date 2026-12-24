# LedgerHome

LedgerHome keeps a personal or household finance workbook on the computer that runs it, so every device that opens it sees the same workbook. Create it once, then update your income, expenses, holdings and balances as they change. The app reopens the last workbook you used.

## Screenshots

![LedgerHome Overview showing monthly cash flow, net worth, spending and investment projections](docs/screenshots/overview.png)

Screenshots use a fictional household.

<details>
<summary>Budget</summary>

![Budget with household income, recurring expenses and spending by category](docs/screenshots/budget.png)

</details>

<details>
<summary>Balance sheet</summary>

![Balance sheet with assets, liabilities and cash by bank](docs/screenshots/balance-sheet.png)

</details>

<details>
<summary>Investment plan</summary>

![Investment plan with a portfolio projection, contribution schedule and holdings](docs/screenshots/portfolio.png)

</details>

<details>
<summary>Tax &amp; Super</summary>

![Tax and Super with member settings and the household tax and cash flow breakdown](docs/screenshots/tax.png)

</details>

<details>
<summary>Deductions</summary>

![Deductions ledger with claimable amounts and totals by person](docs/screenshots/deductions.png)

</details>

<details>
<summary>Analytics</summary>

![Analytics charts for cash flow, spending, tax, net worth and investments](docs/screenshots/graphs.png)

</details>

## Working across tax years

Use **Settings → Tax year** to change the rates and deductions used in estimates. Each year retains its own rates and receipts. A newly selected year starts with the rates you were viewing. Check those values in **Settings**. The included Australian preset is for 2026–27.

Your budget, people, assets, debts, currency and investment plan stay live across all years. Selecting an earlier year recalculates with today's finances. When you leave a tax year, linked deduction estimates become fixed amounts so later budget changes cannot rewrite them.

## Planning

- **Overview** and **Analytics** show cash flow, spending, taxes, net worth and projections.
- **Budget** and **Tax & Super** share the same editable annual salary for each person. Monthly salaries and linked deduction amounts are read-only. Track additional income and recurring expenses. Add your own categories and link deductible expenses to the selected tax year.
- **Balance sheet** tracks assets and liabilities by owner. Break down cash by bank and set the savings rate and emergency reserve in **Settings**.
- **Investment plan** shows today's holdings, the contribution mix and projected values together. Select a name to edit a holding or its return assumptions. Edit **New money** in the table to change the split of future contributions. Projections start with current values, apply returns after fees to linked holdings and add purchases after trade fees. Unlinked holdings stay flat.
- The workbook treats the balance sheet investment total as including itemised holdings. It uses the larger of that total and the sum of current holding values, so listing the same investments twice does not double their value. Any excess balance sheet value appears as other investments.
- **Tax & Super** reads the selected year’s **Deductions** ledger. For each person, the workbook uses the greater of $1,000 or their total after deductible percentages, including union fees. Unassigned items are excluded until assigned.

## Storage and backups

Changes are saved in `data/workbooks.json` in the project folder, on the computer that runs LedgerHome. Every browser and device that opens it sees the same workbooks, and each browser also keeps a copy so it can keep working if the connection drops for a moment. Each save keeps the previous version as `data/workbooks.json.bak`. To keep the file somewhere else, set the `LEDGERHOME_DATA_DIR` environment variable to a folder.

If two devices change the same workbook before either has seen the other's change, both versions are kept, and the second one is named with "(this device)" at the end.

LedgerHome checks that every workbook is complete before it saves them. If one is damaged, nothing is saved, the version saved before it stays, and a message at the top of the page says which item to fix. Imported files get the same check.

Use **Settings → Back up all years** to keep a complete JSON backup somewhere else, such as another computer. Excel exports are seven-sheet reports using the selected rates and include the deductions ledger. Compatible older Excel and JSON files are supported. Imports open a separate copy so existing data stays accessible through the workbook selector.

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

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/) in your browser, then choose **Create workbook** or **Import workbook**.

### Mac app

To open LedgerHome like any other app, without keeping a Terminal window open, double-click `install-app.command` in the project folder once. It adds LedgerHome to the Applications folder in your home folder and opens it.

After that, open LedgerHome from Spotlight or the Dock. It starts in the background and opens [http://127.0.0.1:5173/](http://127.0.0.1:5173/) in your browser when it's ready. This is the same address `npm run dev` uses, so your workbooks are all still there. Click the Dock icon to bring the page back if you close it. When you're finished, right-click the Dock icon and choose **Quit**, and LedgerHome stops in the background too.

- The first start installs everything LedgerHome needs and builds it, which can take a few minutes. It builds again by itself after you update the code.
- If something goes wrong, LedgerHome shows a message with a **Show Log** button. The log is kept in `~/Library/Logs/LedgerHome.log`.
- The first time it opens, your Mac may ask whether LedgerHome can use the folder the project is in. Choose **Allow**.
- If you move or rename the project folder, double-click `install-app.command` again.
- `npm run dev` needs the same address, so quit the app before you start the development server.

### Raspberry Pi

You can run LedgerHome on a Raspberry Pi and use it from your other devices over [Tailscale](https://tailscale.com). It needs the 64-bit version of Raspberry Pi OS. On the Pi, open Terminal and run:

```bash
git clone https://github.com/vmemphis1/LedgerHome.git
cd LedgerHome
bash pi/install.sh
```

The script installs what LedgerHome needs and sets up Tailscale if it isn't there yet. If the Pi isn't signed in to Tailscale, it shows a link. Open the link on any device and sign in. Then it starts LedgerHome as a service that starts by itself whenever the Pi turns on, and shares port 5173 with your Tailscale network only. When it's finished, it shows the address to open, such as `http://raspberrypi:5173/`.

- Workbooks are saved on the Pi, so every device that opens the Pi's address sees the same ones. To bring your existing workbooks across, use **Settings → Back up all years** where they are now, then import the backup once at the Pi's address, from any device. If you have more than one workbook, do this for each one.
- The Mac app keeps its own workbooks on your Mac, separate from the Pi's. Once you've moved across, use the Pi's address on your Mac too.
- The workbooks are in `data/workbooks.json` in the project folder on the Pi. To keep a copy off the Pi, download a backup now and then, or copy that file to your Mac.
- To see what the service is doing, run `journalctl -fu ledgerhome` on the Pi.
- To update, run `git pull` in the project folder, then `bash pi/install.sh` again.
- To stop it for good, run `sudo systemctl disable --now ledgerhome` and `sudo tailscale serve --tcp 5173 off`.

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
server/                   # Saves workbooks for every device (a Vite server plugin)
src/
├── components/
│   ├── ui/               # Reusable cards, modals, buttons, segmented controls
│   ├── views/            # Overview, Graphs, Budget, Tax, Deductions, Balance Sheet, Portfolio, Rates
│   └── OnboardingView.tsx
├── data/                 # Default tax/super rates & blank household factory
├── engine/               # Pure financial calculation engine + Vitest suite
├── storage/              # Workbook syncing with the server, browser copy & theme
├── types/                # TypeScript domain models
└── utils/                # Formatting + JSON / 7-tab .xlsx import & export
```

---

## Disclaimer

LedgerHome is a personal planning and estimation tool. Tax brackets, thresholds, and superannuation rules change over time and vary by individual circumstances — always verify official figures against your local tax authority or a registered tax advisor.
